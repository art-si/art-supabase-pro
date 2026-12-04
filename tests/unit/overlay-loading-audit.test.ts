import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { auditUi } from '../../scripts/ui-audit'

test('UI audit enforces loading owners and safe reads of public overlay state', async () => {
  const temporaryRoot = resolve(tmpdir())
  const fixtureRoot = mkdtempSync(join(temporaryRoot, 'art-overlay-loading-'))
  const directory = join(fixtureRoot, 'src', 'views')
  try {
    mkdirSync(directory, { recursive: true })
    const file = join(directory, 'loading-owner.vue')
    writeFileSync(
      file,
      `<template>
        <ArtDrawer><template #header><strong>标题</strong></template><div><ArtAsyncState :loading="busy" /></div></ArtDrawer>
        <ArtDialog><template #default><ArtOverlayLoading :loading="busy" /></template></ArtDialog>
      </template>`
    )
    const { findings: invalidLoading } = await auditUi(fixtureRoot)
    assert.equal(
      invalidLoading.filter(({ rule }) => rule === 'feedback/whole-overlay-loading-owner').length,
      2
    )
    writeFileSync(
      file,
      `<template>
        <ArtDrawer :loading="busy"><ArtAsyncState :error="error" /></ArtDrawer>
        <ArtDialog :loading="busy"><ArtAsyncState :empty="empty" empty-description="请重新选择记录后重试。" /></ArtDialog>
        <ArtDrawer><div><p>独立区域</p><ArtSectionCard :loading="rowsLoading" /></div></ArtDrawer>
        <ArtDrawer><div><p>筛选</p><ArtAsyncState :loading="rowsLoading" /></div></ArtDrawer>
      </template>`
    )
    assert.deepEqual((await auditUi(fixtureRoot)).findings, [])
    writeFileSync(
      file,
      `<template><ArtDialog ref="modal" /><ArtDrawer :ref="slide" /></template>
      <script setup lang="ts">
        const modal = ref<ArtDialogExpose<void>>()
        const slide = shallowRef<ArtDrawerExpose>()
        const shown = modal.value?.visible.value
        const full = modal.value?.fullscreen.value
        const busy = slide.value?.loading.value
        const confirming = slide.value?.confirmLoading.value
      </script>`
    )
    const { findings: invalidState } = await auditUi(fixtureRoot)
    assert.equal(
      invalidState.filter(({ rule }) => rule === 'quality/no-double-unref-overlay-state').length,
      4
    )
    writeFileSync(
      file,
      `<template><ArtDialog ref="modal" /><ArtDrawer ref="slide" /></template>
      <script setup lang="ts">
        const modal = ref<ArtDialogExpose<void>>()
        const slide = shallowRef<ArtDrawerExpose>()
        const shown = unref(modal.value?.visible)
        const busy = unref(slide.value?.loading)
        const local = ref<{ visible: Ref<boolean> }>()
        const nestedState = local.value?.visible.value
        function opened(api: ArtDialogExpose) { return api.visible.value }
        const cachedApi = shallowRef<ArtDialogExpose>()
        const internalState = cachedApi.value?.visible.value
        const example = 'modal.value?.visible.value'
        // modal.value?.fullscreen.value
      </script>`
    )
    assert.deepEqual((await auditUi(fixtureRoot)).findings, [])
  } finally {
    assert.equal(dirname(resolve(fixtureRoot)), temporaryRoot)
    assert.ok(fixtureRoot.startsWith(join(temporaryRoot, 'art-overlay-loading-')))
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})

test('UI audit rejects skeleton strips among overlay siblings and preserves page skeletons', async () => {
  const temporaryRoot = resolve(tmpdir())
  const fixtureRoot = mkdtempSync(join(temporaryRoot, 'art-overlay-loading-'))
  const directory = join(fixtureRoot, 'src', 'views')
  try {
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      join(directory, 'overlay-skeleton.vue'),
      `<template>
      <ArtDialog><div><p>业务表单</p><ArtAsyncState :loading="busy" loading-mode="skeleton" /></div></ArtDialog>
      <ArtDrawer><div><p>详情</p><ElSkeleton :rows="2" /></div></ArtDrawer>
      <section><ElSkeleton :rows="4" /></section>
    </template>`
    )
    const { findings } = await auditUi(fixtureRoot)
    assert.equal(
      findings.filter(({ rule }) => rule === 'feedback/use-overlay-shared-loading').length,
      2
    )
  } finally {
    assert.equal(dirname(resolve(fixtureRoot)), temporaryRoot)
    assert.ok(fixtureRoot.startsWith(join(temporaryRoot, 'art-overlay-loading-')))
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})
