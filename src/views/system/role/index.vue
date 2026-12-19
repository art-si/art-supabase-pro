<template>
  <RoleWorkspace
    ref="workspace"
    title="角色与权限"
    description="按租户维护职责角色与菜单访问边界，让权限配置清晰、可追踪、可审计。"
    :tags="[
      { label: '权限按租户隔离', type: 'success', effect: 'light' },
      { label: '遵循最小权限原则', type: 'primary', effect: 'plain' }
    ]"
    :metrics="workspaceMetrics"
    v-model="searchForm"
    v-model:columns="columnChecks"
    v-model:show-search-bar="showSearchBar"
    :loading="loading"
    :data="data"
    :table-columns="columns"
    :pagination="pagination"
    :search-bar-props="searchBarProps"
    :header-actions="headerActions"
    :table-props="tableProps"
    @search="handleSearch"
    @reset="resetSearchParams"
    @refresh="refreshData"
    @pagination:size-change="handleSizeChange"
    @pagination:current-change="handleCurrentChange"
  >
    <template #notice>
      <MasterDeleteProcessingNotice
        :table="tableQueryRef"
        action-hint="请核对关联角色；可先解除用户或菜单授权后返回。"
      />
    </template>
    <template #scope>
      <aside v-if="isDesktopOrganizationLayout" class="role-page__organization-panel">
        <OrganizationScopeFilter
          scope-type="role"
          :data="organizationTree"
          :loading="organizationFilterLoading"
          :selected-key="selectedOrganizationKey"
          :include-descendants="includeDescendantOrganizations"
          :global-scope="isAllTenants"
          @select="handleOrganizationSelect"
          @refresh="handleOrganizationRefresh"
          @update:include-descendants="handleIncludeDescendantsChange"
        />
      </aside>
    </template>
    <template #context>
      <BusinessMobileFilterContext
        v-if="!isDesktopOrganizationLayout"
        label="当前组织范围"
        :value="selectedOrganizationLabel"
        action-label="组织筛选"
        @action="openOrganizationDrawer"
      />
    </template>
    <RoleEditDialog ref="roleEditDialogRef" @success="refreshData" />
    <RolePermissionDialog
      ref="rolePermissionDialogRef"
      :load-permissions="loadRolePermissions"
      @success="refreshData"
    />
    <RoleUserDialog ref="roleUserDialogRef" :source="roleMemberSource" @success="refreshData" />
    <MasterDataDeleteGuard ref="deleteGuardRef" @cleared="refreshData" />
    <ArtDrawer ref="organizationDrawerRef">
      <OrganizationScopeFilter
        scope-type="role"
        class="role-page__drawer-filter"
        :data="organizationTree"
        :loading="organizationFilterLoading"
        :selected-key="selectedOrganizationKey"
        :include-descendants="includeDescendantOrganizations"
        :global-scope="isAllTenants"
        @select="handleOrganizationSelect"
        @refresh="handleOrganizationRefresh"
        @update:include-descendants="handleIncludeDescendantsChange"
      />
    </ArtDrawer>
  </RoleWorkspace>
