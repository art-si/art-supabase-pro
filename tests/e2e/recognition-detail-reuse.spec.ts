import { expect, test } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'
import { assertAppearance, prepareAppearance } from './support/appearance'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(90_000)

for (const theme of ['light', 'dark']) {
  for (const latency of [0, 12345]) {
    test(`识别详情保留零值和审计信息，隐藏模型与耗时 theme=${theme} latency=${latency}`, async ({
      page
    }, info) => {
      await prepareIsolatedSession(page)
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/rest/v1/ai_artifact_review?**', (route) =>
        route.fulfill({
          json: {
            id: 'recognition-test',
            feature: 'invoice_ocr',
            status: 'applied',
            create_by: '验收发起人',
            create_time: '2026-12-10T06:30:00Z',
            confidence: 0.9,
            proposed_payload: {
              invoiceNo: 'TEST-001',
              totalAmount: 12345.678,
              taxAmount: 0,
              quantity: 0,
              taxRate: 0,
              confirmed: false,
              verified: true,
              remark: ''
            },
            metadata: {},
            warnings: [],
            run: { model: '测试模型', latency_ms: latency }
          }
        })
      )
      await page.goto(`/tests/e2e/fixtures/recognition-detail-reuse.html?theme=${theme}`)
      await page.getByRole('button', { name: '查看测试识别' }).click()
      const fields = page.locator('.recognition-detail__fields')
      for (const [label, expected] of [
        ['价税合计', '¥12,345.68'],
        ['税额', '¥0.00'],
        ['数量', '0'],
        ['税率', '0%'],
        ['confirmed', '否'],
        ['verified', '是'],
        ['备注', '未识别']
      ]) {
        const field = fields
          .locator('article')
          .filter({ has: page.getByText(label, { exact: true }) })
        await expect(field.locator('strong')).toHaveText(expected)
      }
      const detail = page.locator('.recognition-detail')
      await expect(detail.getByText('验收发起人', { exact: true })).toBeVisible()
      await expect(detail.getByText('2026-12-10 14:30', { exact: true })).toBeVisible()
      await expect(detail).not.toContainText(/识别模型|测试模型|运行耗时|0 ms|12\.3 s/)
      await fields.scrollIntoViewIfNeeded()
      await page.screenshot({
        path: info.outputPath('recognition-values.png'),
        animations: 'disabled'
      })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      )
      expect(errors).toEqual([])
    })
  }
}

test('识别详情原文分类在窄暗可见，切页保留字段且重开复位', async ({ page }, info) => {
  await prepareIsolatedSession(page)
  await page.route('**/rest/v1/ai_artifact_review?**', (route) =>
    route.fulfill({
      json: {
        id: 'recognition-test',
        feature: 'invoice_ocr',
        status: 'applied',
        confidence: 0.9,
        proposed_payload: { invoiceNo: 'QA-INVOICE-001', totalAmount: 100 },
        raw_ocr_text: '验收发票原文\n发票号码 QA-INVOICE-001\n价税合计 100.00 元',
        metadata: {},
        warnings: ['验收复核提示'],
        run: { model: '测试模型', latency_ms: 123 }
      }
    })
  )
  for (const appearance of [
    { theme: 'light', width: 1440, boxBorderMode: true },
    { theme: 'dark', width: 390, boxBorderMode: false }
  ] as const) {
    const { theme, width } = appearance
    await page.setViewportSize({ width, height: 900 })
    await prepareAppearance(page, appearance)
    await page.goto(`/tests/e2e/fixtures/recognition-detail-reuse.html?theme=${theme}`)
    await assertAppearance(page, appearance)
    await page.getByRole('button', { name: '查看测试识别', exact: true }).click()
    const root = page.locator('.art-drawer:visible')
    await expect(root.getByRole('tab')).toHaveCount(2)
    const context = root.locator('.recognition-detail__context')
    const tabs = root.locator('.art-overlay-tab-card')
    await expect(context).toBeVisible()
    await expect(tabs).toBeVisible()
    await context.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished))
    })
    const spacing = await context.evaluate((element) => {
      const contextRect = element.getBoundingClientRect()
      const tabsRect = element.nextElementSibling!.getBoundingClientRect()
      return {
        gap: tabsRect.top - contextRect.bottom,
        contextBottom: contextRect.bottom,
        tabsTop: tabsRect.top
      }
    })
    await info.attach(`recognition-context-tabs-spacing-${theme}-${width}`, {
      body: JSON.stringify(spacing, null, 2),
      contentType: 'application/json'
    })
    expect(spacing.gap).toBeCloseTo(16, 0)
    await root.getByRole('tab', { name: '原始票据与文本', exact: true }).click()
    await expect(root.getByRole('textbox', { name: '识别结果原文', exact: true })).toHaveValue(
      /验收发票原文/
    )
    await expect(root.getByText('暂无原始票据', { exact: true })).toBeVisible()
    await root.locator('.ocr-original-text').scrollIntoViewIfNeeded()
    expect(await root.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await root.screenshot({ path: info.outputPath(`recognition-sources-${theme}.png`) })
    await root.getByRole('tab', { name: '识别结果与进度', exact: true }).click()
    await expect(
      root
        .getByRole('tabpanel', { name: '识别结果与进度' })
        .getByText('QA-INVOICE-001', { exact: true })
    ).toBeVisible()
    await root.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('button', { name: '查看测试识别', exact: true }).click()
    await expect(root.getByRole('tab', { name: '识别结果与进度', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  }
})
