import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(60_000)

test('在未勾选的下一页取消选择后，业务页和批量栏同步清空', async ({ page }, info) => {
  test.setTimeout(150_000)
  await page.goto('/tests/e2e/fixtures/fms-selection-bar.html?paged', { waitUntil: 'commit' })
  const selected = page.getByRole('status', { name: '业务页已选收款人' })
  const rows = page.locator('.el-table__body-wrapper tbody tr')
  await rows.first().locator('.el-checkbox').click()
  await expect(selected).toHaveText('payee-1')
  await page.getByRole('button', { name: '切换数据页' }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByRole('checkbox')).not.toBeChecked()
  await expect(selected).toHaveText('payee-1')
  const clear = page.getByRole('button', { name: '取消选择' })
  await clear.focus()
  await page.keyboard.press('Enter')
  await expect(clear).toHaveCount(0)
  await expect(selected).toHaveText('无')
  await page.screenshot({ path: info.outputPath('cleared-cross-page-selection.png') })
})

test('批量按钮紧跟已选数量靠左排列，保留明确的危险操作样式', async ({ page }, testInfo) => {
  await page.goto('/tests/e2e/fixtures/fms-selection-bar.html', { waitUntil: 'domcontentloaded' })
  await page.locator('.el-table__body-wrapper .el-checkbox').first().click()
  const summary = page.locator('.art-table-query__selection-summary')
  const deleteButton = page.getByRole('button', { name: '批量删除' })
  await expect(summary).toContainText('已选择 1 项')
  await expect(deleteButton).toHaveClass(/el-button--danger/)
  const summaryBox = await summary.boundingBox()
  const actionBox = await deleteButton.boundingBox()
  expect(summaryBox).not.toBeNull()
  expect(actionBox).not.toBeNull()
  const gap = actionBox!.x - (summaryBox!.x + summaryBox!.width)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(16)
  await page.screenshot({
    path: testInfo.outputPath('selection-bar.png'),
    animations: 'disabled'
  })
})
