import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

for (const tree of [false, true]) {
  const file = tree
    ? '../../src/views/data-center/dict/modules/type-tree.vue'
    : '../../src/views/data-center/dict/index.vue'
  const { descriptor } = parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
  assert.ok(descriptor.scriptSetup)
  const source = ts.createSourceFile(
    file,
    descriptor.scriptSetup.content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  )
  let expression = ''
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === 'removeDictionaryRows')
      expression = statement
        .getText()
        .replace(/^async function removeDictionaryRows/, 'async function')
    if (tree && ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find(
        (item) => item.name.getText() === 'handleDelete'
      )
      if (declaration?.initializer) expression = declaration.initializer.getText()
    }
  }
  assert.ok(expression)
  const javascript = ts.transpileModule(`const remove = ${expression}; remove`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 }
  }).outputText

  if (tree) {
    test('provider directory actions recheck access and never use enterprise deletion', async () => {
      const deleted: string[] = []
      const canInteract = { value: true }
      let authorized = true
      const remove = vm.runInNewContext(javascript, {
        canInteract,
        deleteBusy: { value: false },
        source: {
          canManageType: () => authorized,
          typeLockReason: (row: { id: string }) =>
            row.id === 'protected' ? 'protected' : undefined,
          canDeleteType: (row: { id: string }) => row.id !== 'in-use',
          deleteType: (row: { id: string }) => deleted.push(row.id)
        }
      }) as (row: { id: string }) => Promise<void>
      await remove({ id: 'protected' })
      await remove({ id: 'in-use' })
      await remove({ id: 'empty' })
      canInteract.value = false
      await remove({ id: 'loading' })
      canInteract.value = true
      authorized = false
      await remove({ id: 'revoked' })
      assert.deepEqual(deleted, ['empty'])
    })
  }

  const expectedEvents = {
    'ordinary-user': [],
    unavailable: ['error'],
    blocked: ['inspect'],
    'check-failed': ['inspect', 'error'],
    success: ['inspect', 'confirm', 'delete', 'success', 'refresh'],
    rejected: ['inspect', 'confirm', 'delete', 'inspect'],
    'revoked-during-confirmation': ['inspect', 'confirm']
  }
  for (const [scenario, expected] of Object.entries(expectedEvents)) {
    test(`${tree ? 'dictionary type' : 'dictionary item'} deletion: ${scenario}`, async () => {
      const events: string[] = []
      const busy = { value: false }
      const userStore = { isPlatformSuper: scenario !== 'ordinary-user' }
      let checks = 0
      const bindings = {
        userStore,
        source: null,
        canInteract: { value: true },
        canManage: {
          get value() {
            return userStore.isPlatformSuper
          }
        },
        deleteBusy: busy,
        deleteGuardRef: {
          value:
            scenario === 'unavailable'
              ? undefined
              : {
                  inspect: async () => {
                    events.push('inspect')
                    checks++
                    if (scenario === 'check-failed') throw new Error('关联读取被拒绝')
                    return scenario === 'blocked' || (scenario === 'rejected' && checks === 2)
                  }
                }
        },
        createTenantScopeReadGuard: () => () => {},
        confirmAction: async () => {
          events.push('confirm')
          if (scenario === 'revoked-during-confirmation') userStore.isPlatformSuper = false
        },
        deleteDict: async () => {
          events.push('delete')
          if (scenario === 'rejected') throw new Error('并发引用')
        },
        deleteDictType: async () => {
          events.push('delete')
          if (scenario === 'rejected') throw new Error('并发引用')
        },
        ElMessage: {
          error: () => events.push('error'),
          success: () => events.push('success')
        },
        notifyFriendlyError: () => events.push('error'),
        handleGetDictTypeList: async () => events.push('refresh'),
        tableQueryRef: { value: { refreshRemove: async () => events.push('refresh') } }
      }
      const remove = vm.runInNewContext(javascript, bindings) as (value: unknown) => Promise<void>
      const row = {
        id: 'record',
        label: '字典项',
        name: '字典类型',
        code: 'example',
        nodeType: 'dictionary'
      }
      await remove(tree ? row : [row])
      assert.equal(busy.value, false)
      assert.deepEqual(events, expected)
    })
  }
}
