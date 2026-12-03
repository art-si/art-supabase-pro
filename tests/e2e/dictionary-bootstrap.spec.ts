import { expect, test } from '@playwright/test'

test('新标签页清空字典缓存后按需恢复规划字典，并显示中文选项', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    for (const key of Object.keys(localStorage)) {
      if (!/^sys-v.+-user$/.test(key)) continue
      const user = JSON.parse(localStorage.getItem(key) || '{}')
      localStorage.setItem(key, JSON.stringify({ ...user, dictMap: {} }))
    }
  })
  await page.goto('#/system/ai-project-planner', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.ai-planner')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.ai-planner__controls .el-select').last()).toContainText('不限', {
    timeout: 30_000
  })
  await page.locator('.ai-planner__controls .el-select').last().click()
  for (const label of ['小', '中', '大', '不限']) {
    await expect(page.getByRole('option', { name: label, exact: true })).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((key) => /^sys-v.+-user$/.test(key))
        const user = JSON.parse(localStorage.getItem(key || '') || '{}')
        return user.dictMap?.aiSuggestionEffort?.map((item: { label: string }) => item.label)
      })
    )
    .toEqual(expect.arrayContaining(['小', '中', '大', '不限']))
  await page.screenshot({
    path: testInfo.outputPath('dictionary-restored.png'),
    mask: [page.locator('.art-header-bar img[alt="用户头像"]')],
    maskColor: '#808080'
  })
})
