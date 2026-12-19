import { nextTick, type App } from 'vue'
import type { Router, RouteLocationNormalized, RouteLocationRaw } from 'vue-router'
import {
  createApplicationNavigation,
  applicationNavigationKey,
  type ApplicationMenuSource
} from '../core/application-navigation'
import { resolveRouteInitializationTarget } from './route-initialization'
import { startRouteLoading } from './route-loading'

export interface SessionNavigationSource extends ApplicationMenuSource {
  restore: () => Promise<boolean>
  authenticated: () => boolean
  prepare: () => Promise<void>
  ready: () => void
  subscribe: (effects: {
    closed: (reason: 'logout' | 'expired') => Promise<void>
    refreshed: (changed: boolean) => Promise<void>
  }) => void
  accountPath: string
  redirect?: (to: RouteLocationNormalized) => RouteLocationRaw | undefined
}

/** Independent auth sessions supply authorized menu records and business redirects only. */
export function installSessionNavigation(
  app: App,
  router: Router,
  source: SessionNavigationSource
) {
  const navigation = createApplicationNavigation(router, source)
  app.provide(applicationNavigationKey, navigation)
  const navFailure = (path: string) => ({
    name: 'Exception500',
    query: { redirect: resolveRouteInitializationTarget(path) },
    replace: true
  })
  source.subscribe({
    closed: async (reason) => {
      navigation.clear()
      await router.replace(reason === 'expired' ? '/auth/login?expired=1' : '/auth/login')
    },
    refreshed: async (changed) => {
      if (changed) navigation.clear()
      try {
        await navigation.refresh()
      } catch {
        if (!source.sessionKey()) return
        navigation.clear()
        await router.replace(navFailure(router.currentRoute.value.fullPath))
      }
    }
  })

  const startup = document.getElementById('art-startup')
  router.afterEach((_to, _from, failure) => {
    if (!failure && startup?.isConnected)
      void nextTick(() => startup.dispatchEvent(new Event('ready')))
  })
  router.beforeEach(async (to) => {
    if (!startup?.isConnected) startRouteLoading(to)
    if (!(await source.restore())) {
      navigation.clear()
      return to.name === 'Exception500' ? true : '/auth/login?expired=1'
    }
    if (to.name === 'Exception500') return true
    if (!source.authenticated()) {
      if (to.name === 'Login') return true
      return {
        name: 'Login',
        query: to.path === '/' ? {} : { redirect: resolveRouteInitializationTarget(to.fullPath) },
        replace: true
      }
    }
    if (!source.sessionKey()) return to.path === source.accountPath ? true : source.accountPath

    if (!navigation.isRegistered()) {
      const key = source.sessionKey()
      try {
        await Promise.all([source.prepare(), navigation.install()])
      } catch {
        if (!source.sessionKey()) return '/auth/login'
        navigation.clear()
        return navFailure(to.fullPath)
      }
      if (key !== source.sessionKey()) return '/auth/login'
      if (!navigation.isRegistered()) return navFailure(to.fullPath)
      source.ready()
      return to.name === 'Login' || to.path === '/' ? source.home : to.fullPath
    }

    if (to.path === '/' || to.name === 'Login') return source.home

    return source.redirect?.(to) ?? true
  })
}
