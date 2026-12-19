<template>
  <div class="user-info-cell">
    <ElAvatar
      class="user-info-cell__avatar"
      :size="38"
      :src="avatar || undefined"
      :alt="name + '的头像'"
    >
      {{ Array.from(name?.trim() || '')[0]?.toUpperCase() || 'U' }}
    </ElAvatar>
    <div class="user-info-cell__content">
      <div class="user-info-cell__heading">
        <p class="user-info-cell__name" :title="name">{{ name }}</p>
        <span v-if="current" class="user-info-cell__self">当前账号</span>
      </div>
      <p v-if="account" class="user-info-cell__username" :title="account">@{{ account }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ElAvatar } from 'element-plus'
  defineProps<{ name: string; account?: string; avatar?: string | null; current?: boolean }>()
</script>

<style scoped lang="scss">
  .user-info-cell {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  .user-info-cell__avatar {
    flex: 0 0 38px;
    font-size: 14px;
    font-weight: 700;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
  }

  .user-info-cell__content {
    min-width: 0;
    margin-left: 10px;
    line-height: 20px;
  }

  .user-info-cell__heading {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
  }

  .user-info-cell__name,
  .user-info-cell__username {
    max-width: 100%;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .user-info-cell__name {
    min-width: 0;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .user-info-cell__username {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .user-info-cell__self {
    flex: none;
    padding: 1px 6px;
    font-size: 11px;
    line-height: 18px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-radius: 999px;
  }
</style>
