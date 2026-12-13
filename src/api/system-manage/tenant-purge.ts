import { useSupabase } from '@/hooks/core/useSupabase'
import { fetchCurrentUserButtonPermissions } from './application-access'

const { supabase } = useSupabase()
export const tenantPurgePermission = 'System:Tenant:Delete'
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const changed = '租户状态、权限或资料已变化，请刷新租户列表后重试'
const uncertain = '未能确认删除结果，请先刷新租户列表核对，不要重复提交'
const invalid = '删除检查返回结果不完整，请重新检查'

export interface TenantPurgeTarget {
  id: string
  name: string
  revision: string
}

export interface TenantBlocker {
  code: string
  count: number
  id?: string
  label?: string
  status?: string
}

/** Older installations do not have the purge RPC. Never show an unusable action. */
export async function tenantPurgeAvailable(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('system_tenant_purge_available')
    return !error && data === true
  } catch {
    return false
  }
}

export function disabledTenantTarget(
  row: Api.SystemManage.TenantListItem
): TenantPurgeTarget | undefined {
  if (
    !row.id ||
    !uuid.test(row.id) ||
    row.builtinType !== null ||
    row.status !== '2' ||
    !row.tenantName?.trim() ||
    !row.updateTime ||
    !Number.isFinite(Date.parse(row.updateTime))
  )
    return
  return { id: row.id, name: row.tenantName, revision: row.updateTime }
}

function readBlocker(value: unknown): TenantBlocker {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(invalid)
  const {
    code,
    count,
    record_id: id,
    record_no: label,
    record_status: status
  } = value as Record<string, unknown>
  if (
    typeof code !== 'string' ||
    !/^[a-z][a-z0-9_]*$/.test(code) ||
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 1
  )
    throw new Error(invalid)
  return {
    code,
    count,
    id: typeof id === 'string' && uuid.test(id) ? id : undefined,
    label: typeof label === 'string' ? label.trim() : undefined,
    status: typeof status === 'string' ? status : undefined
  }
}

// Persist the exact server timestamp. Parsing and reserializing would lose microseconds.
async function tenantPurgeRpc(
  target: TenantPurgeTarget,
  execute: boolean
): Promise<TenantBlocker[]> {
  const { data, error } = await supabase.rpc('system_purge_disabled_tenant', {
    p_tenant_id: target.id,
    p_expected_update_time: target.revision,
    p_execute: execute
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      throw new Error('租户永久删除服务尚未启用，本次未删除任何记录。')
    }
    if (error.code === '42501') throw new Error(changed)
    throw new Error(execute ? uncertain : '无法检查租户的关联记录，请重新检查')
  }
  if (data?.state === 'stale') throw new Error(changed)
  if (data?.state === 'blocked' && Array.isArray(data.blockers) && data.blockers.length) {
    return data.blockers.map(readBlocker)
  }
  if (
    data?.state !== (execute ? 'deleted' : 'ready') ||
    !Array.isArray(data.blockers) ||
    data.blockers.length ||
    (execute && data.root_removed !== true)
  ) {
    throw new Error(execute ? uncertain : invalid)
  }
  return []
}

export function inspectDisabledTenant(target: TenantPurgeTarget) {
  return tenantPurgeRpc(target, false)
}

/** The single server command rechecks links atomically. Never retry or fall back to table DELETE. */
export async function purgeDisabledTenant(target: TenantPurgeTarget, current: () => boolean) {
  const [actor, buttons] = await Promise.all([
    supabase.rpc('current_is_super'),
    fetchCurrentUserButtonPermissions()
  ])
  if (
    !current() ||
    actor.error ||
    actor.data !== true ||
    buttons.error ||
    !buttons.data?.some((button) => button.name === tenantPurgePermission)
  ) {
    throw new Error(changed)
  }
  const blockers = await tenantPurgeRpc(target, true)
  if (blockers.length || !current()) return false
  const check = await supabase.from('sys_tenant').select('id').eq('id', target.id).limit(1)
  if (check.error || !Array.isArray(check.data) || check.data.length) throw new Error(uncertain)
  return true
}
