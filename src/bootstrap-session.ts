import App from './App.vue'
import { bootstrapRuntime, type PlatformRuntimeOptions } from './bootstrap-runtime'
import { createWebsiteConfigDefaults } from './config/website-config-defaults'
import { useWebsiteConfig } from './hooks/core/useWebsiteConfig'
import type { PlatformAuthContext } from './utils/auth-context'

type SessionWebsite = Pick<Api.SystemManage.WebsiteConfigItem, 'siteName'> &
  Partial<Api.SystemManage.WebsiteConfigItem>

/** Independent identity, permissions and branding. No platform login lifecycle or catalog fallback. */
export function bootstrapSessionApp(options: {
  website: SessionWebsite
  installRouter: PlatformRuntimeOptions['installRouter']
  authContext: PlatformAuthContext & { account: NonNullable<PlatformAuthContext['account']> }
}) {
  const { siteName, siteDescription = '' } = options.website
  useWebsiteConfig().setWebsiteConfig({
    ...createWebsiteConfigDefaults(),
    siteShortName: siteName,
    siteDescription,
    seoTitle: siteName,
    seoDescription: siteDescription,
    seoKeywords: '',
    loginTitle: '登录' + siteName,
    loginSubtitle: siteDescription,
    loginDescription: siteDescription,
    copyrightText: siteName,
    registerEnabled: false,
    captchaEnabled: false,
    turnstileSiteKey: '',
    watermarkEnabled: false,
    authChannels: [],
    ...options.website
  })
  return bootstrapRuntime({
    rootComponent: App,
    installRouter: options.installRouter,
    manageSupabaseSession: false,
    authContext: {
      ...options.authContext,
      dictionaries: options.authContext.dictionaries ?? (() => ({})),
      hasRole: options.authContext.hasRole ?? (() => false)
    }
  })
}
