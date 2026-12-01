import assert from 'node:assert/strict'
import test from 'node:test'
import { defineComponent } from 'vue'
import { useLazyComponent } from '../../src/hooks/core/useLazyComponent'

test('lazy component loads once and remains reusable', async () => {
  const expected = defineComponent({ name: 'LazyTestComponent' })
  let loadCount = 0
  const lazyComponent = useLazyComponent(async () => {
    loadCount += 1
    return { default: expected }
  })

  assert.equal(lazyComponent.component.value, undefined)
  await lazyComponent.load()
  await lazyComponent.load()

  assert.equal(lazyComponent.component.value, expected)
  assert.equal(loadCount, 1)
})

test('concurrent opens share one component load and wait for mounting', async () => {
  const expected = defineComponent({ name: 'ConcurrentLazyTestComponent' })
  const { promise, resolve } = Promise.withResolvers<{ default: typeof expected }>()
  let loadCount = 0
  const lazyComponent = useLazyComponent(() => {
    loadCount += 1
    return promise
  })

  const first = lazyComponent.load()
  const second = lazyComponent.load()
  assert.equal(loadCount, 1)
  assert.equal(lazyComponent.component.value, undefined)
  resolve({ default: expected })
  await Promise.all([first, second])
  assert.equal(lazyComponent.component.value, expected)
})

test('a failed load rejects every opener and can be retried', async () => {
  const expected = defineComponent({ name: 'RetryLazyTestComponent' })
  const failure = new Error('component unavailable')
  let loadCount = 0
  const lazyComponent = useLazyComponent(async () => {
    loadCount += 1
    if (loadCount === 1) throw failure
    return { default: expected }
  })

  const results = await Promise.allSettled([lazyComponent.load(), lazyComponent.load()])
  assert.deepEqual(results, [
    { status: 'rejected', reason: failure },
    { status: 'rejected', reason: failure }
  ])
  assert.equal(lazyComponent.component.value, undefined)
  await lazyComponent.load()
  assert.equal(loadCount, 2)
  assert.equal(lazyComponent.component.value, expected)
})

test('concurrent opens also share synchronous loader failures', async () => {
  const expected = defineComponent({ name: 'SyncRetryLazyTestComponent' })
  const failure = new Error('component loader threw before returning a promise')
  let calls = 0
  const lazyComponent = useLazyComponent(() => {
    if (++calls === 1) throw failure
    return Promise.resolve({ default: expected })
  })

  await Promise.all([
    assert.rejects(lazyComponent.load(), failure),
    assert.rejects(lazyComponent.load(), failure)
  ])
  assert.equal(calls, 1)
  await lazyComponent.load()
  assert.equal(calls, 2)
  assert.equal(lazyComponent.component.value, expected)
})
