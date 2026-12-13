// Web and mobile both create ordinary accounts before the separately authorized role assignment.
export function createScopeError(
  data: Record<string, unknown>,
  caller: { status: string | null; tenant_id: string },
  isPlatformSuper: boolean
): string | null {
  if (caller.status !== '1' || !caller.tenant_id) return '当前账号已停用或所属租户不可用'
  if (!isPlatformSuper && data.tenant_id != null && data.tenant_id !== caller.tenant_id) {
    return '不能在当前租户之外创建用户'
  }
  if (data.user_roles != null && (!Array.isArray(data.user_roles) || data.user_roles.length)) {
    return '新增用户不能同时授权，请通过分配角色操作'
  }
  if (data.organization_id != null && (typeof data.organization_id !== 'string' || !data.organization_id.trim())) {
    return '所属组织无效'
  }
  return null
}

// Without a supplied password, issue a high-entropy, unshared value. The operator must still
// initialize the password separately through the existing reset workflow. Never return or log it.
export function initialAccountSecret(): string {
  const random = crypto.getRandomValues(new Uint8Array(24))
  return 'Aa1!' + Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('')
}
