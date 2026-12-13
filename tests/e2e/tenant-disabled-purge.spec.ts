import { expect, test } from '@playwright/test'
import { mockApplicationMenus } from './support/menu-rpc'
import { prepareIsolatedSession } from './support/isolated-session'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(180_000)

const id = (n: number) => 'c199f16b-6456-429b-ac82-' + String(n).padStart(12, '0')
const version = '2026-11-25T14:12:12.123456+00:00'
const button = {
  id: 'tenant-delete',
  parentId: 'tenant',
  type: 'button',
  name: 'System:Tenant:Delete',
  path: '',
  meta: { title: '停用租户', is_enable: true }
}
const menus = [
  {
    id: 'system',
    type: 'folder',
    name: 'System',
    path: '/system',
    component: '/index/index',
    meta: { title: '系统管理', is_enable: true }
  },
  {
    id: 'tenant',
    parentId: 'system',
    type: 'menu',
    name: 'Tenant',
    path: 'tenant',
    component: '/system/tenant',
    meta: { title: '租户管理', is_enable: true }
  },
  {
    id: 'organ',
    parentId: 'system',
    type: 'menu',
    name: 'Organization',
    path: 'organization',
    component: '/system/organization',
    meta: { title: '组织管理', is_enable: true }
  },
  {
    id: 'edit',
    parentId: 'tenant',
    type: 'button',
    name: 'System:Tenant:Edit',
    path: '',
    meta: { title: '编辑租户', is_enable: true }
  },
  button
]

