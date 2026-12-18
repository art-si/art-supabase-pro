<template>
  <ArtDrawer
    ref="drawer"
    size="md"
    show-fullscreen-button
    :confirm-disabled="tab === 'workspace' ? !workspace?.readyToSubmit : !form?.readyToSubmit"
  >
    <ElSegmented
      v-if="record?.workspace"
      v-model="tab"
      aria-label="入口配置范围"
      class="mb-4 w-full"
      :options="tabs"
    />
    <WorkspaceEntry v-if="record && tab === 'workspace'" ref="workspace" :record="record" />
    <ArtForm
      v-show="tab === 'entry'"
      ref="form"
      v-model="model"
      :items="items"
      :span="24"
      label-position="top"
      :gutter="16"
      :validate-on-rule-change="false"
    />
  </ArtDrawer>
</template>
<script setup lang="ts">
  import WorkspaceEntry from './workspace-entry.vue'
  import { ElMessage } from 'element-plus'
  import ArtDrawer from '@/components/core/drawers/art-drawer/index.vue'
  import type { ArtDrawerExpose } from '@/components/core/drawers/art-drawer/types'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import { useArtFeedback, notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { useAuth } from '@/hooks/core/useAuth'
  import { useDictionaryOptions } from '@/hooks/core/useDictionaryOptions'
  import { validateArtFormForSubmit } from '@/utils/form/validate-art-form'
  import {
    changeApplication,
    type ApplicationEndpoint,
    type ManagedApplication
  } from '@/api/system-manage/application-registry'
  import { resolveApplicationBaseUrl, currentApplication } from '@/config/application'
  import { resolveEndpoint } from './endpoints'

  const emit = defineEmits<{ saved: [] }>()
  const drawer = ref<ArtDrawerExpose>()
  const form = ref<InstanceType<typeof ArtForm>>()
  const record = shallowRef<ManagedApplication>()
  const { confirmAction } = useArtFeedback()
  const { hasAuth } = useAuth()
  const environments = useDictionaryOptions('applicationEnvironment')
  const clients = useDictionaryOptions('applicationClient')
  function empty(): ApplicationEndpoint & { inherit: boolean; sso: boolean } {
    return {
      environment: currentApplication.environment,
      client: 'web',
      url: '',
      visible: true,
      enabled: false,
      newWindow: false,
      trustedOrigin: null,
      appId: null,
      inherit: false,
      sso: false
    }
  }
  const tabs = [
    { label: '客户端入口', value: 'entry' },
    { label: '工作台', value: 'workspace' }
  ]
  const tab = ref('entry')
  const workspace = ref<InstanceType<typeof WorkspaceEntry>>()
  const model = ref(empty())
  function selectEndpoint() {
    if (!record.value) return
    const { client, environment } = model.value
    const e = resolveEndpoint(record.value, client, environment)
    model.value = {
      ...empty(),
      ...e,
      client,
      environment,
      inherit: environment !== 'production' && e?.environment !== environment,
      sso: Boolean(e?.trustedOrigin)
    }
    nextTick(() => form.value?.clearValidate())
  }
  const items = computed<FormItem[]>(() => {
    const m = model.value
    const web = m.client === 'web'
    const h5 = m.client === 'h5'
    const mini = m.client === 'weixin'
    const locked = m.inherit
    const mandatory = record.value?.isBuiltin && web
    return [
      {
        key: 'client',
        label: '客户端',
        type: 'segment',
        options: clients,
        props: { onChange: () => nextTick(selectEndpoint) }
      },
      {
        key: 'environment',
        label: '部署环境',
        type: 'select',
        options: environments,
        props: { onChange: () => nextTick(selectEndpoint) },
        description: '未单独配置的环境沿用生产入口。每次只保存当前客户端和环境。'
      },
      {
        key: 'inherit',
        label: '沿用生产配置',
        type: 'switch',
        hidden: m.environment === 'production',
        description: '关闭后可单独配置当前环境。恢复沿用将清除本环境的覆盖设置。'
      },
      {
        key: 'visible',
        label: '显示入口',
        type: 'switch',
        span: 12,
        props: { disabled: locked || mandatory },
        description: '关闭后不在应用列表展示。'
      },
      {
        key: 'enabled',
        label: '允许打开',
        type: 'switch',
        span: 12,
        props: { disabled: locked || mandatory },
        description: '显示但不开放时，入口置灰。'
      },
      {
        key: 'appId',
        label: '小程序 AppID',
        type: 'input',
        hidden: !mini,
        props: { disabled: locked, placeholder: 'wx 开头的 18 位应用标识' },
        formItemProps: {
          rules: [
            {
              required: m.enabled && !locked,
              pattern: /^wx[a-zA-Z0-9]{16}$/,
              message: '请填写有效的小程序 AppID'
            }
          ]
        }
      },
      {
        key: 'url',
        label: mini ? '小程序页面路径' : h5 ? '移动端 H5 地址' : 'Web 访问地址',
        type: 'input',
        props: {
          disabled: locked,
          placeholder: mini
            ? 'pages/home/index'
            : web
              ? '/ 或 https://app.example.com/'
              : 'https://m.example.com/'
        },
        description: mini
          ? '留空时打开小程序首页。'
          : web && record.value?.appType === 'hosted'
            ? '平台内切换使用授权菜单。此地址供独立部署的客户端返回应用时使用。'
            : '使用 HTTPS 地址。开发环境也允许本机调试地址。',
        formItemProps: {
          rules: [{ required: !locked && m.enabled && !mini, message: '请填写访问地址' }]
        }
      },
      {
        key: 'newWindow',
        label: '在新窗口打开',
        type: 'switch',
        hidden: !web,
        props: { disabled: locked }
      },
      {
        key: 'sso',
        label: '单点登录',
        type: 'switch',
        hidden: !h5 || record.value?.appType === 'external' || !hasAuth('System:Application:Trust'),
        props: { disabled: locked || !m.enabled },
        description: '仅适用于已接入工作台登录协议的自有应用，保存前需核对目标来源。'
      },
      {
        key: 'trustedOrigin',
        label: '可信来源',
        type: 'input',
        hidden: !h5 || !m.sso || !m.enabled,
        props: {
          disabled: locked || !hasAuth('System:Application:Trust'),
          placeholder: '例如 https://m.example.com，不包含路径'
        }
      }
    ]
  })
  async function save() {
    if (tab.value === 'workspace') {
      if (!(await workspace.value?.save())) return false
      ElMessage.success('工作台设置已保存')
      emit('saved')
      return true
    }
    const row = record.value
    if (!row || !form.value || !(await validateArtFormForSubmit(form.value))) return false
    const { sso, ...config } = model.value
    config.url = config.url.trim()
    if (!config.inherit && config.enabled && config.client !== 'weixin') {
      try {
        const url = resolveApplicationBaseUrl(
          config.url,
          window.location.origin,
          config.environment === 'development'
        )
        if (config.client === 'h5' && !/^https?:\/\//.test(config.url)) throw new Error()
        if (sso && config.trustedOrigin !== url.origin) {
          ElMessage.warning('可信来源必须与移动端地址的协议、域名和端口完全一致')
          return false
        }
      } catch {
        ElMessage.warning('请检查应用访问地址，生产环境请使用 HTTPS')
        return false
      }
    }
    if (!sso || !config.enabled || config.client !== 'h5') config.trustedOrigin = null
    const current = row.endpoints.find(
      (item) => item.environment === config.environment && item.client === config.client
    )
    if (
      (config.inherit && current) ||
      (!config.inherit && config.trustedOrigin && config.trustedOrigin !== current?.trustedOrigin)
    ) {
      try {
        await confirmAction(
          config.inherit
            ? '恢复沿用后会清除当前环境的入口设置。'
            : '请确认「' +
                config.trustedOrigin +
                '」是受信任的自有应用。保存后允许该来源接收临时登录凭证。',
          '确认入口变更',
          { type: 'warning', confirmButtonText: '确认保存' }
        )
      } catch {
        return false
      }
    }
    try {
      await changeApplication({
        action: 'endpoint',
        input: { ...config, code: row.code, revision: row.revision }
      })
      ElMessage.success('入口配置已保存')
      emit('saved')
      return true
    } catch (cause) {
      notifyFriendlyError(cause, '入口保存失败，请核对地址并重试')
      return false
    }
  }
  async function open(row: ManagedApplication, endpoint?: ApplicationEndpoint) {
    tab.value = 'entry'
    record.value = row
    model.value = { ...empty(), ...endpoint }
    selectEndpoint()
    await drawer.value?.handleOpen(
      {},
      {
        title: '配置入口',
        subtitle: row.name + ' · ' + row.code,
        confirmText: '保存入口',
        onConfirm: save
      }
    )
  }
  defineExpose({ open })
</script>
