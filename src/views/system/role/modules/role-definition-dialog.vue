<template>
  <ArtDialog ref="dialogRef" size="md" :confirm-disabled="disabled">
    <div class="role-edit-dialog">
      <ArtEntitySummary
        compact
        :icon="dialogType === 'add' ? 'ri:user-add-line' : 'ri:shield-user-line'"
        :title="dialogType === 'add' ? '创建新的职责角色' : '调整角色定义与可用状态'"
        :description="description"
      >
        <template #aside>
          <ElTag
            :type="isSystemBuiltinRole ? 'warning' : dialogType === 'add' ? 'success' : 'primary'"
            effect="light"
            round
          >
            {{ isSystemBuiltinRole ? '系统内置' : dialogType === 'add' ? '新增角色' : '编辑模式' }}
          </ElTag>
        </template>
      </ArtEntitySummary>

      <ElAlert
        v-if="isSystemBuiltinRole"
        class="role-edit-dialog__notice"
        title="该角色承担系统级职责，角色编码与启用状态受保护，仅允许调整名称和描述。"
        type="warning"
        :closable="false"
        show-icon
      />

      <ArtForm
        tenant-scope-mode="manual"
        ref="formRef"
        v-model="form"
        :items="formItems"
        :rules="rules"
        :span="12"
        :gutter="20"
        root-class="px-0! pt-0!"
        label-width="100px"
      />
      <ElAlert v-if="error" type="error" :title="error" :closable="false" show-icon />
    </div>
  </ArtDialog>
</template>

<script setup lang="ts">
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { validateArtFormForSubmit } from '@/utils/form/validate-art-form'
  import type { FormRules } from 'element-plus'
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import type {
    ArtDialogExpose,
    ArtDialogOptions
  } from '@/components/core/dialogs/art-dialog/types'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import type { FormRecord } from '@/components/core/forms/art-form/model-utils'
  import ArtEntitySummary from '@/components/core/surfaces/art-entity-summary/index.vue'

  const props = defineProps<{
    dialogType: 'add' | 'edit'
    description: string
    isSystemBuiltinRole?: boolean
    formItems: FormItem[]
    rules: FormRules
    disabled?: boolean
    error?: string
    save: () => Promise<boolean>
  }>()
  const form = defineModel<FormRecord>({ required: true })
  const dialogRef = ref<ArtDialogExpose>()
  const formRef = ref<InstanceType<typeof ArtForm>>()

  async function handleSubmit() {
    if (props.disabled) return false
    try {
      if (!(await validateArtFormForSubmit(formRef.value))) return false
    } catch (error) {
      notifyFriendlyError(error, '表单校验未完成，请稍后重试', 'warning')
      return false
    }
    return props.save()
  }

  async function handleOpen(
    options: Pick<ArtDialogOptions, 'loading' | 'onOpen' | 'onReset' | 'onClose'> = {}
  ) {
    // A caller can switch from add to edit and open in the same tick.
    await nextTick()
    await dialogRef.value?.handleOpen(undefined, {
      title: props.dialogType === 'add' ? '新增角色' : '编辑角色',
      contentMaxHeight: '68vh',
      onConfirm: handleSubmit,
      ...options
    })
  }
  defineExpose({
    formRef,
    handleOpen,
    handleSubmit,
    handleClose: () => dialogRef.value?.handleClose()
  })
</script>

<style scoped lang="scss">
  .role-edit-dialog {
    display: grid;
    gap: 16px;
    min-width: 0;

    &__notice {
      align-items: flex-start;

      :deep(.el-alert__content) {
        min-width: 0;
      }

      :deep(.el-alert__title) {
        line-height: 1.6;
      }
    }
  }
</style>
