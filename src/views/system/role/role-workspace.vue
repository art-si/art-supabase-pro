<template>
  <div class="role-page business-workspace-page art-full-height">
    <slot name="notice" />
    <BusinessWorkspaceHeader
      class="role-page__overview"
      eyebrow="ACCESS GOVERNANCE"
      :title="title"
      :description="description"
      icon="ri:shield-user-line"
      :tags="tags"
      :metrics="metrics"
    >
      <template #actions><BusinessTableWorkspaceActions :table="table" /></template>
    </BusinessWorkspaceHeader>
    <div class="role-page__workspace">
      <ArtWorkspaceSplitter
        :breakpoint="1200"
        narrow-mode="hide"
        :primary-collapsed="!$slots.scope"
      >
        <template #primary><slot name="scope" /></template>
        <div class="role-page__table-workspace">
          <slot name="context" />
          <ArtTableQuery
            ref="table"
            v-bind="$attrs"
            focusable
            header-actions-placement="workspace"
            focus-scope-selector=".role-page__workspace"
          />
        </div>
      </ArtWorkspaceSplitter>
    </div>
    <slot />
  </div>
</template>
<script setup lang="ts">
  import ArtWorkspaceSplitter from '@/components/core/layouts/art-workspace-splitter/index.vue'
  import BusinessTableWorkspaceActions from '@/components/business/business-table-workspace-actions/index.vue'
  import BusinessWorkspaceHeader, {
    type BusinessWorkspaceMetric,
    type BusinessWorkspaceTag
  } from '@/components/business/business-workspace-header/index.vue'
  import type { ArtTableQueryExpose } from '@/components/core/tables/art-table-query/index.vue'
  defineOptions({ inheritAttrs: false })
  defineProps<{
    title: string
    description: string
    tags?: BusinessWorkspaceTag[]
    metrics: BusinessWorkspaceMetric[]
  }>()
  const table = ref<ArtTableQueryExpose>()
  defineExpose({ table })
</script>
<style scoped lang="scss">
  .role-page {
    min-width: 0;

    &__overview {
      flex: 0 0 auto;
      min-width: 0;
      overflow: hidden;
    }

    &__workspace {
      flex: 1 1 auto;
      width: 100%;
      min-width: 0;
      min-height: 0;
    }

    &__table-workspace {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    :deep(.role-identity-cell) {
      display: flex;
      gap: 10px;
      align-items: center;
      min-width: 0;

      .role-identity-cell__icon {
        display: grid;
        flex: 0 0 36px;
        place-items: center;
        width: 36px;
        height: 36px;
        font-size: 14px;
        font-weight: 700;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
        border: 1px solid var(--el-color-primary-light-7);
        border-radius: var(--art-control-radius);

        &.is-protected {
          color: var(--el-color-warning-dark-2);
          background: var(--el-color-warning-light-9);
          border-color: var(--el-color-warning-light-7);
        }
      }

      .role-identity-cell__copy,
      .role-identity-cell__heading {
        min-width: 0;
      }

      .role-identity-cell__heading {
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

      .role-identity-cell__code {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 12px;
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }

      .role-identity-cell__builtin {
        flex: none;
        padding: 1px 6px;
        font-size: 10px;
        line-height: 17px;
        color: var(--el-color-warning-dark-2);
        background: var(--el-color-warning-light-9);
        border-radius: 999px;
      }
    }

    :deep(.role-tenant-cell),
    :deep(.role-organization-cell),
    :deep(.role-created-cell) {
      display: grid;
      min-width: 0;
      line-height: 20px;

      strong,
      span,
      small {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      strong,
      span {
        font-weight: 500;
        color: var(--el-text-color-primary);
      }

      small {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    :deep(.role-organization-cell__empty) {
      font-size: 12px;
      color: var(--el-text-color-placeholder);
    }

    :deep(.role-operation-cell) {
      display: flex;
      gap: 4px;
      align-items: center;

      .role-operation-cell__protected {
        font-size: 12px;
        color: var(--el-text-color-placeholder);
      }
    }
  }

  :global(.role-organization-filter-drawer__body) {
    --art-drawer-content-padding: 0;
    --art-scroll-viewport-inset: 0px;

    padding: 0 !important;
    overflow: hidden !important;
  }
</style>
