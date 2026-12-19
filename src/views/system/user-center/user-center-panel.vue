<template>
  <section class="user-center__pane">
    <div class="user-center__pane-head">
      <div>
        <ArtSectionTitle :show-line="false">{{ title }}</ArtSectionTitle>
        <p v-if="description">{{ description }}</p>
      </div>
      <div class="user-center__pane-actions">
        <template v-if="editing">
          <ElButton @click="emit('cancel')">取消</ElButton>
          <ElButton type="primary" :loading="saving" v-ripple @click="emit('save')">
            {{ saveLabel }}
          </ElButton>
        </template>
        <ElButton v-else type="primary" plain @click="emit('edit')">
          <ArtSvgIcon :icon="editIcon" />{{ editLabel }}
        </ElButton>
      </div>
    </div>
    <slot />
  </section>
</template>

<script setup lang="ts">
  import ArtSectionTitle from '@/components/core/surfaces/art-section-title/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  withDefaults(
    defineProps<{
      title: string
      description?: string
      editing: boolean
      saving: boolean
      editLabel?: string
      saveLabel?: string
      editIcon?: string
    }>(),
    { editLabel: '编辑', saveLabel: '保存', editIcon: 'ri:edit-2-line' }
  )
  const emit = defineEmits<{ edit: []; cancel: []; save: [] }>()
</script>

<style scoped lang="scss">
  .user-center {
    &__pane {
      padding: 24px 26px 28px;
    }

    &__pane-head {
      display: flex;
      gap: 20px;
      align-items: flex-start;
      justify-content: space-between;
      min-width: 0;
      margin-bottom: 22px;

      :deep(.art-section-title) {
        margin: 0;
      }

      p {
        margin: 3px 0 0 11px;
        font-size: 13px;
        color: var(--el-text-color-secondary);
      }
    }

    &__pane-actions {
      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;

      .el-button + .el-button {
        margin-left: 0;
      }
    }

    @media (width <= 1100px) {
      &__pane {
        padding-right: 20px;
        padding-left: 20px;
      }
    }

    @media (width <= 600px) {
      &__pane-head {
        flex-direction: column;
        align-items: flex-start;
      }

      &__pane {
        padding: 18px 16px 22px;
      }

      &__pane-actions {
        width: 100%;

        .el-button {
          flex: 1;
        }
      }
    }
  }
</style>
