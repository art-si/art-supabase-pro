import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { promisify } from 'node:util'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const runFile = promisify(execFile)
const typescriptArgs = process.env.REPOSITORY_FIXTURE_TSX
  ? [process.env.REPOSITORY_FIXTURE_TSX]
  : ['--experimental-strip-types']

test(
  'publish pins child revisions, commits module docs, and keeps host docs out of the root commit',
  { timeout: 300_000 },
  async (t) => {
    const sandbox = mkdtempSync(join(tmpdir(), 'art-repository-publish-'))
    const root = join(sandbox, 'workspace')
    const child = join(root, 'modules/fixture-child')
    const rootRemote = join(sandbox, 'root.git')
    const childRemote = join(sandbox, 'child.git')
    const artifacts = resolve(projectRoot, '.artifacts/repo-publish')
    mkdirSync(artifacts, { recursive: true })
    const artifact = join(artifacts, `workflow-regression-${process.pid}-${Date.now()}`)
    // Explicitly selecting the archived script lets the same behavioral assertion
    // demonstrate the regression before a fix; normal runs always copy production.
    const workflowSource = resolve(
      process.env.REPOSITORY_WORKFLOW_PUBLISH_TEST_SOURCE ||
        join(projectRoot, 'scripts/repository-workflow.ts')
    )
    const evidence: Record<string, unknown> = { sandbox, workflowSource }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      npm_execpath: join(root, 'scripts/fixture-pnpm.mjs'),
      GIT_CONFIG_GLOBAL: join(sandbox, 'gitconfig'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: 'protocol.allow',
      GIT_CONFIG_VALUE_0: 'never',
      GIT_CONFIG_KEY_1: 'protocol.file.allow',
      GIT_CONFIG_VALUE_1: 'always'
    }
    const git = async (cwd: string, args: string[]) =>
      (
        await runFile('git', args, {
          cwd,
          env,
          encoding: 'utf8',
          timeout: 30_000,
          windowsHide: true,
          signal: t.signal
        })
      ).stdout.trim()
    const runNode = (args: string[]) =>
      runFile(process.execPath, args, {
        cwd: root,
        env,
        encoding: 'utf8',
        timeout: 120_000,
        windowsHide: true,
        signal: t.signal
      })
    try {
      writeFileSync(
        join(sandbox, 'gitconfig'),
        [
          '[user]',
          '  name = Publish fixture',
          '  email = publish-fixture@example.invalid',
          '[commit]',
          '  gpgSign = false',
          '[core]',
          '  autocrlf = false',
          '  hooksPath = ' + JSON.stringify(join(sandbox, 'no-hooks'))
        ].join('\n') + '\n'
      )
      await git(sandbox, ['init', '--quiet', '--bare', '--initial-branch=main', rootRemote])
      await git(sandbox, ['init', '--quiet', '--bare', '--initial-branch=main', childRemote])
      await git(sandbox, ['init', '--quiet', '--initial-branch=main', child])
      writeFileSync(
        join(child, 'package.json'),
        JSON.stringify({
          name: 'fixture-child',
          version: '1.0.0',
          type: 'module',
          scripts: { build: 'vite build' }
        })
      )
      writeFileSync(join(child, 'source.ts'), 'export const childValue = 1\n')
      await git(child, ['add', '--all'])
      await git(child, ['commit', '--quiet', '-m', 'initial child'])
      await git(child, ['remote', 'add', 'origin', childRemote])
      await git(child, ['push', '--quiet', '--set-upstream', 'origin', 'main'])
      await git(sandbox, ['init', '--quiet', '--initial-branch=main', root])
      mkdirSync(join(root, 'scripts/lib'), { recursive: true })
      mkdirSync(join(root, 'supabase/functions/ai-project-planner'), { recursive: true })
      for (const name of [
        'cloudbase-modules.mjs',
        'generate-ai-project-snapshot.ts',
        'hosted-module-dependencies.mjs',
        'lib/git-submodule-paths.mjs',
        'manage-modules.ts'
      ])
        copyFileSync(join(projectRoot, 'scripts', name), join(root, 'scripts', name))
      copyFileSync(workflowSource, join(root, 'scripts/repository-workflow.ts'))
      writeFileSync(
        join(root, 'package.json'),
        JSON.stringify({
          name: 'publish-root-fixture',
          version: '1.0.0',
          type: 'module',
          scripts: {
            build: 'vite build',
            'snapshot:ai': 'tsx scripts/generate-ai-project-snapshot.ts'
          }
        })
      )
      writeFileSync(join(root, '.gitignore'), 'node_modules/\n.artifacts/\ndocs/\n')
      writeFileSync(
        join(root, '.gitmodules'),
        '[submodule "fixture-child"]\n\tpath = modules/fixture-child\n\turl = https://gitee.com/art-si/fixture-child.git\n\tbranch = main\n'
      )
      writeFileSync(join(root, 'source.ts'), 'export const rootValue = 1\n')
      writeFileSync(join(root, 'supabase/functions/ai-project-planner/index.ts'), 'export {}\n')
      writeFileSync(
        join(root, 'scripts/fixture-pnpm.mjs'),
        [
          "import { mkdirSync, writeFileSync } from 'node:fs'",
          "import { resolve } from 'node:path'",
          "import { execFileSync } from 'node:child_process'",
          "const args = process.argv.slice(2).filter(arg => arg !== '--config.verify-deps-before-run=warn')",
          "if (args.length !== 2 || args[0] !== 'run') throw new Error('Unexpected package-manager command: ' + args.join(' '))",
          "if (args[1] === 'build') {",
          "  mkdirSync('docs', { recursive: true })",
          "  writeFileSync('docs/index.html', '<!doctype html><title>Isolated publish build</title>')",
          "} else if (args[1] === 'snapshot:ai') {",
          `  execFileSync(process.execPath, [...${JSON.stringify(typescriptArgs)}, resolve('scripts/generate-ai-project-snapshot.ts')], { stdio: 'inherit' })`,
          "} else throw new Error('Unexpected package-manager task: ' + args[1])"
        ].join('\n')
      )
      await git(root, ['add', '--all'])
      await runNode(['scripts/cloudbase-modules.mjs', 'write'])
      const modulesFile = join(root, '.gitmodules')
      const modulesConfig = readFileSync(modulesFile, 'utf8')
      writeFileSync(
        modulesFile,
        modulesConfig.replace('path = modules/fixture-child', 'path = ../outside')
      )
      try {
        await assert.rejects(runNode([...typescriptArgs, 'scripts/manage-modules.ts', 'status']), {
          code: 1,
          stderr: /超出允许目录/
        })
        const checkedManifest = await runNode(['scripts/cloudbase-modules.mjs', 'check'])
        assert.match(checkedManifest.stdout, /Verified 1 pinned module revisions/)
      } finally {
        writeFileSync(modulesFile, modulesConfig)
      }
      await runNode([...typescriptArgs, 'scripts/generate-ai-project-snapshot.ts'])
      await git(root, ['add', '--all'])
      await git(root, ['commit', '--quiet', '-m', 'initial root'])
      await git(root, ['remote', 'add', 'origin', rootRemote])
      await git(root, ['push', '--quiet', '--set-upstream', 'origin', 'main'])

      const originalChild = await git(child, ['rev-parse', 'HEAD'])
      writeFileSync(join(child, 'source.ts'), 'export const childValue = 2\n')
      writeFileSync(join(root, 'source.ts'), 'export const rootValue = 2\n')
      const published = await runNode([
        ...typescriptArgs,
        'scripts/repository-workflow.ts',
        'publish',
        'test: publish isolated root and child'
      ])
      writeFileSync(`${artifact}.log`, `${published.stdout || ''}${published.stderr || ''}`)
      evidence.publishExit = 0
      const rootHead = await git(root, ['rev-parse', 'HEAD'])
      const childHead = await git(child, ['rev-parse', 'HEAD'])
      assert.notEqual(childHead, originalChild)
      assert.equal(
        (await git(root, ['ls-remote', 'origin', 'refs/heads/main'])).split(/\s+/)[0],
        rootHead
      )
      assert.equal(
        (await git(child, ['ls-remote', 'origin', 'refs/heads/main'])).split(/\s+/)[0],
        childHead
      )
      assert.equal(await git(root, ['rev-parse', ':modules/fixture-child']), childHead)
      assert.ok(existsSync(join(root, 'docs/index.html')))
      assert.equal(await git(root, ['ls-files', '--', 'docs']), '')
      assert.equal(await git(child, ['ls-files', '--', 'docs/index.html']), 'docs/index.html')
      const recorded: unknown = JSON.parse(
        readFileSync(join(root, 'scripts/cloudbase-modules.json'), 'utf8')
      )
      assert.deepEqual(recorded, [
        {
          path: 'modules/fixture-child',
          url: 'https://gitee.com/art-si/fixture-child.git',
          ref: childHead
        }
      ])
      const checked = await runNode([
        ...typescriptArgs,
        'scripts/generate-ai-project-snapshot.ts',
        '--check'
      ])
      evidence.snapshotExit = 0
      evidence.snapshotOutput = `${checked.stdout || ''}${checked.stderr || ''}`
      evidence.rootHead = rootHead
      evidence.childHead = childHead
      evidence.rootStatus = await git(root, [
        'status',
        '--porcelain=v1',
        '--untracked-files=all',
        '--ignore-submodules=none'
      ])
      evidence.childStatus = await git(child, ['status', '--porcelain=v1', '--untracked-files=all'])
      assert.match(checked.stdout, /项目快照有效/)
      assert.equal(evidence.rootStatus, '')
      assert.equal(evidence.childStatus, '')

      // A clean child with a committed but unpushed revision must reach its remote first.
      writeFileSync(join(child, 'source.ts'), 'export const childValue = 3\n')
      await git(child, ['add', 'source.ts'])
      await git(child, ['commit', '--quiet', '-m', 'committed child revision'])
      const committedChild = await git(child, ['rev-parse', 'HEAD'])
      assert.notEqual(committedChild, childHead)
      assert.equal(await git(child, ['status', '--porcelain=v1', '--untracked-files=all']), '')
      await runNode([
        ...typescriptArgs,
        'scripts/repository-workflow.ts',
        'publish',
        'test: push committed child before root'
      ])
      evidence.republishExit = 0
      assert.equal(
        (await git(child, ['ls-remote', 'origin', 'refs/heads/main'])).split(/\s+/)[0],
        committedChild
      )
      assert.equal(await git(root, ['rev-parse', ':modules/fixture-child']), committedChild)
      assert.equal(await git(root, ['ls-files', '--', 'docs']), '')
    } finally {
      writeFileSync(`${artifact}.json`, `${JSON.stringify(evidence, null, 2)}\n`)
      // Only the unique mkdtemp directory directly inside the resolved OS temp root
      // may be recursively removed; no shell traversal or dependency junction exists.
      const target = realpathSync(sandbox)
      assert.equal(dirname(target), realpathSync(tmpdir()))
      assert.ok(basename(target).startsWith('art-repository-publish-'))
      rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    }
  }
)
