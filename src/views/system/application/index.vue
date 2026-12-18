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
      <template v-if="canView" #actions>
        <ElSegmented
          v-model="viewMode"
          aria-label="应用展示方式"
          :options="viewOptions"
          @change="showToolbar = false"
        >
          <template #default="{ item }">
            <span class="flex items-center gap-1">
              <ArtSvgIcon :icon="item.icon" />{{ item.label }}
            </span>
          </template>
        </ElSegmented>
        <BusinessTableWorkspaceActions
          :table="table"
          :show-display-controls="viewMode === 'table'"
        />
      </template>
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
      :focusable="viewMode === 'table'"
      v-model:show-table-toolbar="showToolbar"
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
    >
      <template v-if="viewMode === 'cards'" #content>
        <ElScrollbar class="min-h-0 flex-1" :key="pagination?.current">
          <ArtAsyncState
            :loading="cardLoading"
            :error="cardError"
            :empty="!cardLoading && !cardError && !cardRows.length"
            empty-text="没有匹配的应用"
            empty-description="请调整应用名称、分类或状态后重试。"
            :min-height="220"
            @retry="table?.refreshData()"
          >
            <div class="application-grid">
              <ApplicationCard
                v-for="row in cardRows"
                :key="row.code"
                :row="row"
                :category="
                  categories.find((item) => item.value === row.category)?.label || row.category
                "
                :entries="
                  clients.map(({ label, client }) => ({ label, ...entryState(row, client) }))
                "
                @detail="editor?.open('view', row)"
              >
                <RowActions :row="row" />
              </ApplicationCard>
            </div>
          </ArtAsyncState>
        </ElScrollbar>
        <ElPagination
          v-if="pagination && pagination.total > pagination.size && !cardError"
          class="justify-end pt-3"
          :current-page="pagination.current"
          :page-size="pagination.size"
          :total="pagination.total"
          :pager-count="5"
          layout="total, prev, pager, next"
          @current-change="table?.changePage($event)"
        />
      </template>
    </ArtTableQuery>
    <ApplicationEditor ref="editor" :applications="rows" @saved="saved" />
    <ApplicationEndpointDrawer ref="endpoints" @saved="saved" />
    <MasterDataDeleteGuard ref="guard" />
  </div>
</template>

<script setup lang="tsx">
  import { ElMessage, ElSegmented, ElTag } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtAsyncState from '@/components/core/feedback/art-async-state/index.vue'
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
    fetchWorkspacePlan,
    fetchApplicationRegistry,
    changeApplication,
    fetchApplicationReferences,
    type ManagedApplication
  } from '@/api/system-manage/application-registry'
  import { downloadBlob } from '@/utils/file'
  import { deliveryLabel } from '@/api/system-manage/application-workspace'
  import { currentApplication } from '@/config/application'
  import { useUserStore } from '@/store/modules/user'
  import { useAuth } from '@/hooks/core/useAuth'
  import { useArtFeedback, notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { useDictionaryOptions } from '@/hooks/core/useDictionaryOptions'
  import { refreshApplicationDirectory } from '@/router/core/refresh-applications'
  import ApplicationIdentity from './modules/application-identity.vue'
  import ApplicationCard from './modules/application-card.vue'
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
  const viewMode = ref<'cards' | 'table'>('cards')
  const viewOptions = [
    { label: '卡片', value: 'cards', icon: 'ri:layout-grid-line' },
    { label: '表格', value: 'table', icon: 'ri:table-line' }
  ]
  const clients = [
    { client: 'web', label: 'Web' },
    { client: 'h5', label: '工作台' },
    { client: 'weixin', label: '小程序' }
  ] as const
  const showToolbar = ref(false)
  const cardRows = computed(() => (table.value?.dataState.rows.value ?? []) as ManagedApplication[])
  const cardLoading = computed(() => table.value?.dataState.loading.value ?? true)
  const cardError = computed(() =>
    table.value?.dataState.error.value ? '应用列表加载失败，请重试。' : null
  )
  const pagination = computed(() => table.value?.dataState.pagination.value)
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
  const exporting = ref(false)
  async function exportWorkspace() {
    if (exporting.value) return
    exporting.value = true
    try {
      const plan = await fetchWorkspacePlan()
      downloadBlob(new Blob([plan], { type: 'application/json' }), 'workspace-plan.json')
    } catch (error) {
      notifyFriendlyError(error, '打包清单导出失败，请刷新后重试')
    } finally {
      exporting.value = false
    }
  }
  const actions: ArtTableQueryHeaderAction[] = [
    {
      type: 'export',
      label: '导出打包清单',
      permission: 'System:Application:Endpoint',
      onClick: exportWorkspace
    },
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
  function entryState(row: ManagedApplication, client: (typeof clients)[number]['client']) {
    const config = resolveEndpoint(row, client, currentApplication.environment)
    if (!config?.visible) return { text: '隐藏', available: false }
    if (!config.enabled) return { text: '未开放', available: false }
    if (client === 'h5') {
      const profile = row.workspace?.[row.code]
      return {
        text: deliveryLabel(profile),
        available: row.enabled && (!profile || profile.status === 'active')
      }
    }
    const text =
      client === 'web'
        ? { hosted: '平台内', standalone: '独立应用', external: '外部链接' }[row.appType]
        : '已开放'
    return { text, available: row.enabled }
  }
  const RowActions = ({ row }: { row: ManagedApplication }) => (
    <BusinessTableRowActions row={row}>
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
  const columns = (): ColumnOption<ManagedApplication>[] => [
    {
      prop: 'name',
      label: '应用信息',
      minWidth: 218,
      link: {
        permission: 'System:Application:View',
        onClick: (row) => editor.value?.open('view', row)
      },
      formatter: (row) => <ApplicationIdentity row={row} />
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
    { prop: 'web', label: 'Web 入口', width: 106, formatter: (row) => entryState(row, 'web').text },
    { prop: 'mobile', label: '工作台', width: 112, formatter: (row) => entryState(row, 'h5').text },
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
      formatter: (row) => <RowActions row={row} />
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

<style scoped lang="scss">
  .application-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 305px), 1fr));
    gap: var(--art-space-4);
    padding: 1px var(--art-space-1) 1px 1px;
  }
</style>
