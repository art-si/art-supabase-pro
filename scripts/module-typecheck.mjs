import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

export function createModuleTypecheckConfig(applicationRoot, platformRoot, compilerOptions) {
  const paths = { ...compilerOptions.paths }
  // Joint development must use the same package for global DTOs and deep
  // imports as it uses for @/ source imports, rather than mixing two revisions.
  paths['art-supabase-pro'] = [path.join(platformRoot, 'src/types/platform-runtime.d.ts')]
  paths['art-supabase-pro/*'] = [path.join(platformRoot, '*')]
  const packagePrefix = 'node_modules/art-supabase-pro/'
  for (const [alias, alternatives] of Object.entries(paths)) {
    const platformPath = alternatives.find((candidate) => candidate.startsWith(packagePrefix))
    if (platformPath) {
      paths[alias] = [path.join(platformRoot, platformPath.slice(packagePrefix.length))]
    }
  }
  return {
    extends: path.join(applicationRoot, 'tsconfig.json'),
    compilerOptions: { baseUrl: compilerOptions.baseUrl ?? applicationRoot, paths }
  }
}

export function typecheckProject(projectRoot, config) {
  const require = createRequire(path.join(projectRoot, 'package.json'))
  const directory = path.join(projectRoot, '.artifacts')
  mkdirSync(directory, { recursive: true })
  const temporaryConfig = path.join(directory, `module-typecheck-${randomUUID()}.json`)
  writeFileSync(temporaryConfig, JSON.stringify(config), { flag: 'wx' })
  try {
    const result = spawnSync(
      process.execPath,
      [
        '--max-semi-space-size=8',
        require.resolve('vue-tsc/bin/vue-tsc.js'),
        '--project',
        temporaryConfig,
        '--noEmit',
        '--pretty',
        'false'
      ],
      { cwd: projectRoot, stdio: 'inherit' }
    )
    if (result.error) throw result.error
    if (result.signal) console.error(`[typecheck] vue-tsc exited on ${result.signal}`)
    return result.status ?? 1
  } finally {
    unlinkSync(temporaryConfig)
  }
}

export function typecheckModule({ applicationRoot, platformRoot }) {
  const require = createRequire(path.join(applicationRoot, 'package.json'))
  const ts = require('typescript')
  const configPath = path.join(applicationRoot, 'tsconfig.json')
  const source = ts.readConfigFile(configPath, ts.sys.readFile)
  const parsed = source.error
    ? { errors: [source.error] }
    : ts.parseJsonConfigFileContent(source.config, ts.sys, applicationRoot)
  if (parsed.errors.length) {
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(parsed.errors, {
        getCanonicalFileName: (file) => file,
        getCurrentDirectory: () => applicationRoot,
        getNewLine: () => '\n'
      })
    )
  }
  return typecheckProject(
    applicationRoot,
    createModuleTypecheckConfig(applicationRoot, platformRoot, parsed.options)
  )
}
