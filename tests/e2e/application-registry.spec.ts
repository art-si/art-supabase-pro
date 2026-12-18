import { test, expect, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { prepareIsolatedSession } from './support/isolated-session'
import { prepareAppearance } from './support/appearance'
import { mockApplicationMenus } from './support/menu-rpc'
import type { ManagedApplication } from '../../src/api/system-manage/application-registry'
import { resolveEndpoint } from '../../src/views/system/application/modules/endpoints'

test.use({ storageState: { cookies: [], origins: [] } })
const audit = '.artifacts/registry-qa'
const liveFixture = process.env.REGISTRY_FIXTURE === '1'
const meta = (title: string) => ({ title, is_enable: true, is_hide: false })
const directory = {
  id: 'qa-dir',
  name: 'QualityRoot',
  path: '/legacy-dir',
  parentId: null,
  type: 'folder',
  component: '/index/index',
  meta: meta('质检目录'),
  sort: 4,
  app_code: 'platform'
}
const leaf = {
  id: 'qa-leaf',
  name: 'QualityPage',
  parentId: directory.id,
  path: 'list',
  component: '/system/menu',
  type: 'menu',
  meta: meta('验收页面'),
  sort: 1,
  app_code: 'platform'
}
const menus = [
  {
    id: 'sys',
    name: 'System',
    path: '/system',
    parentId: null,
    component: '/index/index',
    type: 'folder',
    meta: meta('系统管理'),
    sort: 1,
    app_code: 'platform'
  },
  {
    id: 'app',
    name: 'ApplicationManagement',
    path: 'application',
    parentId: 'sys',
    component: '/system/application',
    type: 'menu',
    meta: meta('应用管理'),
    sort: 1,
    app_code: 'platform'
  },
  {
    id: 'menu',
    name: 'Menu',
    path: 'menu',
    parentId: 'sys',
    component: '/system/menu',
    type: 'menu',
    meta: meta('菜单管理'),
    sort: 2,
    app_code: 'platform'
  }
]
const dictionary = {
  applicationCategory: [
    ['business', '业务'],
    ['management', '管理'],
    ['docs', '文档'],
    ['platform', '平台']
  ],
  applicationClient: [
    ['web', 'Web 端'],
    ['h5', '移动端 H5'],
    ['weixin', '微信小程序']
  ],
  applicationType: [
    ['hosted', '平台内打开'],
    ['external', '外部链接'],
    ['standalone', '独立应用']
  ],
  applicationAccess: [
    ['menu', '按所属菜单授权'],
    ['signedIn', '所有登录用户'],
    ['permission', '按指定菜单授权']
  ],
  applicationEnvironment: [
    ['production', '生产环境'],
    ['development', '开发环境'],
    ['pages', 'GitHub Pages'],
    ['staging', '预发布环境']
  ],
  commonBoolean: [
    ['true', '是'],
    ['false', '否']
  ]
}
const basic: ManagedApplication = {
  name: '平台管理',
  code: 'platform',
  shortName: 'PLATFORM',
  description: '平台',
  category: 'platform',
  appType: 'hosted',
  accessMode: 'menu',
  icon: 'ri:apps-2-line',
  iconUrl: null,
  themeColor: null,
  sort: 0,
  enabled: true,
  isBuiltin: true,
  revision: '1',
  defaultMenuId: null,
  permissionMenuId: null,
  roots: [],
  endpoints: [
    {
      client: 'web',
      environment: 'production',
      enabled: true,
      visible: true,
      newWindow: false,
      url: '/',
      trustedOrigin: null,
      appId: null
    }
  ]
}
async function setup(page: Page, superAdmin = true, capture = false) {
  await prepareIsolatedSession(page, { platformSuper: superAdmin })
  const apps: ManagedApplication[] = liveFixture
    ? JSON.parse(readFileSync(audit + '/apps.json', 'utf8'))
    : [structuredClone(basic)]
  const platform = apps.find((a) => a.code === 'platform')!
  platform.roots.push({
    id: directory.id,
    name: directory.name,
    title: directory.meta.title,
    path: directory.path
  })
  let source = 'platform'
  const graph: Record<string, unknown[]> = { platform: [...menus, directory, leaf] }
  await mockApplicationMenus(page, graph)
  await page.route('**/rest/v1/sys_dictionary?*', (route) =>
    route.fulfill({
      json: Object.entries(dictionary).flatMap(([code, items]) =>
        items.map(([value, label], sort) => ({
          id: code + value,
          code: code + value,
          value,
          label,
          sort,
          status: '1',
          dict_type_table: { code, name: code }
        }))
      )
    })
  )
  await page.route('**/rest/v1/rpc/get_accessible_applications', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_client: 'web',
      p_environment: new URL(page.url()).hostname.endsWith('.github.io') ? 'pages' : 'production'
    })
    return route.fulfill({
      json: apps
        .filter((a) => a.enabled)
        .map((a) => {
          const entry = resolveEndpoint(a, 'web', 'production')
          return {
            ...a,
            visible: !!entry?.visible,
            available: !!entry?.enabled,
            baseUrl: entry?.url ?? '',
            newWindow: entry?.newWindow
          }
        })
    })
  })
  await page.route('**/rest/v1/rpc/list_menu_management_nodes', (route) => {
    const q = route.request().postDataJSON()
    return route.fulfill({
      json: [...menus, { ...directory, app_code: source }, { ...leaf, app_code: source }].filter(
        (m) => !q.p_root_only || !m.parentId
      )
    })
  })
  const requests: unknown[] = []
  let failed = false
  let errors = 0
  await page.route('**/rest/v1/rpc/manage_application', (route) => {
    const { p_action: action, p_input: input } = route.request().postDataJSON()
    if (!superAdmin) {
      errors++
      return route.fulfill({ status: 403, json: { message: '禁止访问' } })
    }
    if (action === 'workspace-options')
      return route.fulfill({
        json: {
          clients: ['platform', 'tms', 'mdm'],
          queries: ['fms'],
          tenants: [{ value: 't1', label: '示例组织' }],
          roles: [{ value: 'r1', label: '业务员' }],
          modes: [
            { value: 'builtin', label: '内置工作台' },
            { value: 'online', label: '在线打开' },
            { value: 'standalone', label: '独立打开' }
          ],
          statuses: [
            { value: 'active', label: '正常' },
            { value: 'maintenance', label: '维护中' },
            { value: 'disabled', label: '停用' }
          ],
          platforms: [
            { value: 'android', label: 'Android' },
            { value: 'ios', label: 'iOS' },
            { value: 'harmony', label: '鸿蒙' },
            { value: 'h5', label: '手机网页' },
            { value: 'weixin', label: '微信小程序' }
          ],
          audiences: [
            { value: 'all', label: '全部授权用户' },
            { value: 'tenant', label: '指定租户' },
            { value: 'role', label: '指定角色' }
          ],
          logins: [
            { value: 'shared', label: '工作台登录' },
            { value: 'separate', label: '独立登录' }
          ],
          fallbacks: [
            { value: 'online', label: '打开在线版' },
            { value: 'store', label: '前往应用市场' }
          ]
        }
      })
    if (action === 'workspace-plan')
      return route.fulfill({
        json: { version: 1, targets: { android: ['platform'], ios: [], harmony: [] } }
      })
    if (action === 'list')
      return failed
        ? route.fulfill({ status: 400, json: { message: '应用目录加载失败' } })
        : route.fulfill({ json: apps })
    const row = apps.find((app) => app.code === input.code)
    if (action === 'references')
      return route.fulfill({
        json: row
          ? [
              ...row.roots.map((item) => ({
                ...item,
                code: item.name,
                name: item.title,
                roles: 1,
                enabled: true
              })),
              ...row.endpoints
                .filter(
                  (item) => item.enabled && (item.client !== 'web' || row.appType !== 'hosted')
                )
                .map((item) => ({
                  id: item.environment + '-' + item.client,
                  name: item.environment,
                  code: item.client,
                  enabled: true,
                  roles: 0,
                  endpoint: true
                }))
            ]
          : []
      })
    requests.push({ action, input })
    if (liveFixture && capture) writeFileSync(audit + '/writes.json', JSON.stringify(requests))
    if (action === 'create')
      apps.push({
        ...structuredClone(basic),
        ...input,
        enabled: false,
        isBuiltin: false,
        endpoints: input.appType === 'hosted' ? structuredClone(basic.endpoints) : []
      })
    if (row) {
      if (action === 'status' || action === 'edit') Object.assign(row, input)
      if (action === 'bind') {
        source = row.code
        row.roots.push(...platform.roots.filter((m) => m.id === input.menuId))
        platform.roots = platform.roots.filter((m) => m.id !== input.menuId)
        graph.platform = menus
        graph[source] = [directory, leaf]
      }
      if (action === 'endpoint' && input.client === 'workspace') {
        row.workspace = { ...row.workspace, [input.target]: input.profile }
      } else if (action === 'endpoint') {
        row.endpoints = row.endpoints.filter(
          (e) => !(e.client === input.client && e.environment === input.environment)
        )
        if (!input.inherit) row.endpoints.push(input)
      }
      if (action === 'delete') apps.splice(apps.indexOf(row), 1)
      row.revision = String(requests.length + 1)
    }
    return route.fulfill({
      json: { code: input.code, revision: '1', deleted: action === 'delete' }
    })
  })
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && msg.text().includes('[VueError]'))
      faults.push(msg.text().slice(0, 120))
  })
  return {
    apps,
    requests,
    faults,
    denied: () => errors,
    fail: (value: boolean) => {
      failed = value
    }
  }
}
async function shot(page: Page, name: string) {
  if (liveFixture)
    await page.screenshot({ path: audit + '/' + name + '.png', animations: 'disabled' })
}
async function waitForApplicationPage(page: Page) {
  await expect(page.getByRole('heading', { name: '应用管理', exact: true })).toBeVisible({
    timeout: 120000
  })
}
async function openPage(page: Page) {
  await page.goto('#/system/application', { waitUntil: 'commit' })
  await waitForApplicationPage(page)
}
test('目录维护、菜单归属与应用切换', async ({ page }) => {
  test.setTimeout(240000)
  await prepareAppearance(page, { theme: 'light', boxBorderMode: true })
  const state = await setup(page, true, true)
  await openPage(page)
  const card = page.getByRole('article', { name: '平台管理', exact: true })
  await expect(card).toBeVisible({ timeout: 30000 })
  await expect(card).toContainText('Web')
  await expect(card).toContainText('小程序')
  await expect(page.getByRole('radio', { name: '卡片', exact: true })).toBeChecked()
  await expect(page.getByPlaceholder('名称、简称或标识')).toBeVisible()
  await shot(page, 'registry-cards')
  await page.locator('.el-segmented').getByText('表格', { exact: true }).click()
  const main = page.locator('.art-table')
  await expect(main.getByText('平台管理', { exact: true }).first()).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.el-table__row').first()).toContainText('平台管理')
  await expect(page.locator('.art-table-query input').first()).toBeVisible()
  await expect(page.locator('.el-table__row').first()).not.toContainText('待核对')
  await shot(page, 'registry')
  await page.getByRole('button', { name: '新增应用' }).first().click()
  const drawer = page.locator('.el-drawer:visible').last()
  await expect(drawer.getByText('应用标识', { exact: true })).toBeVisible()
  await expect(drawer.locator('.el-input__inner').first()).toBeVisible()
  await expect(drawer.locator('.el-input-number')).toBeVisible()
  await expect(drawer.getByRole('button', { name: '从资源库选择图片' })).toBeVisible()
  await expect(drawer.getByRole('button', { name: '创建应用' })).toBeEnabled()
  await shot(page, 'create')
  const fill = async (label: string, value: string) =>
    drawer
      .locator('.el-form-item')
      .filter({ hasText: label })
      .first()
      .locator('input')
      .first()
      .fill(value)
  const choose = async (label: string, choice: string) => {
    await drawer
      .locator('.el-form-item')
      .filter({ hasText: label })
      .first()
      .locator('.el-select')
      .click()
    await page.locator('.el-select-dropdown:visible').getByText(choice, { exact: true }).click()
  }
  const save = async (label: string) => {
    await drawer.getByRole('button', { name: label, exact: true }).click()
    await expect(drawer).toHaveCount(0, { timeout: 12000 })
  }
  await fill('应用标识', 'qa-new')
  await fill('应用名称', '质检中心')
  await fill('简称', 'QC')
  await choose('应用分类', '业务')
  await save('创建应用')
  const row = page
    .locator('.el-table__row, .application-card')
    .filter({ hasText: 'qa-new' })
    .first()
  await expect(row).toContainText('停用')
  const more = async (label: string) => {
    const target = row.getByRole('button', { name: '更多操作' }).first()
    await target.hover()
    const choice = page.locator('.el-dropdown-menu:visible').getByText(label, { exact: true })
    if (
      !(await choice.isVisible().catch(() => false)) &&
      (await target
        .locator('..')
        .evaluate((el) => el.closest('[data-trigger]')?.getAttribute('data-trigger') === 'click'))
    )
      await target.click()
    await choice.click({ timeout: 7000 })
  }
  await row.getByRole('button', { name: '编辑应用' }).click()
  await fill('应用名称', '质量中心')
  await save('保存更改')
  await expect(row).toContainText('质量中心')
  await row.getByRole('button', { name: '配置入口' }).click()
  await expect(drawer.getByText('客户端', { exact: true })).toBeVisible()
  await choose('部署环境', '生产环境')
  await drawer.getByText('移动端 H5', { exact: true }).click()
  await expect(drawer.getByText('移动端 H5 地址', { exact: true })).toBeVisible()
  await shot(page, 'endpoint')
  await drawer
    .locator('.el-form-item')
    .filter({ hasText: '允许打开' })
    .locator('.el-switch')
    .click()
  await fill('移动端 H5 地址', 'https://qa.example.invalid/')
  await save('保存入口')
  await more('关联菜单')
  await choose('转入顶级菜单', '平台管理 / 质检目录 · /legacy-dir')
  await drawer.getByRole('button', { name: '转入菜单', exact: true }).click()
  await page.getByRole('button', { name: '确认转入', exact: true }).click()
  await expect(row).toContainText('质检目录')
  await row.getByRole('button', { name: '编辑应用' }).click()
  await choose('默认入口菜单', '验收页面 · QualityPage')
  await save('保存更改')
  await more('启用应用')
  await page.locator('.el-message-box:visible').getByRole('button', { name: '启用应用' }).click()
  await expect(row).toContainText('启用')
  await page.getByRole('button', { name: '切换业务应用' }).click()
  await page.getByRole('menuitem', { name: /QC 质量中心/ }).click()
  await expect(page).toHaveURL(/legacy-dir\/list/)
  await expect(page.getByRole('button', { name: '切换业务应用' })).toHaveText('QC')
  await expect(page.getByRole('heading', { name: '菜单管理', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '切换业务应用' }).click()
  await page.getByRole('menuitem', { name: /PLATFORM 平台管理/ }).click()
  await expect(page.getByRole('article', { name: '质量中心', exact: true })).toBeVisible()
  await expect(row).toBeVisible()
  await more('停用应用')
  await page.locator('.el-message-box:visible').getByRole('button', { name: '停用应用' }).click()
  await expect(row).toContainText('停用')
  await more('删除应用')
  await expect(page.getByText('暂时无法删除应用', { exact: true })).toBeVisible()
  await shot(page, 'blocked')
  await expect(page.getByText('应用入口', { exact: true }).first()).toBeVisible()
  expect(state.faults).toEqual([])
})

test('默认卡片展示，切换视图保留筛选条件，刷新后恢复卡片', async ({ page }) => {
  test.setTimeout(270000)
  await prepareAppearance(page, { theme: 'light', boxBorderMode: true })
  const state = await setup(page)
  const name = '跨区域联合质量管理应用与控制中心'.repeat(4)
  state.apps.push({
    ...structuredClone(basic),
    name,
    description: '覆盖多个区域的质检、抽样与报告复核。'.repeat(8),
    shortName: '联合质检',
    code: 'qa-long',
    category: 'business',
    isBuiltin: false,
    enabled: false
  })
  await openPage(page)
  const cards = page.locator('.application-card')
  const app = cards.filter({ hasText: name })
  await expect(app).toContainText('业务')
  await expect(app).toContainText('停用')
  await expect(app.getByRole('button', { name: '编辑应用' })).toBeVisible()
  const input = page.getByPlaceholder('名称、简称或标识')
  await input.fill('qa-long')
  await input.press('Enter')
  await expect(cards).toHaveCount(1)
  await expect
    .poll(() => app.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await page.locator('.el-segmented').getByText('表格', { exact: true }).click()
  await expect(page.locator('.el-table__row')).toHaveCount(1)
  await expect(page.locator('.el-table__row')).toContainText('qa-long')
  await expect(input).toHaveValue('qa-long')
  await page
    .locator('.el-switch')
    .filter({ has: page.getByRole('switch', { name: '显示表格右侧工具栏' }) })
    .click()
  await expect(page.locator('.art-table-query__command-bar')).toBeVisible()
  await page.locator('.el-segmented').getByText('卡片', { exact: true }).click()
  await expect(app).toBeVisible()
  await expect(cards).toHaveCount(1)
  await expect(page.locator('.art-table-query__command-bar')).toHaveCount(0)
  await app.getByRole('button', { name: '编辑应用' }).click()
  const editor = page.locator('.el-drawer:visible')
  await expect(editor.getByText('编辑应用', { exact: true }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await page.locator('.el-segmented').getByText('表格', { exact: true }).click()
  await page.reload({ waitUntil: 'commit' })
  await waitForApplicationPage(page)
  await expect(page.getByRole('radio', { name: '卡片', exact: true })).toBeChecked()
  await expect(cards.first()).toBeVisible()
  expect(state.requests).toHaveLength(0)
  expect(state.faults).toEqual([])
})

test('应用超过一页时，两种视图共用当前页和查询结果', async ({ page }) => {
  const state = await setup(page)
  while (state.apps.length < 101) {
    const index = state.apps.length + 1
    state.apps.push({
      ...structuredClone(basic),
      name: '质检分区 ' + index,
      shortName: 'QA' + index,
      code: 'qa-' + index,
      enabled: false,
      isBuiltin: false
    })
  }
  await openPage(page)
  const cards = page.locator('.application-card')
  await expect(cards).toHaveCount(100)
  await page.locator('.art-table-query .el-pagination .btn-next').click()
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('qa-101')
  await page.locator('.el-segmented').getByText('表格', { exact: true }).click()
  await expect(page.locator('.el-table__row')).toHaveCount(1)
  await expect(page.locator('.el-table__row')).toContainText('qa-101')
  await page.locator('.el-segmented').getByText('卡片', { exact: true }).click()
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('qa-101')
  expect(state.faults).toEqual([])
})

test('从应用进入菜单管理，新增顶级页面携带所属应用并保留原网址', async ({ page }) => {
  test.setTimeout(150000)
  const state = await setup(page)
  state.apps.push({
    ...structuredClone(basic),
    name: '巡检中心',
    shortName: 'INS',
    code: 'qa-inspect',
    isBuiltin: false,
    enabled: false
  })
  let submitted: Record<string, unknown> | undefined
  await page.route('**/rest/v1/sys_menu*', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    submitted = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: [] })
  })
  await openPage(page)
  const row = page.locator('.application-card').filter({ hasText: 'qa-inspect' }).first()
  await row.getByRole('button', { name: '更多操作' }).first().hover()
  await page.locator('.el-dropdown-menu:visible').getByText('查看菜单', { exact: true }).click()
  await expect(page).toHaveURL(/system\/menu\?appCode=qa-inspect/)
  await expect(page.getByRole('heading', { name: '菜单管理', exact: true })).toBeVisible()
  await expect(page.locator('.art-table-query')).toContainText('INS 巡检中心')
  await expect(page.locator('.el-table__row')).toHaveCount(0)
  await page.getByRole('button', { name: '添加菜单' }).first().click()
  const dialog = page.locator('.el-dialog:visible').filter({ hasText: '新增菜单' })
  await expect(dialog).toContainText('INS 巡检中心')
  await expect(dialog.locator('.art-overlay-loading.is-loading')).toHaveCount(0)
  await dialog.getByPlaceholder('如：用户管理').fill('巡检记录')
  await dialog.getByPlaceholder('如：User', { exact: true }).fill('QaInspectLog')
  await dialog.getByPlaceholder('如：/dashboard 或 console').fill('/original/inspection')
  await dialog.getByPlaceholder('如：/system/user 或留空').fill('/system/user')
  await shot(page, 'menu-app-owner')
  await dialog.getByRole('button', { name: '创建菜单', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(submitted).toMatchObject({
    app_code: 'qa-inspect',
    path: '/original/inspection',
    component: '/system/user',
    parent_id: null
  })
  expect(state.faults).toEqual([])
})

test('多端入口、可信来源、环境覆盖和恢复继承', async ({ page }) => {
  test.setTimeout(150000)
  const state = await setup(page)
  await openPage(page)
  const row = page.locator('.application-card').first()
  const drawer = page.locator('.el-drawer:visible').last()
  const field = (label: string) =>
    drawer.locator('.el-form-item').filter({ hasText: label }).first()
  const input = (label: string) => field(label).locator('input').first()
  const toggle = async (label: string) => field(label).locator('.el-switch').click()
  const open = async (client: string) => {
    await row.getByRole('button', { name: '配置入口' }).click()
    await drawer.getByText(client, { exact: true }).click()
  }
  const environment = async (label: string) => {
    await field('部署环境').locator('.el-select').click()
    await page.locator('.el-select-dropdown:visible').getByText(label, { exact: true }).click()
  }
  const save = async () => drawer.getByRole('button', { name: '保存入口' }).click()
  const confirm = async () => {
    await page.locator('.el-message-box:visible').getByRole('button', { name: '确认保存' }).click()
    await expect(drawer).toHaveCount(0)
  }
  await open('微信小程序')
  await environment('生产环境')
  await toggle('允许打开')
  await input('小程序 AppID').fill('bad')
  await save()
  await expect(drawer.getByText('请填写有效的小程序 AppID')).toBeVisible()
  await input('小程序 AppID').fill('wx1234567890abcdef')
  await input('小程序页面路径').fill('pages/home/index')
  await save()
  await expect(drawer).toHaveCount(0)
  await open('移动端 H5')
  await environment('预发布环境')
  await expect(input('移动端 H5 地址')).toBeDisabled()
  await toggle('沿用生产配置')
  await toggle('允许打开')
  await input('移动端 H5 地址').fill('https://quality.example.invalid/home')
  await toggle('单点登录')
  await input('可信来源').fill('https://other.example.invalid')
  await save()
  await expect(page.getByText(/可信来源必须与移动端地址/)).toBeVisible()
  await input('可信来源').fill('https://quality.example.invalid')
  await save()
  await confirm()
  await open('移动端 H5')
  await environment('预发布环境')
  await expect(input('可信来源')).toHaveValue('https://quality.example.invalid')
  await toggle('沿用生产配置')
  await save()
  await confirm()
  expect(state.requests).toMatchObject([
    { action: 'endpoint', input: { client: 'weixin', appId: 'wx1234567890abcdef' } },
    {
      action: 'endpoint',
      input: {
        client: 'h5',
        environment: 'staging',
        trustedOrigin: 'https://quality.example.invalid'
      }
    },
    { action: 'endpoint', input: { client: 'h5', environment: 'staging', inherit: true } }
  ])
  expect(state.faults).toEqual([])
})

test('工作台打包方式、独立入口与清单导出', async ({ page }, testInfo) => {
  test.setTimeout(180000)
  const state = await setup(page)
  state.apps[0].workspace = {
    platform: {
      mode: 'online',
      status: 'active',
      audience: 'all',
      ids: [],
      platforms: ['android', 'h5', 'ios', 'harmony', 'weixin'],
      login: 'shared',
      link: '',
      fallback: 'online',
      storeUrl: ''
    }
  }
  await openPage(page)
  const drawer = page.locator('.el-drawer:visible').last()
  const open = async () => {
    await page
      .locator('.application-card')
      .first()
      .getByRole('button', { name: '配置入口' })
      .click()
    await drawer.getByText('工作台', { exact: true }).click()
    await expect(drawer.getByText('内置工作台', { exact: true })).toBeVisible()
  }
  const save = async () => {
    await drawer.getByRole('button', { name: '保存入口' }).click()
    await expect(drawer).toHaveCount(0)
  }
  await open()
  await drawer.getByText('内置工作台', { exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('builtin.png') })
  await save()
  expect(state.apps[0].workspace?.platform.mode).toBe('builtin')
  const download = page.waitForEvent('download', { timeout: 10000 })
  await page.getByText('导出打包清单', { exact: true }).first().click()
  expect((await download).suggestedFilename()).toBe('workspace-plan.json')
  await open()
  await drawer.getByText('独立打开', { exact: true }).click()
  await drawer.getByText('前往应用市场', { exact: true }).click()
  await drawer.getByPlaceholder(/artmdm/).fill('artsapp://open')
  await drawer.getByPlaceholder('https://…').fill('https://example.org/app')
  await page.screenshot({ path: testInfo.outputPath('independent.png') })
  await save()
  expect(state.apps[0].workspace?.platform).toMatchObject({
    mode: 'standalone',
    login: 'separate',
    fallback: 'store'
  })
  expect(state.apps[0].endpoints).toEqual(basic.endpoints)
  expect(state.faults).toEqual([])
})

test('加载失败与查询无结果分开显示，重试可以恢复应用列表', async ({ page }) => {
  const state = await setup(page)
  state.fail(true)
  await openPage(page)
  const retry = page.getByRole('button', { name: '重新加载', exact: true })
  await expect(retry).toBeVisible()
  await expect(page.getByText('没有匹配的应用', { exact: true })).toHaveCount(0)
  state.fail(false)
  await retry.click()
  await expect(page.locator('.application-card').first()).toContainText('平台管理')
  await expect(retry).toHaveCount(0)
  expect(state.requests).toHaveLength(0)
  expect(state.faults).toEqual([])
})

test('普通账号无法加载管理数据', async ({ page }) => {
  const state = await setup(page, false)
  await openPage(page)
  await expect(page.getByText('没有应用管理权限', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '新增应用' })).toHaveCount(0)
  await expect(page.getByRole('radiogroup', { name: '应用展示方式' })).toHaveCount(0)
  expect(state.denied()).toBe(0)
  expect(state.requests).toHaveLength(0)
})

test('暗色窄屏下查看详情、搜索、空结果和恢复', async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 390, height: 844 })
  await prepareAppearance(page, { theme: 'dark', boxBorderMode: false })
  const state = await setup(page)
  await openPage(page)
  const row = page.locator('.application-card').first()
  await expect(row).toContainText('平台管理')
  await expect(row).not.toContainText('待核对')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
  await shot(page, 'narrow-dark')
  await row.getByText('平台管理', { exact: true }).first().click()
  const drawer = page.locator('.el-drawer:visible')
  await expect(drawer.getByText('应用详情', { exact: true })).toBeVisible()
  await expect(drawer.getByText('应用简称', { exact: true })).toBeVisible()
  await expect(drawer.getByText('PLATFORM', { exact: true })).toBeVisible()
  await expect(drawer.getByText('平台管理', { exact: true })).toBeVisible()
  await shot(page, 'detail-dark')
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 860 })
  const input = page.getByPlaceholder('名称、简称或标识')
  await input.fill('unmatched-application')
  await input.press('Enter')
  await expect(page.getByText('没有匹配的应用', { exact: true })).toBeVisible()
  await input.fill('platform')
  await input.press('Enter')
  await expect(row).toContainText('平台管理')
  expect(state.faults).toEqual([])
})

