<template>
  <ArtException
    :btn-events="retryInitialization"
    :secondary-btn-events="returnToLogin"
    :data="{
      title: '500',
      heading: account ? '暂时无法打开管理页面' : $t('exceptionPage.500Title'),
      statusLabel: $t('exceptionPage.serviceUnavailable'),
      desc: account ? siteName + '可能刚刚更新，或者网络连接已中断。' : $t('exceptionPage.500'),
      hint: account ? '请检查网络后重试，无需重复提交登录密码。' : $t('exceptionPage.500Hint'),
      btnText: account ? '重新打开页面' : $t('exceptionPage.retryInitialization'),
      secondaryBtnText: account ? '退出登录' : $t('exceptionPage.goLogin'),
      supportText: $t('exceptionPage.support'),
      visualLabel: account ? siteName : $t('exceptionPage.systemStatus'),
      icon: 'ri:server-line',
      primaryIcon: 'ri:restart-line',
      secondaryIcon: 'ri:logout-box-r-line',
      tone: 'danger',
      imgUrl
    }"
  />
</template>

<script setup lang="ts">
  import imgUrl from '@imgs/svg/500.svg'
  import { platformAuthContextKey } from '@/utils/auth-context'
  import { useWebsiteConfig } from '@/hooks/core/useWebsiteConfig'
  import { retryRouteWithFreshDocument } from '@/router/guards/error-recovery'
  import { resolveRouteInitializationTarget } from '@/router/guards/route-initialization'
  import { useUserStore } from '@/store/modules/user'

  defineOptions({ name: 'Exception500' })

  const account = inject(platformAuthContextKey, undefined)?.account
  const { siteName } = useWebsiteConfig()
  const route = useRoute()
  const userStore = useUserStore()

  const recoverSystem = async (): Promise<void> => {
    try {
      if (account) {
        retryRouteWithFreshDocument(resolveRouteInitializationTarget(route.query.redirect))
        return
      }
      const { recoverCurrentAuthSession } = await import('@/api/auth')
      const { resetRouteInitializationForRetry } = await import('@/router/guards/before-each')
      const session = await recoverCurrentAuthSession()
      if (session.status === 'expired') {
        await userStore.logOut('/')
        return
      }

      userStore.setToken(session.accessToken, session.refreshToken)
      userStore.setLoginStatus(true)
      resetRouteInitializationForRetry()

      retryRouteWithFreshDocument(resolveRouteInitializationTarget(route.query.redirect))
    } catch (error) {
      console.error('[Exception500] 系统恢复失败:', error)
      ElMessage.error('登录状态检查失败，请稍后重试')
    }
  }

  const retryInitialization = (): Promise<void> => recoverSystem()

  const returnToLogin = async (): Promise<void> => {
    try {
      if (account) return await account.logout()
      const { resetRouteInitializationForRetry } = await import('@/router/guards/before-each')
      resetRouteInitializationForRetry()
      await userStore.logOut('/')
    } catch (error) {
      console.error('[Exception500] 退出登录失败:', error)
      ElMessage.error('退出登录失败，请稍后重试')
    }
  }
</script>
