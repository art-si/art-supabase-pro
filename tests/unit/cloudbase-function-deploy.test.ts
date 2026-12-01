import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { deployCloudBaseFunction } from '../../scripts/lib/cloudbase-function-deploy'

test('shows its config to the command and cleans up after success or failure', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'cloudbase-deploy-'))
  const configPath = path.join(workspace, 'cloudbaserc.json')
  t.after(async () => {
    await rm(configPath, { force: true })
    await rmdir(workspace)
  })
  const config = { envId: 'mock' }
  const verifyConfig = `
    const assert = require('node:assert/strict')
    const { readFileSync } = require('node:fs')
    assert.equal(JSON.parse(readFileSync('cloudbaserc.json', 'utf8')).envId, 'mock')
    assert.equal(process.env.TCB_DISABLE_REPORT, '1')
    process.exitCode = Number(process.argv[1])
  `

  await deployCloudBaseFunction(workspace, config, ['-e', verifyConfig, '0'])
  await assert.rejects(readFile(configPath), { code: 'ENOENT' })
  await assert.rejects(deployCloudBaseFunction(workspace, config, ['-e', verifyConfig, '3']), {
    message: 'CloudBase CLI exited with 3'
  })
  await assert.rejects(readFile(configPath), { code: 'ENOENT' })
})

test('preserves a deployment configuration that already exists', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'cloudbase-deploy-'))
  const configPath = path.join(workspace, 'cloudbaserc.json')
  t.after(async () => {
    await rm(configPath, { force: true })
    await rmdir(workspace)
  })
  const existing = '{"envId":"pre-existing"}\n'
  await writeFile(configPath, existing)

  await assert.rejects(deployCloudBaseFunction(workspace, { envId: 'mock' }, []), {
    code: 'EEXIST'
  })
  assert.equal(await readFile(configPath, 'utf8'), existing)
})