for (const actor of ['super', 'ordinary', 'no-button', 'not-installed', 'denied'] as const) {
  test('停用租户永久删除：' + actor, async ({ page }, testInfo) => {
    await page.route('**/*', (route) =>
      ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname)
        ? route.continue()
        : route.abort()
    )
    await prepareIsolatedSession(page, {
      tenantId: actor === 'ordinary' ? id(1) : id(4),
      platformSuper: actor !== 'ordinary'
    })
    await mockApplicationMenus(page, {
      platform: actor === 'no-button' ? menus.slice(0, -1) : menus
    })
    await page.route('**/rest/v1/rpc/get_accessible_applications', (route) =>
      route.fulfill({ json: [{ code: 'platform', name: '测试平台', baseUrl: '/', sort: 1 }] })
    )
    const records = [1, 2, 3, 4, 5].map((n) => ({
      id: id(n),
      tenant_name: '测试单位' + n,
      tenant_code: 'test_' + n,
      status: n === 3 ? '1' : '2',
      builtin_type: n === 4 ? 'platform' : null,
      update_time: n === 5 ? null : version
    }))
    const removed = new Set<string>(),
      readbacks = new Set<string>()
    const events: string[] = []
    const unexpected: string[] = []
    let mode = 'slow'
    let resume: () => void = () => {}
    const pending = new Promise<void>((resolve) => {
      resume = resolve
    })
    let probes = 0
    await page.route('**/rest/v1/rpc/system_tenant_purge_available', (route) => {
      probes++
      return actor === 'not-installed'
        ? route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'not for UI' } })
        : route.fulfill({ json: actor !== 'denied' })
    })
    let allow = true
    await page.route('**/rest/v1/rpc/get_current_user_button_permissions', (route) =>
      allow ? route.fallback() : route.fulfill({ json: [] })
    )
    await page.route('**/rest/v1/sys_tenant?*', (route) => {
      const req = route.request(),
        q = new URL(req.url()).searchParams
      if (req.method() !== 'GET') {
        unexpected.push(req.method())
        return route.abort()
      }
      const scope = q.get('id')?.slice(3)
      const items = records.filter(
        (row) =>
          (!scope || scope === row.id) &&
          (!q.has('status') || q.get('status') === 'eq.' + row.status) &&
          !removed.has(row.id)
      )
      if (scope && q.get('select') === 'id' && removed.has(scope)) readbacks.add(scope)
      return route.fulfill({
        json: items,
        headers: {
          'content-range': items.length ? '0-' + (items.length - 1) + '/' + items.length : '*/0',
          'access-control-expose-headers': 'content-range'
        }
      })
    })
    await page.route('**/rest/v1/rpc/system_purge_disabled_tenant', async (route) => {
      const body = route.request().postDataJSON()
      expect(body).toEqual({
        p_tenant_id: expect.stringMatching(/00000000000[12]$/),
        p_expected_update_time: version,
        p_execute: expect.any(Boolean)
      })
      const execute = body.p_execute
      events.push(execute ? 'delete' : 'inspect')
      if (mode === 'slow') await pending
      if (mode === 'missing')
        return route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'not for UI' } })
      if (mode === 'malformed') return route.fulfill({ json: { state: 'ready', blockers: [{}] } })
      if (mode === 'blocked' || (execute && mode === 'race')) {
        mode = 'blocked'
        return route.fulfill({
          json: {
            state: 'blocked',
            blockers: [
              { code: 'mdm_organization', count: 1, record_id: id(100), record_no: '测试业务组织' },
              { code: 'sys_user', count: 2 }
            ]
          }
        })
      }
      if (!execute) return route.fulfill({ json: { state: 'ready', blockers: [] } })
      expect(mode).toBe('ready')
      expect(removed.has(body.p_tenant_id)).toBe(false)
      removed.add(body.p_tenant_id)
      return route.fulfill({ json: { state: 'deleted', blockers: [], root_removed: true } })
    })
    await page.goto('#/system/tenant', { waitUntil: 'domcontentloaded' })
    const rows = page.locator('.tenant-page .el-table__row')
    await expect(rows.first()).toBeVisible({ timeout: 90_000 })
    const menu = page.getByRole('menuitem', { name: '永久删除租户', exact: true })
    const open = async (n: number) => {
      // 普通租户仅能看到自己的单行，不展示平台租户身份列。
      const more = (actor === 'ordinary' ? rows : rows.filter({ hasText: '测试单位' + n }))
        .first()
        .getByLabel('更多操作')
        .first()
      await expect(more).toBeVisible()
      if (testInfo.project.use.hasTouch) await more.click()
      else await more.hover()
      await expect(
        page.getByRole('menuitem', { name: n === 3 ? '停用租户' : '启用租户', exact: true })
      ).toBeVisible()
    }
    const request = async (n = 1) => {
      await open(n)
      await menu.click()
    }
    const confirm = page.getByRole('button', { name: '确认永久删除', exact: true })
    const closeGuard = async () => {
      await page.getByRole('button', { name: '关闭', exact: true }).click()
      await expect(page.getByRole('dialog')).not.toBeVisible()
    }
    const take = async (name: string) => {
      const dialog = page.getByRole('dialog').last()
      await expect(dialog).toBeVisible()
      await expect
        .poll(() => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        .toBe(true)
      await dialog.screenshot({ path: testInfo.outputPath(name + '.png') })
    }
    if (actor !== 'ordinary' && actor !== 'no-button')
      await expect.poll(() => probes).toBeGreaterThan(0)
    if (actor !== 'super') {
      await open(1)
      await expect(menu).toHaveCount(0)
      await expect(page.locator('.el-message--error')).toHaveCount(0)
      expect(events).toEqual([])
      return
    }
    await expect(rows.filter({ hasText: '测试单位4' }).first().getByLabel('更多操作')).toHaveCount(
      0
    )
    for (const n of [3, 5]) {
      await open(n)
      await expect(menu).toHaveCount(0)
      await page.mouse.move(0, 0)
      await page.locator('.tenant-page').click({ position: { x: 2, y: 2 } })
    }
    await request()
    await expect(confirm).toBeVisible()
    await expect(confirm).toBeDisabled()
    await expect(page.getByText('正在检查租户关联…')).toBeVisible()
    await take('pending')
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await expect(confirm).not.toBeVisible()
    resume()
    mode = 'missing'
    await request()
    const retry = page.getByRole('button', { name: '重新检查', exact: true })
    await expect(
      page.getByText('租户永久删除服务尚未启用，本次未删除任何记录。', { exact: true })
    ).toBeVisible()
    mode = 'malformed'
    await retry.click()
    await expect(
      page.getByText('删除检查返回结果不完整，请重新检查', { exact: true })
    ).toBeVisible()
    mode = 'blocked'
    await retry.click()
    await expect(page.getByText('测试业务组织', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '查看关联', exact: true })).toHaveCount(1)
    await expect(page.getByText('3 条关联', { exact: true })).toBeVisible()
    await take('blocked')
    await closeGuard()
    expect(events.every((e) => e === 'inspect')).toBe(true)
    mode = 'ready'
    await request()
    await expect(confirm).toBeEnabled()
    allow = false
    await confirm.click()
    await expect(confirm).not.toBeVisible()
    expect(events.every((e) => e === 'inspect')).toBe(true)
    allow = true
    mode = 'race'
    await request()
    await confirm.click()
    await expect(page.getByText('测试业务组织', { exact: true })).toBeVisible()
    expect(events.slice(-2)).toEqual(['delete', 'inspect'])
    expect(removed.size).toBe(0)
    await closeGuard()
    mode = 'ready'
    for (const n of [1, 2]) {
      await request(n)
      await expect(confirm).toBeEnabled()
      await take('confirm-' + n)
      await confirm.click()
      await expect(rows.filter({ hasText: '测试单位' + n })).toHaveCount(0)
    }
    expect(removed).toEqual(new Set([id(1), id(2)]))
    expect(readbacks).toEqual(removed)
    expect(unexpected).toEqual([])
    expect(events.filter((e) => e === 'delete')).toHaveLength(3)
  })
}
