import { createApp, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import language from '@/locales'
import { store } from '@/store'
import { setupGlobDirectives } from '@/directives'
import ArtTableQuery from '@/components/core/tables/art-table-query/index.vue'
import '@styles/core/tailwind.css'
import '@styles/index.scss'

const rows = [
  { id: 'payee-1', payeeName: '演示收款人甲', employeeNo: 'EMP-001', bankName: '演示银行' },
  { id: 'payee-2', payeeName: '演示收款人乙', employeeNo: 'EMP-002', bankName: '演示银行' }
]
const nextPageRows = [{ id: 'payee-3', payeeName: '演示收款人丙' }]
const paged = new URLSearchParams(location.search).has('paged')
const secondPage = ref(false)
const selectedIds = ref<string[]>([])
const app = createApp({
  render: () =>
    h('main', { class: 'flex h-dvh flex-col p-6' }, [
      h('h1', { class: 'mb-4 text-xl' }, '收款信息'),
      paged &&
        h(
          'button',
          { type: 'button', onClick: () => (secondPage.value = !secondPage.value) },
          '切换数据页'
        ),
      paged &&
        h('output', { 'aria-label': '业务页已选收款人' }, selectedIds.value.join('、') || '无'),
      h(ArtTableQuery, {
        data: secondPage.value ? nextPageRows : rows,
        onSelectionChange: (selection: Record<string, unknown>[]) => {
          selectedIds.value = selection.map((row) => String(row.id))
        },
        tableColumns: [
          { type: 'selection', width: 50 },
          { prop: 'payeeName', label: '收款人', minWidth: 160 },
          { prop: 'employeeNo', label: '收款人工号', minWidth: 160 },
          { prop: 'bankName', label: '收款银行', minWidth: 180 }
        ],
        headerActions: [
          {
            key: 'deleteSelected',
            label: '批量删除',
            icon: 'ri:delete-bin-line',
            selectionRequired: true,
            onClick: () => undefined
          }
        ],
        showSearchBar: false,
        tableProps: { rowKey: 'id' }
      })
    ])
})
app.use(store)
app.use(
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
)
app.use(language)
setupGlobDirectives(app)
app.mount('#fms-selection-bar')
