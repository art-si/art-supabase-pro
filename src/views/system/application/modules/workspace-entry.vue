<template>
  <ArtAsyncState
    :loading="loading"
    :error="failed ? '工作台设置加载失败，请检查连接后重试。' : null"
    :min-height="140"
    @retry="load"
  >
    <ArtForm
      v-if="choices && profile"
      ref="form"
      v-model="profile"
      :items="items"
      :span="24"
      label-position="top"
      :gutter="16"
      :validate-on-rule-change="false"
    />
  </ArtAsyncState>
</template>
<script setup lang="ts">
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import ArtAsyncState from '@/components/core/feedback/art-async-state/index.vue'
  import { useAuth } from '@/hooks/core/useAuth'
  import { validateArtFormForSubmit } from '@/utils/form/validate-art-form'
  import {
    changeApplication,
    fetchDeliveryChoices,
    type ManagedApplication
  } from '@/api/system-manage/application-registry'
  import type { DeliveryChoices, WorkspaceProfile } from '@/api/system-manage/application-workspace'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'

  const props = defineProps<{ record: ManagedApplication }>()
  const { hasAuth } = useAuth()
  const target = ref(props.record.code)
  const form = ref<InstanceType<typeof ArtForm>>()
  const choices = shallowRef<DeliveryChoices>()
  const loading = ref(false)
  const failed = ref(false)
  const profile = ref<WorkspaceProfile & { target: string }>()
  const controller = new AbortController()
  const initial = ref('')
  const changed = computed(() => !!profile.value && JSON.stringify(profile.value) !== initial.value)
  const readyToSubmit = computed(
    () => changed.value && !!form.value?.readyToSubmit && !loading.value && !failed.value
  )
  function select(code: string) {
    const saved = props.record.workspace?.[code]
    if (!saved) {
      failed.value = true
      return
    }
    target.value = code
    profile.value = { ...saved, platforms: [...saved.platforms], ids: [...saved.ids], target: code }
    initial.value = JSON.stringify(profile.value)
    nextTick(() => form.value?.clearValidate())
  }
  async function load() {
    loading.value = true
    failed.value = false
    try {
      choices.value = await fetchDeliveryChoices(controller.signal)
      select(props.record.code)
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }
  onMounted(load)
  onBeforeUnmount(() => controller.abort())
  const names: Record<string, string> = { 'tms-driver': '司机端', 'tms-shipper': '货主端' }
  const items = computed<FormItem[]>(() => {
    const model = profile.value,
      options = choices.value
    if (!model || !options) return []
    const code = target.value
    const custom = props.record.appType === 'external'
    const query = options.queries.includes(code)
    const canPack = !custom && (query || options.clients.includes(code))
    const single = model.mode === 'standalone'
    const builtin = model.mode === 'builtin'
    const targets = Object.keys(props.record.workspace || {}).map((value) => ({
      value,
      label: names[value] || props.record.name
    }))
    const h5 = props.record.endpoints.find(
      (e) => e.client === 'h5' && e.environment === 'production'
    )
    const warning =
      !props.record.enabled || !h5?.enabled || !h5.visible
        ? '应用或生产 H5 入口未开放，当前不会打包。'
        : ''
    const hint = single
      ? '优先唤起独立 App，不传递工作台登录凭证。'
      : builtin
        ? (query ? '将查询页面编入工作台。' : '将完整客户端编入工作台。') +
          '保存后导出清单，重新打包并安装新版。'
        : '使用已部署的移动端入口，刷新工作台后生效。'
    return [
      {
        key: 'target',
        label: '应用入口',
        type: 'segment',
        hidden: targets.length === 1,
        options: targets,
        props: { onChange: (value: string) => select(value), disabled: changed.value },
        description: changed.value ? '先保存当前入口，再配置其他入口。' : ''
      },
      {
        key: 'mode',
        label: '工作台打开方式',
        type: 'segment',
        options: options.modes.filter((o) => canPack || o.value !== 'builtin'),
        props: {
          onChange: (mode: string) => {
            model.login = mode === 'standalone' || custom ? 'separate' : 'shared'
          }
        },
        description: hint + warning
      },
      {
        key: 'link',
        label: '应用链接',
        type: 'input',
        hidden: !single,
        props: { maxlength: 512, placeholder: '例如 artmdm://open 或已关联 App 的 HTTPS 链接' },
        formItemProps: {
          rules: [
            {
              required: single,
              pattern:
                /^(?:[a-z][a-z0-9-]{1,48}:\/\/open(?:\/[a-zA-Z0-9/_-]+)?|https:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[A-Za-z0-9/_~.-]*)?)$/,
              message: '请填写已注册的应用链接'
            }
          ]
        }
      },
      {
        key: 'fallback',
        label: '未安装时',
        type: 'segment',
        hidden: !single,
        options: options.fallbacks
      },
      {
        key: 'storeUrl',
        label: '应用市场地址',
        type: 'input',
        hidden: !single || model.fallback !== 'store',
        props: { maxlength: 1024, placeholder: 'https://…' },
        formItemProps: {
          rules: [
            {
              required: single && model.fallback === 'store',
              pattern: /^https:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[a-zA-Z0-9/_~.?=&%+-]*)?$/,
              message: '请填写有效的 HTTPS 下载地址'
            }
          ]
        }
      },
      {
        key: 'platforms',
        label: '支持平台',
        type: 'select',
        options: options.platforms,
        props: { multiple: true, placeholder: '选择可显示此入口的平台' },
        description: '小程序沿用已配置的小程序入口。内置范围只影响安装包。',
        formItemProps: {
          rules: [{ required: true, type: 'array', min: 1, message: '至少选择一个平台' }]
        }
      },
      {
        key: 'audience',
        label: '发布范围',
        type: 'segment',
        options: options.audiences,
        props: {
          onChange: () => {
            model.ids = []
          }
        },
        description: '仅限制已获授权的用户，不会增加业务权限。'
      },
      {
        key: 'ids',
        label: model.audience === 'role' ? '可用角色' : '可用租户',
        type: 'select',
        hidden: model.audience === 'all',
        options: model.audience === 'role' ? options.roles : options.tenants,
        props: { multiple: true, filterable: true, placeholder: '请选择' },
        formItemProps: {
          rules: [
            { type: 'array', required: model.audience !== 'all', min: 1, message: '至少选择一项' }
          ]
        }
      },
      {
        key: 'login',
        label: '登录方式',
        type: 'segment',
        options: options.logins,
        hidden: single,
        props: { disabled: custom || query || !hasAuth('System:Application:Trust') },
        description: query
          ? '查询页面使用当前账号的权限。'
          : custom
            ? '外部应用使用独立账号。'
            : '工作台登录仅适用于已接入的自有客户端或已验证的可信入口。'
      },
      {
        key: 'status',
        label: '工作台状态',
        type: 'segment',
        options: options.statuses,
        description: '维护中会显示提示。停用后隐藏工作台入口，Web 端不受影响。'
      }
    ]
  })
  async function save() {
    if (
      !form.value ||
      !profile.value ||
      !changed.value ||
      !(await validateArtFormForSubmit(form.value))
    )
      return false
    const { target: code, ...config } = profile.value
    try {
      await changeApplication({
        action: 'endpoint',
        input: {
          client: 'workspace',
          target: code,
          code: props.record.code,
          revision: props.record.revision,
          profile: config
        }
      })
      return true
    } catch (error) {
      notifyFriendlyError(error, '工作台设置保存失败，请核对后重试')
      return false
    }
  }
  defineExpose({ readyToSubmit, save })
</script>
