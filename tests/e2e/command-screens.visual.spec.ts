import { expect, test } from '@playwright/test'
import { mockCommandScreenReads } from './support/command-screen-data'
import { prepareIsolatedSession } from './support/isolated-session'
import { assertAppearance, prepareAppearance } from './support/appearance'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(180_000)

const screens = [
  ['business-cockpit', '企业经营驾驶舱'],
  ['operations-command', '全域运营态势大屏'],
  ['asset-maintenance-command', '设备资产运维大屏'],
  ['ai-safety-command', 'AI 安全与可信运行大屏'],
  ['safety-production-command', '安全生产风险大屏'],
  ['financial-risk-command', '财务资金风控大屏'],
  ['workflow-efficiency-command', '流程运营与审批效能大屏'],
  ['fleet-compliance-command', '车队安全与合规大屏'],
  ['data-governance-command', '主数据治理与质量大屏'],
  ['workforce-insight-command', '人力风险与组织效能大屏'],
  ['mainline-screen', '运输主线运营大屏']
] as const

for (const [screen, heading] of screens) {
  test(`${heading}能展示数据、全屏切换并阅读末端内容`, async ({ page }, info) => {
    const mainline = screen === 'mainline-screen'
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await prepareIsolatedSession(page, { platformSuper: false })
    const appearance = {
      theme: info.project.use.colorScheme === 'dark' ? 'dark' : 'light',
      boxBorderMode: !info.project.name.includes('shadow')
    } as const
    await prepareAppearance(page, appearance)
    await mockCommandScreenReads(page)
    const url = mainline
      ? '/tests/e2e/fixtures/mainline-screen-visual.html'
      : `/tests/e2e/fixtures/command-screens.html?screen=/dashboard/${screen}`
    await page.goto(url, { waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading, {
      timeout: 100_000
    })
    const content = page.locator('main')
    await expect(content).toBeVisible()
    await assertAppearance(page, appearance)
    await expect(content).not.toContainText(/NaN|undefined|Invalid Date/)
    await expect(page.getByRole('button', { name: '进入全屏' })).toBeEnabled()
    if (info.project.name === 'desktop-1440') {
      await page.setViewportSize({ width: 1920, height: 1080 })
    }
    await page.getByRole('button', { name: '进入全屏' }).click()
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: info.outputPath(`${screen}-fullscreen.png`),
      animations: 'disabled'
    })
    await page.getByRole('button', { name: '退出全屏' }).click()
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
    if (info.project.name === 'desktop-1440') {
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1)
    if (!mainline && info.project.name === 'mobile-390') {
      const labelsAndValues = page.locator('.command-screen__metric-content > :is(span, strong)')
      const clipped = await labelsAndValues.evaluateAll((items) =>
        items
          .filter((item) => item.scrollWidth > item.clientWidth + 1)
          .map((item) => item.textContent?.trim())
      )
      expect(await labelsAndValues.count()).toBeGreaterThan(0)
      expect(clipped, '手机应能读全每张核心指标卡的名称和数值').toEqual([])
    }
    if (screen === 'asset-maintenance-command') {
      await expect(page.getByRole('img', { name: /7天内 1项/ })).toBeAttached()
      const progress = page.locator('.inspection-progress')
      const gap = await progress.evaluate((element) => {
        const bars = Array.from(
          element.parentElement!.querySelectorAll('.screen-stage-chart__item i')
        )
        if (!bars.length) throw new Error('缺少维修阶段进度条')
        return (
          element.getBoundingClientRect().top -
          Math.max(...bars.map((bar) => bar.getBoundingClientRect().bottom))
        )
      })
      expect(gap, '维修进度条和巡检完成率之间须有间距').toBeGreaterThan(0)
    }
    if (screen === 'ai-safety-command') {
      await expect(page.getByRole('img', { name: /其他 AI 能力 24，92% 成功/ })).toBeVisible()
    }
    for (const stage of await page.locator('.screen-stage-chart__item').all()) {
      const fits = await stage.evaluate((item) => {
        const panel = item.closest('article')?.getBoundingClientRect()
        const { left, right } = item.getBoundingClientRect()
        return panel && left >= panel.left - 1 && right <= panel.right + 1
      })
      expect(fits, '每个业务阶段均须位于当前面板内').toBe(true)
    }
    if (mainline) {
      const order = page.locator('.flow-row').filter({ hasText: 'DEMO-001' })
      await expect(order.getByRole('link', { name: '测试司机' })).toBeVisible()
      await expect(order.locator('.flow-signal')).toBeVisible()
    }
    const lastHeading = content.getByRole('heading').last()
    await lastHeading.scrollIntoViewIfNeeded()
    await expect(lastHeading).toBeInViewport()
    await page.screenshot({ path: info.outputPath(`${screen}-lower.png`), animations: 'disabled' })
    await mockCommandScreenReads(page, false)
    await page.reload({ waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading, {
      timeout: 100_000
    })
    if (mainline) {
      await expect(page.getByText('当前范围暂无运输订单')).toBeVisible()
    } else if (screen === 'business-cockpit' || screen === 'operations-command') {
      await expect(page.getByText('当前范围暂无经营活动数据')).toBeVisible()
    } else if (screen === 'asset-maintenance-command') {
      await expect(page.locator('.is-empty-assets')).toBeVisible()
      await expect(page.getByText('暂无设备台账', { exact: true })).toBeVisible()
    } else {
      await expect(page.locator('.domain-empty-state')).toBeVisible()
      await expect(page.locator('.domain-core-panel')).toHaveCount(0)
    }
    await page.screenshot({ path: info.outputPath(`${screen}-zero.png`), animations: 'disabled' })
    expect(errors).toEqual([])
  })
}

