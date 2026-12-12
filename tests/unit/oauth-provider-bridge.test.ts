import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import {
  createOAuthProviderBridge,
  type OAuthBridgeProvider
} from '../../supabase/functions/_shared/oauth-provider-bridge'

const CALLBACK_URL = 'https://project-ref.supabase.co/auth/v1/callback'
const BRIDGE_URL = 'https://project-ref.supabase.co/functions/v1/oauth-provider-bridge'
const SIGNING_SECRET = 'test-signing-secret-with-at-least-32-bytes'
const FIXED_NOW = 1_800_000_000_000

const createHandler = (fetcher: typeof fetch = fetch, wecomAgentId?: string) =>
  createOAuthProviderBridge(
    {
      callbackUrl: CALLBACK_URL,
      issuer: BRIDGE_URL,
      signingSecret: SIGNING_SECRET,
      wecomAgentId
    },
    { fetch: fetcher, now: () => FIXED_NOW }
  )

const createAuthorizeRequest = (
  provider: OAuthBridgeProvider,
  extra: Record<string, string> = {}
): Request => {
  const url = new URL(`${BRIDGE_URL}/${provider}/authorize`)
  url.searchParams.set('client_id', 'client-id')
  url.searchParams.set('redirect_uri', CALLBACK_URL)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('state', 'csrf-state')
  Object.entries(extra).forEach(([key, value]) => url.searchParams.set(key, value))
  return new Request(url)
}

const createTokenRequest = (
  provider: OAuthBridgeProvider,
  code = 'authorization-code'
): Request => {
  const credentials = btoa('client-id:client-secret')
  return new Request(`${BRIDGE_URL}/${provider}/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: CALLBACK_URL
    })
  })
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })

test('builds the official WeChat website QR authorization URL', async () => {
  const response = await createHandler()(createAuthorizeRequest('wechat'))

  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location') || '')
  assert.equal(location.origin + location.pathname, 'https://open.weixin.qq.com/connect/qrconnect')
  assert.equal(location.searchParams.get('appid'), 'client-id')
  assert.equal(location.searchParams.get('redirect_uri'), CALLBACK_URL)
  assert.equal(location.searchParams.get('scope'), 'snsapi_login')
  assert.equal(location.searchParams.get('state'), 'csrf-state')
  assert.equal(location.hash, '#wechat_redirect')
})

test('supports WeChat test official-account authorization without presenting it as PC QR login', async () => {
  const response = await createHandler()(
    createAuthorizeRequest('wechat', { mode: 'official-account', scope: 'snsapi_login' })
  )

  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location') || '')
  assert.equal(
    location.origin + location.pathname,
    'https://open.weixin.qq.com/connect/oauth2/authorize'
  )
  assert.equal(location.searchParams.get('scope'), 'snsapi_userinfo')
})

test('builds the current WeCom CorpApp login URL with an AgentId', async () => {
  const response = await createHandler(fetch, '1000002')(createAuthorizeRequest('wecom'))

  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location') || '')
  assert.equal(
    location.origin + location.pathname,
    'https://login.work.weixin.qq.com/wwlogin/sso/login'
  )
  assert.equal(location.searchParams.get('login_type'), 'CorpApp')
  assert.equal(location.searchParams.get('appid'), 'client-id')
  assert.equal(location.searchParams.get('agentid'), '1000002')
})

test('rejects authorization requests that try to replace the Supabase callback', async () => {
  const response = await createHandler()(
    createAuthorizeRequest('feishu', { redirect_uri: 'https://attacker.example/callback' })
  )

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), {
    error: 'invalid_request',
    error_description: 'redirect_uri 与 Supabase 回调地址不一致'
  })
})

test('prepares a Feishu SDK QR URL from the Supabase authorization redirect', async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    assert.equal(url.origin + url.pathname, 'https://project-ref.supabase.co/auth/v1/authorize')
    assert.equal(url.searchParams.get('provider'), 'custom:feishu')
    assert.equal(init?.redirect, 'manual')
    return new Response(null, {
      status: 302,
      headers: { Location: createAuthorizeRequest('feishu').url }
    })
  }
  const response = await createHandler(fetcher)(
    new Request(`${BRIDGE_URL}/feishu/qr-prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorizationUrl:
          'https://project-ref.supabase.co/auth/v1/authorize?provider=custom%3Afeishu'
      })
    })
  )
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), '*')
  const payload = (await response.json()) as { goto: string }
  const goto = new URL(payload.goto)
  assert.equal(
    goto.origin + goto.pathname,
    'https://passport.feishu.cn/suite/passport/oauth/authorize'
  )
  assert.equal(goto.searchParams.get('client_id'), 'client-id')
  assert.equal(goto.searchParams.get('redirect_uri'), CALLBACK_URL)
  assert.equal(goto.searchParams.get('state'), 'csrf-state')
  assert.equal(goto.searchParams.has('scope'), false)
})

