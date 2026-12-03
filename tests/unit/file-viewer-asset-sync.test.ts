import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { build, normalizePath, type InlineConfig } from 'vite'
import { createFileViewerSpreadsheetWorkerPlugin } from '../../scripts/file-viewer-spreadsheet-worker'
import {
  createFileViewerAssetSyncPlugin,
  platformAssetFileName,
  syncFileViewerAssets
} from '../../scripts/file-viewer-asset-sync'

test('the spreadsheet worker shares the host text decoder without loading the viewer UI', async () => {
  const require = createRequire(import.meta.url)
  const preset = createRequire(require.resolve('@file-viewer/preset-all'))
  const core = normalizePath(preset.resolve('@file-viewer/core'))
  const input = 'virtual:spreadsheet-preview-host'
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [
      createFileViewerSpreadsheetWorkerPlugin(require),
      {
        name: 'spreadsheet-preview-host-test',
        resolveId: (id) => (id === input ? input : null),
        load: (id) =>
          id === input
            ? `import * as viewer from ${JSON.stringify(core)}; globalThis.viewer = viewer`
            : null
      }
    ],
    build: { write: false, minify: false, rolldownOptions: { input } }
  })
  assert.ok('output' in result)
  const chunks = result.output.filter((file) => file.type === 'chunk')
  const worker = chunks.find((chunk) => chunk.name === 'file-viewer-sheet-worker')
  assert.ok(worker)
  const imports = new Set([worker.fileName])
  for (const name of imports) {
    const chunk = chunks.find((file) => file.fileName === name)
    for (const dependency of chunk?.imports ?? []) imports.add(dependency)
  }
  const decoderChunks = chunks.flatMap((chunk) =>
    chunk.moduleIds
      .filter((id) => normalizePath(id).endsWith('/@file-viewer/core/dist/source/textEncoding.js'))
      .map(() => chunk.fileName)
  )
  assert.equal(decoderChunks.length, 1)
  assert.ok(imports.has(decoderChunks[0]))
  const viewer = chunks.filter((chunk) =>
    chunk.moduleIds.some((id) => normalizePath(id).includes('/@file-viewer/core/dist/viewer/'))
  )
  assert.ok(viewer.length > 0)
  assert.ok(viewer.every((chunk) => !imports.has(chunk.fileName)))
})

