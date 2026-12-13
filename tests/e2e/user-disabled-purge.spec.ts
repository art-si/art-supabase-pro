import { expect, test } from '@playwright/test'
import { mockApplicationMenus } from './support/menu-rpc'
import { prepareIsolatedSession } from './support/isolated-session'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(180_000)

test('用户管理仅对未使用的停用普通账号开放单个永久删除，复查引用并验证回读', async ({
  page
}, testInfo) => {
  await page.route('**/*', (route) => {
    const hostname = new URL(route.request().url()).hostname
    return ['localhost', '127.0.0.1'].includes(hostname) ? route.continue() : route.abort()
  })
  const tenant = await prepareIsolatedSession(page)
  await mockApplicationMenus(page, {
    platform: [
      {
        id: 'system',
        type: 'folder',
        name: 'System',
        path: '/system',
        component: '/index/index',
        meta: { title: '系统管理', is_enable: true }
      },
      {
        id: 'users',
        parentId: 'system',
        type: 'menu',
        name: 'User',
        path: 'user',
        component: '/system/user',
        meta: { title: '用户管理', is_enable: true }
      },
      {
        id: 'delete',
        parentId: 'users',
        type: 'button',
        name: 'System:User:Delete',
        path: '',
        meta: { title: '注销用户', is_enable: true }
      }
    ]
  })
  await page.route('**/rest/v1/rpc/get_accessible_applications', (route) =>
    route.fulfill({ json: [{ code: 'platform', name: '测试平台', baseUrl: '/', sort: 1 }] })
  )
  const uid = (i: number) => 'ee546539-b6bf-46b7-bb9a-' + String(i).padStart(12, '0')
  const users = [1, 2, 3, 4].map((n) => ({
    id: uid(n),
    user_name: '验收账号' + n,
    status: n === 3 ? '1' : '2',
    user_type: '1',
    system_protected: n === 4,
    tenant_id: tenant.id,
    tenant,
    auth_user_id: uid(n + 10),
    user_roles: [],
    deleted_at: null
  }))
  const removed = new Set<string>()
  const verified = new Set<string>()
  const events: string[] = []
  let inUse = true
  let preflightMissing = true
  await page.route('**/rest/v1/sys_user?*', (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('auth_user_id') === 'eq.permission-test-auth') return route.fallback()
    expect(route.request().method()).toBe('GET')
    const id = query.get('id')?.slice(3)
    const records = users.filter((user) => (!id || user.id === id) && !removed.has(user.id))
    if (id && query.get('select') === 'id' && removed.has(id)) {
      expect(query.has('deleted_at')).toBe(false)
      verified.add(id)
    }
    return route.fulfill({
      json: records,
      headers: {
        'content-range': records.length
          ? '0-' + (records.length - 1) + '/' + records.length
          : '*/0',
        'access-control-expose-headers': 'content-range'
      }
    })
  })
  await page.route('**/functions/v1/sync-user', (route) => {
    const body = route.request().postDataJSON()
    const user = users.find((item) => item.id === body.id)
    expect(user?.system_protected).toBe(false)
    expect(user?.status).toBe('2')
    expect(body).toEqual({ action: body.action, id: user?.id, auth_user_id: user?.auth_user_id })
    events.push(body.action)
    if (preflightMissing) return route.fulfill({status:400,json:{ok:false,error:'invalid action'}})
    if (inUse)
      return route.fulfill({
        status: 409,
        json: { ok: false, reason: 'roles', error: '该账号还有角色授权，请在用户管理的「分配角色」中移除该账号的角色后重试。' }
      })
    if (body.action === 'inspect_disabled')
      return route.fulfill({ json: { ok: true, inspected_app_user_id: body.id } })
    expect(body.action).toBe('purge_disabled')
    expect(removed.has(body.id)).toBe(false)
    removed.add(body.id)
    return route.fulfill({ json: { ok: true, purged_app_user_id: body.id } })
  })
  await page.goto('#/system/user', { waitUntil: 'domcontentloaded' })
  const rows = page.locator('.user-page .el-table__row')
  await expect(rows.first()).toBeVisible({ timeout: 90_000 })
  const menu = page.getByRole('menuitem', { name: '永久删除账号', exact: true })
  const open = async (name: string) => {
    const more = rows.filter({ hasText: name }).first().getByLabel('更多操作').first()
    if (testInfo.project.use.hasTouch) await more.click()
    else await more.hover()
    await expect(page.getByRole('menuitem', { name: '初始化密码', exact: true })).toBeVisible()
  }
  for (const name of ['验收账号3', '验收账号4']) {
    await open(name)
    await expect(menu).toHaveCount(0)
    await page.mouse.move(0, 0)
    await page.locator('.user-page').click({ position: { x: 2, y: 2 } })
  }
  await open('验收账号1')
  const deactivateIcon = page.getByRole('menuitem', { name: '注销用户', exact: true }).locator('svg path').first()
  const purgeIcon = menu.locator('svg path').first()
  await expect(deactivateIcon).toBeVisible()
  await expect(purgeIcon).toBeVisible()
  expect(await deactivateIcon.getAttribute('d')).not.toBe(await purgeIcon.getAttribute('d'))
  await menu.click()
  await expect(page.getByText('正式服务尚未启用永久删除，本次没有删除任何记录。', {exact:true})).toBeVisible()
  expect(events).toEqual(['inspect_disabled'])
  preflightMissing = false
  await page.getByRole('button',{name:'重新检查',exact:true}).click()
  await expect(page.getByText('该账号还有角色授权，请在用户管理的「分配角色」中移除该账号的角色后重试。', { exact: true })).toBeVisible()
  expect(events).toEqual(['inspect_disabled','inspect_disabled'])
  await page.keyboard.press('Escape')
  inUse = false
  for (const name of ['验收账号1', '验收账号2']) {
    await open(name)
    await menu.click()
    const submit = page.getByRole('button', { name: '确认永久删除', exact: true })
    await expect(submit).toBeVisible()
    await expect(page.getByPlaceholder('请输入「永久删除」')).toHaveCount(0)
    expect(events.at(-1)).toBe('inspect_disabled')
    await page.screenshot({ path: testInfo.outputPath(name + '-confirm.png') })
    await submit.click()
    await expect(rows.filter({ hasText: name })).toHaveCount(0)
  }
  expect(events).toEqual([
    'inspect_disabled',
    'inspect_disabled',
    'inspect_disabled',
    'purge_disabled',
    'inspect_disabled',
    'purge_disabled'
  ])
  expect(verified).toEqual(new Set([uid(1), uid(2)]))
})