test('QR preparation rejects external authorization URLs before fetching', async () => {
  const fetcher: typeof fetch = async () => {
    assert.fail('external URL must never be fetched')
  }
  const response = await createHandler(fetcher)(
    new Request(`${BRIDGE_URL}/feishu/qr-prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorizationUrl: 'https://attacker.example/auth/v1/authorize?provider=custom%3Afeishu'
      })
    })
  )
  assert.equal(response.status, 400)
})

test('QR preparation rejects a Supabase redirect to an unexpected provider', async () => {
  const fetcher: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { Location: 'https://attacker.example/authorize' }
    })
  const response = await createHandler(fetcher)(
    new Request(`${BRIDGE_URL}/feishu/qr-prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorizationUrl:
          'https://project-ref.supabase.co/auth/v1/authorize?provider=custom%3Afeishu'
      })
    })
  )
  assert.equal(response.status, 502)
})

test('normalizes Feishu token and nested user-info responses for Supabase', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = []
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input)
    requests.push({ url, init })
    if (url.endsWith('/authen/v2/oauth/token')) {
      return json({ code: 0, access_token: 'feishu-user-token', expires_in: 7200 })
    }
    if (url.endsWith('/authen/v1/user_info')) {
      return json({
        code: 0,
        msg: 'success',
        data: {
          union_id: 'on_feishu_union',
          open_id: 'ou_feishu_open',
          name: '飞书测试用户',
          enterprise_email: 'user@example.com',
          avatar_url: 'https://example.com/feishu-avatar.png'
        }
      })
    }
    throw new Error(`unexpected request: ${url}`)
  }
  const handler = createHandler(fetcher)

  const tokenResponse = await handler(createTokenRequest('feishu'))
  assert.equal(tokenResponse.status, 200)
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }
  assert.ok(tokenPayload.access_token)
  assert.equal(requests.length, 2)

  const userInfoResponse = await handler(
    new Request(`${BRIDGE_URL}/feishu/userinfo`, {
      headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    })
  )
  assert.equal(userInfoResponse.status, 200)
  assert.deepEqual(await userInfoResponse.json(), {
    sub: 'on_feishu_union',
    provider_id: 'on_feishu_union',
    email: 'user@example.com',
    email_verified: true,
    name: '飞书测试用户',
    full_name: '飞书测试用户',
    picture: 'https://example.com/feishu-avatar.png',
    avatar_url: 'https://example.com/feishu-avatar.png',
    provider: 'feishu'
  })
})

test('exchanges legacy Feishu QR codes without changing the Supabase identity subject', async () => {
  const requests: string[] = []
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input)
    requests.push(url)
    if (url.endsWith('/authen/v2/oauth/token')) {
      return json({ code: 20003, error: 'invalid_grant' }, 400)
    }
    if (url.endsWith('/suite/passport/oauth/token')) {
      assert.equal(init?.method, 'POST')
      assert.equal(
        init?.headers && new Headers(init.headers).get('content-type'),
        'application/x-www-form-urlencoded'
      )
      return json({ access_token: 'legacy-feishu-token', token_type: 'Bearer' })
    }
    if (url.endsWith('/suite/passport/oauth/userinfo')) {
      return json({ union_id: 'on_feishu_union', open_id: 'ou_feishu_open', name: '扫码用户' })
    }
    throw new Error(`unexpected request: ${url}`)
  }
  const handler = createHandler(fetcher)
  const tokenResponse = await handler(createTokenRequest('feishu', 'legacy-qr-code'))
  assert.equal(tokenResponse.status, 200)
  assert.equal(requests.length, 3)
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }
  const profileResponse = await handler(
    new Request(`${BRIDGE_URL}/feishu/userinfo`, {
      headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    })
  )
  const profile = (await profileResponse.json()) as { sub: string; provider: string }
  assert.equal(profile.sub, 'on_feishu_union')
  assert.equal(profile.provider, 'feishu')
})

