import type {
  ApplicationEndpoint,
  ManagedApplication
} from '@/api/system-manage/application-registry'

export function resolveEndpoint(
  row: ManagedApplication,
  client: ApplicationEndpoint['client'],
  env: ApplicationEndpoint['environment']
) {
  const candidates = row.endpoints.filter((item) => item.client === client)
  return (
    candidates.find((item) => item.environment === env) ??
    candidates.find((item) => item.environment === 'production')
  )
}
