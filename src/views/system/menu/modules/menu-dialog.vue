<template>
  <MenuEditor
    ref="dialogRef"
    v-model="form"
    :type="form.type"
    :fields="formItems"
    :rules="rules"
    :tree-error="treeError"
    :submit="save"
    @retry="loadMenuTree"
  />
</template>

<script setup lang="ts">
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import type { FormRules } from 'element-plus'
  import { formatMenuTitle } from '@/utils/router'
  import type { AppRouteRecord } from '@/types/router'
  import MenuEditor from './menu-editor.vue'
  import { createMenuEditorItems, type MenuType } from './menu-fields'
  import { useArtOverlaySession } from '@/hooks/core/useArtOverlay'
  import { useWindowSize } from '@vueuse/core'

  import { saveMenuDefinition } from '@/api/system-manage'
  import { useUserStore } from '@/store/modules/user'
  import {
    buildMenuEditOrderUpdates,
    filterMenuParentTree,
    isMenuParentAvailable,
    normalizeMenuParentId
  } from './menu-order'

  const { width } = useWindowSize()

  interface MenuFormData extends MenuFormSelectData {
    id?: string
    appCode?: string
    parentId?: string | null
    name: string
    title: string
    path: string
    component: string
    icon: string
    isEnable: boolean
    sort: number
    keepAlive: boolean
    isHide: boolean
    mobileVisible: boolean
    mobileOrderInput: string
    isHideTab: boolean
    link: string
    isIframe: boolean
    showBadge: boolean
    showTextBadge: string
    fixedTab: boolean
    activePath: string
    roles: string[]
    isFullPage: boolean
  }

  interface MenuFormSelectData {
    menuTree?: AppRouteRecord[]
  }

  interface MenuDialogOpenData {
    row?: AppRouteRecord
    type?: MenuType
    parent?: AppRouteRecord | MenuFormData
    menuTree?: AppRouteRecord[]
    loadMenuTree?: () => Promise<AppRouteRecord[]>
  }

  interface Emits {
    (e: 'submit', data: MenuFormData): void
  }

  type MenuFormModel = MenuFormData & { type: MenuType }

  const props = defineProps<{
    applications: { value: string; label: string }[]
    selectedApplication?: string
  }>()
  const emit = defineEmits<Emits>()
  const dialogRef = ref<InstanceType<typeof MenuEditor>>()
  const menuTreeSession = useArtOverlaySession(() => Boolean(unref(dialogRef.value?.visible)))

  const userStore = useUserStore()
  const { getDictMap } = storeToRefs(userStore)

  const createInitialForm = (): MenuFormModel => ({
    id: undefined,
    appCode: props.selectedApplication || undefined,
    type: 'menu',
    parentId: '',
    name: '',
    path: '',
    title: '',
    component: '',
    icon: '',
    isEnable: true,
    sort: 1,
    keepAlive: true,
    isHide: false,
    mobileVisible: true,
    mobileOrderInput: '',
    isHideTab: false,
    link: '',
    isIframe: false,
    showBadge: false,
    showTextBadge: '',
    fixedTab: false,
    activePath: '',
    roles: [],
    isFullPage: false
  })

  const form = ref<MenuFormModel>(createInitialForm())
  const sourceMenuTree = shallowRef<AppRouteRecord[]>([])
  const treeError = ref(false)
  const menuTreeLoader = shallowRef<(() => Promise<AppRouteRecord[]>) | undefined>()
  const originalParentId = ref<string | null>(null)
  const originalSort = ref(1)
  const originalVersion = ref<number>()

  const menuTypeLabel = computed(
    () => ({ folder: '目录', menu: '菜单', button: '权限' })[form.value.type]
  )

  const select = ref<MenuFormSelectData>({
    menuTree: []
  })

  const hasParentId = (parentId?: string | null): boolean => parentId != null && parentId !== ''

  const resolveFolderComponent = (parentId?: string | null): string =>
    hasParentId(parentId) ? '' : '/index/index'

  const syncComponentByType = (): void => {
    if (form.value.type === 'folder') {
      if (form.value.id != null) return
      form.value.component = resolveFolderComponent(form.value.parentId)
      return
    }

    if (form.value.type === 'button') {
      form.value.path = ''
      form.value.component = ''
    }
  }

  const rules: FormRules = {
    name: [
      { required: true, message: '请输入权限标识', trigger: 'blur' },
      { min: 2, max: 50, message: '长度在 2 到 50 个字符', trigger: 'blur' }
    ],
    path: [
      {
        validator: (_rule, value, callback) => {
          if (form.value.type !== 'button' && !String(value ?? '').trim()) {
            callback(new Error('请输入路由地址'))
            return
          }
          callback()
        },
        trigger: 'blur'
      }
    ]
  }

  /**
   * 表单项配置
   */
  const formItems = computed(() =>
    createMenuEditorItems(form.value, {
      applications: props.applications,
      onTypeChange: handleMenuTypeChange,
      types: getDictMap.value.menuType,
      route: {
        parents: select.value.menuTree,
        parentLabel: (data) => formatMenuTitle(data.meta?.title),
        onParentChange: form.value.type === 'folder' ? handleParentChange : undefined
      },
      switchSpan: width.value < 640 ? 12 : 6
    })
  )

  const handleMenuTypeChange = async (
    value: string | number | boolean | undefined
  ): Promise<void> => {
    if (value !== 'folder' && value !== 'menu' && value !== 'button') return

    syncComponentByType()
    await dialogRef.value?.clearValidate()
  }

  const handleParentChange = (): void => {
    syncComponentByType()
  }

  /**
   * 加载表单数据（编辑模式）
   */
  const loadFormData = (
    row: AppRouteRecord | Record<string, never>,
    defaultType: MenuType
  ): void => {
    const {
      id,
      parentId = form.value.parentId,
      type,
      name,
      sort,
      path,
      component,
      meta: routeMeta = {}
    } = row
    const meta = routeMeta as NonNullable<AppRouteRecord['meta']>
    Object.assign(form.value, {
      id,
      appCode: row.appCode || form.value.appCode,
      parentId,
      type: type || defaultType,
      title: formatMenuTitle(meta?.title || ''),
      name,
      sort,
      path,
      component,
      icon: meta.icon ?? '',
      keepAlive: meta.keepAlive ?? false,
      isHide: meta.isHide ?? false,
      mobileVisible: meta.mobileVisible !== false,
      mobileOrderInput:
        typeof meta.mobileOrder === 'number' &&
        Number.isSafeInteger(meta.mobileOrder) &&
        meta.mobileOrder >= 1 &&
        meta.mobileOrder <= 99999
          ? String(meta.mobileOrder)
          : '',
      isHideTab: meta.isHideTab ?? false,
      isEnable: meta.isEnable ?? true,
      link: meta.link ?? '',
      isIframe: meta.isIframe ?? false,
      showBadge: meta.showBadge ?? false,
      showTextBadge: meta.showTextBadge ?? '',
      fixedTab: meta.fixedTab ?? false,
      activePath: meta.activePath ?? '',
      isFullPage: meta.isFullPage ?? false
    })
  }

  /**
   * 提交表单
   */
  const save = async (): Promise<boolean> => {
    try {
      const {
        id,
        appCode,
        parentId,
        path,
        component = '',
        name,
        type,
        sort,
        ...rest
      } = toRaw(form.value)
      const normalizedParentId = normalizeMenuParentId(parentId)
      if (!isMenuParentAvailable(sourceMenuTree.value, id, normalizedParentId)) {
        ElMessage.error('父级菜单无效，不能选择当前菜单或其下级')
        return false
      }
      const submitPath = type === 'button' ? '' : path
      const submitComponent =
        type === 'folder'
          ? id != null
            ? component
            : resolveFolderComponent(normalizedParentId)
          : type === 'button'
            ? ''
            : component
      const parentChanged = originalParentId.value !== normalizedParentId
      const targetSort =
        parentChanged && sort === originalSort.value ? Number.MAX_SAFE_INTEGER : sort
      const sortUpdates =
        id && (parentChanged || sort !== originalSort.value)
          ? buildMenuEditOrderUpdates({
              tree: sourceMenuTree.value,
              id,
              sourceParentId: originalParentId.value,
              targetParentId: normalizedParentId,
              targetSort
            })
          : []
      const normalizedSort = sortUpdates.find((item) => item.id === id)?.sort ?? sort
      const { mobileVisible, mobileOrderInput, ...menuMeta } = rest
      const mobileOrder = mobileOrderInput.trim()
      if (type === 'menu' && mobileOrder && !/^[1-9][0-9]{0,4}$/.test(mobileOrder)) {
        ElMessage.warning('移动端排序须为 1 至 99999 的整数')
        return false
      }
      const params: AppRouteRecord = {
        ...(!normalizedParentId && appCode ? { appCode } : {}),
        parentId: normalizedParentId,
        path: submitPath,
        component: submitComponent,
        name,
        type,
        sort: normalizedSort,
        meta: {
          ...menuMeta,
          ...(type === 'button' ? {} : { mobileVisible }),
          ...(type === 'menu' ? { mobileOrder: mobileOrder ? Number(mobileOrder) : null } : {})
        }
      }
      await saveMenuDefinition(id == null ? params : { ...params, id }, sortUpdates, {
        version: originalVersion.value,
        collectionVersion: sourceMenuTree.value[0]?.collectionVersion
      })
      emit('submit', { ...form.value })
      return true
    } catch (error) {
      notifyFriendlyError(error, '菜单保存失败，请检查层级与排序后重试', 'warning')
      return false
    }
  }

  const handleSetParent = (row: Pick<MenuFormData, 'id' | 'menuTree'> = {}): void => {
    form.value.parentId = row.id ?? null
    select.value = {
      ...unref(select),
      menuTree: row.menuTree
    }
  }

  const initializeForm = (data: MenuDialogOpenData = {}): void => {
    Object.assign(form.value, createInitialForm())
    sourceMenuTree.value = data.menuTree ?? []
    originalParentId.value = normalizeMenuParentId(data.row?.parentId)
    originalSort.value = data.row?.sort ?? 1
    originalVersion.value = data.row?.version
    handleSetParent({
      id: data.parent?.id,
      menuTree: data.menuTree ?? []
    })
    loadFormData(data.row ?? {}, data.type ?? 'menu')
    select.value.menuTree = filterMenuParentTree(sourceMenuTree.value, form.value.id)
    syncComponentByType()
  }

  const loadMenuTree = async (): Promise<void> => {
    const loader = menuTreeLoader.value
    if (!loader || !unref(dialogRef.value?.visible)) return
    const request = menuTreeSession.invalidate()
    const menuId = form.value.id
    treeError.value = false
    dialogRef.value?.setLoading(true)
    try {
      const tree = await loader()
      if (!menuTreeSession.isCurrent(request)) return
      sourceMenuTree.value = tree
      select.value.menuTree = filterMenuParentTree(tree, menuId)
    } catch {
      if (menuTreeSession.isCurrent(request)) treeError.value = true
    } finally {
      if (menuTreeSession.isCurrent(request)) dialogRef.value?.setLoading(false)
    }
  }

  const handleReset = async (): Promise<void> => {
    menuTreeSession.invalidate()
    Object.assign(form.value, createInitialForm())
    select.value = { menuTree: [] }
    sourceMenuTree.value = []
    originalParentId.value = null
    originalSort.value = 1
    originalVersion.value = undefined
    await dialogRef.value?.clearValidate()
  }

  const handleOpen = async (data: MenuDialogOpenData = {}): Promise<void> => {
    menuTreeSession.invalidate()
    initializeForm(data)
    treeError.value = false
    menuTreeLoader.value = data.menuTree?.length ? undefined : data.loadMenuTree
    await dialogRef.value?.handleOpen(data, {
      title: `${data.row?.id != null ? '编辑' : '新增'}${menuTypeLabel.value}`,
      confirmText: data.row?.id != null ? '保存修改' : `创建${menuTypeLabel.value}`,
      loading: !data.menuTree?.length && Boolean(data.loadMenuTree),
      loadingText: '正在加载菜单层级…',
      onOpen: async () => {
        const loadingTree = loadMenuTree()
        const request = menuTreeSession.version.value
        await loadingTree
        if (menuTreeSession.isCurrent(request)) await dialogRef.value?.clearValidate()
      },
      onClose: () => {
        menuTreeSession.invalidate()
      },
      onReset: () => {
        void handleReset()
      }
    })
  }

  defineExpose({
    handleOpen,
    handleSubmit: async () => dialogRef.value?.handleSubmit() ?? false,
    handleReset,
    handleSetParent
  })
</script>
