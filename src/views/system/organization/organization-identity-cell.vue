<template>
  <div class="organization-identity-cell">
    <span class="organization-identity-cell__icon" :class="type && 'is-' + type" aria-hidden="true">
      <ArtSvgIcon :icon="getOrganizationTypeIcon(type)" />
    </span>
    <div class="organization-identity-cell__copy">
      <div class="organization-identity-cell__heading">
        <strong :title="name">{{ name }}</strong>
        <span v-if="builtin" class="organization-identity-cell__system">系统预置</span>
      </div>
      <div v-if="code || depth != null || childCount" class="organization-identity-cell__meta">
        <small v-if="code" :title="code" translate="no">{{ code }}</small>
        <i v-if="code && depth != null" aria-hidden="true"></i>
        <span v-if="depth != null" class="organization-identity-cell__level"
          >第 {{ depth + 1 }} 级</span
        >
        <span v-if="childCount" class="organization-identity-cell__children">
          <ArtSvgIcon icon="ri:git-branch-line" />{{ childCount }} 个直属下级
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { getOrganizationTypeIcon } from '@/utils/organization-display'
  defineProps<{
    name: string
    code?: string
    type?: string
    depth?: number
    childCount?: number
    builtin?: boolean
  }>()
</script>

<style scoped lang="scss">
  .organization-identity-cell {
    display: flex;
    gap: 12px;
    align-items: center;
    min-width: 0;
    min-height: 44px;
  }

  .organization-identity-cell__icon {
    display: grid;
    flex: 0 0 34px;
    place-items: center;
    width: 34px;
    height: 34px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
    border-radius: var(--el-border-radius-base);

    &.is-division {
      color: var(--el-color-warning-dark-2);
      background: var(--el-color-warning-light-9);
      border-color: var(--el-color-warning-light-7);
    }

    &.is-department,
    &.is-team {
      color: var(--el-color-success-dark-2);
      background: var(--el-color-success-light-9);
      border-color: var(--el-color-success-light-7);
    }
  }

  .organization-identity-cell__copy,
  .organization-identity-cell__heading,
  .organization-identity-cell__meta {
    min-width: 0;
  }

  .organization-identity-cell__heading {
    display: flex;
    gap: 6px;
    align-items: center;

    strong {
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 600;
      line-height: 20px;
      color: var(--el-text-color-primary);
      white-space: nowrap;
    }
  }

  .organization-identity-cell__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 3px 7px;
    align-items: center;
    min-height: 18px;

    > i {
      width: 3px;
      height: 3px;
      background: var(--el-border-color-darker);
      border-radius: 50%;
    }
  }

  .organization-identity-cell__meta small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
  }

  .organization-identity-cell__system,
  .organization-identity-cell__children {
    flex: none;
    padding: 0 6px;
    font-size: 10px;
    line-height: 17px;
    border-radius: 999px;
  }

  .organization-identity-cell__system {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  .organization-identity-cell__level {
    flex: none;
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .organization-identity-cell__children {
    display: inline-flex;
    gap: 3px;
    align-items: center;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);

    svg {
      width: 11px;
      height: 11px;
    }
  }
</style>
