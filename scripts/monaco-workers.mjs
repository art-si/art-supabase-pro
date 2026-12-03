import { createRequire } from 'node:module'
import { build } from 'vite'

const require = createRequire(import.meta.url)
const workers = new Map([
  ['monaco-editor/editor/editor.worker?worker', 'editor'],
  ['monaco-editor/language/json/json.worker?worker', 'json']
])
const virtualPrefix = '\0monaco-module-worker:'
const jsonWorkerImport = 'monaco-editor/language/json/json.worker?worker'
const jsonWorkerUrl = "new URL('json.worker.js', import.meta.url)"

// Keep the worker graph separate from the editor UI. Both entry points can then
// share Monaco's model and message protocol without importing browser DOM code.
export function createMonacoWorkersPlugin() {
  let config
  let emittedWorkers

  return {
    name: 'shared-monaco-module-workers',
    apply: 'build',
    enforce: 'pre',
    configResolved(resolved) {
      config = resolved
    },
    buildStart() {
      emittedWorkers = undefined
    },
    resolveId(source) {
      const name = workers.get(source)
      if (name) return virtualPrefix + name
    },
    transform(code, id) {
      // Monaco also provides a native JSON worker when the host has no worker factory.
      if (
        !id
          .replaceAll('\\', '/')
          .endsWith('/monaco-editor/esm/vs/languages/features/json/workerManager.js') ||
        !code.includes(jsonWorkerUrl)
      )
        return
      return {
        code: `import { url as monacoJsonWorkerUrl } from '${jsonWorkerImport}';\n${code.replace(jsonWorkerUrl, 'monacoJsonWorkerUrl')}`,
        map: null
      }
    },
    async load(id) {
      if (!id.startsWith(virtualPrefix)) return
      emittedWorkers ??= emitWorkers(config, this)
      const reference = (await emittedWorkers).get(id.slice(virtualPrefix.length))
      return `export const url = import.meta.ROLLUP_FILE_URL_${reference};
      export default function MonacoWorker(options) {
        return new Worker(url, { ...options, type: 'module' })
      }`
    }
  }
}

async function emitWorkers(config, context) {
  const input = Object.fromEntries(
    [...workers].map(([source, name]) => [name, require.resolve(source.replace(/\?worker$/, ''))])
  )
  const { assetsDir, target, minify } = config.build
  const { output } = await build({
    root: config.root,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      write: false,
      target,
      minify,
      modulePreload: false,
      rolldownOptions: {
        input,
        output: {
          entryFileNames: `${assetsDir}/monaco-[name].worker-[hash].js`,
          chunkFileNames: `${assetsDir}/monaco-worker-shared-[hash].js`
        }
      }
    }
  })

  const references = new Map()
  for (const file of output) {
    const source = file.type === 'chunk' ? file.code : file.source
    const reference = context.emitFile({ type: 'asset', fileName: file.fileName, source })
    if (file.type === 'chunk' && file.isEntry) references.set(file.name, reference)
  }
  return references
}
