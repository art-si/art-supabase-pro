import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'
import { mockApplicationMenus } from './support/menu-rpc'

const catalogEndpoint = '/rest/v1/rpc/get_effective_ai_feature_configs'

async function verifyReadOnlyCatalog(page: Page, testInfo: TestInfo) {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  const tableResponse = page.waitForResponse(
    (response) => {
      const url = new URL(response.url())
      // The separate overview request uses 100 rows.
      return (
        response.request().method() === 'POST' &&
        url.pathname.endsWith(catalogEndpoint) &&
        url.searchParams.get('limit') !== '100'
      )
    },
    { timeout: 120_000 }
  )

  const [catalog] = await Promise.all([
    tableResponse,
    page.goto('#/system/ai-configuration', { waitUntil: 'domcontentloaded' })
  ])
  expect(catalog.ok(), '当前账号应能读取有效的 AI 配置目录').toBe(true)
  const returnedRows: unknown = await catalog.json()
  if (
    !Array.isArray(returnedRows) ||
    !returnedRows.every(
      (row: unknown): row is { inherited: boolean } =>
        row !== null &&
        typeof row === 'object' &&
        'inherited' in row &&
        typeof row.inherited === 'boolean'
    )
  )
    throw new Error('AI 配置目录缺少配置来源')
  expect(returnedRows.length).toBeGreaterThan(0)

  const workspace = page.locator('.ai-configuration')
  await expect(page.getByRole('heading', { name: 'AI 配置中心' })).toBeVisible({
    timeout: 120_000
  })
  await expect(workspace.getByText('只读模式', { exact: true })).toBeVisible()
  const tableRows = workspace.locator('.el-table__body-wrapper tbody tr')
  await expect(tableRows.first()).toBeVisible({ timeout: 60_000 })
  const defaults = returnedRows.filter((row) => row.inherited).length
  const overrides = returnedRows.length - defaults
  await expect(tableRows).toHaveCount(returnedRows.length)
  await expect(tableRows.getByText('平台默认', { exact: true })).toHaveCount(defaults)
  await expect(tableRows.getByText('租户配置', { exact: true })).toHaveCount(overrides)
  await expect(workspace.getByRole('button', { name: /新增|编辑|保存|发布/ })).toHaveCount(0)

  const overflow = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth
  }))
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
  expect(pageErrors).toEqual([])

  await page.screenshot({
    path: testInfo.outputPath('ai-configuration-inheritance.png'),
    mask: [page.locator('.art-header-bar img[alt="用户头像"]')],
    fullPage: true
  })

  await tableRows.last().scrollIntoViewIfNeeded()
  await expect(tableRows.last()).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('ai-configuration-inheritance-table-bottom.png'),
    mask: [page.locator('.art-header-bar img[alt="用户头像"]')],
    fullPage: true
  })
  return { defaults, overrides }
}

test('普通用户只能查看服务器返回的有效 AI 能力目录', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  await verifyReadOnlyCatalog(page, testInfo)
})

test.describe('同时存在平台默认值和租户配置', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('普通用户可以辨认两种来源，已有编辑按钮授权也不能修改配置', async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    const tenant = await prepareIsolatedSession(page, { platformSuper: false })
    const menu = {
      id: 'ai-config-read-only',
      parentId: null,
      name: 'AiConfiguration',
      path: '/system/ai-configuration',
      component: '/system/ai-configuration',
      type: 'menu',
      meta: { title: 'AI 配置中心', isEnable: true }
    }
    await mockApplicationMenus(page, {
      platform: [
        menu,
        {
          id: 'ai-config-edit-permission',
          parentId: menu.id,
          name: 'System:AiConfiguration:Edit',
          path: '',
          type: 'button',
          meta: { title: '编辑配置' }
        }
      ]
    })
    await page.route('**/rest/v1/rpc/get_accessible_applications', (route) =>
      route.fulfill({ json: [{ code: 'platform', name: '测试平台', baseUrl: '/' }] })
    )
    const rows = ['project_planner', 'table_query'].map((feature, index) => ({
      id: feature,
      tenant_id: tenant.id,
      source_tenant_id: index === 0 ? 'platform-default-tenant' : tenant.id,
      inherited: index === 0,
      feature,
      enabled: true,
      provider: 'openai',
      model: `test-model-${index + 1}`,
      timeout_ms: 30_000,
      max_retries: 1,
      temperature: 0.2,
      max_tokens: 1_024,
      rate_limit_per_minute: 10,
      rate_limit_per_day: 200
    }))
    await page.route(`**${catalogEndpoint}?*`, (route) =>
      route.fulfill({
        json: rows,
        headers: { 'content-range': '0-1/2', 'access-control-expose-headers': 'content-range' }
      })
    )
    expect(await verifyReadOnlyCatalog(page, testInfo)).toEqual({ defaults: 1, overrides: 1 })
  })
})
