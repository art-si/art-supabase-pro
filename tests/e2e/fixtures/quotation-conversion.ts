import { createApp, defineAsyncComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import language from '@/locales'
import { store } from '@/store'
import { useMenuStore } from '@/store/modules/menu'
import { useUserStore } from '@/store/modules/user'
import { useTenantScopeStore } from '@/store/modules/tenant-scope'
import { useSettingStore } from '@/store/modules/setting'
import { initializeTheme } from '@/hooks/core/useTheme'
import { setupGlobDirectives } from '@/directives'
import QuotationConversion from '../../../modules/art-supabase-scm/src/views/sales-document/modules/quotation-conversion-dialog.vue'
import QuotationBom from '../../../modules/art-supabase-scm/src/views/sales-document/modules/quotation-bom-dialog.vue'
import QuotationMaterial from '../../../modules/art-supabase-scm/src/views/sales-document/modules/quotation-material-dialog.vue'
import QuotationWorkOrder from '../../../modules/art-supabase-scm/src/views/sales-document/modules/quotation-work-order-dialog.vue'
import ScmDocumentDialog from '../../../modules/art-supabase-scm/src/views/sales-document/modules/scm-document-dialog.vue'
import type { ScmSalesDocument } from '../../../modules/art-supabase-scm/src/api'
import '@styles/core/tailwind.css'
import '@styles/index.scss'

const dialog = ref<InstanceType<typeof QuotationConversion>>()
const bom = ref<InstanceType<typeof QuotationBom>>()
const material = ref<InstanceType<typeof QuotationMaterial>>()
const workOrder = ref<InstanceType<typeof QuotationWorkOrder>>()
const salesDocument = ref<InstanceType<typeof ScmDocumentDialog>>()
const successes = ref(0)
const workspaceVisible = ref(false)
const QuotationWorkspace = defineAsyncComponent(
  () =>
    import('../../../modules/art-supabase-scm/src/views/sales-document/scm-document-workspace.vue')
)
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }]
})
const quotation: ScmSalesDocument = {
  id: 'quote-a',
  tenantId: 'tenant-a',
  kind: 'sales_quotation',
  documentNo: 'TEST-A',
  documentTypeId: null,
  projectId: null,
  customerId: null,
  sourceId: null,
  status: 'draft',
  documentDate: '2026-10-05',
  deliveryDate: null,
  currency: 'CNY',
  details: {},
  lines: [
    {
      lineId: 'line-a',
      lineNo: 10,
      materialId: 'component-a',
      materialCode: 'C1',
      materialDescription: '转单物料',
      quantity: 2,
      unitPrice: 1,
      taxRate: 0
    }
  ],
  fees: [],
  paymentPlans: [],
  deliveryPlans: [],
  clauses: [],
  subtotal: 0,
  feeTotal: 0,
  taxAmount: 0,
  costTotal: 0,
  totalAmount: 0,
  grossProfit: 0,
  grossMargin: 0,
  remark: null,
  createdAt: '',
  updatedAt: ''
}
const query = new URLSearchParams(location.search)
const quotationTenant = query.get('quotationTenant') ?? quotation.tenantId
const otherQuotationTenant = query.get('otherQuotationTenant')
document.documentElement.style.setProperty('--art-full-height', 'calc(100dvh - 32px)')

function openQuotationAction(
  dialog:
    { handleOpen: (input: ScmSalesDocument | ScmSalesDocument[]) => Promise<void> } | undefined,
  record: ScmSalesDocument
) {
  const source = { ...record, tenantId: quotationTenant }
  return dialog?.handleOpen(
    otherQuotationTenant
      ? [source, { ...source, id: 'quote-other', tenantId: otherQuotationTenant }]
      : source
  )
}

