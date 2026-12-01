// @ts-check

import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { typecheckProject } from './module-typecheck.mjs'

/** @param {string} root @param {readonly string[]} fileNames */
export function splitRepositoryTypecheckFiles(root, fileNames) {
  const files = fileNames.map((fileName) => {
    const projectPath = relative(root, fileName)
    const [directory, module] = projectPath.split(sep)
    return {
      fileName,
      project: directory === 'modules' && module ? module : 'platform',
      // The platform store entry loads the Pinia persistence type augmentation.
      shared: /\.d\.[cm]?ts$/u.test(projectPath) || projectPath === join('src', 'store', 'index.ts')
    }
  })

  return Array.from(new Set(files.map(({ project }) => project)), (project) => ({
    project,
    fileNames: files
      .filter((file) => file.project === project || file.shared)
      .map(({ fileName }) => fileName)
  }))
}

/** @param {string} root @param {readonly string[]} requestedProjects */
function typecheckRepository(root, requestedProjects) {
  const configPath = join(root, 'tsconfig.json')
  const require = createRequire(join(root, 'package.json'))
  const compilerPath = require.resolve('vue-tsc/bin/vue-tsc.js')
  const configResult = spawnSync(
    process.execPath,
    [compilerPath, '--project', configPath, '--showConfig'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit']
    }
  )
  if (configResult.error) throw configResult.error
  if (configResult.status !== 0) {
    process.stderr.write(configResult.stdout)
    return 1
  }

  /** @type {unknown} */
  const config = JSON.parse(configResult.stdout)
  if (
    !config ||
    typeof config !== 'object' ||
    !('files' in config) ||
    !Array.isArray(config.files) ||
    !config.files.length ||
    !config.files.every((file) => typeof file === 'string')
  ) {
    throw new Error('vue-tsc did not report any TypeScript or Vue source files')
  }
  const allProjects = splitRepositoryTypecheckFiles(
    root,
    config.files.map((file) => resolve(root, file))
  )
  const available = allProjects.map(({ project }) => project)
  const unknownProjects = requestedProjects.filter((project) => !available.includes(project))
  if (unknownProjects.length) {
    console.error(`[typecheck] Unknown projects ${unknownProjects.join(', ')}`)
    console.error(`[typecheck] Available projects ${available.join(', ')}`)
    return 1
  }
  const projects = requestedProjects.length
    ? allProjects.filter(({ project }) => requestedProjects.includes(project))
    : allProjects
  const failures = []
  for (const [index, { project, fileNames }] of projects.entries()) {
    console.log(`[typecheck] ${index + 1}/${projects.length} ${project}`)
    const status = typecheckProject(root, { extends: configPath, files: fileNames, include: [] })
    if (status !== 0) failures.push(project)
  }

  if (failures.length) {
    console.error(`[typecheck] Failed ${failures.join(', ')}`)
    return 1
  }
  const files = new Set(projects.flatMap(({ fileNames }) => fileNames))
  console.log(`[typecheck] Passed ${projects.length} projects and ${files.size} files`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = typecheckRepository(resolve(import.meta.dirname, '..'), process.argv.slice(2))
}
