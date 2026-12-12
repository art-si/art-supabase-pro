<template>
  <article class="application-card" :aria-label="row.name">
    <header>
      <button class="application-card__title" type="button" @click="emit('detail')">
        <ApplicationIdentity :row="row" />
      </button>
      <ElTag :type="row.enabled ? 'success' : 'info'" size="small">
        {{ row.enabled ? '启用' : '停用' }}
      </ElTag>
    </header>
    <p class="application-card__description" :title="row.description || undefined">
      {{ row.description || '暂无应用说明' }}
    </p>
    <dl class="application-card__entries">
      <div v-for="entry in entries" :key="entry.label">
        <dt>{{ entry.label }}</dt>
        <dd :class="{ 'is-available': entry.available }">{{ entry.text }}</dd>
      </div>
    </dl>
    <footer>
      <div class="application-card__meta">
        <span class="truncate" :title="category">{{ category }}</span>
        <span
          v-if="row.appType !== 'external'"
          :title="row.roots.map((root) => root.title).join('、')"
        >
          {{ row.roots.length ? row.roots.length + ' 个目录' : '未关联菜单' }}
        </span>
      </div>
      <slot />
    </footer>
  </article>
</template>

<script setup lang="ts">
  import type { ManagedApplication } from '@/api/system-manage/application-registry'
  import ApplicationIdentity from './application-identity.vue'

  defineProps<{
    row: ManagedApplication
    category: string
    entries: { label: string; text: string; available: boolean }[]
  }>()
  const emit = defineEmits<{ detail: [] }>()
</script>

<style scoped lang="scss">
  .application-card {
    min-width: 0;
    padding: var(--art-space-4) var(--art-space-4) var(--art-space-3);
    color: var(--art-gray-600);
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--el-border-radius-base);

    &:focus-within,
    &:hover {
      border-color: var(--el-color-primary-light-5);
    }

    header,
    footer,
    &__meta {
      display: flex;
      gap: var(--art-space-2);
      align-items: center;
      justify-content: space-between;
      min-width: 0;
    }

    &__title {
      min-width: 0;
      color: var(--art-gray-900);
      cursor: pointer;
      background: none;
      border: none;
      border-radius: var(--el-border-radius-base);

      &:hover {
        color: var(--theme-color);
      }

      &:focus-visible {
        outline: 2px solid var(--theme-color);
        outline-offset: 3px;
      }

      .application-identity {
        font-size: var(--art-font-size-section-title);
      }
    }

    &__description {
      margin: var(--art-space-2) 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: var(--art-font-size-body);
      line-height: 1.5;
      white-space: nowrap;
    }

    &__entries {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      padding: var(--art-space-2) 0;
      margin: 0;
      font-size: 12px;
      text-align: center;
      background: var(--el-fill-color-lighter);
      border-radius: var(--el-border-radius-base);

      div + div {
        border-left: 1px solid var(--el-border-color-light);
      }

      dd {
        margin: var(--art-space-1) 0 0;
        font-size: 13px;
        font-weight: 500;
      }

      .is-available {
        color: var(--el-color-success-dark-2);
      }
    }

    footer {
      margin-top: var(--art-space-2);
    }

    &__meta {
      font-size: 12px;
      white-space: nowrap;

      span + span {
        padding-left: var(--art-space-2);
        line-height: 1;
        border-left: 1px solid var(--el-border-color);
      }
    }
  }
</style>
