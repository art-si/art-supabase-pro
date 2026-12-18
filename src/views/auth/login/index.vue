<!-- 登录页面 -->
<template>
  <ArtLoginLayout
    :eyebrow="hasSsoRequest ? '统一身份认证' : '安全工作区'"
    :title="heading"
    :subtitle="intro"
  >
    <ElAlert
      v-if="websiteConfig.maintenanceEnabled"
      class="mt-4"
      type="warning"
      show-icon
      :closable="false"
      :title="websiteConfig.maintenanceMessage || '系统维护中，请稍后再试'"
    />
    <ElAlert
      v-if="oauthError"
      class="auth-oauth-error"
      type="error"
      show-icon
      :closable="true"
      :title="oauthError"
      @close="oauthError = ''"
    />
    <ElButton v-if="ssoConnectionUnavailable" text class="mt-2" @click="goBackToApplication">
      返回应用重新发起
    </ElButton>
    <div
      v-if="finishingOAuth || continuingSso"
      class="auth-callback-progress"
      role="status"
      aria-live="polite"
    >
      <ArtSvgIcon icon="ri:refresh-line" class="auth-callback-progress__spinner" />
      <span>{{ oauthProgressText }}</span>
    </div>
    <LoginForm
      v-else-if="!showFeishuQr"
      ref="formRef"
      v-model="formData"
      :key="formKey"
      @submit="handleSubmit"
      :loading="loading || websiteConfigLoading"
      :disabled="!websiteConfigLoaded || Boolean(oauthLoadingKey)"
      :submit-label="websiteConfigLoaded ? $t('login.btnText') : '正在加载登录配置…'"
    >
      <template #verification>
        <ElFormItem
          v-if="showTurnstile"
          class="turnstile-form-item mt-6"
          :class="{ 'is-interaction-only': turnstileAppearance === 'interaction-only' }"
        >
          <ArtTurnstileCaptcha
            ref="turnstileRef"
            :sitekey="turnstileSiteKey"
            :size="turnstileWidgetSize"
            :theme="websiteConfig.turnstileTheme || 'auto'"
            :appearance="turnstileAppearance"
            :execution="turnstileExecution"
            @verify="handleTurnstileVerify"
            @expired="resetTurnstileToken"
            @timeout="resetTurnstileToken"
            @error="resetTurnstileToken"
          />
        </ElFormItem>
      </template>
      <template #recovery>
        <RouterLink class="auth-page__support-link text-theme" :to="{ name: 'ForgetPassword' }">{{
          $t('login.forgetPwd')
        }}</RouterLink>
      </template>
      <template v-if="websiteConfig.registerEnabled" #registration>
        <RouterLink class="auth-page__support-link text-theme" :to="{ name: 'Register' }">{{
          $t('login.register')
        }}</RouterLink>
      </template>
    </LoginForm>
    <ArtLoginChannels
      v-if="!finishingOAuth && !continuingSso && !showFeishuQr"
      :channels="enabledAuthChannels"
      :loading-key="oauthLoadingKey"
      :disabled="loading || !websiteConfigLoaded"
      @select="handleAuthChannelLogin"
    />
    <FeishuQrLogin
      v-if="!finishingOAuth && !continuingSso && showFeishuQr && feishuQrChannel"
      :channel="feishuQrChannel"
      :redirect-to="feishuQrRedirectTo"
      @back="showFeishuQr = false"
      @redirect="handleFeishuRedirectLogin"
    />
  </ArtLoginLayout>
