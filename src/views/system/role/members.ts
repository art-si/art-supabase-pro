import type { ArtUserSelectOption } from '@/components/core/forms/art-user-select/types'

export interface MemberRole {
  id: string
  roleName: string
  description?: string
  enabled: boolean
}

interface MemberSelection {
  options: ArtUserSelectOption[]
  selected: string[]
  /** Persist against the membership and revision captured by load(). */
  save: (ids: string[], reason: string, requestId: string) => Promise<void>
}

export interface RoleMemberSource {
  writable: () => boolean
  load: (roleId: string) => Promise<MemberSelection>
  notice: (role?: MemberRole) => string
  emptyDescription: string
  placeholder: string
  description: string
  requiresReason?: boolean
  requireChange?: boolean
  limit?: number
  explain: (error: unknown, fallback: string) => string
}
