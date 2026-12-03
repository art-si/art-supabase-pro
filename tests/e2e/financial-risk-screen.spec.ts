import { expect, test } from '@playwright/test'
import { mockCommandScreenReads } from './support/command-screen-data'
import { prepareIsolatedSession } from './support/isolated-session'

test.use({ storageState: { cookies: [], origins: [] } })

test('财务大屏区分预测亏空、不可读金额与零余额', async ({ page }, info) => {
  test.setTimeout(180_000)
  await prepareIsolatedSession(page, { platformSuper: false })
  await mockCommandScreenReads(page, false)
  let state: 'deficit' | 'restricted' | 'zero' = 'deficit'
  await page.route('**/rpc/fms_get_fund_account_overview_secure', (route) =>
    route.fulfill({ json: { baseCurrencyAvailableBalance: state === 'restricted' ? '***' : 0 } })
  )
  await page.route('**/rpc/tms_list_carrier_statements_secure', (route) =>
    route.fulfill({
      json: {
        total: 1,
        records: [{ status: 'confirmed', outstandingAmount: state === 'zero' ? 0 : 0.35 }]
      }
    })
  )
  await page.route('**/rpc/fms_get_receivable_aging_secure', (route) =>
    route.fulfill({
      json: {
        records: [
          {
            id: 'aging',
            statementNo: 'TEST-001',
            customerId: 'test-customer',
            customerName: '演示客户',
            periodEnd: '2025-01-01',
            agingDays: 20,
            outstandingAmount: state === 'restricted' ? '***' : 0
          }
        ]
      }
    })
  )
  await page.goto(
    '/tests/e2e/fixtures/command-screens.html?screen=/dashboard/financial-risk-command'
  )
  const stage = page.locator('.domain-stage-panel')
  const forecastChart = stage.getByRole('img', { name: /30天 -0\.35元/ })
  await expect(forecastChart).toBeVisible({ timeout: 100_000 })
  await expect(stage).not.toContainText('暂无资金缺口')
  await stage.screenshot({ path: info.outputPath('forecast-deficit.png') })
  const chartSize = await forecastChart.evaluate((chart) => ({
    width: chart.clientWidth,
    height: chart.clientHeight
  }))
  await forecastChart.hover({ position: { x: chartSize.width * 0.83, y: chartSize.height / 2 } })
  await expect(stage.getByText(/30天\s*-0\.35元\s*预计余额/)).toBeVisible()
  await stage.screenshot({ path: info.outputPath('forecast-axis-tooltip.png') })

  state = 'restricted'
  const refresh = page.getByRole('button', { name: '刷新大屏数据' })
  await refresh.click()
  await expect(stage.getByText('暂无可用的资金预测')).toBeVisible()
  await expect(page.locator('.command-core-summary strong')).toHaveText('—')
  await expect(
    page.locator('.domain-distribution-panel').getByRole('img', { name: /1笔/ })
  ).toBeVisible()
  await expect(stage).not.toContainText('暂无资金缺口')
  await stage.screenshot({ path: info.outputPath('forecast-unavailable.png') })

  state = 'zero'
  await refresh.click()
  await expect(stage.getByText('7 / 15 / 30 天预测余额均为 0 元')).toBeVisible()
  await stage.screenshot({ path: info.outputPath('forecast-zero.png') })
})
