<template>
  <div class="business-workspace-page art-full-height">
    <BusinessWorkspaceHeader
      density="compact"
      eyebrow="APPLICATION MANAGEMENT"
      title="应用管理"
      description="维护各端应用入口和菜单归属。业务应用沿用角色的菜单授权。"
      icon="ri:apps-2-line"
      :metrics="metrics"
      :tags="[{ label: '全平台配置', type: 'primary' }]"
    >
      <template #actions><BusinessTableWorkspaceActions v-if="canView" :table="table" /></template>
    </BusinessWorkspaceHeader>
    <ArtEmptyState
      v-if="!canView"
      title="没有应用管理权限"
      description="请联系平台管理员核对账号和角色。"
    />
    <ArtTableQuery
      v-else
      ref="table"
      v-model="search"
      focusable
      :search-items="filters"
      :api-fn="load"
      :columns-factory="columns"
      :header-actions="actions"
      header-actions-placement="workspace"
      :table-props="{
        rowKey: 'code',
        emptyText: '没有匹配的应用',
        emptyDescription: '请调整应用名称、分类或状态后重试。',
        paginationOptions: { hideOnSinglePage: true }
      }"
      :api-params="{ current: 1, size: 100 }"
    />
    <ApplicationEditor ref="editor" :applications="rows" @saved="saved" />
    <ApplicationEndpointDrawer ref="endpoints" @saved="saved" />
    <MasterDataDeleteGuard ref="guard" />
  </div>
</template>

