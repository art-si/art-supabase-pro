import type { RouteLocationNormalized } from 'vue-router'
import { loadingService } from '@/utils/ui'
// 跟踪是否需要关闭 loading
let pendingLoading = false
let pendingLoadingTimer: ReturnType<typeof setTimeout> | undefined
let pendingLoadingPath: string | undefined

const ROUTE_LOADING_DELAY_MS = 120
const EXCEPTION_ROUTE_NAMES = new Set(['Exception403', 'Exception404', 'Exception500'])

/**
 * 获取 pendingLoading 状态
 */
export function getPendingLoading(): boolean {
  return pendingLoading
}

/**
 * 重置 pendingLoading 状态
 */
export function resetPendingLoading(): void {
  if (pendingLoadingTimer) {
    clearTimeout(pendingLoadingTimer)
    pendingLoadingTimer = undefined
  }
  pendingLoading = false
}

/**
 * 结束当前路由加载反馈。导航完成、取消和异常都必须调用，避免遮罩残留。
 */
export function finishPendingLoading(path?: string): void {
  if (path && pendingLoadingPath && path !== pendingLoadingPath) return

  resetPendingLoading()
  pendingLoadingPath = undefined
  loadingService.hideLoading()
}

/**
 * 延迟显示页面切换反馈，避免快速路由闪烁，同时遮住尚未切换的旧页面。
 */
export function startRouteLoading(to: RouteLocationNormalized, immediate = false): void {
  if (pendingLoadingTimer) clearTimeout(pendingLoadingTimer)

  pendingLoading = true
  pendingLoadingPath = to.fullPath
  const title = typeof to.meta.title === 'string' ? to.meta.title.trim() : ''
  const isExceptionRoute = typeof to.name === 'string' && EXCEPTION_ROUTE_NAMES.has(to.name)
  const loadingText = title && !isExceptionRoute ? `正在打开「${title}」` : '页面加载中'
  const showLoading = (): void => {
    pendingLoadingTimer = undefined
    if (pendingLoading) loadingService.showLoading(loadingText)
  }

  if (immediate) {
    showLoading()
    return
  }

  pendingLoadingTimer = setTimeout(showLoading, ROUTE_LOADING_DELAY_MS)
}