test('外部链接配置、实际跳转、撤下、删除以及错误地址校验', async ({ page }) => {
  test.setTimeout(180000)
  const state = await setup(page)
  await openPage(page)
  await page.getByRole('button', { name: '新增应用' }).first().click()
  const drawer = page.locator('.el-drawer:visible').last()
  const field = (label: string) =>
    drawer.locator('.el-form-item').filter({ hasText: label }).first()
  const fill = async (label: string, value: string) =>
    field(label).locator('input').first().fill(value)
  const choose = async (label: string, value: string) => {
    await field(label).locator('.el-select').click()
    await page.locator('.el-select-dropdown:visible').getByText(value, { exact: true }).click()
  }
  const save = async (label: string) => {
    await drawer.getByRole('button', { name: label, exact: true }).click()
    await expect(drawer).toHaveCount(0)
  }
  await fill('应用标识', 'qa-portal')
  await fill('应用名称', '协作中心')
  await fill('简称', 'WORK')
  await choose('应用分类', '业务')
  await choose('打开方式', '外部链接')
  await expect(field('准入方式')).toContainText('所有登录用户')
  await save('创建应用')
  const row = page.locator('.application-card').filter({ hasText: 'qa-portal' }).first()
  const change = async (label: string) => {
    await row.getByRole('button', { name: '更多操作' }).first().hover()
    await page.locator('.el-dropdown-menu:visible').getByText(label, { exact: true }).click()
    await page.locator('.el-message-box:visible').getByRole('button', { name: label }).click()
  }
  const togglePortal = async () => {
    await row.getByRole('button', { name: '配置入口' }).click()
    await choose('部署环境', '生产环境')
    const fieldSwitch = field('允许打开').getByRole('switch')
    await expect(fieldSwitch).toBeEnabled()
    await field('允许打开').locator('.el-switch').click()
  }
  await togglePortal()
  await fill('Web 访问地址', 'javascript:void(0)')
  await drawer.getByRole('button', { name: '保存入口' }).click()
  await expect(page.getByText(/请检查应用访问地址/)).toBeVisible()
  const url = 'https://portal.example.invalid/qa/'
  await fill('Web 访问地址', url)
  await field('在新窗口打开').locator('.el-switch').click()
  await save('保存入口')
  await change('启用应用')
  await expect(row).toContainText('启用')
  await page
    .context()
    .route(url, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>QA portal</h1>' }))
  await page.getByRole('button', { name: '切换业务应用' }).click()
  const next = page.context().waitForEvent('page')
  await page.getByRole('menuitem', { name: /WORK 协作中心/ }).click()
  const popup = await next
  await expect(popup).toHaveURL(url)
  expect(await popup.evaluate(() => window.opener === null)).toBe(true)
  await popup.close()
  await change('停用应用')
  await expect(row).toContainText('停用')
  await togglePortal()
  await save('保存入口')
  expect(state.requests.at(-1)).toMatchObject({
    action: 'endpoint',
    input: { environment: 'production', enabled: false }
  })
  await change('删除应用')
  await expect(row).toHaveCount(0)
  expect(state.faults).toEqual([])
})