async function createFixture(): Promise<{
  root: string
  sourceRoot: string
  targetRoot: string
}> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'file-viewer-assets-'))
  const sourceRoot = path.join(root, 'stage')
  const targetRoot = path.join(root, 'output')
  const sourceFont = path.join(sourceRoot, 'vendor/pdf/fonts/files/font.woff2')
  const targetFont = path.join(targetRoot, 'vendor/pdf/fonts/files/font.woff2')

  await mkdir(path.dirname(sourceFont), { recursive: true })
  await mkdir(path.dirname(targetFont), { recursive: true })
  await writeFile(sourceFont, 'stable-font-content')
  await writeFile(targetFont, 'stable-font-content')
  await writeFile(
    path.join(sourceRoot, 'flyfish-viewer-assets.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        assets: [{ id: 'pdf-cjk-font-fallback', to: path.join(sourceRoot, 'vendor/pdf/fonts') }]
      },
      null,
      2
    )}\n`
  )

  return { root, sourceRoot, targetRoot }
}

test('a failed Vite build does not recreate output with viewer assets', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))
  const outputRoot = path.join(fixture.root, 'failed-output')
  await assert.rejects(
    build({
      configFile: false,
      root: fixture.root,
      logLevel: 'silent',
      plugins: [
        createFileViewerAssetSyncPlugin({ enabled: true, sourceRoot: fixture.sourceRoot }),
        {
          name: 'failed-test-entry',
          resolveId: () => '\0failed-test-entry',
          load() {
            throw new Error('intentional build failure')
          }
        }
      ],
      build: { outDir: outputRoot, rolldownOptions: { input: 'failed-test-entry' } }
    }),
    /intentional build failure/
  )
  await assert.rejects(stat(outputRoot), { code: 'ENOENT' })
})

test('syncs successful output and resets that success before a failed rebuild', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))
  let failBuild = false
  const config: InlineConfig = {
    configFile: false,
    root: fixture.root,
    logLevel: 'silent',
    plugins: [
      createFileViewerAssetSyncPlugin({ enabled: true, sourceRoot: fixture.sourceRoot }),
      {
        name: 'rebuild-test-entry',
        resolveId: () => '\0rebuild-test-entry',
        load() {
          if (failBuild) throw new Error('intentional rebuild failure')
          return 'export const value = 1'
        }
      }
    ],
    build: { outDir: fixture.targetRoot, rolldownOptions: { input: 'rebuild-test-entry' } }
  }
  await build(config)
  assert.equal(
    await readFile(path.join(fixture.targetRoot, 'vendor/pdf/fonts/files/font.woff2'), 'utf8'),
    'stable-font-content'
  )
  const failedOutput = path.join(fixture.root, 'failed-rebuild')
  failBuild = true
  await assert.rejects(
    build({ ...config, build: { ...config.build, outDir: failedOutput } }),
    /intentional rebuild failure/
  )
  await assert.rejects(stat(failedOutput), { code: 'ENOENT' })
})

test('skips byte-identical file-viewer assets instead of replacing them', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))

  const targetFont = path.join(fixture.targetRoot, 'vendor/pdf/fonts/files/font.woff2')
  const before = await stat(targetFont)
  const firstResult = await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot)
  const after = await stat(targetFont)

  assert.equal(firstResult.copied, 1)
  assert.equal(firstResult.unchanged, 1)
  assert.equal(after.mtimeMs, before.mtimeMs)

  const manifest = JSON.parse(
    await readFile(path.join(fixture.targetRoot, 'flyfish-viewer-assets.json'), 'utf8')
  ) as { assets: Array<{ to: string }> }
  assert.equal(manifest.assets[0]?.to, path.join(fixture.targetRoot, 'vendor/pdf/fonts'))

  const secondResult = await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot)
  assert.deepEqual(secondResult, { copied: 0, pruned: 0, unchanged: 2, total: 2 })
})

test('copies missing and changed file-viewer assets', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))

  const sourceWorker = path.join(fixture.sourceRoot, 'vendor/ppt/worker.mjs')
  const targetFont = path.join(fixture.targetRoot, 'vendor/pdf/fonts/files/font.woff2')
  await mkdir(path.dirname(sourceWorker), { recursive: true })
  await writeFile(sourceWorker, 'worker-content')
  await writeFile(targetFont, 'outdated-font-content')

  const result = await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot)

  assert.equal(await readFile(targetFont, 'utf8'), 'stable-font-content')
  assert.equal(
    await readFile(path.join(fixture.targetRoot, 'vendor/ppt/worker.mjs'), 'utf8'),
    'worker-content'
  )
  assert.deepEqual(result, { copied: 3, pruned: 0, unchanged: 0, total: 3 })
})

test('minifies the published PDF worker and keeps its license and module export', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))
  const relativeWorker = 'vendor/pdf/pdf.worker.mjs'
  const sourceWorker = path.join(fixture.sourceRoot, relativeWorker)
  const targetWorker = path.join(fixture.targetRoot, relativeWorker)
  const source = `/* @licstart PDF worker license notice @licend */
    /* pdfjsVersion = 5.4.624 */
    // Implementation details for testing the browser module interface.
    export function WorkerMessageHandler(opaqueMessage) {
      const messageToReturn = opaqueMessage;
      return messageToReturn;
    }
  `
  await mkdir(path.dirname(sourceWorker), { recursive: true })
  await writeFile(sourceWorker, source)

  await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot)
  const published = await readFile(targetWorker, 'utf8')
  assert.ok(published.length < source.length)
  assert.match(published, /@licstart PDF worker license notice @licend/)
  assert.match(published.slice(0, 4096), /pdfjsVersion = 5\.4\.624/)
  assert.equal(await readFile(sourceWorker, 'utf8'), source)
  const { WorkerMessageHandler } = (await import(pathToFileURL(targetWorker).href)) as {
    WorkerMessageHandler(message: string): string
  }
  assert.equal(WorkerMessageHandler('test message'), 'test message')
  assert.deepEqual(await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot), {
    copied: 0,
    pruned: 0,
    unchanged: 3,
    total: 3
  })
})

test('asset sync preserves the generated spreadsheet worker and its public manifest URL', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))
  const worker = 'vendor/xlsx/sheet.worker.js'
  const sourceWorker = path.join(fixture.sourceRoot, worker)
  const targetWorker = path.join(fixture.targetRoot, worker)
  await mkdir(path.dirname(sourceWorker), { recursive: true })
  await mkdir(path.dirname(targetWorker), { recursive: true })
  await writeFile(sourceWorker, 'self.onmessage = () => self.postMessage("stock")')
  await writeFile(targetWorker, 'import("./shared-parser.js")')
  await writeFile(
    path.join(fixture.sourceRoot, 'flyfish-viewer-assets.json'),
    JSON.stringify({ assets: [{ id: 'spreadsheet-worker', to: sourceWorker }] })
  )

  await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot, [], true)
  assert.equal(await readFile(targetWorker, 'utf8'), 'import("./shared-parser.js")')
  const manifest = JSON.parse(
    await readFile(path.join(fixture.targetRoot, 'flyfish-viewer-assets.json'), 'utf8')
  )
  assert.deepEqual(manifest.assets, [{ id: 'spreadsheet-worker', to: targetWorker }])

  await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot)
  assert.match(await readFile(targetWorker, 'utf8'), /stock/)
})

test('omits compatibility assets that the application bundle already emits', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))

  const sourceWorker = path.join(fixture.sourceRoot, 'vendor/pptx/pptx.worker.js')
  const targetWorker = path.join(fixture.targetRoot, 'vendor/pptx/pptx.worker.js')
  await mkdir(path.dirname(sourceWorker), { recursive: true })
  await mkdir(path.dirname(targetWorker), { recursive: true })
  await writeFile(sourceWorker, 'bundled-worker-content')
  await writeFile(targetWorker, 'stale-public-copy')
  await writeFile(
    path.join(fixture.sourceRoot, 'flyfish-viewer-assets.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      assets: [
        { id: 'pdf-cjk-font-fallback', to: path.join(fixture.sourceRoot, 'vendor/pdf/fonts') },
        { id: 'pptx-worker', to: sourceWorker }
      ]
    })}\n`
  )

  const result = await syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot, [
    'vendor/pptx/pptx.worker.js'
  ])
  const manifest = JSON.parse(
    await readFile(path.join(fixture.targetRoot, 'flyfish-viewer-assets.json'), 'utf8')
  ) as { assets: Array<{ id: string }> }

  await assert.rejects(stat(targetWorker))
  assert.deepEqual(
    manifest.assets.map((asset) => asset.id),
    ['pdf-cjk-font-fallback']
  )
  assert.deepEqual(result, { copied: 1, pruned: 1, unchanged: 1, total: 2 })
})

