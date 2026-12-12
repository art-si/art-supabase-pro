/** The deployment identifies its own shell. The authenticated directory owns all app metadata. */
export type ApplicationCode = string
export type ApplicationEnvironment = 'production' | 'development' | 'staging' | 'pages'
export type ApplicationType = 'hosted' | 'standalone' | 'external'

export function isApplicationCode(value: unknown): value is ApplicationCode {
  return (
    typeof value === 'string' &&
    /^[a-z][a-z0-9-]{0,63}$/.test(value) &&
    value !== 'constructor' &&
    value !== 'prototype'
  )
}

export function resolveApplicationCode(value: string | undefined): ApplicationCode {
  const code = value?.trim().toLowerCase() || 'platform'
  if (!isApplicationCode(code)) throw new Error('应用标识无效，请检查部署配置')
  return code
}

export function resolveApplicationEnvironment(
  mode?: string,
  hostname = ''
): ApplicationEnvironment {
  if (mode === 'development' || mode === 'staging' || mode === 'pages') return mode
  return hostname.endsWith('.github.io') ? 'pages' : 'production'
}

export function resolveApplicationBaseUrl(
  address: string,
  origin: string,
  development = false
): URL {
  const url = new URL(address, origin)
  const local =
    development && url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
  const relative = /^\/(?!\/)/.test(address) && url.origin === origin
  if (
    !address ||
    /[\s\\]/.test(address) ||
    url.username ||
    url.password ||
    (!relative && !local && !/^https:\/\//.test(address))
  ) {
    throw new Error('应用地址无效，请联系管理员核对入口配置')
  }
  return url
}

export function resolveHostedApplicationCodes(
  applicationCode: ApplicationCode,
  accessibleApplications: ReadonlyArray<{
    code: ApplicationCode
    appType?: ApplicationType
    available?: boolean
  }>
): ApplicationCode[] {
  return accessibleApplications
    .filter(
      (app) =>
        app.available !== false &&
        (applicationCode === 'platform'
          ? !app.appType || app.appType === 'hosted'
          : app.code === applicationCode && app.appType !== 'external')
    )
    .map((app) => app.code)
}

const runtimeEnv = (import.meta as ImportMeta & { env?: ImportMetaEnv }).env
export const currentApplication = Object.freeze({
  code: resolveApplicationCode(runtimeEnv?.VITE_APP_CODE),
  environment: resolveApplicationEnvironment(
    runtimeEnv?.MODE,
    typeof window === 'undefined' ? '' : window.location.hostname
  )
})
