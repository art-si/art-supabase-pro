import { getAiProviderFailure } from '../_shared/ai-provider-request.ts'

export interface AiServiceCompletion {
  model: string
  result: Record<string, unknown>
}

interface AiServiceDependencies {
  allowsCaller: (client: string, tokenDigest: string) => Promise<boolean>
  complete: (prompt: string, input: object, signal: AbortSignal) => Promise<AiServiceCompletion | null>
}

const maxRequestBytes = 64 * 1024
const clientId = /^[a-z][a-z0-9-]{0,39}$/
const bearer = /^Bearer ([a-f0-9]{64})$/

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function digestToken(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function readInput(request: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return null
  const reader = request.body?.getReader()
  if (!reader) return null

  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxRequestBytes) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(value, { stream: true })
    }
    const body = JSON.parse(text + decoder.decode()) as Record<string, unknown> | null
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== 'prompt' && key !== 'input')) return null
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    const input = body.input
    if (!prompt || prompt.length > 4000 || !input || typeof input !== 'object') return null
    return { prompt, input }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

export function createAiServiceHandler(dependencies: AiServiceDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply({ code: 'method_not_allowed' }, 405)

    const client = request.headers.get('x-art-ai-client') ?? ''
    const token = bearer.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!clientId.test(client) || !token) return reply({ code: 'unauthorized' }, 401)

    try {
      if (!(await dependencies.allowsCaller(client, await digestToken(token))))
        return reply({ code: 'unauthorized' }, 401)

      const body = await readInput(request)
      if (!body) return reply({ code: 'invalid_request' }, 400)

      const completion = await dependencies.complete(body.prompt, body.input, request.signal)
      if (!completion) return reply({ code: 'feature_disabled' }, 503)

      console.info('[ai-service] completed', { client, model: completion.model })
      return reply(completion)
    } catch (error) {
      const code = getAiProviderFailure(error)?.code ?? 'service_unavailable'
      console.info('[ai-service] request failed', { client, code })
      return reply({ code }, code === 'provider_rate_limited' ? 429 : 503)
    }
  }
}
