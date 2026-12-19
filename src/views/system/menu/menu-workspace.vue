<template>
  <ManagementWorkspace
    ref="workspace"
    page-class="menu-page"
    eyebrow="NAVIGATION GOVERNANCE"
    icon="ri:route-line"
    :title="title"
    :description="description"
    :tags="tags"
    :metrics="metrics"
    v-bind="$attrs"
    :columns-factory="columnsFactory"
    :table-header-props="{ showZebra: false }"
  >
    <template #notice><slot name="notice" /></template>

    <slot />
  </ManagementWorkspace>
</template>
<script setup lang="ts">
  import ManagementWorkspace from '@/components/business/management-workspace/index.vue'
  import type {
    BusinessWorkspaceMetric,
    BusinessWorkspaceTag
  } from '@/components/business/business-workspace-header/index.vue'
  import { menuColumns, type MenuActions } from './columns'
  defineOptions({ inheritAttrs: false })
  const props = defineProps<{
    title: string
    description: string
    tags: BusinessWorkspaceTag[]
    metrics: BusinessWorkspaceMetric[]
    actions: MenuActions
  }>()
  const columnsFactory = () => menuColumns(props.actions)

  const workspace = ref<InstanceType<typeof ManagementWorkspace>>()
  defineExpose({ table: computed(() => workspace.value?.table) })
</script>
<style scoped lang="scss">
  .menu-page {
    :deep(.menu-identity-cell) {
      display: flex;
      flex: 1;
      gap: 10px;
      align-items: center;
      min-width: 0;

      .menu-identity-cell__icon {
        display: grid;
        flex: 0 0 34px;
        place-items: center;
        width: 34px;
        height: 34px;
        font-size: 16px;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
        border: 1px solid var(--el-color-primary-light-7);
        border-radius: var(--art-control-radius);

        &.is-folder {
          color: var(--el-color-warning-dark-2);
          background: var(--el-color-warning-light-9);
          border-color: var(--el-color-warning-light-7);
        }

        &.is-button {
          color: var(--el-color-danger);
          background: var(--el-color-danger-light-9);
          border-color: var(--el-color-danger-light-7);
        }
      }

      .menu-identity-cell__copy,
      .menu-identity-cell__heading {
        min-width: 0;
      }

      .menu-identity-cell__heading {
        display: flex;
        gap: 6px;
        align-items: center;

        strong {
          overflow: hidden;
          text-overflow: ellipsis;
          font-weight: 600;
          color: var(--el-text-color-primary);
          white-space: nowrap;
        }
      }

      small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 12px;
        line-height: 18px;
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }

      .menu-identity-cell__permission-count {
        flex: none;
        padding: 1px 6px;
        font-size: 10px;
        line-height: 17px;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
        border-radius: 999px;
      }
    }

    :deep(.menu-tree-row > td:first-child .cell) {
      display: flex;
      align-items: center;
    }

    :deep(.menu-tree-row .el-table__expand-icon) {
      display: inline-flex;
      flex: none;
      align-items: center;
      align-self: center;
      justify-content: center;
      margin-right: 6px;
    }

    :deep(.menu-tree-row .el-table__placeholder) {
      flex: none;
    }

    :deep(.menu-access-cell) {
      display: grid;
      min-width: 0;
      line-height: 19px;

      span,
      small {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      span {
        color: var(--el-text-color-regular);
      }

      small {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    :deep(.menu-update-cell) {
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-secondary);
    }

    :deep(.menu-operation-cell) {
      display: flex;
      gap: 8px;
      align-items: center;

      .art-button-table {
        margin-right: 0;
      }
    }
  }
</style>
