import type { Component } from 'vue'
import { groupBy } from 'lodash-es'
import { registerApplicationViewModules } from '@/router/core/component-loader'

type HostedRouteComponentModule = { default: Component }
type HostedIntegrationModule = { registerFmsRecognitionIntegration?: () => void }

// 可选的识别器属于功能集成，目录本身完全由服务端提供。
const integrations = import.meta.glob<HostedIntegrationModule>(
  '../modules/art-supabase-*/src/integrations/index.ts',
  { eager: true }
)
Object.values(integrations).forEach((module) => module.registerFmsRecognitionIntegration?.())

const views = import.meta.glob<HostedRouteComponentModule>([
  '../modules/art-supabase-*/src/views/**/*.vue',
  '!../modules/art-supabase-*/src/views/**/modules/**/*.vue',
  '!../modules/art-supabase-*/src/views/**/components/**/*.vue'
])
const modules = groupBy(Object.entries(views), ([path]) => path.split('/')[2])
for (const [directory, entries] of Object.entries(modules)) {
  registerApplicationViewModules(
    directory.slice('art-supabase-'.length),
    `../modules/${directory}/src/views`,
    Object.fromEntries(entries)
  )
}