for (const [screen, rpc] of [
  ['business-cockpit', 'get_enterprise_dashboard'],
  ['asset-maintenance-command', 'get_asset_maintenance_dashboard'],
  ['fleet-compliance-command', 'vms_get_fleet_health_workspace'],
  ['mainline-screen', 'tms_get_mainline_screen_overview_secure']
] as const) {
  test(`${screen} 加载失败后可以重试`, async ({ page }, info) => {
    await prepareIsolatedSession(page, { platformSuper: false })
    await mockCommandScreenReads(page)
    const pending = Promise.withResolvers<void>()
    let fail = true
    await page.route(`**/rpc/${rpc}`, async (route) => {
      await pending.promise
      if (!fail) return route.fallback()
      return route.fulfill({
        status: 400,
        json: { code: 'P0001', message: '测试读取失败，请重试' }
      })
    })
    const mainline = screen === 'mainline-screen'
    const fixture = mainline
      ? 'mainline-screen-visual.html'
      : `command-screens.html?screen=/dashboard/${screen}`
    await page.goto(`/tests/e2e/fixtures/${fixture}`, { waitUntil: 'commit' })
    try {
      await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 100_000 })
    } finally {
      pending.resolve()
    }
    const retry = page.getByRole('button', { name: '重新加载' })
    await expect(retry).toBeVisible()
    await page.screenshot({ path: info.outputPath(`${screen}-error.png`) })
    fail = false
    await retry.click()
    await expect(page.locator('main')).toBeVisible()
    await expect(retry).toHaveCount(0)
    if (!mainline) {
      fail = true
      await page
        .getByRole('button', {
          name: screen === 'asset-maintenance-command' ? '刷新设备运维数据' : '刷新大屏数据'
        })
        .click()
      const notice = page.getByRole('alert').filter({ hasText: '上次成功结果' })
      await expect(notice).toBeVisible()
      await expect(page.locator('main')).toBeVisible()
      fail = false
      await notice.getByRole('button', { name: '重新加载' }).click()
      await expect(notice).toHaveCount(0)
    }
  })
}
