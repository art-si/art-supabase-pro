<template>
  <ArtDialog
    ref="dialog"
    title="永久删除租户"
    width="460px"
    :show-fullscreen-button="false"
    :show-form-focus-button="false"
    :dialog-props="{ closeOnClickModal: false }"
    :on-close="() => !saving"
    @close="onClose"
  >
    <template #default="{ data }">
      <p class="text-base font-medium break-all text-(--el-text-color-primary)">
        确认永久删除「{{ data.name }}」？
      </p>
      <p class="mt-2 text-sm leading-6 text-(--el-text-color-regular)">
        仅可删除未使用的停用租户。系统会一并删除根组织和经核实未修改的初始配置，删除后无法恢复。
      </p>
      <p v-if="checking" role="status" class="mt-2 text-sm text-(--el-text-color-secondary)">
        正在检查租户关联…
      </p>
    </template>
    <template #footer="{ api }">
      <div class="flex flex-wrap justify-end gap-2 [&>.el-button]:ml-0!">
        <ElButton :disabled="saving" @click="api.handleClose()">取消</ElButton>
        <ElButton type="danger" :disabled="!ready || saving" :loading="saving" @click="submit">
          确认永久删除
        </ElButton>
      </div>
    </template>
  </ArtDialog>
  <MasterDataDeleteGuard ref="guard" />
</template>

