import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveMenuOrderSource } from '../../src/views/system/menu/order-source'
import {
  buildMenuEditOrderUpdates,
  buildMenuTreeOrderUpdates,
  buildSiblingOrderUpdates,
  filterMenuParentTree,
  isMenuParentAvailable
} from '../../src/views/system/menu/modules/menu-order'

const tree = [
  {
    id: 'root-a',
    sort: 1,
    children: [
      { id: 'a-1', parentId: 'root-a', sort: 1 },
      { id: 'a-2', parentId: 'root-a', sort: 2 },
      { id: 'a-3', parentId: 'root-a', sort: 3 }
    ]
  },
  {
    id: 'root-b',
    sort: 2,
    children: [{ id: 'b-1', parentId: 'root-b', sort: 1 }]
  }
]

test('editing sort reindexes the complete sibling group', () => {
  const updates = buildMenuEditOrderUpdates({
    tree,
    id: 'a-3',
    sourceParentId: 'root-a',
    targetParentId: 'root-a',
    targetSort: 1
  })

  assert.deepEqual(updates, [
    { id: 'a-3', sort: 1 },
    { id: 'a-1', sort: 2 },
    { id: 'a-2', sort: 3 }
  ])
})

test('editing parent reindexes source and target groups without moving descendants separately', () => {
  const updates = buildMenuEditOrderUpdates({
    tree,
    id: 'a-2',
    sourceParentId: 'root-a',
    targetParentId: 'root-b',
    targetSort: 2
  })

  assert.deepEqual(updates, [
    { id: 'a-1', sort: 1 },
    { id: 'a-3', sort: 2 },
    { id: 'b-1', sort: 1 },
    { id: 'a-2', sort: 2 }
  ])
})

test('complete tree order derives root parent ids and dense sibling sorts from structure', () => {
  const updates = buildMenuTreeOrderUpdates([
    tree[1],
    {
      ...tree[0],
      children: [tree[0].children[2], tree[0].children[0], tree[0].children[1]]
    }
  ])

  assert.deepEqual(updates, [
    { id: 'root-b', parentId: null, sort: 1 },
    { id: 'b-1', parentId: 'root-b', sort: 1 },
    { id: 'root-a', parentId: null, sort: 2 },
    { id: 'a-3', parentId: 'root-a', sort: 1 },
    { id: 'a-1', parentId: 'root-a', sort: 2 },
    { id: 'a-2', parentId: 'root-a', sort: 3 }
  ])
})

test('sort values are clamped to the available sibling range', () => {
  const updates = buildMenuEditOrderUpdates({
    tree,
    id: 'a-1',
    sourceParentId: 'root-a',
    targetParentId: 'root-a',
    targetSort: 99
  })

  assert.deepEqual(updates, [
    { id: 'a-2', sort: 1 },
    { id: 'a-3', sort: 2 },
    { id: 'a-1', sort: 3 }
  ])
})

test('parent selector excludes the edited menu and its complete subtree', () => {
  const filtered = filterMenuParentTree(tree, 'root-a')

  assert.deepEqual(filtered, [tree[1]])
  assert.equal(isMenuParentAvailable(tree, 'root-a', 'a-1'), false)
  assert.equal(isMenuParentAvailable(tree, 'root-a', 'root-b'), true)
})

test('sibling drops submit the complete affected group and preserve every other group', () => {
  const roots = [tree[1], tree[0]]
  assert.deepEqual(buildSiblingOrderUpdates(tree, roots, 'root-a'), [
    { id: 'root-b', parentId: null, sort: 1 },
    { id: 'root-a', parentId: null, sort: 2 }
  ])
  const nested = structuredClone(tree)
  nested[0].children.reverse()
  assert.deepEqual(buildSiblingOrderUpdates(tree, nested, 'a-3'), [
    { id: 'a-3', parentId: 'root-a', sort: 1 },
    { id: 'a-2', parentId: 'root-a', sort: 2 },
    { id: 'a-1', parentId: 'root-a', sort: 3 }
  ])
})

test('sibling drops reject reparenting, missing rows, duplicates, unrelated changes and no-ops', () => {
  const moved = structuredClone(tree)
  moved[1].children.push(...moved[0].children.splice(0, 1))
  assert.deepEqual(buildSiblingOrderUpdates(tree, moved, 'a-1'), [])
  const missing = structuredClone(tree)
  missing[0].children.shift()
  assert.deepEqual(buildSiblingOrderUpdates(tree, missing, 'a-2'), [])
  const duplicate = structuredClone(tree)
  duplicate[0].children[0] = duplicate[0].children[2]
  assert.deepEqual(buildSiblingOrderUpdates(tree, duplicate, 'a-3'), [])
  const unrelated = structuredClone(tree).reverse()
  unrelated[1].children.reverse()
  assert.deepEqual(buildSiblingOrderUpdates(tree, unrelated, 'root-b'), [])
  assert.deepEqual(buildSiblingOrderUpdates(tree, tree, 'missing'), [])
  assert.deepEqual(buildSiblingOrderUpdates(tree, tree, 'a-2'), [])
})

test('legacy menu callbacks retain their own scope, authorization and payload shape', async () => {
  assert.equal(resolveMenuOrderSource(), undefined)
  const updates = buildSiblingOrderUpdates(tree, [tree[1], tree[0]], 'root-b')
  const wholeTree = resolveMenuOrderSource(undefined, async (rows, context) => {
    assert.deepEqual(rows, updates)
    return { collectionVersion: context.collectionVersion }
  })
  assert.ok(wholeTree)
  assert.equal(wholeTree.scope, 'tree')
  assert.deepEqual(await wholeTree.save(updates, { collectionVersion: 4, reason: '' }), {
    collectionVersion: 4
  })

  let writable = true
  const siblings = resolveMenuOrderSource({
    writable: () => writable,
    explain: () => '版本冲突',
    save: async (ids, reason, requestId) => {
      assert.deepEqual(ids, ['root-b', 'root-a'])
      assert.equal(reason, '调整排序')
      assert.match(requestId, /^[0-9a-f-]{36}$/)
    }
  })
  assert.ok(siblings)
  assert.equal(siblings.scope, 'siblings')
  assert.equal(siblings.requiresReason, true)
  assert.equal(siblings.writable?.(), true)
  await siblings.save(updates, { reason: '调整排序' })
  writable = false
  assert.equal(siblings.writable?.(), false)
  assert.equal(siblings.explain?.(new Error()), '版本冲突')
})
