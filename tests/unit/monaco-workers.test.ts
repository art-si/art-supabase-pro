import assert from 'node:assert/strict'
import { basename } from 'node:path'
import test from 'node:test'
import { build } from 'vite'
import { createMonacoWorkersPlugin } from '../../scripts/monaco-workers.mjs'

test('the editor and JSON module workers share their model and message protocol', async () => {
  const entry = 'virtual:monaco-worker-test'
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [
      createMonacoWorkersPlugin(),
      {
        name: 'monaco-worker-test-entry',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) =>
          id === entry
            ? `import Editor from 'monaco-editor/editor/editor.worker?worker'
               import Json from 'monaco-editor/language/json/json.worker?worker'
               import { WorkerManager } from 'monaco-editor/languages/features/json/workerManager'
               globalThis.workers = [Editor, Json, WorkerManager]`
            : null
      }
    ],
    build: { write: false, rolldownOptions: { input: entry } }
  })

  assert.ok('output' in result)
  const assets = result.output.filter((file) => file.type === 'asset')
  assert.ok(!result.output.some((file) => /\/(?:editor|json)\.worker-/.test(file.fileName)))
  const shared = assets.find((file) => file.fileName.includes('/monaco-worker-shared-'))
  assert.ok(shared)
  for (const name of ['editor', 'json']) {
    const worker = assets.find((file) => file.fileName.includes(`/monaco-${name}.worker-`))
    assert.ok(worker)
    assert.ok(Buffer.from(worker.source).toString().includes(basename(shared.fileName)))
  }
})
