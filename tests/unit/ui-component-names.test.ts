import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { auditSharedReuse } from '../../scripts/audit-shared-reuse'
import { auditUi } from '../../scripts/ui-audit'

test('UI audit rejects duplicate component identities across repositories and ignores comments', async () => {
  const temporaryRoot = resolve(tmpdir())
  const fixtureRoot = mkdtempSync(join(temporaryRoot, 'art-component-names-'))
  try {
    mkdirSync(join(fixtureRoot, 'src'), { recursive: true })
    mkdirSync(join(fixtureRoot, 'modules', 'demo', 'src'), { recursive: true })
    writeFileSync(
      join(fixtureRoot, 'src', 'page.vue'),
      `<template><p>测试页面</p></template>
<script setup lang="ts">
// defineOptions({ name: 'CommentOnly' })
defineOptions({ inheritAttrs: false, name: 'BusinessWorkspace' })
</script>`
    )
    const moduleFile = join(fixtureRoot, 'modules', 'demo', 'src', 'page.vue')
    writeFileSync(
      moduleFile,
      `<template><p>测试页面</p></template>
<script setup lang="ts">
defineOptions({ 'name': 'BusinessWorkspace' })
</script>`
    )
    const { findings: duplicateNames } = await auditUi(fixtureRoot)
    assert.ok(
      duplicateNames.some(
        ({ rule, excerpt }) =>
          rule === 'naming/unique-component-name' && excerpt.includes('BusinessWorkspace')
      )
    )
    writeFileSync(
      moduleFile,
      `<template><p>测试页面</p></template>
<script setup lang="ts">
// defineOptions({ name: 'BusinessWorkspace' })
defineOptions({ name: 'DistinctWorkspace' })
</script>`
    )
    assert.deepEqual((await auditUi(fixtureRoot)).findings, [])
    writeFileSync(
      moduleFile,
      `<template><p>测试页面</p></template>
<script setup lang="ts">
defineOptions({ name: 'business-workspace' })
</script>`
    )
    const { findings: invalidNames } = await auditUi(fixtureRoot)
    assert.ok(
      invalidNames.some(
        ({ rule, excerpt }) =>
          rule === 'naming/pascal-case-component-name' && excerpt === 'business-workspace'
      )
    )
    writeFileSync(moduleFile, '<template><p>测试页面</p></template>')
    const invalidFile = join(fixtureRoot, 'modules', 'demo', 'src', 'BusinessPanel.vue')
    writeFileSync(invalidFile, '<template><p>测试页面</p></template>')
    const { findings: invalidFiles } = await auditUi(fixtureRoot)
    assert.ok(
      invalidFiles.some(
        ({ rule, file }) =>
          rule === 'naming/kebab-case-vue-file' && file === 'modules/demo/src/BusinessPanel.vue'
      )
    )
    unlinkSync(invalidFile)
    for (const root of ['src', join('modules', 'demo', 'src')])
      writeFileSync(join(fixtureRoot, root, 'App.vue'), '<template><p>应用入口</p></template>')
    assert.deepEqual((await auditUi(fixtureRoot)).findings, [])
    const nestedApp = join(fixtureRoot, 'src', 'components', 'App.vue')
    mkdirSync(dirname(nestedApp), { recursive: true })
    writeFileSync(nestedApp, '<template><p>业务组件</p></template>')
    const { findings: invalidNestedRoots } = await auditUi(fixtureRoot)
    assert.ok(
      invalidNestedRoots.some(
        ({ rule, file }) =>
          rule === 'naming/kebab-case-vue-file' && file === 'src/components/App.vue'
      )
    )
    unlinkSync(nestedApp)
    // A module without source is optional; an unreadable source must never count as audited.
    const brokenModule = join(fixtureRoot, 'modules', 'broken')
    mkdirSync(brokenModule)
    writeFileSync(moduleFile, '<template><p>测试页面</p></template>')
    writeFileSync(join(brokenModule, 'src'), 'not a source directory')
    await assert.rejects(auditUi(fixtureRoot), { code: 'ENOTDIR' })
    await assert.rejects(auditSharedReuse(fixtureRoot), { code: 'ENOTDIR' })
    unlinkSync(join(brokenModule, 'src'))
    writeFileSync(join(brokenModule, 'tsconfig.json'), '{ invalid config')
    await assert.rejects(auditSharedReuse(fixtureRoot), SyntaxError)
  } finally {
    assert.equal(dirname(resolve(fixtureRoot)), temporaryRoot)
    assert.ok(fixtureRoot.startsWith(join(temporaryRoot, 'art-component-names-')))
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})
