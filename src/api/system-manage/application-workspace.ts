import { isPlainObjectRecord } from '@/utils/type-guards'

export interface WorkspaceProfile {
  mode: string
  status: string
  platforms: string[]
  login: string
  audience: string
  ids: string[]
  link: string
  fallback: string
  storeUrl: string
}

const optionKeys = [
  'modes',
  'statuses',
  'platforms',
  'audiences',
  'roles',
  'tenants',
  'logins',
  'fallbacks'
] as const
export type DeliveryChoices = Record<
  (typeof optionKeys)[number],
  { label: string; value: string }[]
> & {
  queries: string[]
  clients: string[]
}
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === 'string')
export function isDeliveryChoices(data: unknown): data is DeliveryChoices {
  return (
    isPlainObjectRecord(data) &&
    strings(data.clients) &&
    strings(data.queries) &&
    optionKeys.every(
      (key) =>
        Array.isArray(data[key]) &&
        data[key].every(
          (item) =>
            isPlainObjectRecord(item) &&
            typeof item.value === 'string' &&
            typeof item.label === 'string'
        )
    )
  )
}

export function isWorkspaceProfile(profile: unknown): profile is WorkspaceProfile {
  return (
    isPlainObjectRecord(profile) &&
    strings(profile.platforms) &&
    strings(profile.ids) &&
    ['mode', 'status', 'login', 'audience', 'link', 'fallback', 'storeUrl'].every(
      (key) => typeof profile[key] === 'string'
    ) &&
    ['builtin', 'online', 'standalone'].includes(String(profile.mode)) &&
    ['shared', 'separate'].includes(String(profile.login)) &&
    ['all', 'role', 'tenant'].includes(String(profile.audience)) &&
    ['active', 'maintenance', 'disabled'].includes(String(profile.status)) &&
    ['online', 'store'].includes(String(profile.fallback))
  )
}

export function deliveryLabel(profile?: WorkspaceProfile) {
  if (!profile) return '已开放'
  if (profile.status === 'maintenance') return '维护中'
  if (profile.status === 'disabled') return '已停用'
  return profile.mode === 'builtin'
    ? '内置工作台'
    : profile.mode === 'online'
      ? '在线打开'
      : '独立打开'
}

export function planJSON(raw: unknown) {
  if (!isPlainObjectRecord(raw) || raw.version !== 1 || !isPlainObjectRecord(raw.targets))
    throw new Error('请重新获取打包清单')
  const { android, ios, harmony } = raw.targets
  if (
    !strings(android) ||
    !strings(ios) ||
    !strings(harmony) ||
    ![...android, ...ios, ...harmony].every((code) => /^[a-z][a-z0-9-]{0,63}$/.test(code))
  ) {
    throw new Error('打包清单不完整，请刷新后重试')
  }
  return JSON.stringify({ version: 1, targets: { android, ios, harmony } }, null, 2)
}
