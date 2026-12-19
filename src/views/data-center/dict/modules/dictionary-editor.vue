<template>
  <ArtDialog ref="dialogRef" size="md" :confirm-disabled="!valid">
    <ArtForm
      v-model:active-tab="activeTab"
      ref="formRef"
      v-model="record"
      :items="fields"
      :rules="rules"
      :span="12"
      :gutter="20"
      label-position="top"
      label-width="auto"
      :root-class="
        typeName
          ? 'dict-maintenance-form dict-entry-form'
          : 'dict-maintenance-form dict-type-form px-0! pt-0!'
      "
      :validate-on-rule-change="false"
      scroll-to-error
    >
      <template #dictTypeName>
        <div class="dict-entry-type">
          <el-tag
            class="dict-entry-type__tag"
            effect="light"
            size="large"
            :disable-transitions="true"
            :title="typeName || '未指定类型'"
          >
            <ArtSvgIcon icon="ri:book-2-line" aria-hidden="true" />
            <span>{{ typeName || '未指定类型' }}</span>
          </el-tag>
          <span v-if="typeCode" class="dict-entry-type__code"> 类型编码 · {{ typeCode }} </span>
        </div>
      </template>
    </ArtForm>
    <ElAlert v-if="error" :title="error" type="error" :closable="false" show-icon />
  </ArtDialog>
</template>

<script setup lang="ts">
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import type { FormInstance, FormRules } from 'element-plus'

  withDefaults(
    defineProps<{
      fields: FormItem[]
      rules?: FormRules
      valid?: boolean
      typeName?: string
      typeCode?: string
      error?: string
    }>(),
    { valid: true }
  )
  const activeTab = defineModel<string>('activeTab', { default: '' })
  const record = defineModel<Record<string, unknown>>({ required: true })
  const dialogRef = ref<ArtDialogExpose>()
  const formRef = ref<{
    ref?: FormInstance
    validate: FormInstance['validate']
    reloadOptions: (key?: string) => Promise<unknown>
  }>()
  defineExpose({
    form: formRef,
    handleOpen: (...args: Parameters<ArtDialogExpose['handleOpen']>) =>
      dialogRef.value?.handleOpen(...args)
  })
</script>

<style scoped lang="scss">
  @use './dict-maintenance-dialog';

  .dict-entry-type {
    display: flex;
    flex-wrap: wrap;
    gap: var(--art-space-2) var(--art-space-3);
    align-items: center;
    min-height: 32px;

    &__tag {
      max-width: 100%;
      padding-inline: var(--art-space-3);
      font-weight: 600;
      color: var(--theme-color);
      background: color-mix(in srgb, var(--theme-color) 9%, var(--default-box-color));
      border-color: color-mix(in srgb, var(--theme-color) 22%, var(--art-card-border));

      span:last-child {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    &__code {
      font-size: 12px;
      line-height: 20px;
      color: var(--el-text-color-secondary);
      letter-spacing: 0.01em;
      overflow-wrap: anywhere;
    }
  }

  .dict-type-form.art-form:not(.art-form--custom-layout) {
    :deep(.el-form-item) {
      margin-bottom: var(--art-space-4);
    }

    :deep(.el-form-item__label) {
      height: var(--art-space-6) !important;
      padding-bottom: var(--art-space-1);
      line-height: 20px !important;
    }

    :deep(.el-textarea__inner) {
      height: auto;
      min-height: 72px !important;
    }
  }
</style>
