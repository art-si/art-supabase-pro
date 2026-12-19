import type { App } from 'vue'
import { staticRoutes } from './routes/static-routes'
import { setupBeforeEachGuard } from './guards/before-each'
import { createApplicationRouter, installApplicationRouter } from './runtime'

export const router = createApplicationRouter(staticRoutes)
export function initRouter(
  app: App<Element>,
  loadHostedApplications?: () => Promise<unknown>
): void {
  installApplicationRouter(app, router, () => setupBeforeEachGuard(router, loadHostedApplications))
}
export const HOME_PAGE_PATH = ''
