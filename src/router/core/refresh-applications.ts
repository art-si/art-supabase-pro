import {
  fetchAccessibleApplications,
  clearAccessibleApplicationsCache
} from '@/api/system-manage/application-access'
import { currentApplication, resolveHostedApplicationCodes } from '@/config/application'
import { router } from '@/router'
import { resetRouteInitializationForRetry } from '@/router/guards/before-each'
import { useMenuStore } from '@/store/modules/menu'

/** Rebuild the matcher when mounted applications or their menu ownership change. */
export async function refreshApplicationDirectory(rebuild = false) {
  const store = useMenuStore()
  const before = store.applications
  if (rebuild) clearAccessibleApplicationsCache()
  const result = await fetchAccessibleApplications(undefined, true)
  if (result.error || !result.data) throw result.error ?? new Error('目录不可用')
  if (store.applications !== before) return
  const scope = (rows: typeof before) =>
    resolveHostedApplicationCodes(currentApplication.code, rows)
      .map((code) => [code, rows.find((item) => item.code === code)?.revision])
      .flat()
      .join('|')
  const changed = scope(before) !== scope(result.data)
  store.setApplications(result.data)
  if (!changed && !rebuild) return
  const { path, query, hash } = router.currentRoute.value
  resetRouteInitializationForRetry()
  await router.replace({ path, query, hash, force: true })
}
