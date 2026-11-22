import { createClient } from 'jsr:@supabase/supabase-js@2'
import { getAiPlatformTenantId } from '../_shared/ai-config-tenancy.ts'
import { resolveAiProviderEndpoints } from '../_shared/ai-provider-endpoints.ts'
import { loadAiRuntimeConfig } from '../_shared/ai-runtime-config.ts'
import { createAiServiceHandler } from './handler.ts'
import { completeAiServiceJson } from './provider.ts'

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false }
})

Deno.serve(createAiServiceHandler({
  async allowsCaller(client, tokenDigest) {
    const { data, error } = await admin.rpc('art_ai_service_caller_is_allowed', {
      client_name: client,
      token_digest: tokenDigest
    })
    if (error) throw new Error('AI client authorization unavailable')
    return data === true
  },
  async complete(prompt, input, signal) {
    const tenant = await getAiPlatformTenantId(admin)
    const config = await loadAiRuntimeConfig(admin, tenant, 'business_assistant', {
      enabled: false,
      provider: 'openai_compatible',
      model: Deno.env.get('AI_MODEL') || Deno.env.get('OPENAI_MODEL') || '',
      visionModel: null,
      fallbackModel: null,
      timeoutMs: 30_000,
      maxRetries: 0,
      temperature: 0.2,
      maxTokens: 800,
      rateLimitPerMinute: 8,
      rateLimitPerDay: 100,
      promptVersion: 'v1'
    })
    if (!config.enabled) return null

    const endpoints = resolveAiProviderEndpoints(config, {
      openAiModel: Deno.env.get('AI_ASSISTANT_OPENAI_MODEL')
    })
    return completeAiServiceJson(endpoints, config, prompt, input, signal)
  }
}))
