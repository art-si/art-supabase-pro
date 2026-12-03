import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import config from '../../tsconfig.json' with { type: 'json' }
import { createModuleTypecheckConfig } from '../../scripts/module-typecheck.mjs'
import { splitRepositoryTypecheckFiles } from '../../scripts/typecheck-repository.mjs'

test('repository typecheck discovers every Vue and TypeScript source in its application roots', () => {
  const root = path.resolve(import.meta.dirname, '../..')
  const extensions = ['.ts', '.tsx', '.mts', '.cts', '.vue']
  const businessRoots = Object.values(config.compilerOptions.paths)
    .flat()
    .filter((pattern) => pattern.startsWith('modules/'))
    .map((pattern) => pattern.replace(/\/\*$/u, ''))
  const sources = ts.sys.readDirectory(root, extensions, config.exclude, ['src', ...businessRoots])
  const included = new Set(ts.sys.readDirectory(root, extensions, config.exclude, config.include))
  assert.deepEqual(
    sources.filter((file) => !included.has(file)),
    []
  )
})

test('module typecheck resolves platform aliases from the physical package and preserves local aliases', () => {
  const applicationRoot = path.resolve('isolated/application')
  const platformRoot = path.resolve(
    'isolated/application/node_modules/.pnpm/platform/node_modules/art-supabase-pro'
  )
  const config = createModuleTypecheckConfig(applicationRoot, platformRoot, {
    paths: {
      '@/*': ['../../src/*', 'node_modules/art-supabase-pro/src/*'],
      '@styles/*': ['node_modules/art-supabase-pro/src/assets/styles/*'],
      '@smis/*': ['src/*']
    }
  })
  assert.equal(config.extends, path.join(applicationRoot, 'tsconfig.json'))
  assert.equal(config.compilerOptions.baseUrl, applicationRoot)
  assert.deepEqual(config.compilerOptions.paths, {
    'art-supabase-pro': [path.join(platformRoot, 'src/types/platform-runtime.d.ts')],
    'art-supabase-pro/*': [path.join(platformRoot, '*')],
    '@/*': [path.join(platformRoot, 'src/*')],
    '@styles/*': [path.join(platformRoot, 'src/assets/styles/*')],
    '@smis/*': ['src/*']
  })
  assert.deepEqual(Object.keys(config.compilerOptions).sort(), ['baseUrl', 'paths'])
})

test('repository typecheck partitions every source root and loads shared types in each project', () => {
  const root = path.resolve('platform-checkout')
  const [layout, store, declarations, tmsView, tmsTypes, mdmView] = [
    'src/views/layout.vue',
    'src/store/index.ts',
    'src/env.d.ts',
    'modules/art-supabase-tms/src/views/order.vue',
    'modules/art-supabase-tms/src/types/api.d.ts',
    'modules/art-supabase-mdm/src/views/customer.vue'
  ].map((file) => path.resolve(root, file))
  const roots = [layout, store, declarations, tmsView, tmsTypes, mdmView]

  const projects = splitRepositoryTypecheckFiles(root, roots)
  assert.deepEqual(projects, [
    { project: 'platform', fileNames: [layout, store, declarations, tmsTypes] },
    { project: 'art-supabase-tms', fileNames: [store, declarations, tmsView, tmsTypes] },
    { project: 'art-supabase-mdm', fileNames: [store, declarations, tmsTypes, mdmView] }
  ])
  assert.deepEqual(new Set(projects.flatMap(({ fileNames }) => fileNames)), new Set(roots))
})