</template>
<script setup lang="ts">
  import LoginForm from './modules/login-form.vue'
  import ArtLoginLayout from '@/components/core/views/login/art-login-layout.vue'
  import ArtLoginChannels from '@/components/core/views/login/art-login-channels.vue'
  import { useUserStore } from '@/store/modules/user'
  import { useI18n } from 'vue-i18n'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'
  import { ElMessage, ElNotification } from 'element-plus'
  import {
    checkCurrentUserAccess,
    getCurrentAuthSession,
    login,
    recoverCurrentAuthSession,
    signInWithAuthChannel
  } from '@/api/auth'
  import { MenuProcessor } from '@/router/core/menu-processor'
  import { resumeFirstPartyOAuthAuthorization } from '@/api/oauth-authorization'
  import {
    hasSsoAuthorizeInput,
    resolveFirstPartySsoAuthorize,
    resolveSsoRequestError,
    resolveSsoAuthorizationId
  } from '@/utils/oauth-authorization'
  import { firstPartyOAuthClients } from '@/config/first-party-oauth'
  import { clearAccessibleApplicationsCache } from '@/api/system-manage/application-access'
  import { getFirstMenuPath } from '@/utils/navigation/route'
  import { useWebsiteConfig } from '@/hooks/core/useWebsiteConfig'
  import ArtTurnstileCaptcha from '@/components/core/forms/art-turnstile-captcha/index.vue'
  import FeishuQrLogin from './modules/feishu-qr-login.vue'

  import {
    isAbsoluteApplicationRedirect,
    resolveSafePostLoginRedirect
  } from '@/utils/auth-redirect'
  import { preparePostLoginData } from './modules/post-login-data'
  import {
    readBrowserPassword,
    readRememberPasswordPreference,
    readRememberedIdentifier,
    requestBrowserPasswordSave,
    writeRememberPasswordPreference,
    writeRememberedIdentifier
  } from './modules/remember-password'
  import { buildAuthCallbackUrl, getFriendlySupabaseErrorMessage } from '@/utils/supabase'

  defineOptions({ name: 'Login' })

  const { t, locale } = useI18n()
  const {
    websiteConfig,
    websiteConfigLoading,
    websiteConfigLoaded,
    loginTitle,
    loginSubtitle,
    loadWebsiteConfig
  } = useWebsiteConfig()
  const formKey = ref(0)

  // 监听语言切换，重置表单
  watch(locale, () => {
    formKey.value++
  })

  type AccountKey = 'super' | 'admin' | 'user'

  export interface Account {
    key: AccountKey
    label: string
    userName: string
    password: string
    roles: string[]
  }

  const userStore = useUserStore()
  const router = useRouter()
  const route = useRoute()
  const ssoAuthorizationId = computed(() =>
    resolveSsoAuthorizationId(route.query.sso_authorization_id, route.query.redirect)
  )
  const ssoAuthorizeUrl = computed(() =>
    resolveFirstPartySsoAuthorize(
      route.query.sso_authorize,
      import.meta.env.VITE_SUPABASE_URL,
      firstPartyOAuthClients,
      route.query.redirect
    )
  )
  const invalidSsoAuthorize = computed(
    () =>
      hasSsoAuthorizeInput(route.query.sso_authorize, route.query.redirect) &&
      !ssoAuthorizeUrl.value
  )
  const ssoError = computed(() =>
    resolveSsoRequestError(route.query.sso_error, route.query.redirect)
  )
  const ssoConnectionUnavailable = computed(
    () => Boolean(ssoAuthorizeUrl.value) && ssoError.value === 'service_unavailable'
  )
  const hasSsoRequest = computed(() =>
    Boolean(ssoAuthorizationId.value || ssoAuthorizeUrl.value || invalidSsoAuthorize.value)
  )
  const menuProcessor = new MenuProcessor()
  const POST_LOGIN_BACKGROUND_IDLE_MS = 5_000
  const turnstileToken = ref('')
  const turnstileRef = ref<{
    reset?: () => void
    execute?: () => Promise<string>
  }>()

  const formRef = ref<InstanceType<typeof LoginForm>>()
  const rememberPasswordPreference = readRememberPasswordPreference()
  const rememberedIdentifier = readRememberedIdentifier()

  const formData = ref({
    account: '',
    username: '',
    identifier: hasSsoRequest.value ? '' : rememberedIdentifier || '624944977@qq.com',
    password: hasSsoRequest.value
      ? ''
      : rememberedIdentifier && rememberedIdentifier !== '624944977@qq.com'
        ? ''
        : '123456',
    rememberPassword: rememberPasswordPreference
  })

  const loading = ref(false)
  const oauthLoadingKey = ref('')
  const oauthError = ref(
    ssoConnectionUnavailable.value
      ? '应用暂时无法连接，请返回 BFF 平台重新发起登录。'
      : invalidSsoAuthorize.value
        ? '统一登录请求无效，请返回应用重新发起登录。'
        : hasSsoRequest.value && ssoError.value === 'access_denied'
          ? '当前统一账号未开通 BFF 平台，请使用已开通账号重新登录。'
          : hasSsoRequest.value && ssoError.value === 'login_failed'
            ? '上次统一登录未完成，请重新登录。'
            : hasSsoRequest.value && ssoError.value === 'authorization_cancelled'
              ? '上次授权已取消，请重新登录。'
              : ''
  )
  const finishingOAuth = ref(route.query.auth_action === 'login')
  const continuingSso = ref(
    hasSsoRequest.value &&
      !invalidSsoAuthorize.value &&
      !ssoConnectionUnavailable.value &&
      route.query.sso_force !== '1' &&
      !finishingOAuth.value
  )
  const oauthProgressText = ref('正在接收授权结果…')
  const showFeishuQr = ref(false)
  const feishuQrChannel = ref<Api.Auth.AuthChannel | null>(null)
  const feishuQrRedirectTo = ref('')
  const enabledAuthChannels = computed(() =>
    websiteConfigLoaded.value
      ? websiteConfig.value.authChannels.filter((channel) => channel.enabled)
      : []
  )
  const showTurnstile = computed(
    () => websiteConfigLoaded.value && websiteConfig.value.captchaEnabled
  )
  const turnstileSiteKey = computed(() => websiteConfig.value.turnstileSiteKey ?? '')
  const turnstileWidgetSize = computed(() =>
    websiteConfig.value.turnstileSize === 'compact' ? 'compact' : 'flexible'
  )
  const turnstileAppearance = computed(() =>
    websiteConfig.value.turnstileSize === 'hidden' ||
    websiteConfig.value.turnstileSize === 'flexible'
      ? 'interaction-only'
      : 'always'
  )
  const turnstileExecution = computed(() =>
    turnstileAppearance.value === 'interaction-only' ? 'execute' : 'render'
  )
  const requiresVisibleTurnstileToken = computed(
    () => showTurnstile.value && turnstileAppearance.value !== 'interaction-only'
  )

  const heading = computed(() =>
    finishingOAuth.value || continuingSso.value
      ? '正在完成登录'
      : showFeishuQr.value
        ? '飞书扫码登录'
        : hasSsoRequest.value
          ? '登录 BFF 平台'
          : loginTitle.value
  )
  const intro = computed(() =>
    finishingOAuth.value || continuingSso.value
      ? '正在验证身份并准备工作台，请稍候'
      : showFeishuQr.value
        ? '使用飞书企业身份扫码，并在手机上确认'
        : hasSsoRequest.value
          ? '使用统一账号，进入你的应用工作空间。'
          : loginSubtitle.value || t('login.subTitle')
  )

  const isForbiddenRedirect = (redirect?: string): boolean => {
    if (!redirect) {
      return false
    }

    return ['/403', '/404', '/500'].includes(redirect.split('?')[0])
  }

  const resolvePostLoginPath = async (): Promise<string> => {
    const requestedRedirect =
      typeof route.query.redirect === 'string' ? route.query.redirect : undefined
    const redirect = resolveSafePostLoginRedirect(requestedRedirect, window.location.origin)

    if (!redirect) {
      return '/'
    }

    if (!isForbiddenRedirect(redirect)) {
      return redirect
    }

    const menuList = await menuProcessor.getMenuList()
    return getFirstMenuPath(menuList) || '/'
  }

  onMounted(() => {
    void initializeLoginPage()
    if (
      rememberedIdentifier &&
      !hasSsoRequest.value &&
      !finishingOAuth.value &&
      !continuingSso.value
    )
      void restoreBrowserPassword()
  })

  watch(
    () => formData.value.rememberPassword,
    (rememberPassword) => {
      writeRememberPasswordPreference(rememberPassword)
    }
  )

  const restoreBrowserPassword = async (): Promise<void> => {
    const initialPassword = formData.value.password
    const password = await readBrowserPassword(rememberedIdentifier)
    if (
      password &&
      formData.value.identifier === rememberedIdentifier &&
      formData.value.password === initialPassword
    ) {
      formData.value.password = password
    }
  }

  const goBackToApplication = (): void => {
    if (window.history.length > 1) window.history.back()
    else oauthError.value = '请在 BFF 平台页面重新发起登录。'
  }

  const initializeLoginPage = async (): Promise<void> => {
    if (continuingSso.value) {
      let completed = false
      try {
        completed = await resumeSso()
        if (completed) return
      } catch {
        oauthError.value = '统一登录暂时无法继续，请重新登录。'
      } finally {
        if (!completed) continuingSso.value = false
      }
      if (rememberedIdentifier && !hasSsoRequest.value) void restoreBrowserPassword()
    }
    if (finishingOAuth.value) {
      void loadWebsiteConfig()
      await handleOAuthCallback()
      return
    }
    await loadWebsiteConfig()
  }

  const completeAuthenticatedLogin = async (tokens: {
    accessToken: string
    refreshToken?: string
  }): Promise<void> => {
    clearAccessibleApplicationsCache()
    userStore.setToken(tokens.accessToken, tokens.refreshToken)
    userStore.setLoginStatus(true)
    if (ssoConnectionUnavailable.value || invalidSsoAuthorize.value) {
      oauthError.value = ssoConnectionUnavailable.value
        ? '应用暂时无法连接，请返回 BFF 平台重新发起登录。'
        : '统一登录请求无效，请返回应用重新发起登录。'
      return
    }
    if (hasSsoRequest.value) {
      if (!(await resumeSso(true))) throw new Error('统一登录会话未建立，请重新登录')
      return
    }
    const { startDictionaries } = await preparePostLoginData({
      loadDictionaries: userStore.fetchDictList,
      loadUserProfile: userStore.fetchUserInfo,
      onDictionaryError: (error) => {
        console.error('[Login] 基础字典初始化失败:', error)
      }
    })
    showLoginSuccessNotice()

    const targetPath = await resolvePostLoginPath()
    if (isAbsoluteApplicationRedirect(targetPath)) {
      window.location.replace(targetPath)
      return
    }

    await router.push(targetPath)
    scheduleDictionariesAfterNavigationIdle(startDictionaries)
  }

  const resumeSso = async (alreadyAuthenticated = false): Promise<boolean> => {
    if (ssoAuthorizeUrl.value) {
      if (!alreadyAuthenticated && (await recoverCurrentAuthSession()).status === 'expired')
        return false
      window.location.replace(ssoAuthorizeUrl.value)
      return true
    }
    const authorizationId = ssoAuthorizationId.value
    if (!authorizationId) return false
    const result = await resumeFirstPartyOAuthAuthorization(authorizationId)
    if (result.status === 'login-required') return false
    if (result.status === 'redirect') window.location.replace(result.url)
    else
      await router.replace({ name: 'OAuthConsent', query: { authorization_id: authorizationId } })
    return true
  }

  const scheduleDictionariesAfterNavigationIdle = (
    startDictionaries: () => Promise<void>
  ): void => {
    let idleTimer: ReturnType<typeof setTimeout> | undefined

    const clearIdleTimer = (): void => {
      if (!idleTimer) return
      clearTimeout(idleTimer)
      idleTimer = undefined
    }
    const stopBeforeGuard = router.beforeEach(() => {
      clearIdleTimer()
    })
    const stopAfterGuard = router.afterEach(() => {
      schedule()
    })
    const schedule = (): void => {
      clearIdleTimer()
      idleTimer = setTimeout(() => {
        idleTimer = undefined
        stopBeforeGuard()
        stopAfterGuard()
        void startDictionaries()
      }, POST_LOGIN_BACKGROUND_IDLE_MS)
    }

    schedule()
  }

  const handleOAuthCallback = async (): Promise<void> => {
    const channelKey = typeof route.query.channel === 'string' ? route.query.channel : ''
    oauthLoadingKey.value = channelKey || 'oauth'
    oauthError.value = ''
    try {
      oauthProgressText.value = '正在验证授权会话…'
      const tokens = await getCurrentAuthSession()
      oauthProgressText.value = '正在核对工作区权限…'
      await checkCurrentUserAccess(true)
      oauthProgressText.value = '正在打开工作台…'
      await completeAuthenticatedLogin(tokens)
    } catch (error) {
      oauthError.value = getFriendlySupabaseErrorMessage(error, '第三方登录未完成，请重新发起登录')
      await userStore.logOut()
      finishingOAuth.value = false
    } finally {
      oauthLoadingKey.value = ''
    }
  }

  const handleAuthChannelLogin = async (channel: Api.Auth.AuthChannel): Promise<void> => {
    if (invalidSsoAuthorize.value) {
      oauthError.value = '统一登录请求无效，请返回应用重新发起登录。'
      return
    }
    oauthError.value = ''
    const requestedRedirect = ssoAuthorizeUrl.value
      ? `/auth/login?${new URLSearchParams({
          sso_authorize: ssoAuthorizeUrl.value,
          ...(ssoError.value ? { sso_error: ssoError.value } : {})
        })}`
      : typeof route.query.redirect === 'string'
        ? route.query.redirect
        : undefined
    const redirectTo = buildAuthCallbackUrl(
      window.location.href,
      '/auth/login',
      'login',
      channel.key,
      requestedRedirect
    )
    if (channel.key === 'feishu' && !window.matchMedia('(max-width: 520px)').matches) {
      feishuQrChannel.value = channel
      feishuQrRedirectTo.value = redirectTo
      showFeishuQr.value = true
      return
    }
    oauthLoadingKey.value = channel.key
    try {
      await signInWithAuthChannel(channel, redirectTo)
    } catch (error) {
      oauthError.value = getFriendlySupabaseErrorMessage(
        error,
        `${channel.label}登录暂时不可用，请稍后重试`
      )
    } finally {
      oauthLoadingKey.value = ''
    }
  }

  const handleFeishuRedirectLogin = async (): Promise<void> => {
    if (!feishuQrChannel.value) return
    oauthError.value = ''
    oauthLoadingKey.value = 'feishu'
    try {
      await signInWithAuthChannel(feishuQrChannel.value, feishuQrRedirectTo.value)
    } catch (error) {
      oauthError.value = getFriendlySupabaseErrorMessage(error, '飞书登录暂时不可用，请稍后重试')
    } finally {
      oauthLoadingKey.value = ''
    }
  }

  // 登录
  const handleSubmit = async () => {
    if (!formRef.value || !websiteConfigLoaded.value || loading.value) return

    try {
      // 表单验证
      const valid = await formRef.value.validate()
      if (!valid) return

      if (requiresVisibleTurnstileToken.value && !turnstileToken.value) {
        ElMessage.warning('请先完成人机验证')
        return
      }

      loading.value = true
      const captchaToken = await resolveCaptchaToken()

      // 登录请求
      const { identifier, password } = formData.value

      const params: Api.Auth.LoginParams = {
        identifier,
        password,
        captchaToken
      }
      const { data } = await login(params)
      const responseSession = data?.session
      const tokens = responseSession?.accessToken
        ? {
            accessToken: responseSession.accessToken,
            refreshToken: responseSession.refreshToken
          }
        : await getCurrentAuthSession()

      if (formData.value.rememberPassword) {
        if (!writeRememberedIdentifier(identifier)) {
          ElMessage.warning('浏览器未能记住账号，请检查浏览器存储设置')
        }
        void requestBrowserPasswordSave(identifier, password).then((status) => {
          if (status === 'failed') {
            ElMessage.warning('浏览器未能保存密码，可在浏览器的密码管理器中手动保存')
          }
        })
      }

      await completeAuthenticatedLogin(tokens)
    } catch (error) {
      notifyFriendlyError(error, '登录失败，请稍后重试')
    } finally {
      loading.value = false
      if (showTurnstile.value) {
        resetTurnstile()
      }
    }
  }

  const handleTurnstileVerify = (token: string) => {
    turnstileToken.value = token
  }

  const resetTurnstileToken = () => {
    turnstileToken.value = ''
  }

  const resetTurnstile = () => {
    resetTurnstileToken()
    turnstileRef.value?.reset?.()
  }

  const resolveCaptchaToken = async (): Promise<string | undefined> => {
    if (!showTurnstile.value) return undefined
    if (turnstileToken.value) return turnstileToken.value
    if (turnstileAppearance.value !== 'interaction-only') return undefined

    const token = await turnstileRef.value?.execute?.()
    turnstileToken.value = token || ''
    return token || undefined
  }

  // 登录成功提示
  const showLoginSuccessNotice = () => {
    const { userName, nickName, email } = userStore.getUserInfo
    const systemName = nickName || userName || email
    setTimeout(() => {
      ElNotification({
        title: t('login.success.title'),
        type: 'success',
        duration: 2500,
        zIndex: 10000,
        message: `${t('login.success.message')}, ${systemName}`
      })
    }, 1000)
  }
</script>

<style lang="scss" scoped>
  :deep(.turnstile-form-item .el-form-item__content) {
    width: 100%;
  }

  :deep(.turnstile-form-item.is-interaction-only) {
    height: 0;
    margin: 0;
    overflow: hidden;
  }
</style>
