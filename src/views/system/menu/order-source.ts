/** Deferred sibling ordering. The provider binds the version snapshot at open time. */
export interface SiblingOrderSource {
  writable: () => boolean
  save: (ids: string[], reason: string, requestId: string) => Promise<void>
  explain: (cause: unknown) => string
}
