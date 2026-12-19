import type { App } from 'vue'
import { createRouter, createWebHashHistory, type Router, type RouteRecordRaw } from 'vue-router'
import { normalizeHashRouterBase } from './hash-history'
import { setupAfterEachGuard } from './guards/after-each'
import { setupRouteErrorRecovery } from './guards/error-recovery'
import { configureNProgress } from '@/utils/router'

export function createApplicationRouter(routes: RouteRecordRaw[]) {
  return createRouter({ history: createWebHashHistory(import.meta.env.BASE_URL), routes })
}
export function installApplicationRouter(app: App, router: Router, setup: () => void) {
  normalizeHashRouterBase(import.meta.env.BASE_URL)
  configureNProgress()
  setup()
  setupAfterEachGuard(router)
  setupRouteErrorRecovery(router)
  app.use(router)
}
