<template>
  <ArtDialog
    size="lg"
    ref="dialogRef"
    show-fullscreen-button
    :confirm-disabled="treeError || !valid || !formRef?.readyToSubmit"
    @opened="clearValidate"
  >
    <div class="menu-dialog-content">
      <ElAlert v-if="treeError" type="error" :closable="false" show-icon>
        <template #title>菜单层级加载失败</template>
        <ElButton link type="primary" @click="emit('retry')">重新加载</ElButton>
      </ElAlert>
      <section class="menu-dialog-content__context art-card-xs">
        <span class="menu-dialog-content__context-icon" aria-hidden="true">
          <ArtSvgIcon :icon="menuTypeMeta.icon" />
        </span>
        <div>
          <strong>{{ menuTypeMeta.label }}</strong>
          <p>{{ hint || menuTypeMeta.description }}</p>
        </div>
      </section>

      <ArtForm
        v-model:active-tab="activeTab"
        ref="formRef"
        v-model="form"
        :items="fields"
        :rules="rules"
        :span="width > 640 ? 12 : 24"
        :gutter="20"
        label-width="100px"
        :validate-on-rule-change="false"
      />
      <ElAlert v-if="error" :title="error" type="error" :closable="false" show-icon />
    </div>
  </ArtDialog>
</template>

<script setup lang="ts">
  import { useWindowSize } from '@vueuse/core'
  import type { FormRules } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import type {
    ArtDialogExpose,
    ArtDialogOptions
  } from '@/components/core/dialogs/art-dialog/types'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import type { FormRecord } from '@/components/core/forms/art-form/model-utils'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { validateArtFormForSubmit } from '@/utils/form/validate-art-form'
  import type { MenuType } from './menu-fields'

  const props = withDefaults(
    defineProps<{
      type: MenuType
      fields: FormItem[]
      rules?: FormRules
      valid?: boolean
      hint?: string
      treeError?: boolean
      error?: string
      submit: () => Promise<boolean>
    }>(),
    { valid: true }
  )
  const emit = defineEmits<{ retry: [] }>()
  const form = defineModel<FormRecord>({ required: true })
  const activeTab = ref('')
  const { width } = useWindowSize()
  const dialogRef = ref<ArtDialogExpose>()
  const formRef = ref<InstanceType<typeof ArtForm>>()
  const visible = computed(() => Boolean(dialogRef.value?.visible))

  const menuTypeMeta = computed(() => {
    const metaMap: Record<MenuType, { label: string; description: string; icon: string }> = {
      folder: {
        label: '目录负责组织导航层级',
        description: '用于承载下级菜单，本身通常不对应具体业务页面。',
        icon: 'ri:folder-3-line'
      },
      menu: {
        label: '菜单对应可访问页面',
        description: '请同时确认路由、组件路径和可见性，避免产生无法访问的入口。',
        icon: 'ri:file-list-3-line'
      },
      button: {
        label: '权限控制页面内操作',
        description: '按钮权限必须挂在具体菜单下，并使用稳定、唯一的权限标识。',
        icon: 'ri:cursor-line'
      }
    }
    return metaMap[props.type]
  })

  async function clearValidate() {
    await nextTick()
    if (visible.value) formRef.value?.clearValidate()
  }

  async function handleSubmit(): Promise<boolean> {
    if (props.treeError) {
      ElMessage.warning('请先重新加载菜单层级')
      return false
    }
    if (!props.valid || !formRef.value?.readyToSubmit) return false
    try {
      if (!(await validateArtFormForSubmit(formRef.value))) return false
    } catch (error) {
      notifyFriendlyError(error, '菜单表单校验未完成，请稍后重试', 'warning')
      return false
    }
    return visible.value && props.valid && !props.treeError && props.submit()
  }

  function handleOpen(
    data: unknown,
    options: Pick<
      ArtDialogOptions,
      | 'title'
      | 'subtitle'
      | 'confirmText'
      | 'loading'
      | 'loadingText'
      | 'onOpen'
      | 'onClose'
      | 'onReset'
    >
  ) {
    activeTab.value = ''
    return dialogRef.value?.handleOpen(data, {
      ...options,
      dialogProps: { class: 'menu-dialog' },
      contentMaxHeight: '72vh',
      onConfirm: handleSubmit
    })
  }

  defineExpose({
    handleOpen,
    handleSubmit,
    visible,
    clearValidate,
    setLoading: (loading: boolean) => dialogRef.value?.setLoading(loading)
  })
</script>

<style scoped lang="scss">
  .menu-dialog-content {
    overscroll-behavior: contain;

    &__context {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 14px 16px;
      margin-bottom: 18px;

      strong {
        display: block;
        margin-bottom: 4px;
        font-size: 14px;
        color: var(--el-text-color-primary);
      }

      p {
        margin: 0;
        font-size: 12px;
        line-height: 1.6;
        color: var(--el-text-color-secondary);
      }
    }

    &__context-icon {
      display: grid;
      flex: 0 0 38px;
      place-items: center;
      width: 38px;
      height: 38px;
      font-size: 18px;
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
      border: 1px solid var(--el-color-primary-light-7);
      border-radius: var(--art-control-radius);
    }

    :deep(.art-form) {
      padding-bottom: 4px !important;
    }
  }
</style>
