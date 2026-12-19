import test from 'node:test'
import assert from 'node:assert/strict'
import { createMenuEditorItems } from '../../src/views/system/menu/modules/menu-fields'

const page = {
  type: 'menu' as const,
  id: 'items',
  name: 'Items',
  title: '库存商品',
  path: '/stock/items',
  component: '/demo/stock/items',
  parentId: 'stock',
  icon: '',
  sort: 1,
  isEnable: true,
  isHide: false,
  fixedTab: false,
  keepAlive: false
}

test('menu forms share the complete definition and behavior tabs independently of write access', () => {
  const editable = createMenuEditorItems(page)
  const locked = createMenuEditorItems(page, {
    route: { readonly: true },
    disabled: ['isEnable', 'isHide']
  })
  const keys = editable.map((item) => item.key)
  assert.deepEqual(keys, [
    'type',
    'basicSection',
    'parentId',
    'title',
    'name',
    'path',
    'component',
    'icon',
    'sort',
    'behaviorSection',
    'isEnable',
    'keepAlive',
    'isHide',
    'fixedTab'
  ])
  assert.deepEqual(
    locked.map((item) => item.key),
    keys
  )
  for (const key of ['name', 'path', 'component']) {
    assert.equal(locked.find((item) => item.key === key)?.props?.readonly, true)
    assert.ok(!editable.find((item) => item.key === key)?.props?.readonly)
  }
  assert.equal(locked.find((item) => item.key === 'isEnable')?.props?.disabled, true)
  assert.equal(locked.find((item) => item.key === 'parentId')?.props?.disabled, true)
})
