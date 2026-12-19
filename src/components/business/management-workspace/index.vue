<template>
  <div class="management-workspace business-workspace-page art-full-height" :class="pageClass">
    <slot name="notice" />
    <BusinessWorkspaceHeader
      class="management-workspace__overview"
      :class="pageClass && pageClass + '__overview'"
      :eyebrow="eyebrow"
      :title="title"
      :description="description"
      :icon="icon"
      :tags="tags"
      :metrics="metrics"
      :density="density"
    >
      <template #actions>
        <slot name="actions" />
        <BusinessTableWorkspaceActions :table="table" />
        <slot name="after-actions" />
      </template>
      <template v-if="$slots.toolbar" #toolbar><slot name="toolbar" /></template>
    </BusinessWorkspaceHeader>
    <slot name="feedback" />
    <component
      :is="$slots.scope ? ArtWorkspaceSplitter : 'div'"
      v-bind="$slots.scope ? { breakpoint: 1200, narrowMode: 'hide' } : {}"
      class="management-workspace__workspace"
      :class="pageClass && pageClass + '__workspace'"
    >
      <template v-if="$slots.scope" #primary><slot name="scope" /></template>
      <div
        class="management-workspace__table-workspace"
        :class="pageClass && pageClass + '__table-workspace'"
      >
        <slot name="context" />
        <ArtTableQuery
          ref="table"
          v-bind="$attrs"
          focusable
          header-actions-placement="workspace"
          focus-scope-selector=".management-workspace__workspace"
        />
      </div>
    </component>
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
    pageClass?: string
    density?: 'compact' | 'default'
    eyebrow: string
    icon: string
    title: string
    description: string
    tags?: BusinessWorkspaceTag[]
    metrics?: BusinessWorkspaceMetric[]
  }>()
  const table = ref<ArtTableQueryExpose>()
  defineExpose({ table })
</script>
<style scoped lang="scss">
  .management-workspace {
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
      height: 100%;
      min-height: 0;
    }
  }
</style>
