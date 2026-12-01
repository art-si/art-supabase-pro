import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { resolveBucketRoot, toObjectKey } from '../../scripts/upload-cloudbase-storage'

test('removes the backup bucket wrapper from CloudBase object keys', () => {
  const root = resolveBucketRoot('D:/backup/storage', 'attachments')
  assert.equal(
    toObjectKey(root, path.join(root, 'tenant', '2026', 'file.png')),
    'tenant/2026/file.png'
  )
})

test('rejects files outside the selected bucket root', () => {
  const root = resolveBucketRoot('D:/backup/storage', 'attachments')
  assert.throws(() => toObjectKey(root, 'D:/backup/storage/other/file.png'))
})

test('drains a verbose upload command and reports its JSON error', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'cloudbase-storage-upload-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bucketRoot = resolveBucketRoot(root, 'attachments')
  const counts = path.join(root, 'counts.json')
  const cli = path.join(root, 'fake-cli.cjs')
  await mkdir(bucketRoot, { recursive: true })
  await Promise.all([
    writeFile(path.join(bucketRoot, 'file.txt'), 'mock upload'),
    writeFile(counts, JSON.stringify([{ bucket_id: 'attachments', object_count: 1 }])),
    writeFile(
      cli,
      `process.stdout.write(JSON.stringify({ error: { code: 'MOCK_UPLOAD_ERROR', message: 'Mock upload failed' }, details: 'x'.repeat(512 * 1024) }))\nprocess.exitCode = 3\n`
    )
  ])

  const script = fileURLToPath(
    new URL('../../scripts/upload-cloudbase-storage.ts', import.meta.url)
  )
  await assert.rejects(
    promisify(execFile)(
      process.execPath,
      [
        '--import',
        'tsx',
        script,
        '--storage-root',
        root,
        '--env',
        'mock',
        '--counts',
        counts,
        '--tcb',
        cli
      ],
      { timeout: 30_000 }
    ),
    { code: 1, stderr: 'MOCK_UPLOAD_ERROR: Mock upload failed\n' }
  )
})
