<template>
  <MenuWorkspace
    ref="workspace"
    title="菜单管理"
    description="统一维护导航层级、页面入口与按钮权限，确保路由结构和角色授权边界清晰一致。"
    :tags="[
      {
        label: canSortMenu ? '专业树形排序' : '排序只读',
        type: canSortMenu ? 'success' : 'info',
        effect: 'light'
      },
      { label: '树形权限结构', type: 'primary', effect: 'plain' }
    ]"
    :metrics="overviewCards"
    :actions="menuActions"
    v-model="formFilters"
    v-model:show-search-bar="showSearchBar"
    :search-items="formItems"
    :api-fn="fetchTableData"
    :api-params="tableApiParams"
    :response-adapter="responseAdapter"
    :header-actions="headerActions"
    :table-props="tableProps"
  >
    <template #notice>
      <MasterDeleteProcessingNotice
        :table="tableQueryRef"
        action-hint="请核对关联菜单；可先解除角色授权或处理编号场景后返回。"
      />
    </template>
    <MenuDetailDrawer ref="menuDetailDrawerRef" />
    <MenuDialog
      ref="menuDialogRef"
      :applications="applicationOptions"
      :selected-application="formFilters.appCode"
      @submit="handleMenuChanged"
    />
    <MenuSortDialog ref="menuSortDialogRef" :source="orderSource" @submit="handleMenuChanged" />
    <MasterDataDeleteGuard ref="deleteGuardRef" @cleared="handleSubmit" />
  </MenuWorkspace>
