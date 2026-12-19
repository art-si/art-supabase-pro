<template>
  <RoleDefinitionDialog
    ref="dialogRef"
    v-model="form"
    :dialog-type="dialogType"
    :is-system-builtin-role="isSystemBuiltinRole"
    :description="contextDescription"
    :form-items="formItems"
    :rules="rules"
    :save="save"
  />
</template>

<script setup lang="ts">
  import { isBuiltinMemberRole, isProtectedAdminRole } from '@/config/builtin-roles'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import type { FormRules } from 'element-plus'
  import type { FormItem } from '@/components/core/forms/art-form/index.vue'
  import RoleDefinitionDialog from './role-definition-dialog.vue'
  import { addRole, editRole, fetchEnabledOrganizationTree } from '@/api/system-manage'
  import { fetchEnabledTenantList } from '@/api/system-manage/tenant'
  import { uniqueValidator } from '@/utils/form/validator'
  import { useUserStore } from '@/store/modules/user'
  type RoleListItem = Api.SystemManage.RoleListItem
  type TenantListItem = Api.SystemManage.TenantListItem
  type DialogType = 'add' | 'edit'
  interface RoleEditDialogOpenData {
    type: DialogType
    roleData?: RoleListItem
  }
  interface Emits {
    (e: 'success'): void
  }
  const emit = defineEmits<Emits>()
  const userStore = useUserStore()
  const { getUserInfo, isPlatformSuper } = storeToRefs(userStore)
  const dialogRef = ref<InstanceType<typeof RoleDefinitionDialog>>()
  const formRef = computed(() => dialogRef.value?.formRef)
  const dialogType = ref<DialogType>('add')
  const tenantOptions = shallowRef<TenantListItem[]>([])
  const canSelectTenant = computed(() => isPlatformSuper.value)
  const currentTenantId = computed(() => getUserInfo.value.tenantId)
  const selectableTenantOptions = computed(() =>
    tenantOptions.value.filter(
      (
        tenant
      ): tenant is TenantListItem & {
        id: string
      } => Boolean(tenant.id)
    )
  )
  const isBuiltinRegisterRole = computed(
    () => dialogType.value === 'edit' && isBuiltinMemberRole(form.value.builtinType)
  )
  const isSuperRole = computed(
    () => dialogType.value === 'edit' && isProtectedAdminRole(form.value.builtinType)
  )
  const isSystemBuiltinRole = computed(() => isBuiltinRegisterRole.value || isSuperRole.value)
  const contextDescription = computed(() =>
    dialogType.value === 'add'
      ? '角色编码用于权限关联，建议采用稳定、清晰的职责命名。'
      : '角色定义会影响关联用户的权限识别，保存前请确认职责边界。'
  )
  const createInitialForm = (): RoleListItem => ({
    id: undefined,
    tenantId: undefined,
    organizationId: null,
    version: undefined,
    collectionVersion: undefined,
    roleName: '',
    roleCode: '',
    builtinType: null,
    description: '',
    enabled: true,
    createBy: undefined
  })
  const form = ref<RoleListItem>(createInitialForm())
  const rules = computed<FormRules>(() => ({
    tenantId: canSelectTenant.value
      ? [{ required: true, message: '请选择所属租户', trigger: 'change' }]
      : [],
    roleName: [
      { required: true, message: '请输入角色名称', trigger: 'change' },
      { min: 2, max: 20, message: '长度在 2 到 20 个字符', trigger: 'change' }
    ],
    roleCode: [
      { required: true, message: '请输入角色编码', trigger: 'change' },
      { min: 2, max: 50, message: '长度在 2 到 50 个字符', trigger: 'change' },
      {
        validator: uniqueValidator({
          table: 'sys_role',
          field: 'role_code',
          getExcludeId: (): string | undefined => form.value.id,
          extraWhere: () => ({ tenant_id: form.value.tenantId }),
          message: '角色编码已存在'
        }),
        trigger: 'change'
      }
    ],
    description: [{ required: true, message: '请输入角色描述', trigger: 'change' }]
  }))
  const formatTenantOption = (tenant: TenantListItem): string =>
    tenant.tenantCode ? `${tenant.tenantName}（${tenant.tenantCode}）` : tenant.tenantName
  const formItems = computed<FormItem[]>(() => [
    {
      label: '所属租户',
      key: 'tenantId',
      type: 'select',
      span: 24,
      hidden: !canSelectTenant.value,
      props: {
        disabled: dialogType.value === 'edit',
        filterable: true,
        options: selectableTenantOptions.value.map((tenant) => ({
          label: formatTenantOption(tenant),
          value: tenant.id
        })),
        onChange: handleTenantChange
      },
      help: '角色编码在同一租户内必须唯一。'
    },
    {
      label: '角色名称',
      key: 'roleName',
      type: 'input',
      props: {
        placeholder: '如：财务审核员'
      },
      help: '建议使用能够直接体现职责范围的名称。'
    },
    {
      label: '角色编码',
      key: 'roleCode',
      type: 'input',
      props: {
        disabled: isSystemBuiltinRole.value,
        placeholder: '如：R_FINANCE_AUDITOR'
      },
      help: '建议使用大写字母、数字与下划线，保存后应谨慎修改。'
    },
    {
      label: '适用组织',
      key: 'organizationId',
      type: 'treeSelect',
      span: 18,
      api: fetchEnabledOrganizationTree,
      immediate: false,
      beforeFetch: () => ({ tenantId: form.value.tenantId }),
      resultField: 'data',
      labelField: 'organizationName',
      valueField: 'id',
      labelFn: (item) => `${item.organizationName}（${item.organizationCode}）`,
      childrenField: 'children',
      props: {
        disabled: !form.value.tenantId || isSystemBuiltinRole.value,
        clearable: true,
        checkStrictly: true,
        defaultExpandAll: true,
        renderAfterExpand: false,
        placeholder: form.value.tenantId ? '请选择角色主要适用组织' : '请先选择租户'
      },
      help: isSystemBuiltinRole.value
        ? '系统内置角色固定归入租户根组织。'
        : '用于组织治理与职责审计，不改变角色菜单权限的独立配置。'
    },
    {
      label: '启用',
      key: 'enabled',
      type: 'switch',
      props: {
        disabled: isSystemBuiltinRole.value
      },
      span: 6,
      help: isSystemBuiltinRole.value
        ? '系统内置角色始终保持启用。'
        : '停用后请同步检查已关联用户的访问安排。'
    },
    {
      label: '描述',
      key: 'description',
      type: 'input',
      span: 24,
      props: {
        type: 'textarea',
        rows: 3,
        maxlength: 300,
        showWordLimit: true,
        placeholder: '说明该角色的职责边界和适用成员'
      },
      help: '清晰的职责说明有助于后续权限审计。'
    }
  ])
  const resetForm = async (): Promise<void> => {
    Object.assign(form.value, createInitialForm())
    await nextTick()
    formRef.value?.clearValidate()
  }
  const initializeForm = async (data: RoleEditDialogOpenData): Promise<void> => {
    await resetForm()
    dialogType.value = data.type
    if (data.roleData) {
      const {
        id,
        tenantId,
        organizationId,
        roleName,
        roleCode,
        builtinType,
        description,
        enabled,
        createBy,
        version,
        collectionVersion
      } = data.roleData
      Object.assign(form.value, {
        id,
        tenantId,
        organizationId,
        roleName,
        roleCode,
        builtinType,
        description,
        enabled,
        createBy,
        version,
        collectionVersion
      })
      return
    }
    if (!canSelectTenant.value) {
      form.value.tenantId = currentTenantId.value
    }
  }
  const buildRolePayload = (): Omit<RoleListItem, 'id'> => {
    const payload = { ...toRaw(form.value) }
    delete payload.id
    delete payload.builtinType

    if (!canSelectTenant.value) {
      payload.tenantId = currentTenantId.value
    }
    if (isSystemBuiltinRole.value) {
      payload.enabled = true
    }
    return payload
  }
  const save = async (): Promise<boolean> => {
    try {
      const payload = buildRolePayload()
      if (dialogType.value === 'add') {
        await addRole(payload)
      } else {
        await editRole({ ...payload, id: form.value.id })
      }
      emit('success')
      return true
    } catch (error) {
      notifyFriendlyError(error, '角色保存失败，请检查权限与租户后重试', 'warning')
      return false
    }
  }
  const loadTenantOptions = async (): Promise<void> => {
    if (!canSelectTenant.value) return
    const { data } = await fetchEnabledTenantList()
    tenantOptions.value = data ?? []
  }
  const handleTenantChange = (): void => {
    form.value.organizationId = null
    void formRef.value?.reloadOptions('organizationId')
    if (form.value.roleCode) {
      void formRef.value?.validateField('roleCode')
    }
  }
  const handleOpen = async (data: RoleEditDialogOpenData): Promise<void> => {
    await initializeForm(data)
    await dialogRef.value?.handleOpen({
      loading: true,
      onOpen: async (_openData, api) => {
        try {
          await loadTenantOptions()
          await initializeForm(data)
          await formRef.value?.reloadOptions('organizationId')
        } finally {
          api.setLoading(false)
        }
      },
      onReset: () => {
        void resetForm()
      }
    })
  }
  defineExpose({
    handleOpen,
    handleSubmit: () => dialogRef.value?.handleSubmit(),
    handleClose: () => dialogRef.value?.handleClose()
  })
</script>
