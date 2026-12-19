import { ElMessage } from 'element-plus'
import { useAuth } from '@/hooks/core/useAuth'
import { fetchRoleUsers, saveRoleUsers } from '@/api/system-manage'
import { getFriendlySupabaseErrorMessage } from '@/utils/supabase'
import type { RoleMemberSource } from './members'

export function useRoleMemberSource(): RoleMemberSource {
  const { hasAuth } = useAuth()
  return {
    writable: () => hasAuth('System:Role:AssignUser'),
    notice: (role) =>
      role?.enabled
        ? '仅调整当前角色的成员，用户的其他角色保持不变。权限将在刷新菜单或重新登录后生效。'
        : '该角色已停用，仅支持移出已有成员；新增用户前请先启用角色。',
    emptyDescription: '该租户暂无可用账号，可先在用户管理中创建或启用用户。',
    placeholder: '搜索姓名、账号或邮箱，选择角色成员',
    description: '支持多选；移除已选用户会解除其当前角色。停用账号仅可保留或移出。',
    explain: getFriendlySupabaseErrorMessage,
    async load(roleId) {
      const response = await fetchRoleUsers(roleId)
      if (!response.data || !Array.isArray(response.data.records))
        throw new Error('角色成员加载失败，请重试')
      const users = response.data.records
      const selected = users.filter((user) => user.assigned).map((user) => user.id)
      return {
        options: users.map((user) => ({
          value: user.id,
          label: user.nickName || user.userName || user.userEmail || '未命名用户',
          nickName: user.nickName,
          userName: user.userName,
          userEmail: user.userEmail,
          avatar: user.avatar,
          secondaryText: [user.userEmail || user.userName, user.status !== '1' ? '账号已停用' : '']
            .filter(Boolean)
            .join(' · '),
          disabled: user.status !== '1'
        })),
        selected,
        async save(userIds) {
          await saveRoleUsers({ roleId, userIds, expectedUserIds: [...selected] })
          ElMessage.success('用户分配已保存')
        }
      }
    }
  }
}