const app = createApp({
  render: () =>
    h('main', { class: 'art-page-view p-4 h-screen flex flex-col' }, [
      h(
        'button',
        {
          onClick: () => {
            useUserStore(store).setUserInfo({
              userId: 'scope-test-user',
              tenantId: quotationTenant,
              platformSuper: false
            })
            useMenuStore(store).setButtonList(
              [
                ...[
                  'View',
                  'Add',
                  'Delete',
                  'GenerateMaterial',
                  'GenerateWorkOrder',
                  'GenerateBom'
                ].map((action) => `ScmSalesQuotationDoc:${action}`),
                'MdmMaterialArchive:Add'
              ].map((name) => ({ name, path: '', type: 'button', meta: { title: name } }))
            )
            workspaceVisible.value = true
          }
        },
        '报价列表验证'
      ),
      workspaceVisible.value ? h(QuotationWorkspace, { kind: 'sales_quotation' }) : null,
      h(
        'button',
        {
          onClick: () => {
            const selected = query.get('scope') === 'selected'
            const platformTenant =
              query.get('platformTenant') ?? '11111111-1111-4111-8111-111111111111'
            const selectedTenant =
              query.get('selectedTenant') ?? '22222222-2222-4222-8222-222222222222'
            useUserStore(store).setUserInfo({
              userId: 'scope-test-user',
              tenantId: platformTenant,
              platformSuper: true
            })
            useTenantScopeStore(store).selectedTenantId = selected ? selectedTenant : null
            void salesDocument.value?.handleOpen({
              kind: 'sales_quotation',
              effectiveTenantId: selected ? selectedTenant : null,
              tenantOptions: [
                { label: '平台租户', value: platformTenant },
                { label: '指定租户', value: selectedTenant }
              ]
            })
          }
        },
        '新增报价'
      ),
      h(
        'button',
        {
          onClick: () =>
            salesDocument.value?.handleOpen({
              kind: 'sales_quotation',
              record: { ...quotation, tenantId: quotationTenant },
              effectiveTenantId: quotationTenant,
              tenantOptions: [{ label: '测试租户', value: quotationTenant }]
            })
        },
        '编辑报价'
      ),
      h(
        'button',
        {
          onClick: () => {
            useUserStore(store).setUserInfo({
              userId: 'schema-test',
              tenantId: 'tenant-a',
              platformSuper: true
            })
            useUserStore(store).setDictMap({
              ...useUserStore(store).getDictMap,
              commonContractClauseType: [
                {
                  label: '验收条款',
                  name: '验收条款',
                  code: 'schema-clause',
                  status: '1',
                  value: '验收条款'
                }
              ],
              scmTaxRate: [{ label: '0%', name: '0%', code: 'schema-tax', status: '1', value: '0' }]
            })
            return salesDocument.value?.handleOpen({
              kind: 'sales_contract',
              effectiveTenantId: 'tenant-a',
              tenantOptions: [{ label: '测试租户', value: 'tenant-a' }],
              record: {
                ...quotation,
                kind: 'sales_contract',
                documentTypeId: 'type-a',
                projectId: 'project-a',
                customerId: 'customer-a',
                details: {
                  title: '配置化验收合同',
                  contractTotalAmount: 100,
                  paymentPlanMode: 'ratio'
                },
                paymentPlans: [
                  {
                    id: 'payment-a',
                    dueDate: '2026-12-01',
                    ratio: 50,
                    amount: 50,
                    isAdvance: false
                  }
                ],
                clauses: [{ id: 'clause-a', title: '验收条款', content: '原条款内容' }]
              }
            })
          }
        },
        '编辑合同计划'
      ),
      h(
        'button',
        {
          onClick: () => {
            useUserStore(store).setUserInfo({
              userId: 'contract-reminder-test',
              tenantId: 'tenant-a',
              platformSuper: true
            })
            useUserStore(store).setDictMap({
              ...useUserStore(store).getDictMap,
              commonContractClauseType: [
                {
                  label: '验收条款',
                  name: '验收条款',
                  code: 'reminder-clause',
                  status: '1',
                  value: '验收条款'
                }
              ],
              scmTaxRate: [
                { label: '0%', name: '0%', code: 'reminder-tax', status: '1', value: '0' }
              ]
            })
            const empty = new URLSearchParams(location.search).get('contractScenario') === 'empty'
            void salesDocument.value?.handleOpen({
              kind: 'sales_contract',
              effectiveTenantId: 'tenant-a',
              tenantOptions: [{ label: '测试租户', value: 'tenant-a' }],
              record: {
                ...quotation,
                id: 'contract-reminder',
                kind: 'sales_contract',
                documentNo: 'CONTRACT-REMINDER',
                documentTypeId: 'type-a',
                projectId: 'project-a',
                customerId: 'customer-a',
                details: { title: '提醒合同', contractTotalAmount: 100, paymentPlanMode: 'amount' },
                lines: [
                  {
                    ...quotation.lines[0],
                    quantity: 3,
                    sourceDocumentId: quotation.id,
                    sourceLineId: quotation.lines[0].lineId
                  }
                ],
                paymentPlans: empty
                  ? []
                  : [
                      {
                        id: 'payment-reminder',
                        dueDate: '',
                        ratio: 0,
                        amount: 30,
                        isAdvance: false
                      }
                    ],
                clauses: empty ? [] : [{ id: 'clause-reminder', title: '验收条款', content: '' }]
              }
            })
          }
        },
        '编辑待提醒合同'
      ),
      h(
        'button',
        {
          onClick: () => {
            useUserStore(store).setUserInfo({
              userId: 'scope-test-user',
              tenantId: 'tenant-a',
              platformSuper: true
            })
            void salesDocument.value?.handleOpen({
              kind: 'project_quotation',
              effectiveTenantId: 'tenant-a',
              tenantOptions: [{ label: '测试租户', value: 'tenant-a' }]
            })
          }
        },
        '新增项目报价单验证'
      ),
      h(ScmDocumentDialog, { ref: salesDocument, onSuccess: () => successes.value++ }),
      h('button', { onClick: () => router.push('/away') }, '离开报价页面'),
      h(
        'button',
        {
          onClick: () =>
            dialog.value?.handleOpen({ quotation, targets: ['sales_order', 'purchase_order'] })
        },
        '销售转单'
      ),
      h(
        'button',
        { onClick: () => dialog.value?.handleOpen({ quotation, targets: ['purchase_order'] }) },
        '采购转单'
      ),
      h('output', { 'data-testid': 'success-count' }, String(successes.value)),
      h(
        'button',
        {
          onClick: () =>
            openQuotationAction(bom.value, {
              ...quotation,
              status: 'effective',
              lines: [
                {
                  lineId: 'line-a',
                  lineNo: 1,
                  materialId: 'component-a',
                  materialCode: 'C1',
                  materialDescription: '测试组件',
                  quantity: 2,
                  unitPrice: 1,
                  taxRate: 0
                }
              ]
            })
        },
        '报价 BOM'
      ),
      h(QuotationBom, { ref: bom, onSuccess: () => successes.value++ }),
      h(
        'button',
        {
          onClick: () =>
            openQuotationAction(material.value, {
              ...quotation,
              lines: [
                {
                  lineId: 'line-a',
                  materialId: '',
                  materialCode: '',
                  materialDescription: '待编码物料',
                  lineNo: 10,
                  baseUnit: '米',
                  specification: 'M10×30',
                  brand: '测试品牌',
                  quantity: 2,
                  unitPrice: 1,
                  taxRate: 0
                },
                {
                  lineId: 'line-b',
                  lineNo: 20,
                  materialId: '',
                  materialCode: '',
                  materialDescription: '下批待编码物料',
                  baseUnit: '件',
                  specification: 'M8',
                  brand: '另一品牌',
                  quantity: 3,
                  unitPrice: 2,
                  taxRate: 0
                }
              ]
            })
        },
        '物料编码'
      ),
      h(
        'button',
        {
          onClick: () =>
            openQuotationAction(workOrder.value, {
              ...quotation,
              status: 'effective',
              lines: [
                {
                  lineId: 'line-a',
                  materialId: 'component-a',
                  materialCode: 'C1',
                  materialDescription: '工单组件',
                  quantity: 2,
                  unitPrice: 1,
                  taxRate: 0
                }
              ]
            })
        },
        '生产工单'
      ),
      h(QuotationMaterial, { ref: material, onSuccess: () => successes.value++ }),
      h(QuotationWorkOrder, { ref: workOrder, onSuccess: () => successes.value++ }),
      h(QuotationConversion, { ref: dialog, onSuccess: () => successes.value++ })
    ])
})
app.use(store)
app.use(language)
app.use(router)
setupGlobDirectives(app)
if (query.get('shadowAudit') === '1') {
  const user = useUserStore(store)
  user.setUserInfo({
    userId: 'shadow-quotation-review',
    tenantId: 'tenant-a',
    platformSuper: false
  })
  user.setLoginStatus(true)
  useMenuStore(store).setButtonList(
    ['View', 'Add', 'Edit'].map((action) => ({
      name: `ScmSalesQuotationDoc:${action}`,
      type: 'button',
      path: '',
      meta: { title: action }
    }))
  )
  const settings = useSettingStore(store)
  initializeTheme()
  document.documentElement.dataset.uiScope = 'workspace'
  document.documentElement.dataset.boxMode = settings.boxBorderMode ? 'border-mode' : 'shadow-mode'
}
app.mount('#quotation-preview')
