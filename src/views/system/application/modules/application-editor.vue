<template>
  <ArtDrawer
    ref="drawer"
    size="lg"
    show-fullscreen-button
    :confirm-disabled="!(mode === 'bind' ? binding : editor)?.readyToSubmit"
  >
    <ArtDescriptions
      v-if="mode === 'view' && record"
      :data="{ ...record }"
      :items="details"
      :columns="2"
      :label-width="100"
    />
    <ArtForm
      v-else-if="mode === 'bind'"
      ref="binding"
      v-model="selection"
      :items="bindingItems"
      :span="24"
      label-position="top"
    />
    <ArtForm
      v-else
      ref="editor"
      v-model="fields"
      :items="items"
      :span="width < 720 ? 24 : 12"
      :gutter="20"
      label-position="top"
      :validate-on-rule-change="false"
    />
  </ArtDrawer>
</template>
<script setup lang="ts">
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import ArtDescriptions from '@/components/core/base/art-descriptions/index.vue'
  import type { ArtDescriptionItem } from '@/components/core/base/art-descriptions/types'
  import ArtDrawer from '@/components/core/drawers/art-drawer/index.vue'
  import type { ArtDrawerExpose } from '@/components/core/drawers/art-drawer/types'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import { validateArtFormForSubmit } from '@/utils/form/validate-art-form'
  import { formatMenuTitle } from '@/utils/router'
  import { notifyFriendlyError, useArtFeedback } from '@/hooks/core/useArtFeedback'
  import { useDictionaryOptions } from '@/hooks/core/useDictionaryOptions'
  import { fetchAllMenuList } from '@/api/system-manage'
  import {
    changeApplication,
    type ApplicationFields,
    type ManagedApplication
  } from '@/api/system-manage/application-registry'
  import { useUserStore } from '@/store/modules/user'

  type Mode = 'create' | 'edit' | 'view' | 'bind'
  const props = defineProps<{ applications: ManagedApplication[] }>()
  const emit = defineEmits<{ saved: [rebuild: boolean] }>()
  const user = useUserStore()
  const drawer = ref<ArtDrawerExpose>()
  const editor = ref<InstanceType<typeof ArtForm>>()
  const binding = ref<InstanceType<typeof ArtForm>>()
  const mode = ref<Mode>('create')
  const record = shallowRef<ManagedApplication>()
  const { width } = useWindowSize()
  const { confirmAction } = useArtFeedback()
  const categories = useDictionaryOptions('applicationCategory')
  const types = useDictionaryOptions('applicationType')
  const access = useDictionaryOptions('applicationAccess')
  const environments = useDictionaryOptions('applicationEnvironment')
  const clients = useDictionaryOptions('applicationClient')
  const selection = ref({ menuId: '' })
  function initial(row?: ManagedApplication): ApplicationFields {
    return {
      code: row?.code ?? '',
      name: row?.name ?? '',
      shortName: row?.shortName ?? '',
      category: row?.category ?? '',
      description: row?.description ?? '',
      sort: row?.sort ?? 100,
      icon: row?.icon ?? 'ri:apps-2-line',
      iconUrl: row?.iconUrl ?? null,
      themeColor: row?.themeColor ?? null,
      defaultMenuId: row?.defaultMenuId ?? null,
      permissionMenuId: row?.permissionMenuId ?? null,
      appType: row?.appType ?? 'hosted',
      accessMode: row?.accessMode ?? 'menu'
    }
  }
  const fields = ref(initial())
  const roots = computed(() =>
    props.applications
      .filter((app) => app.code !== record.value?.code)
      .flatMap((app) =>
        app.roots
          .filter((root) => !['System', 'Dashboard'].includes(root.name))
          .map((root) => ({
            value: root.id,
            sourceCode: app.code,
            label: app.name + ' / ' + root.title + ' · ' + root.path
          }))
      )
  )
  const bindingItems = computed<FormItem[]>(() => [
    {
      key: 'menuId',
      label: '转入顶级菜单',
      type: 'select',
      options: roots.value,
      props: { filterable: true, placeholder: '搜索原应用、目录名称或路径' },
      formItemProps: { rules: [{ required: true, message: '请选择一个顶级菜单' }] },
      description: '转入后，下级菜单与按钮将一起变更归属。已有网址、页面组件和角色授权保持不变。'
    }
  ])
  const details = computed<ArtDescriptionItem[]>(() => {
    const row = record.value
    if (!row) return []
    return [
      { key: 'code', label: '应用标识', field: 'code' },
      { key: 'shortName', label: '应用简称', field: 'shortName' },
      { key: 'name', label: '应用名称', field: 'name' },
      {
        key: 'category',
        label: '分类',
        value: categories.find((item) => item.value === row.category)?.label
      },
      {
        key: 'appType',
        label: '打开方式',
        value: types.find((item) => item.value === row.appType)?.label
      },
      {
        key: 'accessMode',
        label: '准入方式',
        value: access.find((item) => item.value === row.accessMode)?.label
      },
      { key: 'sort', label: '排序', field: 'sort' },
      { key: 'enabled', label: '状态', value: row.enabled ? '启用' : '停用' },
      { key: 'description', label: '应用说明', field: 'description', span: 2 },
      {
        key: 'roots',
        label: '关联菜单',
        span: 2,
        value: row.roots.map((r) => r.title).join('、') || '无'
      },
      ...row.endpoints.map((e) => ({
        key: e.environment + e.client,
        label: clients.find((c) => c.value === e.client)?.label || e.client,
        span: 2,
        value: [
          environments.find((d) => d.value === e.environment)?.label,
          e.visible ? (e.enabled ? '已开放' : '未开放') : '隐藏',
          e.url,
          e.trustedOrigin ? '单点登录' : ''
        ]
          .filter(Boolean)
          .join(' · ')
      }))
    ]
  })
  async function menuOptions() {
    const result = await fetchAllMenuList()
    if (result.error || !result.data) throw result.error ?? new Error('菜单选项加载失败')
    return {
      data: result.data
        .filter(
          (m) =>
            m.type === 'menu' &&
            m.id &&
            m.path &&
            !m.meta.isHide &&
            m.meta.isEnable !== false &&
            !m.meta.link
        )
        .map((m) => ({
          label: formatMenuTitle(m.meta.title) + ' · ' + m.name,
          value: m.id,
          appCode: m.appCode
        }))
    }
  }
  async function ownMenus() {
    const { data } = await menuOptions()
    return { data: data.filter((m) => m.appCode === fields.value.code) }
  }
  const required = (message: string) => ({ rules: [{ required: true, message }] })
  const items = computed<FormItem[]>(() => {
    const f = fields.value
    const builtin = record.value?.isBuiltin
    return [
      {
        key: 'code',
        label: '应用标识',
        type: 'input',
        description: '创建后不可更改。使用小写字母、数字或短横线。',
        props: { disabled: mode.value === 'edit', maxlength: 64, placeholder: '例如 crm' },
        formItemProps: {
          rules: [
            {
              required: true,
              pattern: /^[a-z][a-z0-9-]{0,63}$/,
              message: '以小写字母开头，最多 64 位'
            }
          ]
        }
      },
      {
        key: 'name',
        label: '应用名称',
        type: 'input',
        props: { maxlength: 64, placeholder: '例如 客户管理' },
        formItemProps: required('请输入应用名称')
      },
      {
        key: 'shortName',
        label: '简称',
        type: 'input',
        props: { maxlength: 24, placeholder: '例如 CRM' },
        formItemProps: required('请输入应用简称')
      },
      {
        key: 'category',
        label: '应用分类',
        type: 'select',
        options: categories,
        formItemProps: required('请选择分类')
      },
      { key: 'icon', label: '应用图标', type: 'iconPicker', formItemProps: required('请选择图标') },
      {
        key: 'sort',
        label: '显示顺序',
        type: 'number',
        props: { min: 0, max: 99999, precision: 0 },
        formItemProps: required('请设置显示顺序')
      },
      {
        key: 'themeColor',
        label: '图标颜色',
        type: 'colorPicker',
        props: { colorFormat: 'hex' },
        description: '留空时跟随系统主题。'
      },
      {
        key: 'iconUrl',
        label: '自定义图标',
        type: 'uploadImage',
        props: {
          title: '上传应用图标',
          limit: 1,
          resourceTenantId: user.getUserInfo.tenantId
        },
        description: '上传后优先使用自定义图标。'
      },
      {
        key: 'description',
        label: '应用说明',
        type: 'textarea',
        span: 24,
        props: { rows: 2, maxlength: 300, showWordLimit: true, placeholder: '简要说明应用用途' }
      },
      {
        key: 'appType',
        label: '打开方式',
        type: 'select',
        options: types,
        props: {
          disabled: builtin,
          onChange: () => {
            fields.value.accessMode = fields.value.appType === 'external' ? 'signedIn' : 'menu'
            fields.value.permissionMenuId = null
            fields.value.defaultMenuId = null
          }
        }
      },
      {
        key: 'accessMode',
        label: '准入方式',
        type: 'select',
        options: access.filter((item) =>
          f.appType === 'external'
            ? item.value !== 'menu'
            : f.appType === 'hosted'
              ? item.value === 'menu'
              : item.value !== 'signedIn'
        ),
        props: { disabled: builtin || f.appType === 'hosted' }
      },
      {
        key: 'permissionMenuId',
        label: '授权菜单',
        type: 'select',
        api: menuOptions,
        resultField: 'data',
        props: { filterable: true },
        span: 24,
        hidden: f.accessMode !== 'permission',
        formItemProps: required('请选择授权菜单'),
        description: '仅持有此菜单权限的用户可以看到入口。不会授予额外的业务权限。'
      },
      {
        key: 'defaultMenuId',
        label: '默认入口菜单',
        type: 'select',
        api: ownMenus,
        resultField: 'data',
        props: { filterable: true, clearable: true, placeholder: '使用第一个有权限的页面' },
        span: 24,
        hidden: mode.value === 'create' || f.appType === 'external',
        description: '若用户无权访问默认入口，将自动打开第一个获授权页面。'
      }
    ]
  })
  async function submit() {
    const row = record.value
    try {
      if (mode.value === 'bind' && row) {
        if (!binding.value || !(await validateArtFormForSubmit(binding.value))) return false
        const source = roots.value.find((item) => item.value === selection.value.menuId)
        if (!source) throw new Error('请重新选择目录')
        try {
          await confirmAction(
            '将「' +
              source.label +
              '」及其全部下级转入「' +
              row.name +
              '」？原应用可能失去默认入口。',
            '确认调整应用归属',
            { confirmButtonText: '确认转入' }
          )
        } catch {
          return false
        }
        await changeApplication({
          action: 'bind',
          input: {
            code: row.code,
            revision: row.revision,
            menuId: source.value,
            sourceCode: source.sourceCode
          }
        })
      } else {
        if (!editor.value || !(await validateArtFormForSubmit(editor.value))) return false
        const input = {
          ...fields.value,
          permissionMenuId:
            fields.value.accessMode === 'permission' ? fields.value.permissionMenuId : null
        }
        if (row)
          await changeApplication({ action: 'edit', input: { ...input, revision: row.revision } })
        else await changeApplication({ action: 'create', input })
      }
      ElMessage.success(row ? '应用配置已保存' : '应用已创建，请配置入口和菜单后启用')
      emit('saved', mode.value === 'bind')
      return true
    } catch (cause) {
      notifyFriendlyError(cause, '保存失败，请检查应用信息并重试')
      return false
    }
  }
  async function open(next: Mode, row?: ManagedApplication) {
    mode.value = next
    record.value = row
    fields.value = initial(row)
    selection.value = { menuId: '' }
    const title = { create: '新增应用', view: '应用详情', edit: '编辑应用', bind: '关联菜单' }[next]
    await drawer.value?.handleOpen(
      {},
      {
        title,
        subtitle: row
          ? row.name + ' · ' + row.code
          : '新应用默认停用。配置完成后，可在列表中启用。',
        size: next === 'bind' ? 'sm' : 'lg',
        showConfirmButton: next !== 'view',
        confirmText: next === 'bind' ? '转入菜单' : next === 'create' ? '创建应用' : '保存更改',
        onConfirm: submit,
        onOpen: () => {
          editor.value?.clearValidate()
          binding.value?.clearValidate()
        }
      }
    )
  }
  defineExpose({ open })
</script>
