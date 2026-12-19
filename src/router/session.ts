import { inject, type App, type Component } from 'vue'
import type { RouteComponent, RouteRecordRaw, Router } from 'vue-router'
import { platformAuthContextKey } from '@/utils/auth-context'
import { useUserStore } from '@/store/modules/user'
import RouteError from '@/views/exception/500/index.vue'
import { registerApplicationViewModules } from './core/component-loader'
import { installSessionNavigation, type SessionNavigationSource } from './guards/session-navigation'
import { createApplicationRouter, installApplicationRouter } from './runtime'

export type SessionEffects = Parameters<SessionNavigationSource['subscribe']>[0]
interface ApplicationSession extends Omit<
  SessionNavigationSource,
  'restore' | 'ready' | 'prepare' | 'accountPath'
> {
  restore: () => Promise<void>
  clear: () => void
  prepare?: () => Promise<void>
  /** Re-read the project session on return to an active tab. */
  shouldRevalidate?: () => boolean
}
interface SessionRouterOptions {
  views: Record<string, () => Promise<{ default: Component }>>
  login: () => Promise<{ default: RouteComponent }>
  account: () => Promise<{ default: RouteComponent }>
  routes?: RouteRecordRaw[]
  session: (router: Router) => ApplicationSession
}

/** Use one router and the same guard chain in every independently authenticated application. */
export function createSessionRouter(options: SessionRouterOptions) {
  const appCode = import.meta.env.VITE_APP_CODE
  if (!appCode) throw new Error('请在 createSessionViteConfig 中设置 appCode')
  registerApplicationViewModules(appCode, '/src/views', options.views)
  const accountPath = '/auth/account'
  const router = createApplicationRouter([
    {
      name: 'Login',
      path: '/auth/login',
      component: options.login,
      meta: { title: '登录', isHideTab: true }
    },
    {
      name: 'Account',
      path: accountPath,
      component: options.account,
      meta: { title: '账号与安全', isHideTab: true }
    },
    ...(options.routes ?? []),
    // Eager: error recovery remains usable if a business chunk fails.
    {
      name: 'Exception500',
      path: '/500',
      component: RouteError,
      meta: { title: '页面加载失败', isHideTab: true }
    },
    {
      name: 'Exception404',
      path: '/:pathMatch(.*)*',
      component: () => import('@/views/exception/404/index.vue'),
      meta: { title: '找不到页面', isHideTab: true }
    }
  ])
  function initRouter(app: App<Element>) {
    const account = app.runWithContext(() => inject(platformAuthContextKey, undefined)?.account)
    if (!account) throw new Error('Missing session account provider')
    const source = options.session(router)
    const user = useUserStore()
    const clear = () => {
      user.setUserInfo({})
      user.setLoginStatus(false)
      user.clearDictionaryCache()
    }
    const ready = () => {
      const identity = account.user()
      if (!identity || !source.sessionKey()) return clear()
      user.setUserInfo({ userId: identity.id, nickName: identity.name, platformSuper: false })
      user.setLoginStatus(true)
    }
    let initial: Promise<boolean> | undefined
    const restore = () =>
      (initial ??= source.restore().then(
        () => {
          if (!source.sessionKey()) clear()
          return true
        },
        () => {
          source.clear()
          clear()
          initial = Promise.resolve(true)
          return false
        }
      ))
    installApplicationRouter(app, router, () =>
      installSessionNavigation(app, router, {
        ...source,
        accountPath,
        restore,
        ready,
        prepare: async () => {
          await source.prepare?.()
        },
        subscribe(effects) {
          const closed: SessionEffects['closed'] = async (reason) => {
            clear()
            await effects.closed(reason)
          }
          const refreshed: SessionEffects['refreshed'] = async (changed) => {
            if (!source.sessionKey()) return closed('expired')
            ready()
            await effects.refreshed(changed)
          }
          source.subscribe({ closed, refreshed })
          if (!source.shouldRevalidate) return
          let checking = false
          const controller = new AbortController()
          document.addEventListener(
            'visibilitychange',
            async () => {
              if (document.hidden || checking || !source.shouldRevalidate?.()) return
              const before = source.sessionKey()
              checking = true
              try {
                await source.restore()
                if (controller.signal.aborted) return
                if (!source.authenticated() || !source.sessionKey()) {
                  if (before) await closed('expired')
                  return
                }
                await Promise.all([source.prepare?.(), refreshed(before !== source.sessionKey())])
              } catch {
                if (!controller.signal.aborted) {
                  source.clear()
                  await closed('expired')
                }
              } finally {
                checking = false
              }
            },
            { signal: controller.signal }
          )
          app.onUnmount(() => controller.abort())
        }
      })
    )
  }
  return { router, initRouter }
}
