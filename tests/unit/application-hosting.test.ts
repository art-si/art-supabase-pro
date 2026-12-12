import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveHostedApplicationCodes } from '../../src/config/application'
import { resolveApplicationLanding } from '../../src/router/core/application-menu'

test('the host adopts new authorized codes in server order without mounting external or closed applications', () => {
  const apps = [
    { code: 'qa-new' },
    { code: 'portal', appType: 'external' },
    { code: 'off', available: false },
    { code: 'foreign', appType: 'standalone' },
    { code: 'platform' }
  ] as const
  assert.deepEqual(resolveHostedApplicationCodes('platform', apps), ['qa-new', 'platform'])
  assert.deepEqual(resolveHostedApplicationCodes('foreign', apps), ['foreign'])
  assert.deepEqual(resolveHostedApplicationCodes('other', apps), [])
  assert.deepEqual(resolveHostedApplicationCodes('platform', []), [])
})

test('a default menu follows its id and falls back to a visible leaf across several roots', () => {
  const item = {
    name: 'First',
    id: 'one',
    path: '/stable/first',
    component: '/dashboard/console',
    meta: { title: '首页' }
  }
  const roots = [
    {
      ...item,
      id: 'folder',
      type: 'folder',
      children: [{ ...item, id: 'hidden', meta: { title: '隐藏', isHide: true } }, item]
    },
    { ...item, path: '/old/path', id: 'two', name: 'Second' }
  ]
  assert.equal(resolveApplicationLanding(roots, 'two'), '/old/path')
  assert.equal(resolveApplicationLanding(roots, 'hidden'), '/stable/first')
  assert.equal(resolveApplicationLanding(roots, 'unauthorized'), '/stable/first')
  assert.equal(resolveApplicationLanding([{ ...item, type: 'folder' }]), '')
})
