import {
  fetchAccessibleApplications,
  fetchCurrentUserMenus,
  type AccessibleApplication
} from '@/api/system-manage/application-access'
import {
  currentApplication,
  resolveApplicationBaseUrl,
  type ApplicationCode
} from '@/config/application'
import { router } from '@/router'
import {
  buildApplicationMenuTree,
  normalizeApplicationMenuPaths,
  resolveApplicationLanding
} from '@/router/core/application-menu'
import { useMenuStore } from '@/store/modules/menu'
import { stringifyQuery, type LocationQueryRaw, type Router } from 'vue-router'

async function applicationLanding(application: AccessibleApplication) {
  const local = useMenuStore().menuList.filter((menu) => menu.appCode === application.code)
  if (local.length) return resolveApplicationLanding(local, application.defaultMenuId)
  const { data, error } = await fetchCurrentUserMenus([application.code])
  if (error) throw error
  const roots = normalizeApplicationMenuPaths(
    buildApplicationMenuTree(data?.[application.code] ?? [])
  )
  return resolveApplicationLanding(roots, application.defaultMenuId)
}

export async function navigateToApplication(
  applicationCode: ApplicationCode,
  routePath = '',
  query?: LocationQueryRaw,
  navigationRouter: Pick<Router, 'push'> = router
): Promise<void> {
  const { data, error } = await fetchAccessibleApplications()
  if (error) throw error
  const application = data?.find((item) => item.code === applicationCode)
  if (!application || application.available === false)
    throw new Error('该应用当前不可用，请刷新目录')
  const hosted = application.appType !== 'standalone' && application.appType !== 'external'
  const inShell = currentApplication.code === 'platform' && hosted
  const path =
    routePath || (application.appType === 'external' ? '' : await applicationLanding(application))
  if (hosted && !path) throw new Error('当前账号暂无可用的应用首页，请检查菜单授权')
  const normalizedPath = path.startsWith('/') ? path : '/' + path
  if (inShell && !application.newWindow) {
    await navigationRouter.push({ path: normalizedPath, query })
    return
  }
  const target = inShell
    ? new URL(window.location.href)
    : resolveApplicationBaseUrl(
        application.baseUrl,
        window.location.origin,
        currentApplication.environment === 'development'
      )
  if (application.appType !== 'external' && path) {
    const params = stringifyQuery(query ?? {})
    target.hash = normalizedPath + (params ? '?' + params : '')
  }
  if (application.newWindow) window.open(target.toString(), '_blank', 'noopener,noreferrer')
  else window.location.assign(target.toString())
}
