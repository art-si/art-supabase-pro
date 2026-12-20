import type { AiProviderEndpoint } from './ai-provider-endpoints.ts'

export class AiProviderRequestError extends Error {
  constructor(readonly status: number) {
    super(`AI provider request failed with HTTP ${status}`)
    this.name = 'AiProviderRequestError'
  }
}

/** Keep the preferred provider failure when every fallback also fails. */
export async function requestAiProviderWithFallback<T>(
  endpoints: AiProviderEndpoint[],
  request: (endpoint: AiProviderEndpoint) => Promise<T>
): Promise<{ endpoint: AiProviderEndpoint; result: T }> {
  let primaryError: Error | undefined
  for (const endpoint of endpoints) {
    try {
      return { endpoint, result: await request(endpoint) }
    } catch (error) {
      const failure = error instanceof Error ? error : new Error('AI provider request failed', { cause: error })
      primaryError ??= failure
      console.warn('AI provider fallback', endpoint.label, failure.message)
    }
  }
  throw primaryError ?? new Error('AI provider is not configured')
}

export function getAiProviderFailure(error: unknown): { code: string; message: string } | null {
  if (!(error instanceof AiProviderRequestError)) return null
  if (error.status === 404 || error.status === 410) {
    return { code: 'provider_model_unavailable', message: 'AI 暂时无法使用，请联系管理员' }
  }
  if (error.status === 401 || error.status === 403) {
    return { code: 'provider_auth_failed', message: 'AI 暂时无法使用，请联系管理员' }
  }
  if (error.status === 429) {
    return { code: 'provider_rate_limited', message: '当前使用人数较多，请稍后再试' }
  }
  return { code: 'provider_request_failed', message: 'AI 暂时无法回答，请稍后重试' }
}