test('normalizes WeChat QR login and signs an email-optional identity', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/sns/oauth2/access_token')) {
      assert.equal(url.searchParams.get('appid'), 'client-id')
      assert.equal(url.searchParams.get('secret'), 'client-secret')
      return json({ access_token: 'wechat-user-token', openid: 'openid-1', expires_in: 7200 })
    }
    if (url.pathname.endsWith('/sns/userinfo')) {
      return json({
        openid: 'openid-1',
        unionid: 'unionid-1',
        nickname: '微信测试用户',
        headimgurl: 'https://example.com/wechat-avatar.png'
      })
    }
    throw new Error(`unexpected request: ${url}`)
  }
  const handler = createHandler(fetcher)
  const tokenResponse = await handler(createTokenRequest('wechat'))
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }

  const userInfoResponse = await handler(
    new Request(`${BRIDGE_URL}/wechat/userinfo`, {
      headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    })
  )
  const profile = (await userInfoResponse.json()) as Record<string, unknown>
  assert.equal(profile.sub, 'unionid-1')
  assert.equal(profile.name, '微信测试用户')
  assert.equal(profile.email, undefined)
  assert.equal(profile.email_verified, false)
})

test('normalizes WeCom code exchange and member details', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/cgi-bin/gettoken')) {
      return json({ errcode: 0, access_token: 'wecom-app-token', expires_in: 7200 })
    }
    if (url.pathname.endsWith('/cgi-bin/auth/getuserinfo')) {
      return json({ errcode: 0, userid: 'zhangsan', user_ticket: 'ticket-1' })
    }
    if (url.pathname.endsWith('/cgi-bin/auth/getuserdetail')) {
      return json({
        errcode: 0,
        userid: 'zhangsan',
        name: '企业微信测试用户',
        email: 'wecom@example.com',
        avatar: 'https://example.com/wecom-avatar.png'
      })
    }
    throw new Error(`unexpected request: ${url}`)
  }
  const handler = createHandler(fetcher)
  const tokenResponse = await handler(createTokenRequest('wecom'))
  assert.equal(tokenResponse.status, 200)
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }

  const userInfoResponse = await handler(
    new Request(`${BRIDGE_URL}/wecom/userinfo`, {
      headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    })
  )
  const profile = (await userInfoResponse.json()) as Record<string, unknown>
  assert.equal(profile.sub, 'zhangsan')
  assert.equal(profile.email, 'wecom@example.com')
  assert.equal(profile.name, '企业微信测试用户')
})

test('rejects a modified bridge access token', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = String(input)
    if (url.includes('/authen/v2/oauth/token')) {
      return json({ code: 0, access_token: 'token' })
    }
    return json({ code: 0, data: { open_id: 'ou_1', name: 'User' } })
  }
  const handler = createHandler(fetcher)
  const tokenResponse = await handler(createTokenRequest('feishu'))
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }
  const tamperedToken = `${tokenPayload.access_token.slice(0, -1)}x`

  const response = await handler(
    new Request(`${BRIDGE_URL}/feishu/userinfo`, {
      headers: { Authorization: `Bearer ${tamperedToken}` }
    })
  )
  assert.equal(response.status, 401)
  assert.equal(((await response.json()) as { error: string }).error, 'invalid_token')
})

test('rejects a bridge token at a different provider user-info endpoint', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = String(input)
    if (url.includes('/authen/v2/oauth/token')) {
      return json({ code: 0, access_token: 'token' })
    }
    return json({ code: 0, data: { open_id: 'ou_1', name: 'User' } })
  }
  const handler = createHandler(fetcher)
  const tokenResponse = await handler(createTokenRequest('feishu'))
  const tokenPayload = (await tokenResponse.json()) as { access_token: string }

  const response = await handler(
    new Request(`${BRIDGE_URL}/wechat/userinfo`, {
      headers: { Authorization: `Bearer ${tokenPayload.access_token}` }
    })
  )
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), {
    error: 'invalid_token',
    error_description: '登录凭证与身份渠道不匹配'
  })
})

