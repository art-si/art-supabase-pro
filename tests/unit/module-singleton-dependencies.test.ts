import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { hostedApplicationSourceDirectories } from '../../scripts/hosted-module-dependencies.mjs'
import { createModuleViteConfig } from '../../scripts/module-vite-config.mjs'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const dependencies = { vue: '^3.5.43', pinia: '4.0.3', 'vue-router': '^5.4.0' }

test('standalone config prebundles the focused CommonJS entries used by screen lock', async () => {
  const source = await readFile(
    path.join(projectRoot, 'src/components/core/layouts/art-screen-lock/index.vue'),
    'utf8'
  )
  const entries = [...source.matchAll(/import \w+ from '(crypto-js\/[^']+)'/g)].map(
    (match) => match[1]
  )
  assert.equal(entries.length, 2)
  for (const applicationRoot of [projectRoot, path.join(projectRoot, 'modules/art-supabase-wms')]) {
    const config = await createModuleViteConfig({
      appCode: 'wms',
      applicationRoot,
      defaultPort: 3026,
      mode: 'e2e',
      platformRoot: projectRoot
    })
    for (const entry of entries) {
      const resolved = config.optimizeDeps?.include?.filter(
        (dependency) => dependency === entry || dependency === `art-supabase-pro > ${entry}`
      )
      assert.equal(
        resolved?.length,
        1,
        `${applicationRoot}: missing explicit prebundle for ${entry}`
      )
    }
  }
})

test('module audit rejects missing framework singletons even for auto-imported hooks', async () => {
  const parent = path.join(projectRoot, '.artifacts/unit-module-singletons')
  await mkdir(parent, { recursive: true })
  const directory = await mkdtemp(path.join(parent, 'audit-'))
  const writeJson = (filename: string, value: object) =>
    writeFile(path.join(directory, filename), JSON.stringify(value))
  const run = () =>
    spawnSync(
      process.execPath,
      [
        '--import',
        import.meta.resolve('tsx'),
        path.join(projectRoot, 'scripts/audit-module-dependencies.ts')
      ],
      { cwd: directory, encoding: 'utf8', timeout: 120_000 }
    )
  try {
    await mkdir(path.join(directory, 'patches'))
    await writeJson('package.json', { type: 'module', files: [], dependencies })
    await writeJson('tsconfig.shared.json', {
      compilerOptions: { paths: { '@model/*': ['./src/*'] } }
    })
    await writeFile(path.join(directory, 'pnpm-workspace.yaml'), '')
    const consumer = { dependencies: { 'art-supabase-pro': 'file:../platform.tgz' } }
    const shared = "publicHoistPattern:\n  - 'vue'\n  - 'pinia'\n  - 'vue-router'\n"
    for (const source of Object.values(hostedApplicationSourceDirectories)) {
      const moduleRoot = path.dirname(source)
      await mkdir(path.join(directory, source), { recursive: true })
      await writeJson(path.join(moduleRoot, 'package.json'), consumer)
      await writeFile(path.join(directory, moduleRoot, 'pnpm-workspace.yaml'), shared)
      await writeJson(path.join(moduleRoot, 'tsconfig.json'), {
        extends: '../../tsconfig.shared.json',
        include: ['src/**/*.ts']
      })
      await writeFile(
        path.join(directory, source, 'probe.ts'),
        "import type { Entry } from '@model/entry'\nconst route = useRoute()\nconst state = storeToRefs(store)\nvoid [route, state]\n"
      )
    }
    const complete = run()
    assert.ifError(complete.error)
    assert.equal(complete.status, 0, complete.stderr)
    assert.match(complete.stdout, /模块依赖审计通过/)

    const pmisManifest = 'modules/art-supabase-pmis/package.json'
    const pmisWorkspace = path.join(directory, 'modules/art-supabase-pmis/pnpm-workspace.yaml')
    await writeFile(pmisWorkspace, "publicHoistPattern:\n  - 'vue'\n  - '*'\n  - 'unprovided'\n")
    await writeJson(pmisManifest, { ...consumer, peerDependencies: { vue: dependencies.vue } })
    const missing = run()
    assert.ifError(missing.error)
    assert.equal(missing.status, 1, missing.stdout)
    const stderr = missing.stderr.replaceAll('\\', '/')
    assert.match(stderr, /art-supabase-pmis: 独立应用缺少共享单例依赖 pinia/)
    assert.match(stderr, /art-supabase-pmis: 独立应用缺少共享单例依赖 vue-router/)

    assert.match(stderr, /重复声明 Pro 公共依赖 vue/)
    assert.match(stderr, /publicHoistPattern 只允许精确的包名/)
    assert.match(stderr, /Pro 未提供公共依赖 unprovided/)

    await writeJson(pmisManifest, consumer)
    await writeFile(pmisWorkspace, shared)
    const restored = run()
    assert.ifError(restored.error)
    assert.equal(restored.status, 0, restored.stderr)
    assert.match(restored.stdout, /模块依赖审计通过/)
    assert.deepEqual(
      JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8')).dependencies,
      dependencies
    )
  } finally {
    const target = await realpath(directory)
    assert.equal(path.dirname(target), await realpath(parent))
    await rm(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 })
  }
})
