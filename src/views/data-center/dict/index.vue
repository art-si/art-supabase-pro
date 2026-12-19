<template>
  <ArtEmptyState
    v-if="missingSource"
    title="未配置字典数据源"
    description="请为当前应用提供字典目录和条目。"
  />
  <div v-else class="dict-page art-full-height business-workspace-page">
    <MasterDeleteProcessingNotice
      v-if="!source"
      :table="route.query.dependencyCode === 'dict_type_child' ? typeTreeRef : tableQueryRef"
      action-hint="请核对关联字典类型与字典项；处理完成后可返回继续删除。"
    />
    <div class="dict-layout business-workspace-content">
      <ArtWorkspaceSplitter
        class="dict-splitter"
        primary-size="316px"
        primary-min="288px"
        primary-max="380px"
        :breakpoint="960"
        stacked-primary-size="520px"
      >
        <template #primary>
          <div class="dict-tree-panel">
            <TypeTree
              ref="typeTreeRef"
              :target-node-id="
                source
                  ? source.selectedId?.value || table.currentDictType?.id || source.initialTypeId
                  : deleteTargetTypeId
              "
              @tree-node-click="handleTreeNodeClick"
            />
          </div>
        </template>

        <div class="dict-table-panel">
          <BusinessWorkspaceHeader
            v-show="!table.focusMode || !isDictionarySelected"
            class="dict-type-overview"
            eyebrow="DICTIONARY TYPE"
            :title="dictWorkspaceTitle"
            :description="dictWorkspaceDescription"
            icon="ri:book-2-line"
            :tags="dictWorkspaceTags"
            density="compact"
          >
            <template v-if="isDictionarySelected" #actions>
              <BusinessTableWorkspaceActions :table="tableQueryRef" />
            </template>
          </BusinessWorkspaceHeader>

          <ArtTableQuery
            v-if="isDictionarySelected"
            ref="tableQueryRef"
            v-model="table.searchQuery"
            v-model:focus-mode="table.focusMode"
            :search-items="table.searchItems"
            :api-fn="fetchTableData"
            :data-transformer="transformDictTree"
            :columns-factory="dictionaryColumns"
            :header-actions="entryActions"
            header-actions-placement="workspace"
            :immediate="false"
            :search-bar-props="table.searchBarProps"
            :table-props="table.props"
            focusable
            focus-scope-selector=".dict-layout"
          />

          <div v-else class="dict-selection-empty art-card-xs">
            <ArtEmptyState
              :title="selectionEmptyTitle"
              :description="selectionEmptyDescription"
              :visual-size="104"
            />
          </div>
        </div>
      </ArtWorkspaceSplitter>
    </div>

    <DictDialog
      v-if="!source && userStore.isPlatformSuper"
      ref="dictDialogRef"
      @success="handleSaveSuccess"
    />
    <MasterDataDeleteGuard v-if="!source" ref="deleteGuardRef" @cleared="handleSaveSuccess" />
  </div>
</template>

