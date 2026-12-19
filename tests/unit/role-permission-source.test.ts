import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const { outputText } = ts.transpileModule(
  readFileSync(new URL('../../src/views/system/role/permissions.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
)
function fixture(failure?: Error) {
  const requests: unknown[] = []
  const exports = {} as typeof import('../../src/views/system/role/permissions')
  runInNewContext(outputText, {
    exports,
    require: (path: string) => {
      assert.equal(path, '@/api/system-manage')
      return {
        fetchMenuCatalog: async () => ({ data: [{ id: 'menu' }], revision: 4, error: failure }),
        getCurrentRoleMenus: async ({ id }: { id: string }) => ({
          data: [{ menuId: id + '-initial' }],
          revision: 2,
          menuRevision: 3,
          roleVersion: 7
        }),
        saveRoleMenuList: async (payload: unknown) => {
          requests.push(structuredClone(payload))
          return { error: failure }
        }
      }
    }
  })
  return { load: exports.loadRolePermissions, requests }
}
const role = { id: 'staff', roleCode: 'STAFF', roleName: '人员', version: 1 }
test('default role permissions save the opening assignments and server revisions for the correct role', async () => {
  const { load, requests } = fixture()
  const first = await load(role)
  await load({ ...role, id: 'other' })
  assert.equal(first.menus[0].id, 'menu')
  assert.equal(await first.save(['menu'], '', ''), true)
  assert.deepEqual(requests, [
    {
      p_role_id: 'staff',
      p_menu_ids: ['menu'],
      expectedMenuIds: ['staff-initial'],
      revision: 2,
      menuRevision: 4,
      roleVersion: 7
    }
  ])
})
test('an unavailable menu catalog never yields a writable permission selection', async () => {
  const { load, requests } = fixture(new Error('unavailable'))
  await assert.rejects(load(role), /unavailable/)
  assert.deepEqual(requests, [])
})
