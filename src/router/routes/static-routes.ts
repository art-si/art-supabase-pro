import { AppRouteRecordRaw } from '@/utils/router'
import { RoutesAlias } from '../routes-alias'

/**
 * 静态路由配置（不需要权限就能访问的路由）
 *
 * 属性说明：
 * isHideTab: true 表示不在标签页中显示
 *
 * 注意事项：
 * 1、path、name 不要和动态路由冲突，否则会导致路由冲突无法访问
 * 2、需要登录的静态路由由全局守卫验证登录态
 */
export const staticRoutes: AppRouteRecordRaw[] =
  import.meta.env.VITE_AUTH_SESSION_MODE === 'server'
    ? []
    : [
        {
          path: '/auth/oauth-consent',
          name: 'OAuthConsent',
          component: () => import('@views/auth/oauth-consent/index.vue'),
          meta: { title: '授权登录', isHideTab: true }
        },
        // 不需要登录就能访问的路由示例
        // {
        //   path: '/welcome',
        //   name: 'WelcomeStatic',
        //   component: () => import('@views/dashboard/console/index.vue'),
        //   meta: { title: 'menus.dashboard.title' }
        // },
        {
          path: '/auth/login',
          name: 'Login',
          component: () => import('@views/auth/login/index.vue'),
          meta: { title: 'menus.login.title', isHideTab: true }
        },
        {
          path: '/auth/register',
          name: 'Register',
          component: () => import('@views/auth/register/index.vue'),
          meta: { title: 'menus.register.title', isHideTab: true }
        },
        {
          path: '/auth/forget-password',
          name: 'ForgetPassword',
          component: () => import('@views/auth/forget-password/index.vue'),
          meta: { title: 'menus.forgetPassword.title', isHideTab: true }
        },
        {
          path: '/auth/reset-password',
          name: 'ResetPassword',
          component: () => import('@views/auth/reset-password/index.vue'),
          meta: { title: 'menus.resetPassword.title', isHideTab: true }
        },
        {
          path: RoutesAlias.NoBusinessMenus,
          component: () => import('@views/index/index.vue'),
          children: [
            {
              path: '',
              name: 'NoBusinessMenus',
              component: () => import('@views/auth/no-business-menus/index.vue'),
              meta: { title: '工作台', isHideTab: true }
            }
          ]
        },
        {
          path: '/file-preview',
          name: 'FilePreview',
          component: () => import('@/components/core/media/art-file-viewer/index.vue'),
          meta: { title: '文件预览', isHideTab: true }
        },
        {
          path: '/403',
          name: 'Exception403',
          component: () => import('@views/exception/403/index.vue'),
          meta: { title: '403', isHideTab: true }
        },
        {
          path: '/:pathMatch(.*)*',
          name: 'Exception404',
          component: () => import('@views/exception/404/index.vue'),
          meta: { title: '404', isHideTab: true }
        },
        {
          path: '/500',
          name: 'Exception500',
          component: () => import('@views/exception/500/index.vue'),
          meta: { title: '500', isHideTab: true }
        },
        {
          path: '/outside',
          component: () => import('@views/index/index.vue'),
          name: 'Outside',
          meta: { title: 'menus.outside.title' },
          children: [
            // iframe 内嵌页面
            {
              path: '/outside/iframe/:path',
              name: 'Iframe',
              component: () => import('@/views/outside/iframe/index.vue'),
              meta: { title: 'iframe' }
            }
          ]
        }
      ]
