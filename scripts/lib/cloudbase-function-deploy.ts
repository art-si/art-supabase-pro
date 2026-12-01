import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { open, rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

export async function deployCloudBaseFunction(
  workspace: string,
  config: object,
  cliArgs: readonly string[]
): Promise<void> {
  const contents = `${JSON.stringify(config, null, 2)}\n`
  const configPath = path.join(workspace, 'cloudbaserc.json')
  const file = await open(configPath, 'wx', 0o600)

  try {
    await file.writeFile(contents, 'utf8').finally(() => file.close())
    const child = spawn(process.execPath, cliArgs, {
      cwd: workspace,
      env: { ...process.env, TCB_DISABLE_REPORT: '1' },
      stdio: 'inherit',
      windowsHide: true
    })
    await once(child, 'close')
    if (child.exitCode !== 0) {
      throw new Error(`CloudBase CLI exited with ${child.exitCode ?? child.signalCode}`)
    }
  } finally {
    await rm(configPath, { force: true })
  }
}