<script setup lang="tsx">
  import { ElMessage, ElTag } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtEmptyState from '@/components/core/feedback/art-empty-state/index.vue'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import BusinessTableRowActions from '@/components/business/business-table-row-actions/index.vue'
  import BusinessTableWorkspaceActions from '@/components/business/business-table-workspace-actions/index.vue'
  import BusinessWorkspaceHeader, {
    type BusinessWorkspaceMetric
  } from '@/components/business/business-workspace-header/index.vue'
  import MasterDataDeleteGuard from '@/components/business/master-data-delete-guard/index.vue'
  import type {
    ArtTableQueryExpose,
    ArtTableQueryHeaderAction
  } from '@/components/core/tables/art-table-query/index.vue'
  import type { SearchFormItem } from '@/components/core/forms/art-search-bar/index.vue'
  import type { ColumnOption } from '@/types'
  import {
    fetchApplicationRegistry,
    changeApplication,
    fetchApplicationReferences,
    type ManagedApplication
  } from '@/api/system-manage/application-registry'
  import { currentApplication } from '@/config/application'
  import { useUserStore } from '@/store/modules/user'
  import { useAuth } from '@/hooks/core/useAuth'
  import { useArtFeedback, notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { useDictionaryOptions } from '@/hooks/core/useDictionaryOptions'
  import { refreshApplicationDirectory } from '@/router/core/refresh-applications'
  import ApplicationEditor from './modules/application-editor.vue'
  import ApplicationEndpointDrawer from './modules/application-endpoint.vue'
  import { resolveEndpoint } from './modules/endpoints'

  defineOptions({ name: 'ApplicationManagement' })
  const user = useUserStore()
  const { hasAuth } = useAuth()
  const { confirmAction } = useArtFeedback()
  const canView = computed(() => user.isPlatformSuper && hasAuth('System:Application:View'))
  const router = useRouter()
  const route = useRoute()
  const table = ref<ArtTableQueryExpose>()
  const guard = ref<InstanceType<typeof MasterDataDeleteGuard>>()
  const editor = ref<InstanceType<typeof ApplicationEditor>>()
  const endpoints = ref<InstanceType<typeof ApplicationEndpointDrawer>>()
  const rows = shallowRef<ManagedApplication[]>([])
  const search = ref({ keyword: '', category: '', enabled: '' })
  const categories = useDictionaryOptions('applicationCategory')
  const busy = ref(false)
  const filters: SearchFormItem[] = [
    {
      key: 'keyword',
      label: '应用名称',
      type: 'input',
      props: { clearable: true, placeholder: '名称、简称或标识' }
    },
    {
      key: 'category',
      label: '应用分类',
      type: 'select',
      options: categories,
      props: { clearable: true }
    },
    {
      key: 'enabled',
      label: '启用状态',
      type: 'select',
      options: useDictionaryOptions('commonBoolean'),
      props: { clearable: true }
    }
  ]
  const actions: ArtTableQueryHeaderAction[] = [
    {
      type: 'add',
      label: '新增应用',
      permission: 'System:Application:Add',
      onClick: () => void editor.value?.open('create')
    }
  ]
  const metrics = computed<BusinessWorkspaceMetric[]>(() => [
    {
      label: '应用总数',
      value: rows.value.length,
      description: '含独立应用与外部链接',
      icon: 'ri:apps-2-line'
    },
    {
      label: '已启用',
      value: rows.value.filter((r) => r.enabled).length,
      description: '已开启全局访问',
      icon: 'ri:checkbox-circle-line',
      tone: 'success'
    },
    {
      tone: 'info',
      label: '移动端已开放',
      value: rows.value.filter(
        (r) => r.enabled && resolveEndpoint(r, 'h5', currentApplication.environment)?.enabled
      ).length,
      description: '当前环境的 H5 入口',
      icon: 'ri:smartphone-line'
    },
    {
      tone: 'warning',
      label: '关联目录',
      value: rows.value.reduce((total, r) => total + r.roots.length, 0),
      description: '归属各应用的顶级菜单',
      icon: 'ri:node-tree'
    }
  ])
  async function load(
    params: Partial<typeof search.value> & { current?: number; size?: number },
    context?: { signal?: AbortSignal }
  ) {
    const apps = await fetchApplicationRegistry(context?.signal)
    if (!context?.signal?.aborted) rows.value = apps
    const keyword = params.keyword?.trim().toLowerCase()
    const filtered = apps.filter(
      (row) =>
        (!params.category || row.category === params.category) &&
        (!params.enabled || String(row.enabled) === params.enabled) &&
        (!keyword ||
          [row.code, row.name, row.shortName].some((text) => text.toLowerCase().includes(keyword)))
    )
    const size = params.size || 100
    const start = ((params.current || 1) - 1) * size
    return { data: filtered.slice(start, start + size), total: filtered.length, error: null }
  }
  function summary(row: ManagedApplication, client: 'web' | 'h5') {
    const config = resolveEndpoint(row, client, currentApplication.environment)
    if (!config?.visible) return '隐藏'
    if (!config.enabled) return '未开放'
    return client === 'web'
      ? { hosted: '平台内', standalone: '独立应用', external: '外部链接' }[row.appType]
      : '已开放'
  }
  const columns = (): ColumnOption<ManagedApplication>[] => [
    {
      prop: 'name',
      label: '应用信息',
      minWidth: 218,
      link: {
        permission: 'System:Application:View',
        onClick: (row) => editor.value?.open('view', row)
      },
      formatter: (row) => (
        <div class="flex min-w-0 items-center gap-3">
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--art-gray-100)] text-lg"
            style={{ color: row.themeColor || 'var(--theme-color)' }}
          >
            {row.iconUrl ? (
              <img alt="" width="28" height="28" class="rounded object-contain" src={row.iconUrl} />
            ) : (
              <ArtSvgIcon icon={row.icon} />
            )}
          </span>
          <div class="grid min-w-0 gap-1 text-left">
            <strong class="truncate text-sm font-semibold" title={row.name}>
              {row.name}
            </strong>
            <span class="truncate text-xs text-[var(--art-gray-600)]">
              {row.shortName.toLowerCase() === row.code
                ? row.code
                : row.shortName + ' · ' + row.code}
            </span>
          </div>
        </div>
      )
    },
    {
      prop: 'category',
      label: '分类',
      width: 90,
      dict: { code: 'applicationCategory', display: 'text' }
    },
    {
      prop: 'roots',
      label: '关联菜单',
      minWidth: 146,
      formatter: (row) =>
        row.roots.length ? (
          <span title={row.roots.map((r) => r.title).join('、')}>
            {row.roots[0].title}
            {row.roots.length > 1 ? ' 等 ' + row.roots.length + ' 项' : ''}
          </span>
        ) : (
          '—'
        )
    },
    { prop: 'web', label: 'Web 入口', width: 106, formatter: (row) => summary(row, 'web') },
    { prop: 'mobile', label: '移动端', width: 96, formatter: (row) => summary(row, 'h5') },
    { prop: 'sort', label: '排序', width: 75 },
    {
      prop: 'enabled',
      label: '状态',
      width: 88,
      formatter: (row) => (
        <ElTag type={row.enabled ? 'success' : 'info'}>{row.enabled ? '启用' : '停用'}</ElTag>
      )
    },
    {
      prop: 'operation',
      label: '操作',
      fixed: 'right',
      align: 'right',
      width: 148,
      formatter: (row) => (
        <BusinessTableRowActions>
          <ArtButtonTable
            type="edit"
            label="编辑应用"
            permission="System:Application:Edit"
            onClick={() => editor.value?.open('edit', row)}
          />
          <ArtButtonTable
            icon="ri:links-line"
            label="配置入口"
            permission="System:Application:Endpoint"
            onClick={() => endpoints.value?.open(row)}
          />
          <ArtButtonMore
            list={more(row)}
            onClick={(item: ButtonMoreItem) => void handleAction(item, row)}
          />
        </BusinessTableRowActions>
      )
    }
  ]
  function more(row: ManagedApplication): ButtonMoreItem[] {
    return [
      { key: 'view', label: '应用详情', icon: 'ri:eye-line', auth: 'System:Application:View' },
      {
        key: 'bind',
        label: '关联菜单',
        icon: 'ri:node-tree',
        auth: 'System:Application:Bind',
        hidden: row.appType === 'external'
      },
      {
        key: 'menus',
        label: '查看菜单',
        icon: 'ri:menu-line',
        auth: 'System:Menu:View',
        hidden: row.appType === 'external'
      },
      {
        key: 'status',
        label: row.enabled ? '停用应用' : '启用应用',
        icon: row.enabled ? 'ri:pause-circle-line' : 'ri:play-circle-line',
        auth: 'System:Application:Status',
        hidden: row.isBuiltin,
        disabled: busy.value
      },
      {
        key: 'delete',
        label: '删除应用',
        icon: 'ri:delete-bin-4-line',
        auth: 'System:Application:Delete',
        color: 'var(--el-color-danger)',
        hidden: row.isBuiltin || row.enabled,
        disabled: busy.value
      }
    ].filter((item) => !item.hidden)
  }
  async function saved(rebuild = false) {
    try {
      await table.value?.refreshData()
      await refreshApplicationDirectory(rebuild)
    } catch (cause) {
      notifyFriendlyError(cause, '配置已保存，目录刷新失败，请刷新页面')
    }
  }

  async function blocked(row: ManagedApplication) {
    if (!guard.value) return true
    return guard.value.inspect({
      resourceLabel: '应用',
      resources: [{ id: row.code, label: row.name }],
      fetchDependencies: () => fetchApplicationReferences(row.code),
      dependencyMeta: {
        menu: {
          label: '所属菜单及权限',
          unit: '项',
          description: '请先转移菜单归属，原角色授权将一并保留。',
          actionLabel: '查看菜单',
          routeName: 'Menu',
          routeQuery: (record) => ({ recordId: record.recordId }),
          order: 1
        },
        endpoint: {
          label: '应用入口',
          unit: '个',
          description: '请先关闭独立入口，解除单点登录并清空小程序标识。',
          actionLabel: '配置入口',
          routeName: 'ApplicationManagement',
          routeQuery: (record) => ({ application: row.code, endpoint: record.recordId }),
          order: 2
        }
      }
    })
  }
  async function handleAction(item: ButtonMoreItem, row: ManagedApplication) {
    if (busy.value || !canView.value) return
    if (item.key === 'bind' || item.key === 'view') return editor.value?.open(item.key, row)
    if (item.key === 'menus') return router.push({ name: 'Menu', query: { appCode: row.code } })
    if (item.key !== 'delete' && item.key !== 'status') return
    const removing = item.key === 'delete'
    const title = removing ? '删除应用' : row.enabled ? '停用应用' : '启用应用'
    const input = { code: row.code, revision: row.revision }
    busy.value = true
    try {
      if (removing && (await blocked(row))) return
      try {
        await confirmAction(
          '确认' +
            title +
            '「' +
            row.name +
            '」？' +
            (removing
              ? '此操作会移除应用配置，无法恢复。'
              : row.enabled
                ? '各端入口和所属菜单权限将同时停用。'
                : '各端将按入口配置和用户权限开放。'),
          title,
          { confirmButtonText: title, cancelButtonText: '取消', type: 'warning' }
        )
      } catch {
        return
      }
      try {
        if (removing) await changeApplication({ action: 'delete', input })
        else
          await changeApplication({ action: 'status', input: { ...input, enabled: !row.enabled } })
      } catch (cause) {
        if (removing && (await blocked(row))) return
        notifyFriendlyError(cause, title + '失败，请刷新后重试')
        return
      }
      ElMessage.success(title + '成功')
      await saved()
    } finally {
      busy.value = false
    }
  }
  watch([() => route.query.endpoint, rows], () => {
    const selection = route.query.endpoint
    const row = rows.value.find((r) => r.code === route.query.application)
    const endpoint = row?.endpoints.find(
      (item) => item.environment + '-' + item.client === selection
    )
    if (
      route.name === 'ApplicationManagement' &&
      row &&
      endpoint &&
      hasAuth('System:Application:Endpoint')
    ) {
      void endpoints.value?.open(row, endpoint)
      void router.replace({ name: 'ApplicationManagement' })
    }
  })
</script>
