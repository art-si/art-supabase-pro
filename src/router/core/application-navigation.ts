import { inject, type InjectionKey } from 'vue'
import type { Router } from 'vue-router'
import { RouteRegistry } from './route-registry'
import { useMenuStore } from '@/store/modules/menu'
import { useWorktabStore } from '@/store/modules/worktab'
import type { AppRouteRecord } from '@/types/router'
import {
  buildApplicationMenuTree,
  normalizeApplicationMenuPaths,
  resolveApplicationLanding
} from '@/router/core/application-menu'
import { runRouteInitializationStage } from '@/router/guards/route-initialization'

export interface ApplicationMenuSource {
  home: string
  sessionKey: () => string
  load: (signal: AbortSignal) => Promise<AppRouteRecord[]>
}

export type ApplicationNavigation = ReturnType<typeof createApplicationNavigation>
export const applicationNavigationKey: InjectionKey<ApplicationNavigation> =
  Symbol('application-navigation')
export function useApplicationNavigation() {
  const navigation = inject(applicationNavigationKey)
  if (!navigation) throw new Error('Application navigation is not installed')
  return navigation
}

export function createApplicationNavigation(router: Router, source: ApplicationMenuSource) {
  const registry = new RouteRegistry(router)
  const menu = useMenuStore()
  const worktabs = useWorktabStore()
  let generation = 0
  let navSignature = ''
  let pending: { key: string; task: Promise<boolean> } | undefined

  function clearRoutes() {
    generation++
    pending = undefined
    navSignature = ''
    registry.unregister()
    menu.setMenuList([])
    worktabs.clearAll()
  }
  function installNavigation(): Promise<boolean> {
    const key = source.sessionKey()
    if (!key) return Promise.resolve(false)
    if (pending?.key === key) return pending.task
    const token = ++generation
    const task = (async () => {
      const flat = await runRouteInitializationStage('menu-permissions', source.load)
      if (token !== generation || source.sessionKey() !== key) return false
      const signature = JSON.stringify([key, flat])
      if (registry.isRegistered() && navSignature === signature) return false
      const roots = normalizeApplicationMenuPaths(buildApplicationMenuTree(flat))
      // Hidden pages still resolve by URL. A directory should land on a visible
      // child when there is one; it should not show an empty sidebar group.
      for (const root of roots) {
        if (root.type !== 'folder' || !root.children?.length) continue
        const visibleChild = resolveApplicationLanding(root.children)
        if (visibleChild) root.redirect = visibleChild
        else root.meta.isHide = true
      }
      registry.unregister()
      registry.register(roots)
      menu.setMenuList(roots)
      navSignature = signature
      worktabs.opened = worktabs.opened.filter((tab) => {
        if (!tab.path) return false
        const resolved = router.resolve(tab.path)
        if (resolved.name === 'Exception404') return false
        // Align persisted labels with the newly installed menu, without
        // changing custom tab labels or destroying tab visit state.
        if (typeof resolved.meta.title === 'string') tab.title = resolved.meta.title
        if (typeof resolved.meta.icon === 'string') tab.icon = resolved.meta.icon
        return true
      })
      worktabs.validateWorktabs(router)
      return true
    })().finally(() => {
      if (pending?.task === task) pending = undefined
    })
    pending = { key, task }
    return task
  }

  async function refresh() {
    if (!(await installNavigation())) return
    const { path, query, hash, fullPath } = router.currentRoute.value
    if (router.resolve(fullPath).name === 'Exception404') await router.replace(source.home)
    else await router.replace({ path, query, hash, force: true })
  }

  return {
    install: installNavigation,
    clear: clearRoutes,
    refresh,
    isRegistered: () => registry.isRegistered()
  }
}
