/** Only fixed booleans and verified IDs enter the audit JSON. Never save the request or response. */
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function syncUserAuditInput(action: string, payload: unknown) {
  const body = object(payload)
  const changes = object(body.app_user_data)
  return {
    targetsExistingAccount: action !== 'create',
    changesRoles: action === 'assign_roles' && Array.isArray(changes.user_roles),
    changesStatus: action === 'update' && (changes.status === '1' || changes.status === '2'),
  }
}

export function syncUserAuditResult(payload: unknown) {
  const value = object(payload)
  const outcome = value.ok === true ? 'success' : 'failure'
  const id = object(value.app_user).id ?? value.deactivated_app_user_id ?? value.purged_app_user_id
  return {
    outcome,
    ...(outcome === 'success' && typeof id === 'string' && uuid.test(id) ? { userId: id } : {}),
    ...(outcome === 'success' && value.history_preserved === true ? { historyPreserved: true } : {}),
  }
}
