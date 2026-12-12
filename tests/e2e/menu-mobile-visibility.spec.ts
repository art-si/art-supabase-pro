import { expect, test } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'
import { mockApplicationMenus } from './support/menu-rpc'

test.use({ storageState: { cookies: [], origins: [] } })

test('Web 保存移动端显示配置且不改变 Web 菜单与授权', async ({ page }, info) => {
  test.setTimeout(120_000)
  page.setDefaultTimeout(20_000)
  await prepareIsolatedSession(page)
  const menus = [
    {
      id: 'fixture-system',
      parentId: null,
      name: 'System',
      path: '/system',
      component: '/index/index',
      type: 'folder',
      sort: 1,
      meta: { title: '系统管理', is_enable: true }
    },
    {
      id: 'fixture-menu',
      parentId: 'fixture-system',
      name: 'SystemMenu',
      path: '/system/menu',
      component: '/system/menu',
      type: 'menu',
      sort: 1,
      meta: { title: '菜单管理', is_enable: true, icon: 'ri:menu-line' }
    },
    ...['View', 'Edit'].map((action, index) => ({
      id: 'fixture-permission-' + action,
      parentId: 'fixture-menu',
      name: 'System:Menu:' + action,
      path: '',
      component: '',
      type: 'button',
      sort: index + 1,
      meta: { title: action, is_enable: true }
    }))
  ]
  await mockApplicationMenus(page, { platform: menus })
  await page.route('**/rest/v1/rpc/get_accessible_applications', (route) =>
    route.fulfill({ json: [{ code: 'platform', name: '平台管理', baseUrl: '/' }] })
  )
  await page.route('**/rest/v1/rpc/get_table_column_runtime', (route) =>
    route.fulfill({ json: { enabled: false, profiles: [] } })
  )
  await page.route('**/rest/v1/rpc/manage_application', (route) => route.fulfill({ json: [] }))
  await page.route('**/rest/v1/rpc/list_menu_management_nodes', async (route) => {
    const payload = route.request().postDataJSON()
    const rows = payload.p_record_id
      ? menus.filter((row) => row.id === payload.p_record_id)
      : payload.p_root_only
        ? menus.filter((row) => row.parentId === null)
        : payload.p_parent_id
          ? menus.filter((row) => row.parentId === payload.p_parent_id)
          : menus
    await route.fulfill({
      json: rows.map((row) => ({
        ...row,
        app_code: 'platform',
        hasChildren: menus.some((child) => child.parentId === row.id)
      }))
    })
  })
  const saves: Array<{ id: string; visible: boolean }> = []
  await page.route('**/rest/v1/sys_menu?*', async (route) => {
    const request = route.request()
    expect(request.method()).toBe('PATCH')
    const id = new URL(request.url()).searchParams.get('id')?.slice(3)
    const row = menus.find((item) => item.id === id)
    expect(row?.type).not.toBe('button')
    expect(row).toBeTruthy()
    const body = request.postDataJSON()
    if (body.meta) {
      expect(body.meta.is_enable).toBe(true)
      expect(body.meta.is_hide).toBe(false)
      expect(typeof body.meta.mobile_visible).toBe('boolean')
      if (!row) throw new Error('Unexpected menu: ' + id)
      expect(body.path).toBe(row.path)
      expect(body.component).toBe(row.component)
      if (row.type === 'menu') expect(body.meta.icon).toBe('ri:menu-line')
      row.meta = { ...row.meta, ...body.meta }
      saves.push({ id: row.id, visible: body.meta.mobile_visible })
    }
    await route.fulfill({ status: 204, headers: { 'content-range': '0-0/1' } })
  })
  await page.goto('#/system/menu', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '菜单管理', exact: true })).toBeVisible({
    timeout: 60000
  })
  const rows = page.locator('.el-table__body-wrapper tbody tr')
  const dialog = page.locator('.el-dialog:visible')
  const toggle = () => dialog.getByRole('switch', { name: /^移动端显示/ })
  const toggleFace = () => toggle().locator('..').locator('.el-switch__core')
  const startEdit = async (title: string, goToBehavior: boolean) => {
    await rows
      .filter({ has: page.getByText(title, { exact: true }) })
      .getByRole('button', { name: '更多操作', exact: true })
      .click()
    await page
      .locator('.el-dropdown-menu:visible .el-dropdown-menu__item')
      .filter({ hasText: /^编辑/ })
      .click()
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.art-overlay-loading.is-loading')).toHaveCount(0)
    if (goToBehavior) await dialog.getByRole('tab', { name: '页面行为', exact: true }).click()
    await expect(toggleFace()).toBeVisible()
  }
  const save = async () => {
    await dialog.getByRole('button', { name: '保存修改', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  await startEdit('系统管理', false)
  await expect(toggle()).toHaveAttribute('aria-checked', 'true')
  await toggleFace().click()
  await dialog.screenshot({ path: info.outputPath('mobile-visibility-folder.png') })
  await save()
  expect(saves).toEqual([{ id: 'fixture-system', visible: false }])
  await startEdit('系统管理', false)
  await expect(toggle()).toHaveAttribute('aria-checked', 'false')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await rows
    .filter({ has: page.getByText('系统管理', { exact: true }) })
    .getByRole('button', { name: '展开当前行', exact: true })
    .click()
  await startEdit('菜单管理', true)
  await expect(toggle()).toHaveAttribute('aria-checked', 'true')
  await toggleFace().click()
  await dialog.screenshot({ path: info.outputPath('mobile-visibility-menu.png') })
  await save()
  expect(saves.at(-1)).toEqual({ id: 'fixture-menu', visible: false })
  await expect(page.getByRole('heading', { name: '菜单管理', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/#\/system\/menu/)
})