test('rejects excluded paths outside the build output', async (context) => {
  const fixture = await createFixture()
  context.after(() => rm(fixture.root, { recursive: true, force: true }))

  await assert.rejects(
    syncFileViewerAssets(fixture.sourceRoot, fixture.targetRoot, ['../outside.js']),
    /排除资源路径无效/
  )
})

test('only the viewer workers share their public URLs with bundled imports', () => {
  const asset = (file: string) => platformAssetFileName({ originalFileNames: [file] })
  assert.equal(
    asset('node_modules/@file-viewer/ppt/dist/pptjs.worker.js'),
    'vendor/ppt/dist/pptjs.worker.js'
  )
  assert.equal(
    asset('node_modules/@file-viewer/renderer-pdf/dist/vendor/pdfjs/legacy/build/pdf.worker.mjs'),
    'vendor/pdf/pdf.worker.mjs'
  )
  assert.equal(
    asset('node_modules/pdfjs-dist/build/pdf.worker.mjs'),
    'assets/[name]-[hash][extname]'
  )
})

test('PPT deployment keeps declared offline entry points and drops the extra npm browser build', async (t) => {
  const { root, sourceRoot, targetRoot } = await createFixture()
  t.after(() => rm(root, { recursive: true, force: true }))
  const dist = 'vendor/ppt/dist'
  await mkdir(path.join(sourceRoot, dist), { recursive: true })
  const assets = [
    {
      id: 'ppt-runtime-dist',
      to: path.join(sourceRoot, dist),
      sourcePackage: '@file-viewer/ppt',
      sourceVersion: '1.0.2'
    },
    ...['pptjs.mjs', 'pptjs.worker.js', 'manifest.json'].map((file) => ({
      id: file,
      to: path.join(sourceRoot, dist, file)
    }))
  ]
  await writeFile(path.join(sourceRoot, 'flyfish-viewer-assets.json'), JSON.stringify({ assets }))
  for (const [name, content] of Object.entries({
    'pptjs.mjs': 'export const version = 1',
    'pptjs.worker.js': 'self.onmessage = () => {}',
    'manifest.json': '{}',
    'pptjs.browser.js': 'unused',
    'NOTICE.txt': 'license'
  })) {
    await writeFile(path.join(sourceRoot, dist, name), content)
  }
  await syncFileViewerAssets(sourceRoot, targetRoot)
  for (const name of ['pptjs.mjs', 'pptjs.worker.js', 'manifest.json', 'NOTICE.txt'])
    await stat(path.join(targetRoot, dist, name))
  await assert.rejects(stat(path.join(targetRoot, dist, 'pptjs.browser.js')), { code: 'ENOENT' })
  const published = JSON.parse(
    await readFile(path.join(targetRoot, 'flyfish-viewer-assets.json'), 'utf8')
  )
  assert.deepEqual(
    published.assets.map((asset: { id: string }) => asset.id),
    ['pptjs.mjs', 'pptjs.worker.js', 'manifest.json']
  )
})
