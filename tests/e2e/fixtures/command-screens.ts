import { createApp, h, type Component } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { initializeTheme } from '@/hooks/core/useTheme'
import language from '@/locales'
import { store } from '@/store'
import { useSettingStore } from '@/store/modules/setting'
import { useUserStore } from '@/store/modules/user'
import '@styles/core/tailwind.css'
import '@styles/index.scss'

const screens = import.meta.glob<Component>(
  '/src/views/dashboard/{*-command,business-cockpit}/index.vue',
  { import: 'default' }
)
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    ...Object.entries(screens).map(([file, component]) => ({
      path: file.replace('/src/views', '').replace('/index.vue', ''),
      component
    })),
    { path: '/dashboard/console', component: () => import('@/views/dashboard/console/index.vue') },
    {
      path: '/tms/in-transit-monitor',
      component: () => import('@tms/views/in-transit-monitor/index.vue')
    },
    { path: '/', redirect: '/dashboard/business-cockpit' }
  ]
})

const app = createApp({ render: () => h(RouterView) })
app.use(store)
app.use(language)
app.use(router)
useUserStore(store).setUserInfo({
  userId: 'command-screen-visual',
  tenantId: 'permission-test-tenant',
  platformSuper: false
})
initializeTheme()
document.documentElement.dataset.boxMode = useSettingStore(store).boxBorderMode
  ? 'border-mode'
  : 'shadow-mode'
await router.push(
  new URLSearchParams(location.search).get('screen') || '/dashboard/business-cockpit'
)
await router.isReady()
app.mount('#app')