const dingTalkHandler = (
  fetcher: typeof fetch = async () => assert.fail('Unexpected provider request'),
  now = FIXED_NOW,
  clientId = 'client-id'
) =>
  createOAuthProviderBridge(
    {
      callbackUrl: CALLBACK_URL,
      issuer: BRIDGE_URL,
      signingSecret: SIGNING_SECRET,
      dingtalkClientId: clientId
    },
    { fetch: fetcher, now: () => now }
  )

const dingTalkCallback = (query: string) => new Request(`${BRIDGE_URL}/dingtalk/callback?${query}`)

test('DingTalk browser login targets the dedicated fixed relay with only openid', async () => {
  const response = await dingTalkHandler()(
    createAuthorizeRequest('dingtalk', { scope: 'openid corpid', prompt: 'none' })
  )
  assert.equal(response.status, 302)
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  const target = new URL(response.headers.get('location') || '')
  assert.equal(target.origin + target.pathname, 'https://login.dingtalk.com/oauth2/auth')
  assert.deepEqual(Object.fromEntries(target.searchParams), {
    client_id: 'client-id',
    redirect_uri: `${BRIDGE_URL}/dingtalk/callback`,
    response_type: 'code',
    prompt: 'consent',
    scope: 'openid',
    state: 'csrf-state'
  })
})

test('DingTalk rejects missing configuration and wrong client or callback before fetching', async () => {
  assert.equal((await createHandler()(createAuthorizeRequest('dingtalk'))).status, 503)
  assert.equal((await createHandler()(createTokenRequest('dingtalk'))).status, 503)
  const other = dingTalkHandler(undefined, FIXED_NOW, 'different-app')
  assert.equal((await other(createAuthorizeRequest('dingtalk'))).status, 401)
  assert.equal((await other(createTokenRequest('dingtalk'))).status, 401)
  const request = createAuthorizeRequest('dingtalk', { redirect_uri: 'https://example.com' })
  assert.equal((await dingTalkHandler()(request)).status, 400)
  const wrongIssuer = createOAuthProviderBridge({
    callbackUrl: CALLBACK_URL,
    issuer: 'https://other.example/functions/v1/oauth-provider-bridge',
    signingSecret: SIGNING_SECRET,
    dingtalkClientId: 'client-id'
  })
  assert.equal((await wrongIssuer(createAuthorizeRequest('dingtalk'))).status, 503)
})

test('DingTalk normalizes callbacks without forwarding untrusted parameters', async () => {
  for (const code of ['authCode=ok', 'code=ok', 'code=ok&authCode=ok']) {
    const response = await dingTalkHandler()(
      dingTalkCallback(
        `state=a%2Bb.c&${code}&redirect_uri=https://other.example&access_token=hidden`
      )
    )
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), `${CALLBACK_URL}?state=a%2Bb.c&code=ok`)
    assert.equal(response.headers.get('cache-control'), 'no-store')
  }
  const cancel = await dingTalkHandler()(
    dingTalkCallback('state=state&error=denied&error_description=hidden')
  )
  assert.equal(cancel.headers.get('location'), `${CALLBACK_URL}?state=state&error=access_denied`)
  const other = await dingTalkHandler()(new Request(`${BRIDGE_URL}/feishu/callback?state=s&code=c`))
  assert.equal(other.status, 404)
  const extra = await dingTalkHandler()(
    new Request(`${BRIDGE_URL}/dingtalk/callback/other?state=s&code=c`)
  )
  assert.equal(extra.status, 404)
  const post = await dingTalkHandler()(
    new Request(`${BRIDGE_URL}/dingtalk/callback?state=s&code=c`, { method: 'POST' })
  )
  assert.equal(post.status, 405)
})

