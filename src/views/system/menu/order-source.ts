import type { MenuTreeOrderUpdate } from './modules/menu-order'

/** Both policies use the same tree. Only the permitted drop targets and submitted rows differ. */
export interface MenuOrderSource {
  scope: 'tree' | 'siblings'
  requiresReason?: boolean
  writable?: () => boolean
  save: (
    updates: MenuTreeOrderUpdate[],
    context: { collectionVersion?: number; reason: string }
  ) => Promise<{ collectionVersion?: number } | void>
  explain?: (cause: unknown) => string
}

/** @deprecated Use MenuOrderSource with scope: 'siblings' and requiresReason: true. */
export interface SiblingOrderSource {
  writable: () => boolean
  save: (ids: string[], reason: string, requestId: string) => Promise<void>
  explain: (cause: unknown) => string
}

export function resolveMenuOrderSource(
  source?: MenuOrderSource | SiblingOrderSource,
  saveOrder?: MenuOrderSource['save']
): MenuOrderSource | undefined {
  if (!source) return saveOrder && { scope: 'tree', save: saveOrder }
  if ('scope' in source) return source
  return {
    scope: 'siblings',
    requiresReason: true,
    writable: () => source.writable(),
    explain: (cause) => source.explain(cause),
    save: (updates, { reason }) =>
      source.save(
        updates.map(({ id }) => id),
        reason,
        crypto.randomUUID()
      )
  }
}
