import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import type { AiProviderEndpoint } from '../../supabase/functions/_shared/ai-provider-endpoints'
import type { AiRuntimeConfig } from '../../supabase/functions/_shared/ai-runtime-config-policy'
import { createAiServiceHandler } from '../../supabase/functions/ai-service/handler'
import { completeAiServiceJson } from '../../supabase/functions/ai-service/provider'

const token = 'a'.repeat(64)
const digest = createHash('sha256').update(token).digest('hex')
const input = { entry: '样例公开信息' }
const prompt = '提取地点名称。'

function request(client: string, credential: string, payload: object = { prompt, input }) {
  return new Request('https://example.test/ai-service', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
      'X-Art-AI-Client': client,
      Authorization: `Bearer ${credential}`
    }
  })
}

test('only a registered service caller can request the centrally selected model', async () => {
  let generations = 0
  const result = { model: 'selected-in-art', result: { name: '样例' } }
  const handler = createAiServiceHandler({
    allowsCaller: async (client, hash) => client === 'fishing' && hash === digest,
    complete: async (passedPrompt, passedInput) => {
      generations++
      assert.equal(passedPrompt, prompt)
      assert.deepEqual(passedInput, input)
      return result
    }
  })

  assert.equal((await handler(request('unregistered', token))).status, 401)
  assert.equal((await handler(request('fishing', 'b'.repeat(64)))).status, 401)
  assert.equal((await handler(request('fishing', 'signed-in-user-session'))).status, 401)
  assert.equal(
    (await handler(request('fishing', token, { prompt, input, model: 'override' }))).status,
    400
  )
  assert.equal(
    (await handler(request('fishing', token, { prompt, input: ['字'.repeat(25_000)] }))).status,
    400
  )
  assert.equal(generations, 0)

  const authorized = await handler(request('fishing', token))
  assert.equal(authorized.status, 200)
  assert.equal(authorized.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await authorized.json(), result)
  assert.equal(generations, 1)
})

test('structured completion follows the model, fallback and generation settings selected by Art', async () => {
  const config: AiRuntimeConfig = {
    enabled: true,
    provider: 'openai_compatible',
    model: 'configured-model',
    visionModel: null,
    fallbackModel: 'configured-fallback',
    timeoutMs: 5000,
    maxRetries: 0,
    temperature: 0.1,
    maxTokens: 670,
    rateLimitPerMinute: 8,
    rateLimitPerDay: 100,
    promptVersion: 'v1'
  }
  const endpoints: AiProviderEndpoint[] = [
    {
      id: 'openai_compatible',
      label: 'Fixture',
      baseUrl: 'https://artifact.test/v1',
      apiKey: 'provider-fixture-token',
      model: config.model,
      fallbackModel: config.fallbackModel
    }
  ]
  const models: string[] = []
  const mockFetch: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://artifact.test/v1/chat/completions')
    assert.equal(init?.redirect, 'error')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer provider-fixture-token')
    const body = JSON.parse(String(init?.body))
    assert.equal(body.max_tokens, config.maxTokens)
    assert.equal(body.temperature, config.temperature)
    assert.equal(body.chat_template_kwargs, undefined)
    assert.deepEqual(JSON.parse(body.messages[1].content), input)
    models.push(body.model)
    if (body.model === config.model) return new Response(null, { status: 410 })
    return Response.json({ choices: [{ message: { content: '```json\n{"name":"样例"}\n```' } }] })
  }

  const completion = await completeAiServiceJson(
    endpoints,
    config,
    prompt,
    input,
    new AbortController().signal,
    mockFetch
  )
  assert.deepEqual(models, ['configured-model', 'configured-fallback'])
  assert.deepEqual(completion, { model: 'configured-fallback', result: { name: '样例' } })

  const nvidia = {
    ...endpoints[0]!,
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    fallbackModel: null
  }
  const direct = await completeAiServiceJson(
    [nvidia],
    config,
    prompt,
    input,
    new AbortController().signal,
    async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      assert.equal(body.model, nvidia.model)
      assert.equal(body.max_tokens, config.maxTokens)
      assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false })
      return Response.json({ choices: [{ message: { content: '{"name":"样例"}' } }] })
    }
  )
  assert.deepEqual(direct, { model: nvidia.model, result: { name: '样例' } })
})
