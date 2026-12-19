import type { AppRouteRecord } from '@/types/router'
export type PermissionRole = Pick<
  Api.SystemManage.RoleListItem,
  'id' | 'roleCode' | 'roleName' | 'version'
>
export interface PermissionSelection {
  menus: AppRouteRecord[]
  selected: string[]
  selectable?: (id: string) => boolean
  required?: (id: string) => boolean
  /** Bound to the revision read when the dialog opened. */
  save: (ids: string[], reason: string, requestId: string) => Promise<boolean>
}
export interface RolePermissionSource {
  title: string
  description: string
  requiresReason: boolean
  writable: () => boolean
  load: (role: PermissionRole) => Promise<PermissionSelection>
  explain: (cause: unknown) => string
  isConflict: (cause: unknown) => boolean
}
export async function loadRolePermissions(role: PermissionRole): Promise<PermissionSelection> {
  if (!role.id) throw new Error('缺少角色标识')
  const id = role.id
  const { fetchMenuCatalog, getCurrentRoleMenus, saveRoleMenuList } =
    await import('@/api/system-manage')
  const [menus, current] = await Promise.all([fetchMenuCatalog(), getCurrentRoleMenus({ id })])
  if (menus.error || current.error) throw menus.error || current.error
  const selected = (current.data ?? []).map(({ menuId }) => menuId)
  return {
    menus: menus.data ?? [],
    selected,
    save: async (ids) => {
      const { error } = await saveRoleMenuList({
        p_role_id: id,
        p_menu_ids: ids,
        expectedMenuIds: selected,
        revision: current.revision,
        menuRevision: menus.revision ?? current.menuRevision,
        roleVersion: current.roleVersion ?? role.version
      })
      return !error
    }
  }
}
