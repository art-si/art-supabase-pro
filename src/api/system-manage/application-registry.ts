import { useSupabase } from '@/hooks/core/useSupabase'
import {
  isApplicationCode,
  type ApplicationType,
  type ApplicationEnvironment
} from '@/config/application'
import { isPlainObjectRecord } from '@/utils/type-guards'
import type { MasterDataDeleteDependencyDetail } from '@/api/master-data-delete'
import {
  isWorkspaceProfile,
  isDeliveryChoices,
  planJSON,
  type WorkspaceProfile
} from './application-workspace'
import { clearAccessibleApplicationsCache } from './application-access'

const { supabase, responseHandle } = useSupabase()
export interface ApplicationEndpoint {
  environment: ApplicationEnvironment
  client: 'web' | 'h5' | 'weixin'
  url: string
  appId: string | null
  visible: boolean
  enabled: boolean
  newWindow: boolean
  trustedOrigin: string | null
}
export interface ApplicationFields {
  code: string
  name: string
  shortName: string
  category: string
  description: string | null
  sort: number
  icon: string
  iconUrl: string | null
  themeColor: string | null
  defaultMenuId: string | null
  permissionMenuId: string | null
  appType: ApplicationType
  accessMode: 'menu' | 'permission' | 'signedIn'
}
export interface ManagedApplication extends ApplicationFields {
  revision: string
  enabled: boolean
  isBuiltin: boolean
  roots: { id: string; name: string; title: string; path: string }[]
  endpoints: ApplicationEndpoint[]
  workspace?: Record<string, WorkspaceProfile>
}
type Target = Pick<ManagedApplication, 'code' | 'revision'>
type RegistryChange =
  | { action: 'create'; input: ApplicationFields }
  | { action: 'edit'; input: ApplicationFields & Target }
  | { action: 'status'; input: Target & { enabled: boolean } }
  | { action: 'bind'; input: Target & { menuId: string; sourceCode: string } }
  | { action: 'endpoint'; input: Target & ApplicationEndpoint & { inherit: boolean } }
  | {
      action: 'endpoint'
      input: Target & { client: 'workspace'; target: string; profile: WorkspaceProfile }
    }
  | { action: 'delete'; input: Target }

function isEntry(row: unknown): row is ManagedApplication {
  return (
    isPlainObjectRecord(row) &&
    isApplicationCode(row.code) &&
    ['name', 'shortName', 'icon', 'category', 'revision'].every(
      (key) => typeof row[key] === 'string'
    ) &&
    ['description', 'iconUrl', 'themeColor', 'defaultMenuId', 'permissionMenuId'].every(
      (key) => row[key] === null || typeof row[key] === 'string'
    ) &&
    ['hosted', 'standalone', 'external'].includes(String(row.appType)) &&
    ['menu', 'permission', 'signedIn'].includes(String(row.accessMode)) &&
    typeof row.enabled === 'boolean' &&
    typeof row.isBuiltin === 'boolean' &&
    Number.isInteger(row.sort) &&
    Array.isArray(row.roots) &&
    row.roots.every(
      (item) =>
        isPlainObjectRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.title === 'string' &&
        typeof item.path === 'string'
    ) &&
    (row.workspace === undefined ||
      (isPlainObjectRecord(row.workspace) &&
        Object.values(row.workspace).every(isWorkspaceProfile))) &&
    Array.isArray(row.endpoints) &&
    row.endpoints.every(
      (item) =>
        isPlainObjectRecord(item) &&
        ['production', 'development', 'staging', 'pages'].includes(String(item.environment)) &&
        ['web', 'h5', 'weixin'].includes(String(item.client)) &&
        typeof item.url === 'string' &&
        typeof item.enabled === 'boolean' &&
        typeof item.visible === 'boolean' &&
        typeof item.newWindow === 'boolean' &&
        (item.appId === null || typeof item.appId === 'string') &&
        (item.trustedOrigin === null || typeof item.trustedOrigin === 'string')
    )
  )
}

async function callRegistry(
  action: RegistryChange['action'] | 'list' | 'references' | 'workspace-options' | 'workspace-plan',
  input: object,
  signal?: AbortSignal
) {
  const q = supabase.rpc('manage_application', { p_action: action, p_input: input })
  const { data, error } = await responseHandle<unknown>(
    () => (signal ? q.abortSignal(signal) : q),
    { showMessage: false, showErrorMessage: false, showReferenceFeedback: false }
  )
  if (error) throw error
  return data
}

export async function fetchDeliveryChoices(signal?: AbortSignal) {
  const result = await callRegistry('workspace-options', {}, signal)
  if (!isDeliveryChoices(result)) throw new Error('工作台选项加载失败，请刷新后重试')
  return result
}

export async function fetchWorkspacePlan() {
  return planJSON(await callRegistry('workspace-plan', {}))
}

export async function fetchApplicationRegistry(
  signal?: AbortSignal
): Promise<ManagedApplication[]> {
  const data = await callRegistry('list', {}, signal)
  if (!Array.isArray(data) || !data.every(isEntry)) throw new Error('应用配置不完整，请刷新后重试')
  return data
}

export async function changeApplication(change: RegistryChange): Promise<void> {
  const data = await callRegistry(change.action, change.input)
  if (
    !isPlainObjectRecord(data) ||
    data.code !== change.input.code ||
    (change.action === 'delete' ? data.deleted !== true : typeof data.revision !== 'string')
  )
    throw new Error('未能确认保存结果，请刷新后核对')
  clearAccessibleApplicationsCache()
}

export async function fetchApplicationReferences(
  code: string
): Promise<MasterDataDeleteDependencyDetail[]> {
  const data = await callRegistry('references', { code })
  if (!Array.isArray(data)) throw new Error('关联记录检查失败，请重试')
  return data.map((row) => {
    if (
      !isPlainObjectRecord(row) ||
      typeof row.id !== 'string' ||
      typeof row.name !== 'string' ||
      typeof row.code !== 'string' ||
      typeof row.enabled !== 'boolean' ||
      typeof row.roles !== 'number'
    )
      throw new Error('关联记录不完整，请重试')
    return {
      resourceId: code,
      dependencyCode: row.endpoint ? 'endpoint' : 'menu',
      recordId: row.id,
      targetId: row.id,
      recordNo: row.endpoint ? row.code.toUpperCase() : row.name,
      recordSummary: row.endpoint ? row.name : row.code + ' · ' + row.roles + ' 个角色授权',
      recordStatus: row.enabled ? '启用' : '停用',
      createdAt: '',
      cleanupAllowed: false
    }
  })
}
