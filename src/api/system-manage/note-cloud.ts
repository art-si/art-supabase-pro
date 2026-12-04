import { useSupabase } from '@/hooks/core/useSupabase'
import { isObjectRecord } from '@/utils/record'
import { fetchAllRangePages } from '@/utils/supabase/pagination'
import { isValidDateTimeValue } from '@/utils/time'

export type NoteCloudScope = 'closed' | 'all' | 'selected'

export interface NoteCloudSettings {
  scope: NoteCloudScope
  tenantIds: string[]
  userIds: string[]
  updatedAt: string | null
}

interface NoteCloudUser {
  id: string
  userName: string | null
  nickName: string | null
  userEmail: string | null
  avatar: string | null
  status: string
  deletedAt: string | null
  tenant: { tenantName: string } | null
}

const { supabase, responseHandle } = useSupabase()

function parseNoteCloudSettings(value: unknown): NoteCloudSettings | undefined {
  if (!isObjectRecord(value)) return
  const { scope, tenantIds, userIds, updatedAt } = value
  if (
    scope !== 'closed' &&
    scope !== 'all' &&
    scope !== 'selected' &&
    scope !== 'tenants' &&
    scope !== 'users'
  )
    return
  if (
    !Array.isArray(tenantIds) ||
    !tenantIds.every((id: unknown) => typeof id === 'string') ||
    !Array.isArray(userIds) ||
    !userIds.every((id: unknown) => typeof id === 'string')
  )
    return
  if (
    updatedAt !== null &&
    (typeof updatedAt !== 'string' || !isValidDateTimeValue(updatedAt, false))
  )
    return

  return {
    scope: scope === 'tenants' || scope === 'users' ? 'selected' : scope,
    tenantIds,
    userIds,
    updatedAt
  }
}

export async function fetchNoteCloudSettings(): Promise<NoteCloudSettings> {
  const { data } = await responseHandle(() => supabase.rpc('get_note_cloud_settings'), {
    breakReturn: true,
    showErrorMessage: false
  })
  const settings = parseNoteCloudSettings(data)
  if (!settings) throw new Error('无法读取云端授权，请刷新后重试')
  return settings
}

export async function saveNoteCloudSettings(
  settings: NoteCloudSettings
): Promise<NoteCloudSettings> {
  const { data } = await responseHandle(
    () =>
      supabase.rpc('save_note_cloud_settings', {
        p_scope: settings.scope,
        p_tenant_ids: settings.tenantIds,
        p_user_ids: settings.userIds,
        p_expected_updated_at: settings.updatedAt
      }),
    { breakReturn: true, showErrorMessage: false }
  )
  const saved = parseNoteCloudSettings(data)
  if (!saved) throw new Error('无法确认云端授权已保存，请刷新后核对')
  return saved
}

export async function fetchNoteCloudUsers(selectedIds: string[]): Promise<NoteCloudUser[]> {
  const columns =
    'id,user_name,nick_name,user_email,avatar,status,deleted_at,tenant:sys_tenant!sys_user_tenant_id_fkey(tenant_name)'
  const { data, error } = await fetchAllRangePages<NoteCloudUser>(({ from, to }) =>
    responseHandle<NoteCloudUser[]>(
      () =>
        supabase
          .from('sys_user')
          .select(columns)
          .eq('status', '1')
          .is('deleted_at', null)
          .not('auth_user_id', 'is', null)
          .order('id')
          .range(from, to),
      { showErrorMessage: false }
    )
  )
  if (error) throw error
  const users = data ?? []
  const missingIds = selectedIds.filter((id) => !users.some((user) => user.id === id))
  if (!missingIds.length) return users
  const previous = await responseHandle<NoteCloudUser[]>(
    () => supabase.from('sys_user').select(columns).in('id', missingIds),
    { breakReturn: true, showErrorMessage: false }
  )
  return [...users, ...(previous.data ?? [])]
}