</template>
<script setup lang="ts">
  import {
    isBuiltinMemberRole,
    isProtectedAdminRole,
    ROLE_BUILTIN_TYPES
  } from '@/config/builtin-roles'
  import { useRecordDeleteGuard } from '@/hooks/core/useRecordDeleteGuard'
  import { useMediaQuery } from '@vueuse/core'
  import { ButtonMoreItem } from '@/components/core/forms/art-button-more/index.vue'
  import { useTable } from '@/hooks/core/useTable'
  import { deleteRole, fetchRoleList, fetchRoleOrganizationTree } from '@/api/system-manage'
  import ArtDrawer from '@/components/core/drawers/art-drawer/index.vue'
  import type { ArtDrawerExpose } from '@/components/core/drawers/art-drawer/types'
  import BusinessMobileFilterContext from '@/components/business/business-mobile-filter-context/index.vue'
  import RoleWorkspace from './role-workspace.vue'
  import { roleColumns } from './columns'
  import { type BusinessWorkspaceMetric } from '@/components/business/business-workspace-header/index.vue'
  import RoleEditDialog from './modules/role-edit-dialog.vue'
  import { loadRolePermissions } from './permissions'
  import RolePermissionDialog from './modules/role-permission-dialog.vue'
  import RoleUserDialog from './modules/role-user-dialog.vue'
  import { useRoleMemberSource } from './role-members'
  import { formatWithDayjs } from '@/utils/time'
  import { buildSupabasePageRange } from '@/utils/supabase/pagination'
  import { ColumnOption } from '@/types'
  import type { SearchFormItem } from '@/components/core/forms/art-search-bar/index.vue'
  import type {
    ArtTableQueryHeaderAction,
    ArtTableQuerySearchBarProps,
    ArtTableQueryTableProps
  } from '@/components/core/tables/art-table-query/index.vue'
  import { useUserStore } from '@/store/modules/user'
  import { useTenantScopeStore } from '@/store/modules/tenant-scope'
  import TreeUtils from '@/utils/tree'
  import OrganizationScopeFilter from '../shared/organization-scope-filter.vue'
  import MasterDataDeleteGuard from '@/components/business/master-data-delete-guard/index.vue'
  import MasterDeleteProcessingNotice from '@/components/business/master-delete-processing-notice/index.vue'
  defineOptions({ name: 'Role' })
  const route = useRoute()
  const workspace = ref<InstanceType<typeof RoleWorkspace>>()
  const tableQueryRef = computed(() => workspace.value?.table)
  type RoleListItem = Api.SystemManage.RoleListItem
  type OrganizationFilterItem = Api.SystemManage.OrganizationScopeFilterItem
  type RoleSearchParams = Api.SystemManage.RoleSearchParams & {
    daterange?: [string, string] | null
  }
  const searchForm = ref({
    roleName: undefined,
    roleCode: undefined,
    description: undefined,
    enabled: undefined,
    daterange: undefined
  })
  const showSearchBar = ref(false)
  const { getDictMap, isPlatformSuper } = storeToRefs(useUserStore())
  const { effectiveTenantId, isAllTenants } = storeToRefs(useTenantScopeStore())
  const ALL_ORGANIZATIONS_KEY = '__all_organizations__'
  const UNASSIGNED_ORGANIZATION_KEY = '__unassigned_organization__'
  const organizationTreeUtils = new TreeUtils({
    idKey: 'id',
    parentKey: 'parentId',
    childrenKey: 'children'
  })
  const organizationDrawerRef = ref<ArtDrawerExpose<Record<string, never>>>()
  const { deleteGuardRef, deleteRecord, deleteBusy } = useRecordDeleteGuard('sys_role', '角色')
  const isDesktopOrganizationLayout = useMediaQuery('(min-width: 1201px)')
  const organizationTree = ref<OrganizationFilterItem[]>([])
  const organizationFilterLoading = ref(false)
  const selectedTenantId = computed(() => effectiveTenantId.value ?? '')
  const selectedOrganizationKey = ref(ALL_ORGANIZATIONS_KEY)
  const includeDescendantOrganizations = ref(true)
  const selectedOrganization = computed(() =>
    selectedOrganizationKey.value === ALL_ORGANIZATIONS_KEY ||
    selectedOrganizationKey.value === UNASSIGNED_ORGANIZATION_KEY
      ? null
      : organizationTreeUtils.findNode(organizationTree.value, selectedOrganizationKey.value)
  )
  const selectedOrganizationLabel = computed(() => {
    if (selectedOrganizationKey.value === UNASSIGNED_ORGANIZATION_KEY) return '待归属角色'
    if (selectedOrganizationKey.value === ALL_ORGANIZATIONS_KEY) return '全部角色'
    return selectedOrganization.value?.organizationName ?? '全部角色'
  })
  const selectedOrganizationIds = computed(() => {
    const organization = selectedOrganization.value
    if (!organization?.id) return []
    if (!includeDescendantOrganizations.value) return [organization.id]
    return organizationTreeUtils
      .getDescendants(organizationTree.value, organization.id, true)
      .map((item) => item.id)
      .filter((id): id is string => Boolean(id))
  })
  const statusOptions = computed(() =>
    (getDictMap.value.commonBoolean ?? []).map((item) => ({
      ...item,
      value: item.value === 'true'
    }))
  )
  const searchItems = computed<SearchFormItem[]>(() => [
    {
      label: '角色名称',
      key: 'roleName',
      type: 'input',
      placeholder: '请输入角色名称',
      clearable: true
    },
    {
      label: '角色编码',
      key: 'roleCode',
      type: 'input',
      placeholder: '请输入角色编码',
      clearable: true
    },
    {
      label: '角色描述',
      key: 'description',
      type: 'input',
      placeholder: '请输入角色描述',
      clearable: true
    },
    {
      label: '是否启用',
      key: 'enabled',
      type: 'select',
      props: {
        placeholder: '请选择是否启用',
        options: statusOptions.value,
        clearable: true
      }
    },
    {
      label: '创建日期',
      key: 'daterange',
      type: 'date',
      props: {
        style: { width: '100%' },
        placeholder: '请选择日期范围',
        type: 'daterange',
        rangeSeparator: '至',
        startPlaceholder: '开始日期',
        endPlaceholder: '结束日期',
        valueFormat: 'YYYY-MM-DD',
        shortcuts: [
          { text: '今日', value: [new Date(), new Date()] },
          { text: '最近一周', value: [new Date(Date.now() - 604800000), new Date()] },
          { text: '最近一个月', value: [new Date(Date.now() - 2592000000), new Date()] }
        ]
      }
    }
  ])
  const searchBarProps = computed<ArtTableQuerySearchBarProps>(() => ({
    items: searchItems.value
  }))
  const headerActions = computed<ArtTableQueryHeaderAction[]>(() => [
    {
      type: 'add',
      label: '新增角色',
      permission: 'System:Role:Add',
      onClick: () => showDialog('add')
    }
  ])
  const tableProps: ArtTableQueryTableProps = {
    rowKey: 'id',
    tableLayout: 'fixed',
    emptyText: '暂无符合条件的角色',
    emptyDescription: '可调整筛选条件，或新增角色后再配置菜单权限。'
  }
  interface RoleEditDialogExpose {
    handleOpen: (data: { type: 'add' | 'edit'; roleData?: RoleListItem }) => Promise<void>
  }
  interface RolePermissionDialogExpose {
    handleOpen: (data: RoleListItem) => Promise<void>
  }
  const roleEditDialogRef = ref<RoleEditDialogExpose>()
  const rolePermissionDialogRef = ref<RolePermissionDialogExpose>()
  const roleMemberSource = useRoleMemberSource()
  const roleUserDialogRef = ref<InstanceType<typeof RoleUserDialog>>()
  const isBuiltinRegisterRole = (row: RoleListItem): boolean => isBuiltinMemberRole(row.builtinType)
  const isSuperRole = (row: RoleListItem): boolean => isProtectedAdminRole(row.builtinType)
  const getRoleMoreActions = (row: RoleListItem): ButtonMoreItem[] => {
    if (isSuperRole(row)) {
      return []
    }
    const actions: ButtonMoreItem[] = [
      {
        key: 'users',
        label: '分配用户',
        icon: 'ri:user-add-line',
        auth: 'System:Role:AssignUser'
      },
      {
        key: 'edit',
        label: '编辑角色',
        icon: 'ri:edit-2-line',
        auth: 'System:Role:Edit'
      },
      {
        key: 'delete',
        label: '删除角色',
        icon: 'ri:delete-bin-4-line',
        color: 'var(--el-color-danger)',
        auth: 'System:Role:Delete',
        disabled: deleteBusy.value
      }
    ]
    return isBuiltinRegisterRole(row) ? actions.filter((item) => item.key !== 'delete') : actions
  }
  const showPermissionDialog = (row: RoleListItem) => {
    void rolePermissionDialogRef.value?.handleOpen(row)
  }
  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    getData,
    searchParams,
    resetSearchParams,
    handleSizeChange,
    handleCurrentChange,
    refreshData
  } = useTable<RoleListItem>({
    core: {
      apiFn: () => handleGetRoleList(),
      apiParams: {
        current: 1,
        size: 20
      },
      excludeParams: ['daterange'],
      columnsFactory: (): ColumnOption<RoleListItem>[] =>
        roleColumns<RoleListItem>({
          builtin: (row) => isSuperRole(row) || isBuiltinRegisterRole(row),
          protected: isSuperRole,
          permission: 'System:Role:AssignPermission',
          assignable: (row) => !isBuiltinRegisterRole(row) || isPlatformSuper.value,
          assign: showPermissionDialog,
          actions: getRoleMoreActions,
          run: (item, row) => buttonMoreClick(item, row),
          link: {
            permission: 'System:Role:AssignPermission',
            disabled: (row) =>
              row.builtinType === ROLE_BUILTIN_TYPES.TENANT_ADMIN ||
              (isBuiltinRegisterRole(row) && !isPlatformSuper.value),
            onClick: showPermissionDialog
          },

          fields: [
            {
              prop: 'tenant',
              label: '所属租户',
              minWidth: 180,
              formatter: (row: RoleListItem) =>
                h('div', { class: 'role-tenant-cell' }, [
                  h(
                    'strong',
                    { title: row.tenant?.tenantName },
                    row.tenant?.tenantName || '当前租户'
                  ),
                  row.tenant?.tenantCode
                    ? h('span', { title: row.tenant.tenantCode }, row.tenant.tenantCode)
                    : null
                ])
            },
            ...[
              {
                prop: 'organization',
                label: '适用组织',
                minWidth: 180,
                formatter: (row: RoleListItem) =>
                  row.organization
                    ? h('div', { class: 'role-organization-cell' }, [
                        h(
                          'strong',
                          { title: row.organization.organizationName },
                          row.organization.organizationName
                        ),
                        h(
                          'small',
                          { title: row.organization.organizationCode },
                          row.organization.organizationCode
                        )
                      ])
                    : h('span', { class: 'role-organization-cell__empty' }, '待归入组织')
              } as ColumnOption<RoleListItem>
            ],
            {
              prop: 'description',
              label: '角色描述',
              minWidth: 220,
              showOverflowTooltip: true
            },
            {
              prop: 'enabled',
              label: '是否启用',
              width: 96,
              dict: {
                code: 'commonBoolean',
                display: 'tag',
                value: (row) => String(row.enabled ?? '')
              }
            },
            {
              prop: 'createTime',
              label: '创建信息',
              minWidth: 190,
              sortable: true,
              formatter: (row: RoleListItem) =>
                h('div', { class: 'role-created-cell' }, [
                  h('span', null, formatWithDayjs(row.createTime) || '--'),
                  h('small', null, row.createBy || '系统创建')
                ])
            }
          ]
        })
    }
  })
  const enabledRoleCount = computed(() => data.value.filter((row) => row.enabled).length)
  const protectedRoleCount = computed(
    () => data.value.filter((row) => isSuperRole(row) || isBuiltinRegisterRole(row)).length
  )
  const workspaceMetrics = computed<BusinessWorkspaceMetric[]>(() => [
    {
      label: '当前结果',
      value: pagination.total,
      description: '随筛选条件实时更新',
      icon: 'ri:team-line'
    },
    {
      label: '本页启用',
      value: enabledRoleCount.value,
      description: '当前页可正常授权',
      icon: 'ri:checkbox-circle-line',
      tone: 'success'
    },
    {
      label: '受保护角色',
      value: protectedRoleCount.value,
      description: '内置角色限制关键操作',
      icon: 'ri:shield-keyhole-line',
      tone: 'warning'
    }
  ])
  const showDialog = (type: 'add' | 'edit', row?: RoleListItem) => {
    void roleEditDialogRef.value?.handleOpen({
      type,
      roleData: row
    })
  }
  const handleSearch = (params: Record<string, unknown>) => {
    const { daterange, ...filtersParams } = params
    const [startTime, endTime] = Array.isArray(daterange) ? daterange : [null, null]
    Object.assign(searchParams, { ...filtersParams, startTime, endTime })
    void getData()
  }
  const buttonMoreClick = (item: ButtonMoreItem, row: RoleListItem) => {
    switch (item.key) {
      case 'users':
        if (row.id)
          void roleUserDialogRef.value?.handleOpen({
            id: row.id,
            roleName: row.roleName,
            enabled: !!row.enabled,
            description: [row.roleCode, row.tenant?.tenantName, row.organization?.organizationName]
              .filter(Boolean)
              .join(' · ')
          })
        break
      case 'permission':
        showPermissionDialog(row)
        break
      case 'edit':
        showDialog('edit', row)
        break
      case 'delete':
        handleDeleteRole(row)
        break
    }
  }
  const handleDeleteRole = async (row: RoleListItem): Promise<void> => {
    if (!row.id || row.builtinType) return
    await deleteRecord({
      resourceType: 'role',
      resource: { id: row.id, label: row.roleName },
      permission: 'System:Role:Delete',
      confirmMessage: `删除后，已关联该角色的用户将失去对应菜单权限。确认删除「${row.roleName}」吗？`,
      remove: () => deleteRole(row),
      successMessage: '角色已删除',
      onDeleted: refreshData
    })
  }
  const handleGetRoleList = async () => {
    const { roleName, roleCode, description, enabled, startTime, endTime } =
      searchParams as RoleSearchParams
    const { from, to } = buildSupabasePageRange(pagination)
    return await fetchRoleList({
      tenantId: selectedTenantId.value || undefined,
      organizationIds: selectedOrganizationIds.value,
      organizationUnassigned: selectedOrganizationKey.value === UNASSIGNED_ORGANIZATION_KEY,
      roleName,
      roleCode,
      description,
      enabled,
      startTime,
      endTime,
      recordId: typeof route.query.recordId === 'string' ? route.query.recordId : undefined,
      from,
      to
    })
  }
  const loadOrganizationTree = async (): Promise<void> => {
    organizationFilterLoading.value = true
    try {
      const response = await fetchRoleOrganizationTree({
        tenantId: selectedTenantId.value || undefined
      })
      organizationTree.value = response.data ?? []
      if (
        selectedOrganizationKey.value !== ALL_ORGANIZATIONS_KEY &&
        selectedOrganizationKey.value !== UNASSIGNED_ORGANIZATION_KEY &&
        !organizationTreeUtils.findNode(organizationTree.value, selectedOrganizationKey.value)
      ) {
        selectedOrganizationKey.value = ALL_ORGANIZATIONS_KEY
      }
    } finally {
      organizationFilterLoading.value = false
    }
  }
  const handleOrganizationSelect = async (key: string): Promise<void> => {
    if (selectedOrganizationKey.value === key) return
    selectedOrganizationKey.value = key
    await getData()
  }
  const handleIncludeDescendantsChange = async (value: boolean): Promise<void> => {
    includeDescendantOrganizations.value = value
    if (selectedOrganization.value) await getData()
  }
  const handleOrganizationRefresh = async (): Promise<void> => {
    await loadOrganizationTree()
    await refreshData()
  }
  const openOrganizationDrawer = async (): Promise<void> => {
    await organizationDrawerRef.value?.handleOpen(
      {},
      {
        title: '筛选组织范围',
        subtitle: '按组织节点快速定位角色；可选择是否包含全部下级组织。',
        size: 'sm',
        contentHeight: 'calc(100vh - 118px)',
        showFooter: false,
        drawerProps: {
          appendToBody: true,
          bodyClass: 'role-organization-filter-drawer__body'
        }
      }
    )
  }
  onMounted(async () => {
    await loadOrganizationTree()
  })
  watch(
    () => route.query.recordId,
    (recordId, previousRecordId) => {
      if (recordId || previousRecordId) {
        selectedOrganizationKey.value = ALL_ORGANIZATIONS_KEY
        Object.assign(searchForm.value, {
          roleName: undefined,
          roleCode: undefined,
          description: undefined,
          enabled: undefined,
          daterange: undefined
        })
        Object.assign(searchParams, {
          roleName: undefined,
          roleCode: undefined,
          description: undefined,
          enabled: undefined,
          startTime: undefined,
          endTime: undefined
        })
      }
      void getData()
    }
  )
</script>

<style scoped lang="scss">
  .role-page {
    &__organization-panel {
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }

    &__drawer-filter {
      height: 100%;
      border: 0;
      border-radius: 0;
    }
  }
</style>