<script setup lang="tsx">
  import BusinessTableRowActions from '@/components/business/business-table-row-actions/index.vue'
  import { notifyFriendlyError, useArtFeedback } from '@/hooks/core/useArtFeedback'
  import { createTenantScopeReadGuard } from '@/utils/tenant-scope-context'
  import type { ComputedRef, UnwrapNestedRefs } from 'vue'
  import { ElMessage, ElTag } from 'element-plus'
  import type { SearchFormItem } from '@/components/core/forms/art-search-bar/index.vue'
  import type {
    ArtTableQueryExpose,
    ArtTableQueryHeaderAction
  } from '@/components/core/tables/art-table-query/index.vue'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import ArtDictDisplay from '@/components/core/base/art-dict-display/index.vue'
  import ArtEmptyState from '@/components/core/feedback/art-empty-state/index.vue'
  import ArtWorkspaceSplitter from '@/components/core/layouts/art-workspace-splitter/index.vue'
  import { ColumnOption } from '@/types'
  import TreeUtils from '@/utils/tree'
  import { useUserStore } from '@/store/modules/user'
  import {
    deleteDict,
    deleteDictBatch,
    fetchDictTypeIdByDictionaryId,
    fetchDictionaryListByTypeId
  } from '@/api/data-center'
  import TypeTree from './modules/type-tree.vue'
  import DictDialog from './modules/dict-dialog.vue'
  import MasterDataDeleteGuard, {
    type MasterDataDeleteGuardOpenOptions
  } from '@/components/business/master-data-delete-guard/index.vue'
  import MasterDeleteProcessingNotice from '@/components/business/master-delete-processing-notice/index.vue'
  import BusinessWorkspaceHeader from '@/components/business/business-workspace-header/index.vue'
  import BusinessTableWorkspaceActions from '@/components/business/business-table-workspace-actions/index.vue'

  import { platformAuthContextKey } from '@/utils/auth-context'
  import { dictionarySourceKey } from './source'

  defineOptions({ name: 'Dict' })
  const source = inject(dictionarySourceKey, null)
  const missingSource = !source && !!inject(platformAuthContextKey, undefined)?.account

  const { confirmAction } = useArtFeedback()
  const deleteBusy = ref(false)
  const route = useRoute()
  type DictListItem = Api.DataCenter.DictListItem
  type SearchParams = Partial<Pick<DictListItem, 'label' | 'code' | 'i18nScope' | 'status'>>
  type TableParams = SearchParams & Pick<Api.Common.PaginationParams, 'current' | 'size'>
  type DictDialogOpenData = Partial<DictListItem> & {
    dictTypeCode?: string
    dictTypeName?: string
    cascadeParentTypeId?: string | null
    cascadeParentTypeName?: string
  }
  type DictTypeItem = Api.DataCenter.DictTypeItem

  interface DictDialogExpose {
    handleOpen: (data?: DictDialogOpenData) => Promise<void>
  }

  interface MasterDataDeleteGuardExpose {
    inspect: (options: MasterDataDeleteGuardOpenOptions) => Promise<boolean>
  }

  interface TableGroup {
    searchQuery: SearchParams
    currentDictType?: DictTypeItem
    focusMode: boolean
    searchItems: ComputedRef<SearchFormItem[]>
    headerActions: ComputedRef<ArtTableQueryHeaderAction[]>
    columnsFactory: () => ColumnOption<DictListItem>[]
    searchBarProps: {
      span: number
      labelWidth: number
    }
    props: {
      rowKey: string
      tableLayout: 'fixed'
      defaultExpandAll: boolean
      treeProps: {
        children: string
      }
      emptyText: string
      emptyDescription: string
    }
  }

  const userStore = useUserStore()
  const { getDictMap } = storeToRefs(userStore)

  const tableQueryRef = ref<ArtTableQueryExpose>()
  const typeTreeRef = ref<InstanceType<typeof TypeTree>>()
  const dictDialogRef = ref<DictDialogExpose>()
  const deleteGuardRef = ref<MasterDataDeleteGuardExpose>()
  const dictTreeUtils = new TreeUtils({
    idKey: 'id',
    parentKey: 'parentId',
    childrenKey: 'children'
  })
  const deleteTargetTypeId = ref('')

  const table: UnwrapNestedRefs<TableGroup> = reactive<TableGroup>({
    searchQuery: {
      label: '',
      code: '',
      i18nScope: '',
      status: ''
    } as SearchParams,
    currentDictType: undefined as DictTypeItem | undefined,
    focusMode: false,
    searchItems: computed<SearchFormItem[]>(() => {
      const fields: SearchFormItem[] = [
        {
          label: '字典标签',
          key: 'label',
          type: 'input',
          props: { placeholder: '请输入字典标签' }
        },
        {
          label: '字典编码',
          key: 'code',
          type: 'input',
          props: { placeholder: '请输入字典编码' }
        },
        {
          label: '国际化范围',
          key: 'i18nScope',
          type: 'select',
          props: {
            placeholder: '请选择国际化范围',
            options: getDictMap.value?.i18nScope ?? []
          }
        },
        {
          label: '状态',
          key: 'status',
          type: 'select',
          props: {
            placeholder: '请选择状态',
            options: source
              ? [
                  { label: '启用', value: '1' },
                  { label: '停用', value: '0' }
                ]
              : (getDictMap.value?.status ?? [])
          }
        }
      ]
      return source ? fields.filter((item) => item.key !== 'i18nScope') : fields
    }),
    headerActions: computed<ArtTableQueryHeaderAction[]>(() => [
      {
        type: 'add',
        disabled: (): boolean => table.currentDictType?.nodeType !== 'dictionary',
        onClick: () => handleAdd()
      },
      {
        type: 'delete',
        confirm: false,
        disabled: () => deleteBusy.value,
        onClick: async ({ selectedRows }) => {
          await removeDictionaryRows(selectedRows as DictListItem[])
        }
      }
    ]),
    columnsFactory: (): ColumnOption<DictListItem>[] => [
      {
        type: 'selection',
        width: 50,
        fixed: 'left',
        reserveSelection: true
      },
      {
        prop: 'identity',
        label: '字典项',
        minWidth: 220,
        formatter: (row) => (
          <div class="dict-identity-cell">
            <strong title={row.label || row.name}>{row.label || row.name || '--'}</strong>
            <span title={row.code}>{row.code || '未设置编码'}</span>
          </div>
        )
      },
      {
        prop: 'value',
        label: '字典值',
        minWidth: 140,
        showOverflowTooltip: true
      },
      {
        prop: 'status',
        label: '状态',
        width: 90,
        ...(source
          ? {
              formatter: (row: DictListItem) => (
                <ElTag type={row.status === '1' ? 'success' : 'info'}>
                  {row.status === '1' ? '启用' : '停用'}
                </ElTag>
              )
            }
          : { dict: { code: 'status', display: 'auto' as const } })
      },
      ...(table.currentDictType?.code === 'wmsInitialStockType'
        ? ([
            {
              prop: 'participatesInventoryAccounting',
              label: '参与存货核算',
              minWidth: 130,
              formatter: (row: DictListItem) =>
                row.participatesInventoryAccounting ? '参与' : '不参与'
            }
          ] as ColumnOption<DictListItem>[])
        : []),
      {
        prop: 'appearance',
        label: '呈现方式',
        minWidth: 170,
        formatter: (row) => (
          <div class="dict-appearance-cell">
            {row.color ? <ArtDictDisplay item={row} display="badge" /> : null}
            {row.tagType ? <ArtDictDisplay item={row} display="tag" /> : null}
            {!row.color && !row.tagType ? (
              <span class="dict-cell-placeholder">默认文本</span>
            ) : null}
          </div>
        )
      },
      {
        prop: 'sort',
        label: '排序',
        width: 72,
        align: 'center'
      },
      {
        prop: 'operation',
        label: '操作',
        width: source?.view ? 142 : 104,
        fixed: 'right',
        formatter: (row) => {
          const type = table.currentDictType
          if (!type) return null
          const more = source ? sourceActions(type, row) : getRowMoreActions()
          return (
            <BusinessTableRowActions>
              {source?.view && (
                <ArtButtonTable
                  type="view"
                  label="查看选项"
                  onClick={() => source.view?.(type, row)}
                />
              )}
              {(!source || source.canEdit(type)) && (
                <ArtButtonTable
                  type="edit"
                  permission={source?.permission}
                  onClick={() => handleEdit(row)}
                />
              )}
              {more.length > 0 && (
                <ArtButtonMore
                  list={more}
                  onClick={(item: ButtonMoreItem) => {
                    if (!source) return handleRowMoreAction(item, row)
                    if (item.key === 'toggle' && source.canToggle?.(type))
                      source.toggle?.(type, row)
                    if (item.key === 'delete' && source.canRemove?.(type))
                      source.remove?.(type, row)
                  }}
                />
              )}
            </BusinessTableRowActions>
          )
        }
      }
    ],
    searchBarProps: {
      span: 8,
      labelWidth: 100
    },
    props: {
      rowKey: 'id',
      tableLayout: 'fixed' as const,
      defaultExpandAll: true,
      treeProps: {
        children: 'children'
      },
      emptyText: '该类型下暂无字典项',
      get emptyDescription() {
        return userStore.isPlatformSuper
          ? '可新增首个字典项，或调整筛选条件后重新查询。'
          : '可调整筛选条件后重新查询。'
      }
    }
  })

  function sourceActions(type: DictTypeItem, row: DictListItem): ButtonMoreItem[] {
    const actions: ButtonMoreItem[] = []
    if (source?.toggle && source.canToggle?.(type))
      actions.push({ key: 'toggle', label: row.status === '1' ? '停用选项' : '启用选项' })
    if (source?.remove && source.canRemove?.(type))
      actions.push({ key: 'delete', label: '删除选项', color: 'var(--el-color-danger)' })
    return actions
  }
  const entryActions = computed<ArtTableQueryHeaderAction[]>(() => {
    if (!source) return userStore.isPlatformSuper ? table.headerActions : []
    const type = table.currentDictType
    const actions: ArtTableQueryHeaderAction[] = []
    if (source.refresh)
      actions.push({
        key: 'refresh',
        label: '同步字典',
        icon: 'ri:refresh-line',
        rowAction: false,
        onClick: source.refresh
      })
    if (type && source.canCreate(type))
      actions.push({
        type: 'add',
        label: '新增选项',
        permission: source.permission,
        rowAction: false,
        onClick: () => handleAdd()
      })
    return actions
  })
  const dictionaryColumns = computed(() => {
    const type = table.currentDictType
    const canEdit = source ? type && source.canEdit(type) : userStore.isPlatformSuper
    if (!source && canEdit) return table.columnsFactory
    return () =>
      table
        .columnsFactory()
        .filter(
          (column) =>
            column.type !== 'selection' &&
            (!source || column.prop !== 'appearance') &&
            (source?.view || canEdit || column.prop !== 'operation')
        )
  })

  const isDictionarySelected = computed(
    () => table.currentDictType?.nodeType === 'dictionary' && Boolean(table.currentDictType.id)
  )
  const dictWorkspaceTitle = computed(() => table.currentDictType?.name || '字典项')
  const dictWorkspaceDescription = computed(() => {
    const item = table.currentDictType
    if (!item) return '业务表单和列表使用的选项、编码及展示方式。'
    if (item.remark) return item.remark
    return item.nodeType === 'dictionary'
      ? '查看该类型下的字典项、启用状态及展示方式。'
      : '按业务分类组织字典类型。'
  })
  const dictWorkspaceTags = computed(() => {
    const item = table.currentDictType
    if (!item?.code) return []
    const isType = item.nodeType === 'dictionary'
    return [
      {
        label: `${isType ? '类型编码' : '目录编码'} · ${item.code}`,
        type: isType ? ('primary' as const) : ('info' as const)
      }
    ]
  })
  const selectionEmptyTitle = computed(() =>
    table.currentDictType?.nodeType === 'directory' ? '请选择具体的字典类型' : '先选择一个字典类型'
  )
  const selectionEmptyDescription = computed(() =>
    table.currentDictType?.nodeType === 'directory'
      ? `在左侧展开「${table.currentDictType.name}」，选择字典类型。`
      : '在左侧选择字典类型。也可以先按名称或编码搜索。'
  )

  const fetchTableData = (params: TableParams) => {
    if (table.currentDictType?.nodeType !== 'dictionary' || !table.currentDictType.id) {
      return Promise.resolve({
        records: [],
        total: 0,
        current: params.current,
        size: params.size
      })
    }

    if (source) {
      const matches = (text?: string, query?: string) =>
        !query || (text || '').toLowerCase().includes(query.trim().toLowerCase())
      const records = source
        .entries(table.currentDictType)
        .map((row) => ({ ...row, id: row.id || row.value }))
        .filter(
          (row) =>
            matches(row.label, params.label) &&
            matches(row.code, params.code) &&
            (!params.status || row.status === params.status) &&
            (!params.i18nScope || row.i18nScope === params.i18nScope)
        )
      return Promise.resolve({
        records,
        total: records.length,
        current: 1,
        size: records.length || 1
      })
    }
    return fetchDictionaryListByTypeId({
      typeId: table.currentDictType.id,
      recordId: typeof route.query.recordId === 'string' ? route.query.recordId : undefined,
      ...params
    })
  }

  const transformDictTree = (records: unknown[]): DictListItem[] =>
    dictTreeUtils.listToTree(
      records as DictListItem[],
      (a, b) => Number(a.sort || 0) - Number(b.sort || 0)
    ) as DictListItem[]

  const handleTreeNodeClick = async (node: DictTypeItem): Promise<void> => {
    if (source && table.currentDictType?.id === node.id && table.currentDictType === node) return
    if (source?.selectedId) {
      if (source.selectedId.value !== node.id) table.searchQuery = {}
      source.selectedId.value = node.id || ''
    }
    table.currentDictType = node
    if (node.nodeType !== 'dictionary') {
      table.focusMode = false
      return
    }

    await nextTick()
    await tableQueryRef.value?.getData()
  }

  const handleAdd = (parent?: DictListItem): void => {
    if (table.currentDictType?.nodeType !== 'dictionary' || !table.currentDictType.id) {
      ElMessage.warning('请选择字典类型')
      return
    }

    if (source) {
      if (source.canCreate(table.currentDictType)) source.edit(table.currentDictType)
      return
    }
    void dictDialogRef.value?.handleOpen({
      typeId: table.currentDictType.id,
      parentId: parent?.id,
      dictTypeCode: table.currentDictType.code,
      dictTypeName: table.currentDictType.name,
      cascadeParentTypeId: table.currentDictType.cascadeParentTypeId,
      cascadeParentTypeName: table.currentDictType.cascadeParentType?.name
    })
  }

  const handleEdit = (row: DictListItem): void => {
    if (source) {
      if (table.currentDictType && source.canEdit(table.currentDictType))
        source.edit(table.currentDictType, row)
      return
    }
    void dictDialogRef.value?.handleOpen({
      ...row,
      dictTypeCode: table.currentDictType?.code,
      dictTypeName: table.currentDictType?.name,
      cascadeParentTypeId: table.currentDictType?.cascadeParentTypeId,
      cascadeParentTypeName: table.currentDictType?.cascadeParentType?.name
    })
  }

  const getRowMoreActions = (): ButtonMoreItem[] => [
    ...(table.currentDictType?.cascadeParentTypeId
      ? []
      : [
          {
            key: 'add',
            label: '新增下级',
            icon: 'ri:add-line'
          }
        ]),
    {
      key: 'delete',
      label: '删除',
      icon: 'ri:delete-bin-line',
      color: 'var(--el-color-danger)',
      disabled: deleteBusy.value
    }
  ]

  const handleRowMoreAction = (item: ButtonMoreItem, row: DictListItem): void => {
    if (item.key === 'add') {
      handleAdd(row)
      return
    }

    if (item.key === 'delete') {
      void handleDelete(row)
    }
  }

  const handleDelete = (row: DictListItem): Promise<void> => removeDictionaryRows([row])
  async function removeDictionaryRows(rows: DictListItem[]): Promise<void> {
    if (!userStore.isPlatformSuper || deleteBusy.value || !rows.length) return
    const resources = rows.map((row) => ({
      id: row.id || '',
      label: row.label || row.name || row.code
    }))
    if (resources.some((row) => !row.id)) {
      ElMessage.error('字典项已变化，请刷新后重试删除')
      return
    }
    if (!deleteGuardRef.value) {
      ElMessage.error('关联校验尚未就绪，请刷新页面后重试删除')
      return
    }
    const guard = deleteGuardRef.value
    const inspect = () =>
      guard.inspect({ resourceType: 'dictionary', resourceLabel: '字典项', resources })
    const assertScope = createTenantScopeReadGuard()
    deleteBusy.value = true
    try {
      if (await inspect()) return
      assertScope()
      await confirmAction(
        rows.length === 1
          ? `确定删除字典项“${resources[0]!.label}”吗？`
          : `确定删除选中的 ${resources.length} 个字典项吗？`,
        '删除字典项',
        {
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          type: 'warning',
          confirmButtonType: 'danger'
        }
      )
      assertScope()
      try {
        if (!userStore.isPlatformSuper) return
        if (rows.length === 1) await deleteDict(rows[0]!)
        else
          await deleteDictBatch(
            resources.map((row) => row.id),
            {
              collectionVersion: rows[0]?.collectionVersion
            }
          )
      } catch (error) {
        assertScope()
        if (await inspect()) return
        throw error
      }
      assertScope()
      ElMessage.success('字典项已删除')
      await tableQueryRef.value?.refreshRemove()
    } catch (error) {
      if (error !== 'cancel' && error !== 'close')
        notifyFriendlyError(error, '字典项删除失败，请刷新后重试')
    } finally {
      deleteBusy.value = false
    }
  }

  const handleSaveSuccess = (): void => {
    void tableQueryRef.value?.refreshData()
  }

  const syncDeleteRouteTarget = async (): Promise<void> => {
    const dependencyCode = String(route.query.dependencyCode || '')
    const recordId = String(route.query.recordId || '')
    if (dependencyCode === 'dict_type_child') {
      deleteTargetTypeId.value = recordId
      return
    }
    if (typeof route.query.dictTypeId === 'string') {
      deleteTargetTypeId.value = route.query.dictTypeId
      return
    }
    deleteTargetTypeId.value = recordId ? (await fetchDictTypeIdByDictionaryId(recordId)) || '' : ''
  }

  watch(
    () => route.fullPath,
    async () => {
      if (source || missingSource) return
      const hadDeleteTarget = Boolean(deleteTargetTypeId.value)
      await syncDeleteRouteTarget()
      if (hadDeleteTarget || deleteTargetTypeId.value) {
        Object.assign(table.searchQuery, { label: '', code: '', i18nScope: '', status: '' })
      }
      if (table.currentDictType?.id) await tableQueryRef.value?.refreshCreate()
    },
    { immediate: true }
  )
</script>

<style scoped lang="scss">
  .dict-layout {
    width: 100%;
    height: 100%;
    min-height: 0;

    .dict-tree-panel,
    .dict-table-panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
      height: 100%;
      min-height: 0;
    }

    .dict-table-panel {
      gap: 12px;

      .dict-type-overview {
        flex: none;
      }

      :deep(.pagination) {
        display: none;
      }
    }

    .dict-selection-empty {
      display: grid;
      flex: 1;
      place-items: center;
      min-height: 360px;
    }

    :deep(.dict-identity-cell) {
      display: grid;
      min-width: 0;
      line-height: 20px;

      strong,
      span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      strong {
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      span {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    :deep(.dict-appearance-cell) {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      min-width: 0;
    }

    :deep(.dict-cell-placeholder) {
      font-size: 12px;
      color: var(--el-text-color-placeholder);
    }

    @media (width <= 960px) {
      height: auto;
    }
  }
</style>