</template>
<script setup lang="ts">
  import { getFriendlySupabaseErrorMessage } from '@/utils/supabase'
  import { fetchApplicationRegistry } from '@/api/system-manage/application-registry'
  import { useUserStore } from '@/store/modules/user'
  import { useMenuStore } from '@/store/modules/menu'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { useRecordDeleteGuard } from '@/hooks/core/useRecordDeleteGuard'
  import { formatMenuTitle } from '@/utils/router'
  import MenuWorkspace from './menu-workspace.vue'
  import { menuMetrics, type MenuActions } from './columns'
  import type { ButtonMoreItem } from '@/components/core/forms/art-button-more/index.vue'
  import type { AppRouteRecord } from '@/types/router'
  import MenuDialog from './modules/menu-dialog.vue'
  import MenuDetailDrawer from './modules/menu-detail-drawer.vue'
  import type { MenuOrderSource } from './order-source'
  import MenuSortDialog from './modules/menu-sort-dialog.vue'
  import { getMenuActionSubject } from './modules/menu-presentation'
  import TreeUtils from '@/utils/tree'
  import { ElMessage } from 'element-plus'
  import { uniqBy } from 'lodash-es'
  import type { SearchFormItem } from '@/components/core/forms/art-search-bar/index.vue'
  import type {
    ArtTableQueryHeaderAction,
    ArtTableQueryTableProps
  } from '@/components/core/tables/art-table-query/index.vue'
  import type { ApiResponse } from '@/utils/table/table-cache'

  import {
    saveMenuTreeOrder,
    deleteMenu,
    fetchAllMenuList,
    fetchMenuChildren,
    fetchMenuList,
    type MenuListParams
  } from '@/api/system-manage'
  import { useAuth } from '@/hooks/core/useAuth'
  import MasterDataDeleteGuard from '@/components/business/master-data-delete-guard/index.vue'
  import MasterDeleteProcessingNotice from '@/components/business/master-delete-processing-notice/index.vue'

  defineOptions({ name: 'Menus' })

  const route = useRoute()
  const user = useUserStore()
  const menuStore = useMenuStore()
  const applicationOptions = ref<{ label: string; value: string }[]>([])
  const initialApplication = () =>
    typeof route.query.appCode === 'string' ? route.query.appCode : ''
  async function loadApplications() {
    try {
      const apps = user.isPlatformSuper ? await fetchApplicationRegistry() : menuStore.applications
      applicationOptions.value = apps
        .filter((app) => app.appType !== 'external')
        .map((app) => ({
          value: app.code,
          label: [app.shortName, app.name].filter(Boolean).join(' ')
        }))
    } catch (cause) {
      notifyFriendlyError(cause, '应用选项加载失败，请刷新后重试')
    }
  }
  onMounted(loadApplications)
  onActivated(() => {
    if (applicationOptions.value.length) void loadApplications()
  })

  const treeUtils = new TreeUtils({
    idKey: 'id',
    parentKey: 'parentId',
    childrenKey: 'children',
    deepClone: true
  })

  type MenuType = 'folder' | 'menu' | 'button'

  interface MenuDialogOpenData {
    row?: AppRouteRecord | Record<string, never>
    type?: MenuType
    parent?: AppRouteRecord
    menuTree: AppRouteRecord[]
    loadMenuTree?: () => Promise<AppRouteRecord[]>
  }

  interface MenuDialogExpose {
    handleOpen: (data: MenuDialogOpenData) => Promise<void>
  }

  interface MenuSortDialogExpose {
    handleOpen: (
      menuTree: AppRouteRecord[],
      loadMenuTree: () => Promise<AppRouteRecord[]>
    ) => Promise<void>
  }

  interface MenuDetailDrawerExpose {
    handleOpen: (
      row: AppRouteRecord,
      menuTree: AppRouteRecord[],
      loadMenuTree: () => Promise<AppRouteRecord[]>
    ) => Promise<void>
  }

  const { hasAuth } = useAuth()
  const canSortMenu = computed(() => hasAuth('System:Menu:Edit'))
  const orderSource: MenuOrderSource = {
    scope: 'tree',
    writable: () => canSortMenu.value,
    save: saveMenuTreeOrder,
    explain: (error) => getFriendlySupabaseErrorMessage(error, '菜单树保存失败')
  }

  const showSearchBar = ref(Boolean(initialApplication()))
  // 弹窗相关
  const workspace = ref<InstanceType<typeof MenuWorkspace>>()
  const tableQueryRef = computed(() => workspace.value?.table)
  const menuDialogRef = ref<MenuDialogExpose>()
  const menuDetailDrawerRef = ref<MenuDetailDrawerExpose>()
  const menuSortDialogRef = ref<MenuSortDialogExpose>()
  const { deleteGuardRef, deleteRecord, deleteBusy } = useRecordDeleteGuard('sys_menu', '菜单')

  const openMenuDialog = async (data: MenuDialogOpenData): Promise<void> => {
    await menuDialogRef.value?.handleOpen(data)
  }

  // 搜索相关
  const initialSearchState = {
    name: '',
    appCode: initialApplication(),
    path: ''
  }

  const formFilters = ref({ ...initialSearchState })
  const tableApiParams = {
    current: 1,
    size: 9999
  }

  const formItems = computed<SearchFormItem[]>(() => [
    {
      label: '所属应用',
      key: 'appCode',
      type: 'select',
      options: applicationOptions.value,
      props: { clearable: true, filterable: true, placeholder: '全部应用' }
    },
    {
      label: '菜单名称',
      key: 'name',
      type: 'input',
      props: { clearable: true, placeholder: '请输入菜单名称或权限标识' }
    },
    {
      label: '路由地址',
      key: 'path',
      type: 'input',
      props: { clearable: true, placeholder: '请输入路由、组件或外链地址' }
    }
  ])

  const tableProps = computed<ArtTableQueryTableProps>(() => ({
    rowKey: 'id',
    tableLayout: 'fixed',
    stripe: false,
    lazy: true,
    load: loadMenuChildren,
    treeProps: { children: 'children', hasChildren: 'hasChildren' },
    rowClassName: () => 'menu-tree-row',
    defaultExpandAll: false,
    emptyText: '暂无符合条件的菜单',
    emptyDescription: '可调整筛选条件，或新增菜单后再配置页面与按钮权限。',
    paginationOptions: {
      hideOnSinglePage: true
    }
  }))

  const headerActions = computed<ArtTableQueryHeaderAction[]>(() => [
    {
      type: 'add',
      label: '添加菜单',
      permission: 'System:Menu:Add',
      onClick: () => handleAdd('menu')
    },
    {
      key: 'tree-sort',
      label: '树形排序',
      icon: 'ri:drag-move-2-line',
      permission: 'System:Menu:Edit',
      buttonProps: { plain: true },
      onClick: () => void handleOpenSort()
    }
  ])

  const menuActions = computed<MenuActions>(() => ({
    viewPermission: 'System:Menu:View',
    view: handleView,
    items: getMenuActions,
    run: handleMenuAction,
    applications: applicationOptions.value,
    children: (id) => loadedChildrenByParent.get(id)
  }))
  // 数据相关
  const tableData = ref<AppRouteRecord[]>([])
  const loadedChildrenByParent = reactive(new Map<string, AppRouteRecord[]>())
  const completeMenuTreeCache = shallowRef<AppRouteRecord[] | null>(null)
  let completeMenuTreeLoad: Promise<AppRouteRecord[]> | null = null
  const loadedMenuRows = computed(() =>
    uniqBy([tableData.value, ...loadedChildrenByParent.values()].flat(), (row) => row.id)
  )
  const overviewCards = computed(() =>
    menuMetrics(loadedMenuRows.value, tableData.value.length, true)
  )
  const getMenuActions = (row: AppRouteRecord): ButtonMoreItem[] =>
    [
      {
        key: 'add',
        label: row.type === 'folder' ? '新增子菜单' : '新增按钮权限',
        icon: row.type === 'folder' ? 'ri:file-add-line' : 'ri:add-circle-line',
        auth: 'System:Menu:Add',
        hidden: row.type === 'button'
      },
      {
        key: 'edit',
        label: `编辑${getMenuActionSubject(row)}`,
        icon: 'ri:edit-2-line',
        auth: 'System:Menu:Edit'
      },
      {
        key: 'delete',
        label: `删除${getMenuActionSubject(row)}`,
        icon: 'ri:delete-bin-4-line',
        color: 'var(--el-color-danger)',
        auth: 'System:Menu:Delete',
        disabled: deleteBusy.value
      }
    ].filter((item) => !item.hidden)

  const handleMenuAction = (item: ButtonMoreItem, row: AppRouteRecord): void => {
    switch (item.key) {
      case 'add':
        void handleAdd(row.type === 'folder' ? 'menu' : 'button', row)
        break
      case 'edit':
        void handleEdit(row)
        break
      case 'delete':
        void handleDelete(row)
        break
    }
  }

  const fetchTableData = (params: MenuListParams, context?: { signal?: AbortSignal }) => {
    const query: MenuListParams = {
      name: params.name,
      appCode: params.appCode,
      path: params.path,
      recordId: typeof route.query.recordId === 'string' ? route.query.recordId : undefined
    }

    return fetchMenuList(query, context?.signal)
  }

  const responseAdapter = (response: { data: AppRouteRecord[] }): ApiResponse<AppRouteRecord> => {
    loadedChildrenByParent.clear()
    completeMenuTreeCache.value = null
    tableData.value = response.data

    return {
      records: response.data,
      total: response.data.length,
      current: tableApiParams.current,
      size: tableApiParams.size
    }
  }

  const loadCompleteMenuTree = async (): Promise<AppRouteRecord[]> => {
    if (completeMenuTreeCache.value) return completeMenuTreeCache.value
    if (!completeMenuTreeLoad) {
      completeMenuTreeLoad = (async () => {
        const { data, error } = await fetchAllMenuList()
        if (error) throw error
        const tree = treeUtils.listToTree(data ?? [], (a, b) => (a.sort ?? 0) - (b.sort ?? 0))
        completeMenuTreeCache.value = tree
        return tree
      })().finally(() => {
        completeMenuTreeLoad = null
      })
    }
    return completeMenuTreeLoad
  }

  const showMenuTreeLoadError = (error: unknown): void => {
    ElMessage.error(getFriendlySupabaseErrorMessage(error, '菜单层级加载失败，请稍后重试'))
  }

  const loadMenuChildren: NonNullable<ArtTableQueryTableProps['load']> = async (
    row,
    _treeNode,
    resolve
  ) => {
    const menu = row as AppRouteRecord
    if (!menu.id) {
      resolve([])
      return
    }

    const { data, error } = await fetchMenuChildren(menu.id)
    if (error) {
      showMenuTreeLoadError(error)
      resolve([])
      return
    }

    const children = data ?? []
    loadedChildrenByParent.set(menu.id, children)
    resolve(children)
  }

  const handleView = async (row: AppRouteRecord): Promise<void> => {
    try {
      await menuDetailDrawerRef.value?.handleOpen(
        row,
        completeMenuTreeCache.value ?? [],
        loadCompleteMenuTree
      )
    } catch (error) {
      showMenuTreeLoadError(error)
    }
  }

  const handleOpenSort = async (): Promise<void> => {
    try {
      await menuSortDialogRef.value?.handleOpen(
        completeMenuTreeCache.value ?? [],
        loadCompleteMenuTree
      )
    } catch (error) {
      showMenuTreeLoadError(error)
    }
  }

  /**
   * 添加菜单/权限
   */
  const handleAdd = async (type: MenuType, row?: AppRouteRecord): Promise<void> => {
    try {
      await openMenuDialog({
        row: {},
        type,
        parent: row,
        menuTree: completeMenuTreeCache.value ?? [],
        loadMenuTree: loadCompleteMenuTree
      })
    } catch (error) {
      showMenuTreeLoadError(error)
    }
  }

  /**
   * 编辑菜单/权限
   * @param row 菜单行数据
   */
  const handleEdit = async (row: AppRouteRecord): Promise<void> => {
    try {
      await openMenuDialog({
        row,
        parent: row,
        menuTree: completeMenuTreeCache.value ?? [],
        loadMenuTree: loadCompleteMenuTree
      })
    } catch (error) {
      showMenuTreeLoadError(error)
    }
  }

  /**
   * 提交表单数据
   */
  const handleSubmit = (): void => {
    completeMenuTreeCache.value = null
    loadedChildrenByParent.clear()
    void tableQueryRef.value?.refreshData()
  }

  // 导航与动态路由在启动时装配；菜单层级或页面配置变更后重新读取授权树。
  const handleMenuChanged = (): void => {
    window.location.reload()
  }

  /**
   * 删除菜单
   */
  const handleDelete = async (row: AppRouteRecord): Promise<void> => {
    if (!row.id) {
      ElMessage.error('未找到需要删除的菜单，请刷新后重试')
      return
    }
    const menuId = row.id
    let ids: string[] = []
    let collectionVersion: number | undefined
    await deleteRecord({
      resourceType: 'menu',
      resource: { id: String(menuId), label: formatMenuTitle(row.meta?.title) },
      permission: 'System:Menu:Delete',
      resolveResources: async () => {
        if (completeMenuTreeLoad) await completeMenuTreeLoad
        completeMenuTreeCache.value = null
        const completeMenuTree = await loadCompleteMenuTree()
        collectionVersion = completeMenuTree[0]?.collectionVersion
        const descendants = treeUtils.getDescendants(completeMenuTree, menuId, true)
        if (!descendants.length) throw new Error('菜单已变化，请刷新后重试删除')
        ids = descendants.map((item) => String(item.id))
        return descendants.map((item) => ({
          id: String(item.id),
          label: formatMenuTitle(item.meta?.title)
        }))
      },
      confirmMessage: `删除「${formatMenuTitle(row.meta?.title)}」后，其下级菜单与按钮权限会一并移除，关联角色也将失去对应访问权限。确认继续吗？`,
      remove: () => deleteMenu({ ids, collectionVersion }),
      successMessage: '菜单删除成功',
      onDeleted: async () => {
        window.location.reload()
      }
    })
  }

  watch(
    () => [route.query.recordId, route.query.appCode],
    () => {
      if (route.name !== 'Menu') return
      formFilters.value = { ...initialSearchState, appCode: initialApplication() }
      if (initialApplication()) showSearchBar.value = true
      void tableQueryRef.value?.refreshCreate()
    }
  )
</script>
