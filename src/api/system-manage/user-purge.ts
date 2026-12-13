import { useSupabase } from '@/hooks/core/useSupabase'
import { fetchCurrentUserButtonPermissions } from './application-access'

const { supabase, responseHandle } = useSupabase()
export const purgePermission = 'System:User:Delete'
export const purgeInUse = '该账号有登录记录、仍有角色或关联业务，不能永久删除'
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const unavailable = '未能核实删除结果，请刷新用户列表后再操作'
const changed = '账号资料或权限已变更，请刷新用户列表后重试'
const refusals = new Set([
  purgeInUse,
  '该账号仍是员工账号或绑定了员工档案，请先在用户管理核对账号身份与员工关联。',
  '该账号还有角色授权，请在用户管理的「分配角色」中移除该账号的角色后重试。',
  '该账号已有登录记录或会话，不能永久删除，请保留停用状态。',
  '该账号仍关联上传文件，请在资源管理中核对并迁移相关文件后重试。',
  '该账号仍被组织资料引用，请在组织管理中更换或解除相应关联后重试。',
  '该账号仍被业务记录引用。请先核对并解除可解除的关联；历史业务记录不要删除。',
  '只有获授权的平台超级管理员能永久删除停用账号',
  '账号资料已变更，请刷新后重试',
  '请先停用账号并确认禁止登录',
  '不能删除受保护账号、本人账号或已变更的记录'
])

export interface PurgeTarget {
  id: string
  authUserId: string
  tenantId: string
  userName: string
}

export function userPurgeTarget(
  row: Api.SystemManage.UserListItem,
  actor?: string
): PurgeTarget | undefined {
  const { id, authUserId, tenantId, userName } = row
  if (
    !actor ||
    !id ||
    !authUserId ||
    !tenantId ||
    !userName?.trim() ||
    !uuid.test(id) ||
    !uuid.test(authUserId) ||
    row.systemProtected !== false ||
    row.status !== '2' ||
    row.userType !== '1' ||
    row.deletedAt ||
    [id.toLowerCase(), authUserId.toLowerCase()].includes(actor.toLowerCase())
  )
    return
  return { id, authUserId, tenantId, userName }
}

export async function checkDisabledUser(
  target: PurgeTarget,
  action: 'inspect_disabled' | 'purge_disabled',
  isCurrent: () => boolean
): Promise<string | undefined> {
  const { id, authUserId, tenantId, userName } = target
  const [superuser, buttons, snapshot] = await Promise.all([
    responseHandle<boolean>(() => supabase.rpc('current_is_super')),
    fetchCurrentUserButtonPermissions(),
    responseHandle<{ id: string; userName: string }[]>(() =>
      supabase
        .from('sys_user')
        .select('id,user_name')
        .eq('id', id)
        .eq('auth_user_id', authUserId)
        .eq('tenant_id', tenantId)
        .eq('status', '2')
        .eq('user_type', '1')
        .eq('system_protected', false)
        .is('deleted_at', null)
        .limit(2)
    )
  ])
  if (
    !isCurrent() ||
    superuser.error ||
    superuser.data !== true ||
    !buttons.data?.some((button) => button.name === purgePermission) ||
    snapshot.error ||
    snapshot.data?.length !== 1 ||
    snapshot.data[0].id !== id ||
    snapshot.data[0].userName !== userName
  ) {
    throw new Error(changed)
  }
  // Do not use a session-refresh retry wrapper for an irreversible command.
  const { data, error } = await supabase.functions.invoke('sync-user', {
    body: { action, id, auth_user_id: authUserId }
  })
  if (!isCurrent()) throw new Error(changed)
  if (error || data?.ok !== true) {
    const body =
      error?.context instanceof Response ? await error.context.json().catch(() => null) : data
    const reason: unknown = body?.error
    if (typeof reason === 'string' && refusals.has(reason)) return reason
    if (reason === 'invalid action' && action === 'inspect_disabled') {
      throw new Error('正式服务尚未启用永久删除，本次没有删除任何记录。')
    }
    throw new Error(
      action === 'inspect_disabled' ? '暂时无法核对账号关联，请稍后重试' : unavailable
    )
  }
  if (action === 'inspect_disabled') {
    if (data.inspected_app_user_id !== id) throw new Error(changed)
    return
  }
  if (data.purged_app_user_id !== id) throw new Error(unavailable)
  const check = await responseHandle<{ id: string }[]>(() =>
    supabase.from('sys_user').select('id').eq('id', id).limit(1)
  )
  if (check.error || !Array.isArray(check.data) || check.data.length || !isCurrent())
    throw new Error(unavailable)
}
