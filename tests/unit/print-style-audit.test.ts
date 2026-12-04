import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { auditUi } from '../../scripts/ui-audit'

test('打印样式必须由业务打印状态启用，不得隐藏其他业务文档', async () => {
  const root = mkdtempSync(join(tmpdir(), 'art-print-style-'))
  try {
    const directory = join(root, 'src', 'views')
    mkdirSync(directory, { recursive: true })
    const file = join(directory, 'print.vue')
    writeFileSync(
      file,
      '<template><article>作业票</article></template><style scoped>@media print { :global(body *) { visibility: hidden !important; } }</style>'
    )
    const { findings } = await auditUi(root)
    assert.ok(findings.some(({ rule }) => rule === 'styles/no-unconditional-body-print-hiding'))
    writeFileSync(
      file,
      '<template><article class="permit-print">作业票</article></template><style scoped>@media print { :global(body.is-permit-printing *) { visibility: hidden !important; } body.is-permit-printing .permit-print { visibility: visible !important; } }</style>'
    )
    assert.deepEqual((await auditUi(root)).findings, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
