import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { auditUi } from '../../scripts/ui-audit'

test('UI audit rejects focus switches destroyed by their own state and permits persistent controls', async () => {
  const temporaryRoot = resolve(tmpdir())
  const fixtureRoot = mkdtempSync(join(temporaryRoot, 'art-focus-lifecycle-'))
  try {
    const directory = join(fixtureRoot, 'src', 'views')
    mkdirSync(directory, { recursive: true })
    const file = join(directory, 'focus.vue')
    writeFileSync(
      file,
      `<template>
      <BusinessWorkspaceFocusToggle v-if="focusMode" v-model="focusMode" />
      <BusinessWorkspaceFocusToggle v-model="workspace.focus" v-if="! (workspace.focus)" />
    </template>`
    )
    const { findings } = await auditUi(fixtureRoot)
    assert.equal(
      findings.filter(({ rule }) => rule === 'interaction/focus-toggle-lifecycle').length,
      2
    )
    writeFileSync(
      file,
      `<template>
      <BusinessWorkspaceFocusToggle v-show="focusMode" v-model="focusMode" />
      <BusinessWorkspaceFocusToggle v-model="workspace.focus" />
      <BusinessWorkspaceFocusToggle v-if="canViewWorkspace" v-model="focusMode" />
    </template>`
    )
    assert.deepEqual((await auditUi(fixtureRoot)).findings, [])
  } finally {
    assert.equal(dirname(resolve(fixtureRoot)), temporaryRoot)
    assert.ok(fixtureRoot.startsWith(join(temporaryRoot, 'art-focus-lifecycle-')))
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})
