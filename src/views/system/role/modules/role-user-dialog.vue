<template>
  <ArtDialog
    ref="dialogRef"
    size="md"
    :loading="loading"
    :confirm-disabled="!canSubmit"
    confirm-text="保存分配"
    @close="invalidateLoad"
  >
    <div class="grid min-w-0 gap-4">
      <ArtEntitySummary
        compact
        icon="ri:shield-user-line"
        :title="role?.roleName || '未选择角色'"
        :description="role?.description"
      >
        <template #aside>
          <ElTag type="primary" effect="light" round>已选 {{ selectedUserIds.length }} 人</ElTag>
        </template>
      </ArtEntitySummary>

      <ElAlert
        :title="source.notice(role)"
        :type="role?.enabled === false ? 'warning' : 'info'"
        :closable="false"
        show-icon
      />

      <ArtAsyncState
        :error="loadError"
        :empty="ready && !userOptions.length"
        empty-text="暂无可分配用户"
        :empty-description="source.emptyDescription"
        :retryable="true"
        @retry="loadUsers"
      >
        <ArtForm v-model="formData" :items="formItems" :span="24" label-position="top" />
      </ArtAsyncState>

      <ElAlert v-if="saveError" :title="saveError" type="error" :closable="false" show-icon>
        <ElButton link type="primary" :disabled="saving" @click="loadUsers">重新加载成员</ElButton>
      </ElAlert>
    </div>
  </ArtDialog>
</template>

<script setup lang="ts">
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import ArtEntitySummary from '@/components/core/surfaces/art-entity-summary/index.vue'
  import ArtAsyncState from '@/components/core/feedback/art-async-state/index.vue'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import type { MemberRole, RoleMemberSource } from '../members'

  const props = defineProps<{ source: RoleMemberSource }>()
  const emit = defineEmits<{ success: [] }>()
  const dialogRef = ref<ArtDialogExpose<MemberRole>>()
  const role = shallowRef<MemberRole>()
  const selection = shallowRef<Awaited<ReturnType<RoleMemberSource['load']>>>()
  const formData = ref({ userIds: [] as string[], reason: '' })
  const selectedUserIds = computed(() => formData.value.userIds)
  const loading = ref(false)
  const saving = ref(false)
  const ready = computed(() => !!selection.value && !loading.value)
  const loadError = ref('')
  const saveError = ref('')
  let loadVersion = 0
  let requestId = ''
  watch(
    formData,
    () => {
      requestId = ''
    },
    { deep: true }
  )

  const canEdit = computed(() => ready.value && !saving.value && props.source.writable())
  const canSubmit = computed(() => {
    if (!canEdit.value || !selection.value) return false
    if (props.source.requiresReason && !formData.value.reason.trim()) return false
    if (!props.source.requireChange) return true
    const original = selection.value.selected
    return (
      original.length !== selectedUserIds.value.length ||
      original.some((id) => !selectedUserIds.value.includes(id))
    )
  })
  // ArtDialog captures options on open; keep the runtime submit gate in sync.
  watch(canSubmit, (value) => dialogRef.value?.setOptions({ confirmDisabled: !value }))

  const userOptions = computed(() =>
    (selection.value?.options ?? []).map((option) => ({
      ...option,
      disabled:
        !selectedUserIds.value.includes(option.value) && (option.disabled || !role.value?.enabled)
    }))
  )
  const formItems = computed<FormItem[]>(() => [
    {
      key: 'userIds',
      label: '角色成员',
      type: 'userSelect',
      options: userOptions.value,
      props: {
        multiple: true,
        multipleLimit: props.source.limit ?? 0,
        maxCollapseTags: 4,
        disabled: !canEdit.value,
        placeholder: props.source.placeholder
      },
      description: props.source.description
    },
    {
      key: 'reason',
      label: '变更原因',
      type: 'textarea',
      hidden: !props.source.requiresReason,
      props: { disabled: !canEdit.value, maxlength: 500, rows: 2, showWordLimit: true }
    }
  ])

  function invalidateLoad() {
    loadVersion += 1
    selection.value = undefined
    loading.value = false
  }

  async function loadUsers() {
    const roleId = role.value?.id
    if (!roleId || saving.value) return
    const version = ++loadVersion
    loading.value = true
    selection.value = undefined
    formData.value = { userIds: [], reason: '' }
    loadError.value = ''
    saveError.value = ''
    try {
      const result = await props.source.load(roleId)
      if (version !== loadVersion) return
      selection.value = result
      formData.value.userIds = [...result.selected]
    } catch (error) {
      if (version === loadVersion)
        loadError.value = props.source.explain(error, '角色成员加载失败，请重试')
    } finally {
      if (version === loadVersion) loading.value = false
    }
  }

  async function handleSubmit(): Promise<boolean> {
    if (!canSubmit.value || !selection.value) return false
    const version = loadVersion
    saving.value = true
    saveError.value = ''
    try {
      if (props.source.requiresReason) requestId ||= crypto.randomUUID()
      await selection.value.save(
        [...selectedUserIds.value],
        formData.value.reason.trim(),
        requestId
      )
      if (version !== loadVersion) return false
      emit('success')
      return true
    } catch (error) {
      if (version === loadVersion)
        saveError.value = props.source.explain(error, '用户分配失败，请重试或重新加载成员')
      return false
    } finally {
      saving.value = false
    }
  }

  async function handleOpen(data: MemberRole) {
    if (saving.value || !props.source.writable()) return
    invalidateLoad()
    role.value = data
    formData.value = { userIds: [], reason: '' }
    loadError.value = ''
    saveError.value = ''
    const version = loadVersion
    await dialogRef.value?.handleOpen(data, {
      title: '分配用户',
      onConfirm: handleSubmit,
      onClose: () => !saving.value,
      onReset: invalidateLoad
    })
    if (version === loadVersion) await loadUsers()
  }

  onBeforeUnmount(invalidateLoad)
  defineExpose({ handleOpen })
</script>