test('DingTalk rejects ambiguous, missing or malformed callback fields', async () => {
  for (const query of [
    'code=x',
    'state=s',
    'state=s&authCode=',
    'state=s&authCode=x&code=y',
    'state=s&state=t&code=x',
    'state=s&code=x&code=x',
    'state=s&error=denied&authCode=x',
    'state=s&error=',
    'state=s&error=a&error=b',
    'state=s&authCode=x%0Ay',
    `state=s&authCode=${'x'.repeat(2049)}`
  ]) {
    const response = await dingTalkHandler()(dingTalkCallback(query))
    assert.equal(response.status, 400)
    assert.equal(response.headers.has('location'), false)
  }
})

test('DingTalk exchanges server-side and binds identity only to the configured app and returned unionId', async () => {
  const calls: string[] = []
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input)
    calls.push(url)
    assert.equal(init?.redirect, 'error')
    if (url === 'https://api.dingtalk.com/v1.0/oauth2/userAccessToken') {
      assert.equal(init.method, 'POST')
      assert.deepEqual(JSON.parse(String(init.body)), {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        code: 'authorization-code',
        grantType: 'authorization_code'
      })
      return json({ accessToken: 'user-token', refreshToken: 'never-return', expireIn: 7200 })
    }
    assert.equal(url, 'https://api.dingtalk.com/v1.0/contact/users/me')
    assert.equal(init.method, 'GET')
    assert.equal(new Headers(init.headers).get('x-acs-dingtalk-access-token'), 'user-token')
    return json({
      unionId: 'union-01',
      openId: 'open-01',
      nick: '钉钉用户甲',
      avatarUrl: 'https://example.com/avatar.png',
      email: 'not-verified@example.com',
      mobile: 'do-not-copy'
    })
  }
  const handler = dingTalkHandler(fetcher)
  const response = await handler(createTokenRequest('dingtalk'))
  assert.equal(response.status, 200)
  assert.equal(calls.length, 2)
  const token = (await response.json()) as { access_token: string; expires_in: number }
  assert.equal(token.expires_in, 600)
  const decoded = Buffer.from(token.access_token.split('.')[1], 'base64url').toString()
  assert.doesNotMatch(decoded, /user-token|never-return|do-not-copy|not-verified|open-01|union-01/)
  const request = () =>
    new Request(`${BRIDGE_URL}/dingtalk/userinfo`, {
      headers: { Authorization: `Bearer ${token.access_token}` }
    })
  const profile = await handler(request())
  const subject =
    'dingtalk:' +
    createHash('sha256')
      .update(JSON.stringify(['client-id', 'union-01']))
      .digest('base64url')
  assert.deepEqual(await profile.json(), {
    sub: subject,
    provider_id: subject,
    provider: 'dingtalk',
    email_verified: false,
    name: '钉钉用户甲',
    full_name: '钉钉用户甲',
    avatar_url: 'https://example.com/avatar.png',
    picture: 'https://example.com/avatar.png'
  })
  const changedApp = dingTalkHandler(undefined, FIXED_NOW, 'different-app')
  assert.equal((await changedApp(request())).status, 401)
  const expired = dingTalkHandler(undefined, FIXED_NOW + 600_000)
  assert.equal((await expired(request())).status, 401)
  assert.equal(calls.length, 2)
})

test('DingTalk rejects untrusted errors, expired tokens, and profiles without unionId', async () => {
  for (const bad of [
    json({ accessToken: 'user-token', expireIn: 0 }),
    json({ code: 'invalidAuthCode', accessToken: 'user-token' }),
    json({ code: 'invalidAuthCode', msg: 'upstream-sensitive' }, 400),
    json({ error: 'failed', error_description: 'upstream-sensitive' })
  ]) {
    let count = 0
    const response = await dingTalkHandler(async () => {
      count += 1
      return bad
    })(createTokenRequest('dingtalk'))
    assert.equal(count, 1)
    assert.equal(response.status, 400)
    assert.doesNotMatch(await response.text(), /user-token|upstream-sensitive/)
  }

  for (const bad of [
    { openId: 'open-01' },
    { unionId: ' ' },
    { code: 'Denied', unionId: 'must-not-sign' }
  ]) {
    const response = await dingTalkHandler(async (input) =>
      String(input).endsWith('/userAccessToken') ? json({ accessToken: 'user-token' }) : json(bad)
    )(createTokenRequest('dingtalk'))
    assert.equal(response.status, 400)
    assert.equal(((await response.json()) as { error: string }).error, 'invalid_grant')
  }
})
