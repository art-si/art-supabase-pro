<template>
  <ArtForm
    custom-layout
    ref="formRef"
    v-model="formData"
    :rules="rules"
    @submit="emit('submit')"
    form-class="mt-[25px]"
  >
    <ElFormItem prop="identifier">
      <ElInput
        ref="identifierInputRef"
        class="custom-height"
        :placeholder="accountHint"
        v-model.trim="formData.identifier"
        name="username"
        autocomplete="username"
        autocapitalize="none"
        :spellcheck="false"
        :aria-label="identifierLabel"
        :disabled="locked"
      >
        <template #prefix><ArtSvgIcon :icon="identifierIcon" /></template>
      </ElInput>
    </ElFormItem>
    <ElFormItem prop="password">
      <ElInput
        ref="passwordInputRef"
        class="custom-height"
        :placeholder="secretHint"
        v-model="formData.password"
        :type="isCode ? 'text' : 'password'"
        :name="isCode ? 'code' : 'password'"
        :autocomplete="isCode ? 'one-time-code' : 'current-password'"
        :show-password="!isCode"
        :inputmode="isCode ? 'numeric' : undefined"
        :aria-label="isCode ? secretHint : '登录密码'"
        :disabled="locked"
      >
        <template #prefix
          ><ArtSvgIcon :icon="isCode ? 'ri:key-2-line' : 'ri:lock-2-line'"
        /></template>
      </ElInput>
    </ElFormItem>
    <slot name="verification" />
    <div class="flex-cb mt-2 text-sm">
      <slot name="options">
        <ElCheckbox v-model="formData.rememberPassword" :disabled="locked">{{
          $t('login.rememberPwd')
        }}</ElCheckbox>
        <slot name="recovery" />
      </slot>
    </div>
    <div style="margin-top: 30px">
      <ElButton
        class="w-full custom-height"
        type="primary"
        native-type="submit"
        :loading="loading"
        :disabled="disabled"
        v-ripple
      >
        <span>{{ submitLabel || $t('login.btnText') }}</span>
        <ArtSvgIcon icon="ri:arrow-right-line" />
      </ElButton>
    </div>
    <div v-if="$slots.registration" class="mt-5 text-sm text-gray-600">
      <span>{{ $t('login.noAccount') }}</span>
      <slot name="registration" />
    </div>
  </ArtForm>
</template>
<script setup lang="ts">
  import { useEventListener } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElInput, type FormRules } from 'element-plus'
  import ArtForm from '@/components/core/forms/art-form/index.vue'

  const props = withDefaults(
    defineProps<{
      identifierLabel?: string
      identifierIcon?: string
      identifierPlaceholder?: string
      codePlaceholder?: string
      loading?: boolean
      disabled?: boolean
      locked?: boolean
      submitLabel?: string
    }>(),
    { identifierLabel: '邮箱或手机号', identifierIcon: 'ri:user-3-line' }
  )
  const emit = defineEmits<{ submit: [] }>()
  const formData = defineModel<{ identifier: string; password: string; rememberPassword: boolean }>(
    { required: true }
  )
  const { t } = useI18n()
  const accountHint = computed(
    () => props.identifierPlaceholder || t('login.placeholder.identifier')
  )
  const isCode = computed(() => Boolean(props.codePlaceholder))
  const secretHint = computed(() => props.codePlaceholder || t('login.placeholder.password'))
  const rules = computed<FormRules>(() => ({
    identifier: [{ required: true, message: accountHint.value, trigger: 'blur' }],
    password: [{ required: true, message: secretHint.value, trigger: 'blur' }]
  }))
  const formRef = ref<InstanceType<typeof ArtForm>>()
  const identifierInputRef = ref<InstanceType<typeof ElInput>>()
  const passwordInputRef = ref<InstanceType<typeof ElInput>>()
  const syncBrowserAutofill = (): void => {
    const identifier = identifierInputRef.value?.input?.value.trim()
    const password = passwordInputRef.value?.input?.value
    if (identifier && identifier !== formData.value.identifier)
      formData.value.identifier = identifier
    if (password && password !== formData.value.password) formData.value.password = password
  }
  useEventListener(window, 'pageshow', syncBrowserAutofill)
  onMounted(() => void nextTick(syncBrowserAutofill))
  async function validate() {
    syncBrowserAutofill()
    return formRef.value?.validate()
  }
  defineExpose({ validate, focusIdentifier: () => identifierInputRef.value?.focus() })
</script>
