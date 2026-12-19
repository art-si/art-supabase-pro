<!-- 个人中心页面 -->
<template>
  <UserCenterWorkspace
    v-model="activeTab"
    :display-name="displayName"
    :account-name="accountName"
    :avatar="userInfo.avatar"
    :organization="tenantName"
    :completion="profileCompletion"
    :completion-hint="profileCompletionHint"
    :summary="accountSummary"
    :tabs="tabs"
  >
    <template #profile>
      <UserCenterPanel
        title="基本信息"
        description="用于账号识别、业务联系和个性化展示。"
        edit-label="编辑资料"
        save-label="保存资料"
        :editing="isEdit"
        :saving="profileLoading"
        @edit="startProfileEdit"
        @cancel="cancelProfileEdit"
        @save="saveProfile"
      >
        <ArtForm
          ref="ruleFormRef"
          v-model="form"
          :items="profileFormItems"
          :rules="rules"
          :disabled="!isEdit"
          label-position="top"
          root-class="user-center__form"
        />
      </UserCenterPanel>
    </template>
    <template #security>
      <UserCenterPanel
        title="修改登录密码"
        description="定期更新密码，并避免与其他网站重复使用。"
        edit-label="修改密码"
        edit-icon="ri:key-2-line"
        save-label="更新密码"
        :editing="isEditPwd"
        :saving="passwordLoading"
        @edit="startPasswordEdit"
        @cancel="cancelPasswordEdit"
        @save="savePassword"
      >
        <div class="user-center__security-notice">
          <span aria-hidden="true"><ArtSvgIcon icon="ri:shield-keyhole-line" /></span>
          <div>
            <strong>当前密码策略</strong>
            <p>至少 {{ passwordMinLength }} 位；{{ passwordComplexityHint }}</p>
          </div>
        </div>

        <ArtForm
          ref="pwdFormRef"
          v-model="pwdForm"
          :items="passwordFormItems"
          :rules="pwdRules"
          :disabled="!isEditPwd"
          label-position="top"
          :span="24"
          root-class="user-center__form user-center__password-form"
        />
      </UserCenterPanel>
    </template>
    <template #login-methods><LoginMethods /></template>
  </UserCenterWorkspace>
</template>

