import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })
test.setTimeout(120_000)

const fixture = '/tests/e2e/fixtures/art-table-actions.html'

test('确认期间权限撤销后不执行表格业务操作', async ({ page }) => {
  await page.goto(`${fixture}?mode=revoked`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '执行测试操作', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.evaluate(() => document.dispatchEvent(new Event('revoke-fixture-permission')))
  await dialog.getByRole('button', { name: '确定', exact: true }).click()
  await expect(page.getByText('操作权限已变化，请刷新页面后重试', { exact: true })).toBeVisible()
  await expect(page.locator('body')).not.toHaveAttribute('data-attempts')
})

test('确认期间切换租户会终止旧操作，当前租户可以重新发起', async ({ page }) => {
  await page.goto(`${fixture}?mode=tenant-changed`, { waitUntil: 'domcontentloaded' })
  const action = page.getByRole('button', { name: '执行测试操作', exact: true })
  const dialog = page.getByRole('dialog')
  const body = page.locator('body')

  await action.click()
  await expect(dialog).toBeVisible()
  await page.evaluate(() => document.dispatchEvent(new Event('change-fixture-tenant')))
  await dialog.getByRole('button', { name: '确定', exact: true }).click()
  await expect(page.getByText('租户范围已变化，请刷新后重试', { exact: true })).toBeVisible()
  await expect(body).not.toHaveAttribute('data-attempts')

  await action.click()
  await dialog.getByRole('button', { name: '确定', exact: true }).click()
  await expect(body).toHaveAttribute('data-attempts', '1')
  await page.getByRole('button', { name: '结束测试请求' }).click()
  await expect(action).toBeEnabled()
})

test('更多菜单按来源派发，加载中的行按钮保留动作名称', async ({ page }, info) => {
  await page.goto(`${fixture}?mode=menu-source`, { waitUntil: 'domcontentloaded' })
  const body = page.locator('body')
  const trigger = page.getByRole('button', { name: '更多操作', exact: true })
  const busy = page.getByRole('button', { name: '查看来源', exact: true })
  await expect(busy).toBeDisabled()
  await expect(busy).toHaveAttribute('aria-busy', 'true')
  await expect(busy).toHaveText('查看来源')
  await trigger.click()
  await expect(page.getByRole('menuitem', { name: '导出当前范围' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: '查看测试记录' }).click()
  await expect(body).toHaveAttribute('data-row-action', 'same-key')
  await expect(body).not.toHaveAttribute('data-local-action')

  await trigger.click()
  await page.screenshot({ path: info.outputPath('row-menu-origin.png'), animations: 'disabled' })
  await page.getByRole('menuitem', { name: '打开操作说明' }).click()
  await expect(body).toHaveAttribute('data-local-action', 'explanation')
})

test('表格外部禁用和加载状态同时约束行菜单', async ({ page }) => {
  await page.goto(`${fixture}?mode=selection-busy`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '更多操作', exact: true }).click()
  for (const name of ['外部执行中', '外部已禁用']) {
    const command = page.getByRole('menuitem', { name, exact: true })
    await expect(command).toBeDisabled()
    await command.dispatchEvent('click')
  }
  await expect(page.locator('body')).not.toHaveAttribute('data-attempts')
})

for (const mode of ['success', 'failure', 'notified']) {
  test(`共享表格操作锁覆盖确认、执行和${mode}恢复`, async ({ page }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`${fixture}?mode=${mode}`, { waitUntil: 'domcontentloaded' })
    const action = page.getByRole('button', { name: '执行测试操作', exact: true })
    await action.click()
    await action.dispatchEvent('click')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(action).toBeDisabled()
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
    await expect(action).toBeEnabled()
    await expect(page.locator('body')).not.toHaveAttribute('data-attempts')
    await action.click()
    await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).click()
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '1')
    await expect(action).toBeDisabled()
    await expect(action).toHaveClass(/is-loading/)
    await action.dispatchEvent('click')
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '1')
    await page.getByRole('button', { name: '结束测试请求' }).click()
    await expect(action).toBeEnabled()
    if (mode === 'success')
      await expect(page.locator('body')).toHaveAttribute('data-completed', '1')
    else await expect(page.locator('.el-message--error')).toHaveCount(1)
    expect(errors).toEqual([])
    await page.screenshot({
      path: `.artifacts/art-table-actions-${mode}-${testInfo.project.name}.png`,
      animations: 'disabled'
    })
    await action.click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await page.getByRole('dialog').getByRole('button', { name: '确定', exact: true }).click()
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '2')
    await page.getByRole('button', { name: '结束测试请求' }).click()
    await expect(action).toBeEnabled()
  })
}

test('普通表格操作完成后恢复键盘焦点，保留主动转移的焦点', async ({ page }) => {
  await page.goto(`${fixture}?mode=keyboard`, { waitUntil: 'domcontentloaded' })
  const body = page.locator('body')
  const action = page.getByRole('button', { name: '执行测试操作', exact: true })
  const release = page.getByRole('button', { name: '结束测试请求', exact: true })

  await action.focus()
  await page.keyboard.press('Enter')
  await expect(body).toHaveAttribute('data-attempts', '1')
  await expect(action).toBeDisabled()
  await release.dispatchEvent('click')
  await expect(body).toHaveAttribute('data-completed', '1')
  await expect(action).toBeEnabled()
  await expect(action).toBeFocused()

  await page.keyboard.press('Space')
  await expect(body).toHaveAttribute('data-attempts', '2')
  await expect(action).toBeDisabled()
  await release.focus()
  await page.keyboard.press('Enter')
  await expect(body).toHaveAttribute('data-completed', '2')
  await expect(action).toBeEnabled()
  await expect(release).toBeFocused()
})
