import { expect, test } from '@playwright/test'
import { prepareIsolatedSession } from './support/isolated-session'

test.use({ storageState: { cookies: [], origins: [] } })

test('异常运费读取失败后可在同一个弹窗重试并继续录入', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await prepareIsolatedSession(page, { platformSuper: false })

  let requests = 0
  await page.route('**/rest/v1/rpc/tms_list_abnormal_freight_secure', async (route) => {
    requests += 1
    await route.fulfill(
      requests === 1
        ? { status: 400, json: { code: 'P0001', message: '暂时无法读取费用' } }
        : { json: [] }
    )
  })

  await page.goto('/tests/e2e/fixtures/finance-dialog-visual.html')
  await page.getByRole('button', { name: '打开异常运费' }).click()
  const dialog = page.getByRole('dialog', { name: '异常运费' })
  const error = dialog.getByText('异常运费加载失败，请重试', { exact: true })
  await expect(error).toBeVisible()
  expect(requests).toBe(1)

  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }))
  expect(widths.content).toBeLessThanOrEqual(widths.viewport + 1)
  await page.screenshot({
    path: `.artifacts/tms-freight-${testInfo.project.name}-error.png`,
    animations: 'disabled'
  })
  await dialog.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(error).toHaveCount(0)
  await dialog.getByRole('button', { name: '添加事件' }).click()
  await expect(page.getByRole('dialog', { name: '选择费用项目' })).toBeVisible()
  expect(requests).toBe(2)
})
