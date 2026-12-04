import { computed, createApp, defineComponent, h, provide } from 'vue'
import { ElButton, ElMessage } from 'element-plus'
import { createMemoryHistory, createRouter } from 'vue-router'
import { setupGlobDirectives } from '@/directives'
import language from '@/locales'
import { store } from '@/store'
import { useUserStore } from '@/store/modules/user'
import { useMenuStore } from '@/store/modules/menu'
import { useTenantScopeStore } from '@/store/modules/tenant-scope'
import { markErrorAsUserNotified } from '@/utils/supabase/error'
import ArtButtonMore from '@/components/core/forms/art-button-more/index.vue'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import ArtTableQuery, {
  type ArtTableQueryHeaderAction
} from '@/components/core/tables/art-table-query/index.vue'
import {
  tableActionRowKey,
  tableRowCommandsKey
} from '@/components/core/tables/art-table-query/row-action-context'
import '@styles/core/tailwind.css'
import '@styles/index.scss'

const mode = new URLSearchParams(window.location.search).get('mode')
const row = { id: 'fixture-row', name: '测试记录' }
const actionColumn = {
  prop: 'operation',
  label: '操作',
  formatter: () => h(ArtButtonMore, { trigger: 'click', list: [] })
}
const MenuFixture = defineComponent({
  setup() {
    provide(
      tableActionRowKey,
      computed(() => row)
    )
    provide(tableRowCommandsKey, {
      items: () => [{ key: 'same-key', label: '查看测试记录' }],
      run: async (key, selected) => {
        if (selected === row) document.body.dataset.rowAction = String(key)
      }
    })
    return () => [
      h(ArtButtonTable, { type: 'view', label: '查看来源', showLabel: true, loading: true }),
      h(ArtButtonMore, {
        trigger: 'click',
        list: [
          { key: 'same-key', label: '导出当前范围' },
          { key: 'explanation', label: '打开操作说明' }
        ],
        onClick: (item) => {
          document.body.dataset.localAction = String(item.key)
        }
      })
    ]
  }
})
let releaseRequest: (() => void) | undefined
let attempts = 0
const action: ArtTableQueryHeaderAction = {
  key: 'run-preview',
  label: '执行测试操作',
  confirm: mode !== 'keyboard',
  permission: mode === 'revoked' ? 'Fixture:Execute' : undefined,
  content: '确认执行测试操作？',
  onClick: async () => {
    document.body.dataset.attempts = String(++attempts)
    await new Promise<void>((resolve) => {
      releaseRequest = resolve
    })
    if (mode === 'failure') throw new Error('当前记录已变更，请刷新后重试')
    if (mode === 'notified') {
      ElMessage.error('测试业务操作失败，请重试')
      throw markErrorAsUserNotified(new Error('测试业务操作失败，请重试'))
    }
    document.body.dataset.completed = String(attempts)
  }
}
const app = createApp({
  render: () =>
    h('main', { class: 'p-6' }, [
      h('h1', { class: 'mb-4 text-xl' }, '表格操作状态验收'),
      h(ElButton, { onClick: () => releaseRequest?.() }, () => '结束测试请求'),
      mode === 'menu-source'
        ? h(MenuFixture)
        : h(ArtTableQuery, {
            data: mode === 'selection-busy' ? [row] : [],
            tableColumns: [{ prop: 'name', label: '名称' }, actionColumn],
            tableProps: mode === 'selection-busy' ? { height: 200 } : undefined,
            headerActions: mode === 'selection-busy' ? [] : [action],
            selectionActions:
              mode === 'selection-busy'
                ? [
                    { ...action, label: '外部执行中', buttonProps: { loading: true } },
                    {
                      ...action,
                      key: 'externally-disabled',
                      label: '外部已禁用',
                      buttonProps: { disabled: true }
                    }
                  ]
                : [],
            showSearchBar: false
          })
    ])
})
app.use(store)
if (mode === 'revoked') {
  const user = useUserStore()
  const menu = useMenuStore()
  user.setUserInfo({ platformSuper: false })
  menu.buttonList = [{ name: 'Fixture:Execute', path: '/fixture', meta: { title: '执行测试操作' } }]
  document.addEventListener('revoke-fixture-permission', () => {
    menu.buttonList = []
  })
}
if (mode === 'tenant-changed') {
  const user = useUserStore()
  const scope = useTenantScopeStore()
  user.setUserInfo({ platformSuper: true, userId: 'fixture-admin', tenantId: 'tenant-a' })
  scope.tenantOptions = ['tenant-a', 'tenant-b'].map((id) => ({
    id,
    tenantCode: id,
    tenantName: id
  }))
  scope.setTenantScope('tenant-a')
  document.addEventListener('change-fixture-tenant', () => scope.setTenantScope('tenant-b'))
}
app.use(
  createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
)
app.use(language)
setupGlobDirectives(app)
app.mount('#table-actions-preview')