<script setup lang="ts">
  import { updateCurrentUserPassword, updateCurrentUserProfile } from '@/api/auth'
  import ArtForm, { type FormItem } from '@/components/core/forms/art-form/index.vue'
  import UserCenterPanel from './user-center-panel.vue'
  import UserCenterWorkspace, { type AccountSummaryItem } from './user-center-workspace.vue'
  import LoginMethods from './modules/login-methods.vue'
  import { useSystemParam } from '@/hooks/core/system-param'
  import { useUserStore } from '@/store/modules/user'
  import type { FormItemRule, FormRules } from 'element-plus'

  defineOptions({ name: 'UserCenter' })

  interface FormExpose {
    validate: () => Promise<boolean>
    validateField: (prop: string) => Promise<boolean>
    clearValidate: () => void
  }

  interface ProfileFormModel {
    userName: string
    nickName: string
    email: string
    mobile: string
    address: string
    sex: string
    des: string
  }

  interface PasswordFormModel {
    password: string
    newPassword: string
    confirmPassword: string
  }

  const userStore = useUserStore()
  const { getDictMap, getUserInfo: userInfo } = storeToRefs(userStore)
  const {
    passwordMinLength,
    loadPasswordPolicy,
    getPasswordMinLengthMessage,
    getPasswordComplexityMessage,
    validatePasswordComplexity
  } = useSystemParam()

  const tabs = [
    { name: 'profile', label: '个人资料', icon: 'ri:id-card-line' },
    { name: 'security', label: '密码安全', icon: 'ri:lock-password-line' },
    { name: 'login-methods', label: '登录方式', icon: 'ri:login-box-line' }
  ]
  const activeTab = ref('profile')
  const isEdit = ref(false)
  const isEditPwd = ref(false)
  const profileLoading = ref(false)
  const passwordLoading = ref(false)
  const ruleFormRef = ref<FormExpose>()
  const pwdFormRef = ref<FormExpose>()

  const createProfileForm = (): ProfileFormModel => ({
    userName: userInfo.value.userName ?? '',
    nickName: userInfo.value.nickName ?? '',
    email: userInfo.value.email ?? '',
    mobile: userInfo.value.userPhone ?? '',
    address: typeof userInfo.value.extra?.address === 'string' ? userInfo.value.extra.address : '',
    sex: userInfo.value.userGender ?? '',
    des: userInfo.value.remark ?? ''
  })

  const createPasswordForm = (): PasswordFormModel => ({
    password: '',
    newPassword: '',
    confirmPassword: ''
  })

  const form = ref<ProfileFormModel>(createProfileForm())
  const pwdForm = ref<PasswordFormModel>(createPasswordForm())

  const displayName = computed(
    () => userInfo.value.nickName || userInfo.value.userName || '未命名用户'
  )
  const accountName = computed(() => userInfo.value.userName || 'account')
  const tenantName = computed(() => userInfo.value.tenant?.tenantName || '当前组织')
  const roleSummary = computed(
    () => (userInfo.value.roleNames ?? userInfo.value.userRoles ?? []).join('、') || '未分配角色'
  )

  const profileCompletion = computed(() => {
    const fields = [
      userInfo.value.userName,
      userInfo.value.nickName,
      userInfo.value.email,
      userInfo.value.userPhone,
      userInfo.value.userGender,
      userInfo.value.extra?.address,
      userInfo.value.remark
    ]
    const completed = fields.filter((value) => String(value ?? '').trim()).length
    return Math.round((completed / fields.length) * 100)
  })

  const profileCompletionHint = computed(() =>
    profileCompletion.value === 100 ? '账号资料已完善' : '补充资料有助于团队识别'
  )

  const passwordComplexityHint = computed(() => getPasswordComplexityMessage())

  const accountSummary = computed<AccountSummaryItem[]>(() => [
    {
      label: '登录邮箱',
      value: userInfo.value.email || '未绑定邮箱',
      icon: 'ri:mail-line',
      placeholder: !userInfo.value.email
    },
    {
      label: '手机号码',
      value: userInfo.value.userPhone || '未绑定手机',
      icon: 'ri:smartphone-line',
      placeholder: !userInfo.value.userPhone
    },
    {
      label: '所属角色',
      value: roleSummary.value,
      icon: 'ri:user-star-line'
    },
    {
      label: '所属组织',
      value: tenantName.value,
      icon: 'ri:building-line'
    }
  ])

  const profileFormItems = computed<FormItem[]>(() => [
    {
      label: '姓名',
      key: 'userName',
      type: 'input',
      span: 12,
      props: { placeholder: '请输入姓名', maxlength: 50, clearable: true }
    },
    {
      label: '性别',
      key: 'sex',
      type: 'select',
      span: 12,
      props: { placeholder: '请选择性别', options: getDictMap.value.sex ?? [], clearable: true }
    },
    {
      label: '昵称',
      key: 'nickName',
      type: 'input',
      span: 12,
      props: { placeholder: '请输入昵称', maxlength: 50, clearable: true }
    },
    {
      label: '邮箱',
      key: 'email',
      type: 'input',
      span: 12,
      props: { placeholder: '请输入邮箱', clearable: true }
    },
    {
      label: '手机',
      key: 'mobile',
      type: 'input',
      span: 12,
      props: { placeholder: '请输入手机号码', maxlength: 20, clearable: true }
    },
    {
      label: '地址',
      key: 'address',
      type: 'input',
      span: 12,
      props: { placeholder: '请输入联系地址', maxlength: 120, clearable: true }
    },
    {
      label: '个人介绍',
      key: 'des',
      type: 'input',
      span: 24,
      props: {
        type: 'textarea',
        rows: 4,
        maxlength: 300,
        showWordLimit: true,
        placeholder: '简单介绍你的职责、专长或工作范围'
      }
    }
  ])

  const passwordFormItems = computed<FormItem[]>(() => [
    {
      label: '当前密码',
      key: 'password',
      type: 'input',
      props: {
        type: 'password',
        showPassword: true,
        autocomplete: 'current-password',
        placeholder: '请输入当前密码'
      }
    },
    {
      label: '新密码',
      key: 'newPassword',
      type: 'input',
      props: {
        type: 'password',
        showPassword: true,
        autocomplete: 'new-password',
        placeholder: '请输入符合策略的新密码'
      }
    },
    {
      label: '确认新密码',
      key: 'confirmPassword',
      type: 'input',
      props: {
        type: 'password',
        showPassword: true,
        autocomplete: 'new-password',
        placeholder: '请再次输入新密码'
      }
    }
  ])

  const validateConfirmPassword: FormItemRule['validator'] = (_rule, value, callback) => {
    if (value !== pwdForm.value.newPassword) {
      callback(new Error('两次输入的新密码不一致'))
      return
    }
    callback()
  }

  const validateNewPassword: FormItemRule['validator'] = (_rule, value, callback) => {
    if (value && !validatePasswordComplexity(value)) {
      callback(new Error(getPasswordComplexityMessage()))
      return
    }
    callback()
  }

  const rules: FormRules<ProfileFormModel> = {
    userName: [
      { required: true, message: '请输入姓名', trigger: 'blur' },
      { min: 2, max: 50, message: '长度在 2 到 50 个字符', trigger: 'blur' }
    ],
    nickName: [
      { required: true, message: '请输入昵称', trigger: 'blur' },
      { min: 2, max: 50, message: '长度在 2 到 50 个字符', trigger: 'blur' }
    ],
    email: [
      { required: true, message: '请输入邮箱', trigger: 'blur' },
      { type: 'email', message: '请输入有效的邮箱地址', trigger: 'blur' }
    ],
    mobile: [{ required: true, message: '请输入手机号码', trigger: 'blur' }],
    address: [{ required: true, message: '请输入地址', trigger: 'blur' }],
    sex: [{ required: true, message: '请选择性别', trigger: 'change' }]
  }

  const pwdRules = computed<FormRules<PasswordFormModel>>(() => ({
    password: [{ required: true, message: '请输入当前密码', trigger: 'blur' }],
    newPassword: [
      { required: true, message: '请输入新密码', trigger: 'blur' },
      {
        min: passwordMinLength.value,
        message: getPasswordMinLengthMessage(),
        trigger: 'blur'
      },
      { validator: validateNewPassword, trigger: 'blur' }
    ],
    confirmPassword: [
      { required: true, message: '请再次输入新密码', trigger: 'blur' },
      { validator: validateConfirmPassword, trigger: 'blur' }
    ]
  }))

  const startProfileEdit = (): void => {
    form.value = createProfileForm()
    isEdit.value = true
  }

  const cancelProfileEdit = (): void => {
    form.value = createProfileForm()
    ruleFormRef.value?.clearValidate()
    isEdit.value = false
  }

  const startPasswordEdit = (): void => {
    pwdForm.value = createPasswordForm()
    isEditPwd.value = true
  }

  const cancelPasswordEdit = (): void => {
    pwdForm.value = createPasswordForm()
    pwdFormRef.value?.clearValidate()
    isEditPwd.value = false
  }

  const saveProfile = async (): Promise<void> => {
    try {
      await ruleFormRef.value?.validate()
    } catch {
      return
    }

    const { userId, extra } = unref(userInfo)
    const {
      userName,
      nickName,
      sex: userGender,
      mobile: userPhone,
      email: userEmail,
      des: remark
    } = form.value

    profileLoading.value = true
    try {
      await updateCurrentUserProfile({
        userId,
        userName,
        nickName,
        userGender,
        userPhone,
        userEmail,
        remark,
        extra: {
          ...extra,
          address: form.value.address
        }
      } as Api.Auth.UserInfo)
      await userStore.fetchUserInfo()
      form.value = createProfileForm()
      isEdit.value = false
    } finally {
      profileLoading.value = false
    }
  }

  const savePassword = async (): Promise<void> => {
    try {
      await pwdFormRef.value?.validate()
    } catch {
      return
    }

    passwordLoading.value = true
    try {
      await updateCurrentUserPassword(pwdForm.value.password, pwdForm.value.newPassword)
      cancelPasswordEdit()
    } finally {
      passwordLoading.value = false
    }
  }

  watch(
    userInfo,
    () => {
      if (!isEdit.value) form.value = createProfileForm()
    },
    { deep: true }
  )

  onMounted(() => {
    void loadPasswordPolicy().then(() => {
      if (pwdForm.value.newPassword) {
        void pwdFormRef.value?.validateField('newPassword')
      }
    })
  })
</script>

<style scoped lang="scss">
  .user-center {
    &__form {
      :deep(.el-form-item) {
        margin-bottom: 20px;
      }

      :deep(.el-form-item__label) {
        padding-bottom: 7px;
        font-weight: 500;
        color: var(--el-text-color-regular);
      }

      :deep(.el-textarea__inner) {
        min-height: 104px !important;
      }
    }

    &__password-form {
      max-width: 620px;
    }

    &__security-notice {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      max-width: 720px;
      padding: 14px 16px;
      margin-bottom: 22px;
      background: var(--el-color-primary-light-9);
      border: 1px solid var(--el-color-primary-light-8);
      border-radius: var(--custom-radius);

      > span {
        display: grid;
        flex: 0 0 34px;
        place-items: center;
        width: 34px;
        height: 34px;
        font-size: 17px;
        color: var(--el-color-primary);
        background: var(--default-box-color);
        border-radius: var(--art-control-radius);
      }

      strong {
        font-size: 13px;
        color: var(--el-text-color-primary);
      }

      p {
        margin: 3px 0 0;
        font-size: 12px;
        line-height: 20px;
        color: var(--el-text-color-secondary);
      }
    }
  }
</style>
