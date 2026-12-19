import type { InjectionKey } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { DictMap } from '@/types/store'

/** An independently authenticated app can supply its server-issued permissions. */
export interface PlatformAuthContext {
  /** A complete reactive catalog, including historical labels. No enterprise lookups. */
  dictionaries?: () => DictMap
  hasAuth: (permission: string) => boolean
  hasRole?: (role: string) => boolean
  /** Server-session consumers own identity and logout; the platform owns their UI. */
  account?: {
    /** Set only when this session provides its own personal center route. */
    userCenter?: RouteLocationRaw
    user: () =>
      { id: string; name: string; email?: string; subtitle?: string; avatar?: string } | undefined
    logout: () => Promise<void>
  }
}

export const platformAuthContextKey: InjectionKey<PlatformAuthContext> =
  Symbol('platform-auth-context')
