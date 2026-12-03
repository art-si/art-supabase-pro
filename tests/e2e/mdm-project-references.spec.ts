import { expect, test } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'
import { mockApplicationMenus } from './support/menu-rpc'
import { createRequestGate } from './support/request-gate'

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

for (const failCurrentLookup of [false, true]) {
  const title = failCurrentLookup
    ? '项目引用读取失败后仍能显示项目并提示重试'
    : '项目列表只读取列引用并丢弃旧租户的迟到响应'
  test(title, async ({ page }, testInfo) => {
    const platform = await prepareIsolatedSession(page)
    const tenantId = '22222222-2222-4222-8222-222222222222'
    const path = '/mdm/sales-master/project'
    const menu = {
      id: 'project-menu',
      parentId: null,
      name: 'MdmSalesProject',
      path,
      component: path,
      type: 'menu',
      sort: 1,
      meta: { title: '项目档案', is_enable: true, is_hide: false, roles: [] }
    }
    await mockApplicationMenus(page, {
      mdm: [
        menu,
        {
          ...menu,
          id: 'project-view',
          parentId: menu.id,
          name: `${menu.name}:View`,
          path: '',
          component: '',
          type: 'button'
        }
      ]
    })
    await page.route('**/rest/v1/rpc/get_accessible_applications', (route) =>
      route.fulfill({ json: [{ code: 'mdm', name: '主数据', baseUrl: '/mdm/' }] })
    )
    await page.route('**/rest/v1/sys_tenant?*', (route) =>
      route.fulfill({
        json: [
          platform,
          { id: tenantId, tenant_code: 'project-tenant', tenant_name: '项目测试租户' }
        ]
      })
    )

    const pendingEmployees = createRequestGate()
    const referenceTables = new Set([
      'mdm_customer',
      'mdm_employee',
      'mdm_production_department',
      'mdm_work_center',
      'mdm_production_personnel',
      'mdm_unit_of_measure'
    ])
    const referenceReads = new Set<string>()
    const projectScopes: (string | null)[] = []
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (!url.pathname.startsWith('/rest/v1/')) return
      const table = url.pathname.split('/').at(-1) ?? ''
      if (
        referenceTables.has(table) ||
        (table === 'sys_menu' && url.searchParams.get('select') === 'id,name,meta')
      ) {
        referenceReads.add(`${table}:${request.headers()['x-art-tenant-scope'] ?? 'all'}`)
      }
    })
    await page.route('**/rest/v1/mdm_customer?*', (route) =>
      route.fulfill({
        json: [{ id: 'customer', tenant_id: tenantId, code: 'C-01', name: '项目客户' }]
      })
    )
    await page.route('**/rest/v1/mdm_employee?*', async (route) => {
      const scoped = route.request().headers()['x-art-tenant-scope'] === tenantId
      if (!scoped) await pendingEmployees.wait()
      if (scoped && failCurrentLookup) {
        return route.fulfill({ status: 503, json: { code: 'XX000', message: '人员服务暂不可用' } })
      }
      await route.fulfill({
        json: [
          {
            id: 'owner',
            tenant_id: tenantId,
            code: 'E-01',
            name: scoped ? '项目负责人甲' : '旧范围负责人'
          },
          {
            id: 'seller',
            tenant_id: tenantId,
            code: 'E-02',
            name: scoped ? '项目销售员乙' : '旧范围销售员'
          }
        ]
      })
    })
    await page.route('**/rest/v1/mdm_project?*', (route) => {
      const scope = route.request().headers()['x-art-tenant-scope'] ?? null
      projectScopes.push(scope)
      return route.fulfill({
        headers: { 'content-range': '0-0/1', 'access-control-expose-headers': 'content-range' },
        json: [
          {
            id: 'project',
            tenant_id: tenantId,
            project_code: 'PJ-01',
            project_name: '引用验证项目',
            customer_id: 'customer',
            owner_id: 'owner',
            salesperson_id: 'seller',
            enabled: true
          }
        ]
      })
    })

    const project = page.getByRole('row').filter({ hasText: '引用验证项目' })
    try {
      await page.goto(`#${path}`, { waitUntil: 'domcontentloaded' })
      await pendingEmployees.received
      await page.getByRole('button', { name: '当前租户范围：全部租户', exact: true }).click()
      await page.getByRole('menuitem').filter({ hasText: '项目测试租户' }).click()
      await expect.poll(() => [...referenceReads]).toContain(`mdm_employee:${tenantId}`)
      if (failCurrentLookup) {
        await expect(project).toBeVisible()
        await expect(page.locator('.el-message--error')).toBeVisible()
        expect(projectScopes).toEqual([tenantId])
        expect(pageErrors).toEqual([])
        await page.screenshot({ path: testInfo.outputPath('project-reference-error.png') })
        return
      }
      await expect(project.getByRole('cell', { name: '项目负责人甲', exact: true })).toBeVisible()
      const response = page.waitForResponse((entry) => {
        const url = new URL(entry.url())
        return (
          url.pathname.endsWith('/mdm_employee') && !entry.request().headers()['x-art-tenant-scope']
        )
      })
      pendingEmployees.release()
      await (await response).finished()
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      for (const label of ['项目客户', '项目负责人甲', '项目销售员乙']) {
        await expect(project.getByRole('cell', { name: label, exact: true })).toBeVisible()
      }
      expect(referenceReads).toEqual(
        new Set([
          'mdm_customer:all',
          'mdm_employee:all',
          `mdm_customer:${tenantId}`,
          `mdm_employee:${tenantId}`
        ])
      )
      expect(projectScopes).toEqual([tenantId])
      expect(pageErrors).toEqual([])
      await page.screenshot({
        path: testInfo.outputPath('project-references.png'),
        animations: 'disabled'
      })
    } finally {
      pendingEmployees.release()
      await testInfo.attach('project-reference-requests', {
        body: JSON.stringify({ referenceReads: [...referenceReads], projectScopes, pageErrors }),
        contentType: 'application/json'
      })
    }
  })
}
