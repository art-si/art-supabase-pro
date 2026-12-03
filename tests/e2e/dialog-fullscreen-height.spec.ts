import { expect, test } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'

test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 15_000 })
test.setTimeout(120_000)

for (const mode of ['data', 'compact', 'tree', 'resource', 'icon', 'catalog']) {
  test(`${mode} 选单全屏时内容填满正文，退出后恢复高度`, async ({ page }, info) => {
    await prepareIsolatedSession(page)
    await page.route('**/rest/v1/**', (route) => route.fulfill({ json: [] }))
    await page.route('https://api.iconify.design/collection**', (route) => route.abort())
    await page.addInitScript(
      ({ dark, boxMode }) =>
        document.addEventListener(
          'DOMContentLoaded',
          () => {
            document.documentElement.classList.toggle('dark', dark)
            document.documentElement.dataset.boxMode = boxMode
          },
          { once: true }
        ),
      {
        dark: info.project.name.includes('dark'),
        boxMode: info.project.name.includes('shadow') ? 'shadow-mode' : 'border-mode'
      }
    )
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/tests/e2e/fixtures/picker-overlay-state.html?mode=${mode}`)
    await page.getByRole('button', { name: '打开选择器' }).click()
    const dialog = page.locator('.el-dialog:visible')
    const content = dialog.locator(
      mode === 'resource'
        ? '.art-resource-picker__content'
        : mode === 'icon'
          ? '.art-icon-picker__panel'
          : mode === 'catalog'
            ? '.workflow-catalog'
            : '.art-data-select-dialog__body'
    )
    await expect(content).toBeVisible()
    const originalHeight = (await content.boundingBox())!.height
    await dialog.getByRole('button', { name: '全屏', exact: true }).click()
    await expect(dialog).toContainClass('is-fullscreen')
    await expect
      .poll(() =>
        content.evaluate((element) => {
          const body = element.closest('.el-dialog__body')!.getBoundingClientRect()
          const bounds = element.getBoundingClientRect()
          const contentStyle = getComputedStyle(element.closest('.art-dialog__content')!)
          return Math.abs(
            body.bottom -
              bounds.bottom -
              parseFloat(contentStyle.paddingBottom) -
              parseFloat(contentStyle.borderBottomWidth)
          )
        })
      )
      .toBeLessThan(2)
    await expect(dialog.getByRole('button', { name: '关闭弹窗', exact: true })).toBeVisible()
    if (mode === 'data') {
      await dialog.locator('.el-table__body .el-checkbox').first().click()
      await expect(dialog.locator('.art-data-select-dialog__selected-item')).toHaveCount(1)
      const pager = dialog.locator('.art-data-select-dialog__pager')
      const bounds = (await pager.boundingBox())!
      const contentBounds = (await content.boundingBox())!
      expect(
        Math.abs(bounds.y + bounds.height - contentBounds.y - contentBounds.height)
      ).toBeLessThan(2)
      await dialog.locator('.el-pager .number').filter({ hasText: /^2$/ }).click()
      await expect(
        dialog.locator('.el-table__body').getByText('PK-0011', { exact: true })
      ).toBeVisible()
    }
    await dialog.screenshot({ path: info.outputPath(`${mode}-fullscreen.png`) })
    await dialog.getByRole('button', { name: '退出全屏', exact: true }).click()
    await expect
      .poll(async () => Math.abs((await content.boundingBox())!.height - originalHeight))
      .toBeLessThan(2)
    if (mode === 'data')
      await expect(dialog.locator('.art-data-select-dialog__selected-item')).toHaveCount(1)
    await dialog.screenshot({ path: info.outputPath(`${mode}-restored.png`) })
    expect(errors).toEqual([])
  })
}

test('弹窗和抽屉退出专注后恢复原有全屏状态', async ({ page }, info) => {
  await prepareIsolatedSession(page)
  await page.goto('/tests/e2e/fixtures/overlay-loading-viewport.html')

  for (const kind of ['弹窗', '抽屉']) {
    const open = page.getByRole('button', { name: `打开测试${kind}`, exact: true })
    const overlay = page.getByRole('dialog', { name: `加载视口${kind}`, exact: true })
    const surface = page.locator(kind === '弹窗' ? '.art-dialog:visible' : '.art-drawer:visible')
    const enterFocus = overlay.getByRole('button', { name: '进入专注模式', exact: true })
    const exitFocus = overlay.getByRole('button', { name: '退出专注模式', exact: true })
    const exitFullscreen = overlay.getByRole('button', { name: '退出全屏', exact: true })
    const close = overlay.getByRole('button', { name: `关闭${kind}`, exact: true })

    await open.click()
    await overlay.getByRole('button', { name: '全屏', exact: true }).click()
    await enterFocus.click()
    await expect(exitFocus).toHaveAttribute('aria-pressed', 'true')
    await expect(surface).toContainClass('is-focus-mode')
    await surface.screenshot({ path: info.outputPath(`${kind}-focus.png`) })
    await exitFocus.click()
    await expect(surface).toContainClass('is-fullscreen')
    await expect(enterFocus).toHaveAttribute('aria-pressed', 'false')

    await enterFocus.click()
    await exitFullscreen.click()
    await expect(surface).not.toContainClass('is-fullscreen')
    await expect(enterFocus).toHaveAttribute('aria-pressed', 'false')

    await enterFocus.click()
    await close.click()
    await expect(overlay).toBeHidden()
    await open.click()
    await expect(enterFocus).toHaveAttribute('aria-pressed', 'false')
    await expect(surface).not.toContainClass('is-fullscreen')
    await close.click()
    await expect(overlay).toBeHidden()
  }
})

test('全屏长正文仍能滚动到底部，整体加载层覆盖可见正文', async ({ page }, info) => {
  await prepareIsolatedSession(page)
  await page.goto('/tests/e2e/fixtures/overlay-loading-viewport.html')
  await page.getByRole('button', { name: '打开测试弹窗', exact: true }).click()
  const dialog = page.locator('.el-dialog:visible')
  await dialog.getByRole('button', { name: '全屏', exact: true }).click()
  const scroll = dialog.locator('.art-dialog__scrollbar > .el-scrollbar__wrap')
  await scroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(dialog.getByText('长内容测试行 50', { exact: true })).toBeInViewport()
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('overlay-preview-loading', { detail: { kind: 'dialog', loading: true } })
    )
  )
  await expect(dialog.getByRole('button', { name: '确定', exact: true })).toBeDisabled()
  const mask = dialog.locator('.art-dialog__viewport > .art-overlay-loading')
  await expect(mask).toBeInViewport()
  await dialog.screenshot({ path: info.outputPath('long-content-loading.png') })
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('overlay-preview-loading', { detail: { kind: 'dialog', loading: false } })
    )
  )
  await dialog.getByRole('button', { name: '退出全屏', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '确定', exact: true })).toBeEnabled()
})

test('完工入库规则合并为一条提示并与表头保持间距', async ({ page }, info) => {
  await prepareIsolatedSession(page)
  const references: Record<string, unknown> = {
    sys_menu: { id: 'menu-test' },
    mdm_organization: [
      {
        id: 'org-test',
        tenant_id: 'tenant-test',
        organization_code: 'ORG',
        organization_name: '测试库存组织',
        organization_type: 'company',
        status: '1',
        initialization: {
          enabled_on: '2026-01-01',
          initialization_closed_at: '2026-01-02',
          is_default: true
        }
      }
    ],
    mdm_document_type: [
      {
        id: 'type-test',
        tenant_id: 'tenant-test',
        document_type_name: '完工入库',
        is_default: true
      }
    ],
    mdm_business_type: [
      {
        id: 'business-test',
        tenant_id: 'tenant-test',
        business_type_name: '完工入库',
        is_default: true
      }
    ]
  }
  await page.route('**/rest/v1/**', (route) => {
    const resource = new URL(route.request().url()).pathname.split('/').at(-1) || ''
    const rows = references[resource] ?? []
    return route.fulfill({
      json: rows,
      headers: Array.isArray(rows)
        ? {
            'content-range': rows.length ? `0-${rows.length - 1}/${rows.length}` : '*/0',
            'access-control-expose-headers': 'content-range'
          }
        : undefined
    })
  })
  await page.goto('/tests/e2e/fixtures/wms-operation-retry.html?kind=finished_inbound')
  await page.getByRole('button', { name: '测试生产单据创建', exact: true }).click()
  const drawer = page.locator('.el-drawer:visible')
  await expect(drawer.getByRole('button', { name: '保存', exact: true })).toBeEnabled()
  await expect(drawer.getByText(/基础资料加载失败/)).toHaveCount(0)
  const notice = drawer.locator('.el-alert--info')
  await expect(notice).toHaveCount(1)
  await expect(notice).toContainText('同一工单首次实际入库后固定入库模式')
  await expect(notice).toContainText('可按工单、已确认排包单或物料带入')
  const summary = drawer.locator('.art-entity-summary')
  const card = drawer.locator('.art-form__tabs--overlay')
  await expect(card).toHaveCount(1)
  await expect(card).toBeVisible()
  await expect(card.getByRole('tab', { name: '单据信息', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect(card.locator('[data-art-form-tab="identity"]')).toBeVisible()
  for (const fullscreen of [false, true]) {
    if (fullscreen) {
      await drawer.getByRole('button', { name: '全屏', exact: true }).click()
      await expect(drawer).toContainClass('is-fullscreen')
    }
    const summaryBounds = (await summary.boundingBox())!
    const noticeBounds = (await notice.boundingBox())!
    const cardBounds = (await card.boundingBox())!
    expect(noticeBounds.y - summaryBounds.y - summaryBounds.height).toBeGreaterThanOrEqual(15)
    expect(cardBounds.y - noticeBounds.y - noticeBounds.height).toBeGreaterThanOrEqual(15)
    await drawer.screenshot({
      path: info.outputPath(`production-notice-${fullscreen ? 'full' : 'normal'}.png`)
    })
  }
})
