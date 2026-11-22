import type { AiProviderEndpoint } from '../_shared/ai-provider-endpoints.ts'
import { extractAiProviderJson } from '../_shared/ai-provider-json.ts'
import { AiProviderRequestError, requestAiProviderWithFallback } from '../_shared/ai-provider-request.ts'
import type { AiRuntimeConfig } from '../_shared/ai-runtime-config-policy.ts'
import type { AiServiceCompletion } from './handler.ts'

const totalBudgetMs = 32_000
const attemptBudgetMs = 16_000

export async function completeAiServiceJson(
  endpoints: AiProviderEndpoint[],
  config: AiRuntimeConfig,
  prompt: string,
  input: object,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<AiServiceCompletion> {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(totalBudgetMs)])
  const messages = [
    { role: 'system', content: `${prompt}\n仅输出一个 JSON 对象。` },
    { role: 'user', content: JSON.stringify(input) }
  ]
  const { result } = await requestAiProviderWithFallback(endpoints, async (endpoint) => {
    const url = new URL(`${endpoint.baseUrl}/chat/completions`)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      throw new Error('Invalid model endpoint')

    const models = endpoint.fallbackModel && endpoint.fallbackModel !== endpoint.model
      ? [endpoint.model, endpoint.fallbackModel]
      : [endpoint.model]
    let failure = new Error('AI provider did not respond')
    for (const model of models) {
      const directJson = url.hostname === 'integrate.api.nvidia.com' && model === 'nvidia/nemotron-3.5-lightning-30b-a3b'
      for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
        deadline.throwIfAborted()
        try {
          const response = await fetcher(url, {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.any([deadline, AbortSignal.timeout(Math.min(config.timeoutMs, attemptBudgetMs))]),
            headers: {
              Authorization: `Bearer ${endpoint.apiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model,
              messages,
              stream: false,
              temperature: config.temperature,
              max_tokens: config.maxTokens,
              ...(directJson ? { chat_template_kwargs: { enable_thinking: false } } : {})
            })
          })
          if (!response.ok) throw new AiProviderRequestError(response.status)

          const result = extractAiProviderJson((await response.json())?.choices?.[0]?.message)
          if (result) return { model, result }
          failure = new Error('AI provider returned invalid JSON')
          break
        } catch (error) {
          if (!(error instanceof AiProviderRequestError)) {
            failure = new Error('AI provider request failed')
            continue
          }
          failure = error
          if (error.status < 500 && error.status !== 429) break
        }
      }
    }
    throw failure
  })
  return result
}
