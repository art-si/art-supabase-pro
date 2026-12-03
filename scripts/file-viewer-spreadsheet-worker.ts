import { readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { createRequire } from 'node:module'
import { normalizePath, type Plugin } from 'vite'

export const SPREADSHEET_WORKER_PATH = 'vendor/xlsx/sheet.worker.js'

export function createFileViewerSpreadsheetWorkerPlugin(packageRequire: NodeJS.Require): Plugin {
  const preset = createRequire(packageRequire.resolve('@file-viewer/preset-all'))
  const manifest = preset.resolve('@file-viewer/renderer-spreadsheet/package.json')
  const version: unknown = JSON.parse(readFileSync(manifest, 'utf8')).version
  const encodingAdapter = normalizePath(
    join(dirname(manifest), 'dist/spreadsheet/worker/sheetjs/textEncoding.js')
  )
  let entry: string
  return {
    name: 'share-file-viewer-spreadsheet-parser',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      if (version !== '3.3.3' || source !== '@file-viewer/core' || !importer) return
      if (normalizePath(importer) !== encodingAdapter) return
      // Importing the public barrel from this adapter also evaluates the viewer UI in the worker.
      const core = createRequire(manifest).resolve('@file-viewer/core/package.json')
      return normalizePath(join(dirname(core), 'dist/source/textEncoding.js'))
    },
    buildStart() {
      if (version !== '3.3.3') return
      entry = this.emitFile({
        type: 'chunk',
        id: preset.resolve('@file-viewer/renderer-spreadsheet/worker/sheetjs/sheet.worker'),
        name: 'file-viewer-sheet-worker'
      })
    },
    generateBundle() {
      if (!entry) return
      const url = posix.relative(posix.dirname(SPREADSHEET_WORKER_PATH), this.getFileName(entry))
      // The SDK opens this same URL as both a module and a classic worker. Queue the
      // first workbook request until its native handler and shared parser are ready.
      const source = `const pending = [];
self.onmessage = event => pending.push(event);
import(${JSON.stringify(url)}).then(() => {
  for (const event of pending) self.onmessage(event);
  pending.length = 0;
}).catch(error => { setTimeout(() => { throw error }); });
`
      this.emitFile({ type: 'asset', fileName: SPREADSHEET_WORKER_PATH, source })
    }
  }
}