<script setup lang="ts">
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import MasterDataDeleteGuard, {
    type MasterDataDeleteDependencyMeta,
    type MasterDataDeleteGuardOpenOptions
  } from '@/components/business/master-data-delete-guard/index.vue'
  import { getRecordReferenceMeta } from '@/components/business/master-data-delete-guard/record-meta'
  import { useTenantOperationGuard } from '@/hooks/core/useTenantOperationGuard'
  import { useAuth } from '@/hooks/core/useAuth'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import {
    disabledTenantTarget,
    inspectDisabledTenant,
    purgeDisabledTenant,
    tenantPurgePermission,
    type TenantBlocker,
    type TenantPurgeTarget
  } from '@/api/system-manage/tenant-purge'
  import { ElMessage } from 'element-plus'

  type Tenant = Api.SystemManage.TenantListItem
  const props = defineProps<{ canPurge: (row: Tenant) => boolean }>()
  const emit = defineEmits<{ deleted: [id: string] }>()
  const capture = useTenantOperationGuard(tenantPurgePermission)
  const { hasAuth } = useAuth()
  const guard = ref<InstanceType<typeof MasterDataDeleteGuard>>()
  const dialog = ref<ArtDialogExpose<TenantPurgeTarget>>()
  const checking = ref(false)
  const saving = ref(false)
  const ready = ref(false)
  let sequence = 0
  let action: { target: TenantPurgeTarget; current: () => boolean } | undefined
  function onClose() {
    sequence++
    action = undefined
    checking.value = ready.value = false
  }

  const help: Record<string, string> = {
    root_unverified: '无法核实系统根组织，请先检查组织资料，勿手动删除根组织。',
    baseline_unverified: '无法确认原始配置。请管理员核对初始化记录，勿手动删除根组织。',
    outside_reference: '存在租户范围外的引用，请联系关联业务负责人核对。',
    busy: '关联资料正在变更，请稍后重新检查。'
  }
  const labels: Record<string, string> = {
    sys_user: '用户账号',
    sys_role: '角色',
    mdm_organization: '组织',
    sys_attachment: '附件',
    sys_role_menu: '角色授权',
    sys_user_tenant: '租户成员',
    sys_audit_log: '审计记录',
    sys_permission_audit_log: '授权审计记录',
    sys_document_number_rule: '编号规则',
    sys_document_number_counter: '编号使用记录',
    sys_notification_event: '通知事件',
    sys_notification_delivery: '通知投递记录',
    sys_notification_rule: '通知规则',
    sys_param: '系统参数',
    sys_dictionary: '数据字典'
  }
  const destinations: Record<string, string> = {
    sys_user: 'User',
    sys_role: 'Role',
    mdm_organization: 'Organization'
  }

  // Reuse the first preflight for this render only. Every explicit guard retry reads afresh.
  function inspection(
    target: TenantPurgeTarget,
    current: () => boolean,
    initial: TenantBlocker[] | Error
  ) {
    const meta: Record<string, MasterDataDeleteDependencyMeta> = {}
    let first: TenantBlocker[] | Error | undefined = initial
    const options: MasterDataDeleteGuardOpenOptions = {
      resourceLabel: '租户',
      resources: [{ id: target.id, label: target.name }],
      dependencyMeta: meta,
      navigationResource: { type: 'sys_tenant', queryKey: 'tenantId' },
      fetchDependencies: async () => {
        if (!current()) throw new Error('操作范围已更改，请刷新租户列表')
        const cached = first
        first = undefined
        if (cached instanceof Error) throw cached
        const blockers = cached ?? (await inspectDisabledTenant(target))
        if (!current()) throw new Error('操作范围已更改，请刷新租户列表')
        const special = blockers.find((b) => Object.hasOwn(help, b.code))
        if (special && blockers.every((b) => b.code === special.code))
          throw new Error(help[special.code])
        return blockers.map((block, index) => {
          const code = block.code
          const group = 'tenant_' + code
          const route = Object.hasOwn(destinations, code) ? destinations[code] : undefined
          const label = Object.hasOwn(labels, code)
            ? labels[code]
            : getRecordReferenceMeta(code).label
          const detail = Object.hasOwn(help, code) ? help[code] : undefined
          meta[group] = {
            label: detail ? '删除保护' : label,
            unit: '条',
            totalCount: block.count,
            order: index,
            actionLabel: '查看关联',
            description: detail || '请核对该类关联，已有业务和审计历史应保留。',
            ...(route
              ? {
                  routeName: route,
                  canNavigate: () =>
                    current() && (route !== 'Organization' || hasAuth('System:Organization:View'))
                }
              : {})
          }
          return {
            resourceId: target.id,
            dependencyCode: group,
            recordId: block.id || group + '_' + index,
            targetId: route && block.id ? block.id : '',
            recordNo: block.label || (detail ? '需进一步核验' : label),
            recordSummary: detail || (block.id && block.count > 1 ? '首条关联记录' : target.name),
            recordStatus: block.status,
            createdAt: '',
            cleanupAllowed: false
          }
        })
      }
    }
    return options
  }

  async function inspect(target: TenantPurgeTarget, current: () => boolean, session: number) {
    const result = await inspectDisabledTenant(target).catch((e: unknown) =>
      e instanceof Error ? e : new Error('请重新检查租户关联')
    )
    if (session !== sequence || !current() || !unref(dialog.value?.visible)) return true
    const blocked = (await guard.value?.inspect(inspection(target, current, result))) ?? true
    if (blocked && session === sequence) await dialog.value?.handleClose(true)
    return blocked
  }

  async function open(row: Tenant) {
    const target = disabledTenantTarget(row)
    if (
      !target ||
      !props.canPurge(row) ||
      !dialog.value ||
      !guard.value ||
      checking.value ||
      saving.value ||
      ready.value
    )
      return
    const authorized = capture()
    const current = () =>
      authorized() &&
      props.canPurge(row) &&
      row.id === target.id &&
      row.updateTime === target.revision &&
      row.tenantName === target.name
    const session = ++sequence
    checking.value = true
    action = { target, current }
    await dialog.value.handleOpen(target)
    try {
      if (!current() || session !== sequence) return
      const blocked = await inspect(target, current, session)
      if (!blocked && session === sequence && current()) ready.value = true
    } finally {
      if (session === sequence) {
        checking.value = false
        if (!current()) await dialog.value?.handleClose(true)
      }
    }
  }

  async function submit() {
    if (!ready.value || checking.value || saving.value || !action || !unref(dialog.value?.visible))
      return
    const { target, current } = action
    const session = sequence
    ready.value = false
    saving.value = true
    try {
      if (!current()) throw new Error('租户或权限已变更，请重新进入')
      let failure: unknown
      const removed = await purgeDisabledTenant(target, current).catch((e: unknown) => {
        failure = e
        return false
      })
      if (!current() || session !== sequence) return
      if (removed) {
        emit('deleted', target.id)
        ElMessage.success('租户及根组织已永久删除')
      } else if (!(await inspect(target, current, session)) && current() && session === sequence) {
        if (failure) notifyFriendlyError(failure, '删除结果未确认，请刷新租户列表核对')
        else ElMessage.warning('租户关联已变化，请重新核对后操作')
      }
    } catch (e) {
      notifyFriendlyError(e, '删除未完成，请刷新租户列表核对')
    } finally {
      saving.value = false
      if (session === sequence) await dialog.value?.handleClose(true)
    }
  }
  defineExpose({ open })
</script>
