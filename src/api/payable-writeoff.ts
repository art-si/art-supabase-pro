import { useSupabase } from '@/hooks/core/useSupabase'
import { fetchOrganizationOptionsTree } from '@/api/system-manage'
import { buildOrganizationSelectTree } from '@/utils/organization-options'
import { createTenantScopeReadGuard } from '@/utils/tenant-scope-context'
import type {
  PayableReference,
  PayableMatchRule,
  PayableWriteoffRelation as PayableRecordRelation
} from '@/api/payable-reference'
import type { PayableSettlementOption } from '@/api/payable-settlement.types'
import type { PayableVoucherPreview } from '@/api/purchase-payable'
export type PayableWriteoffRelation =
  'payable_payment' | 'payment_refund' | 'payable_receivable' | 'payable_red_blue'
export type PayableCrossCurrencyMode = 'same_currency' | 'book_equivalent' | 'full_pair'
export interface PayableWriteoffQuery {
  organizationId?: string
  supplierId?: string
  keyword?: string
  relation?: PayableWriteoffRelation
  documentIds?: string[]
  counterpartyKey?: string
  allowCrossParty?: boolean
  asOfDate?: string
  crossCurrencyMode?: PayableCrossCurrencyMode
}
export type PayableManualWriteoffItem =
  | { payableId: string; paymentLineId: string; amount: number; paymentFaceAmount?: number }
  | {
      relation: 'payment_refund'
      paymentLineId: string
      refundLineId: string
      amount: number
      refundAmount?: number
    }
  | {
      relation: 'payable_receivable'
      payableId: string
      receivableLineId: string
      amount: number
      receivableAmount?: number
      allowCrossParty?: boolean
    }
  | {
      relation: 'payable_red_blue'
      payableId: string
      creditPayableId: string
      amount: number
      creditAmount: number
      allowCrossParty?: boolean
    }
export interface PayableWriteoffCandidate {
  id: string
  tenantId: string
  documentId?: string
  documentNo: string
  businessDate: string
  documentTypeName?: string
  supplierId: string
  supplierName: string
  counterpartyKey?: string
  lineNo?: number
  purposeName?: string
  currencyCode: string
  baseCurrencyCode?: string
  exchangeRate?: number
  accountSetId?: string
  accountSetName?: string
  projectName?: string
  sourceDocumentNo?: string
  amount: number
  availableAmount: number
  writeoffAmount?: number
}
export interface PayableWriteoffRecord {
  id: string
  tenantId: string
  accountSetId?: string
  supplierId: string
  recordNo: string
  documentNo?: string | null
  relation?: PayableRecordRelation
  payableId?: string | null
  refundLineId?: string | null
  paymentLineId?: string | null
  receivableLineId?: string | null
  paymentDocumentId?: string | null
  refundDocumentId?: string | null
  receivableDocumentId?: string | null
  receiptId?: string | null
  receivableAmount?: number
  creditPayableId?: string
  creditAmount?: number
  payableBaseAmount?: number
  creditBaseAmount?: number
  exchangeDifference?: number
  currencyCode?: string
  secondaryCurrencyCode?: string
  baseCurrencyCode?: string
  primaryExchangeRate?: number
  secondaryExchangeRate?: number
  counterpartyKey?: string
  counterpartyName?: string
  payableNo: string
  paymentNo: string
  supplierName: string
  writeoffDate: string
  amount: number
  paymentAmount?: number
  paymentFaceAmount?: number
  refundAmount?: number
  receiptAmount?: number
  cashDiscountAmount?: number
  matchSnapshot?: {
    schemeCode: string
    schemeName: string
    rules: PayableMatchRule[]
    schemeVersion?: number
    relationDescription?: string
    primary?: { accountSetId?: string | null }
    secondary?: { accountSetId?: string | null }
    executionKind?: 'background'
    automationId?: string
    automationJobId?: string
    automationJobNo?: string
    automationName?: string
    automationVersion?: number
  }
  needsVoucher: boolean
  voucherId?: string | null
  voucherNo?: string | null
  status: string
  remark: string
}
export interface PayableWriteoffOrganization extends PayableSettlementOption {
  disabled: boolean
  children?: PayableWriteoffOrganization[]
}
export interface PayableWriteoffWorkspace {
  primary: PayableWriteoffCandidate[]
  secondary: PayableWriteoffCandidate[]
  history: PayableWriteoffRecord[]
  blockedSources?: Array<{
    id: string
    sourceType: 'payable' | 'receivable'
    documentId?: string | null
    documentNo: string
    balanceMessage: string
  }>
  schemes: PayableReference[]
  organizations?: PayableWriteoffOrganization[]
  relations?: Array<{ label: string; value: PayableWriteoffRelation }>
}
export interface PayableVoucherResult {
  status?: string
  message: string
  voucherIds?: string[]
  lines?: PayableVoucherPreview['lines']
}
export interface PayableAutomaticWriteoffItem {
  relation?: PayableWriteoffRelation
  payableId?: string
  refundLineId?: string
  paymentLineId?: string
  receivableLineId?: string
  creditPayableId?: string
  creditAmount?: number
  currencyCode?: string
  secondaryCurrencyCode?: string
  baseCurrencyCode?: string
  payableBaseAmount?: number
  creditBaseAmount?: number
  exchangeDifference?: number
  payableNo: string
  paymentNo: string
  supplierName: string
  paymentSupplierName: string
  amount: number
  needsVoucher: boolean
}
export interface PayableAutomaticWriteoffPlan {
  items: PayableAutomaticWriteoffItem[]
  totalAmount: number | null
  currencyTotals?: Array<{ currencyCode: string; amount: number }>
  recordCount: number
  planToken: string
  recordIds: string[]
  executed: boolean
  schemeName: string
  message: string
}
export interface PayableAutomaticWriteoffRequest {
  schemeId: string
  date: string
  query: PayableWriteoffQuery
}
const { supabase, responseHandle, keysToSnakeDeep } = useSupabase()
const options = {
  breakReturn: true,
  showErrorMessage: false,
  errorMessage: '应付核销操作失败，请重试'
}
export async function fetchPayableWriteoffWorkspace(
  query: PayableWriteoffQuery
): Promise<PayableWriteoffWorkspace> {
  const { data } = await responseHandle<PayableWriteoffWorkspace>(
    () =>
      supabase.rpc('fms_payable_writeoff_workspace_secure', { p_query: keysToSnakeDeep(query) }),
    options
  )
  if (
    !data ||
    !Array.isArray(data.primary) ||
    !Array.isArray(data.secondary) ||
    !Array.isArray(data.history)
  )
    throw new Error('核销资料加载失败，请重试')
  const organizations = await fetchOrganizationOptionsTree({}, { showErrorMessage: false })
  if (organizations.error) throw organizations.error
  data.organizations = buildOrganizationSelectTree(
    organizations.data ?? [],
    data.organizations ?? []
  )
  return data
}
export async function fetchPayableWriteoffRecord(id: string): Promise<PayableWriteoffRecord> {
  const assertScope = createTenantScopeReadGuard()
  const { data } = await responseHandle<PayableWriteoffRecord>(
    () => supabase.rpc('fms_get_payable_writeoff_record_secure', { p_id: id }),
    options
  )
  assertScope()
  if (!data || data.id !== id) throw new Error('核销记录暂不可读取，请刷新后核对权限')
  return data
}
export class UnconfirmedPayableWriteoffError extends Error {
  constructor() {
    super('上次核销结果未确认，请先核对记录')
  }
}
export async function executePayableWriteoff(
  items: PayableManualWriteoffItem[],
  schemeId: string,
  date: string,
  remark: string
): Promise<void> {
  const { data } = await responseHandle<unknown>(
    () =>
      supabase.rpc('fms_payable_writeoff_secure', {
        p_items: keysToSnakeDeep(items),
        p_scheme_id: schemeId,
        p_date: date,
        p_remark: remark
      }),
    options
  )
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length !== items.length ||
    data.some((id) => typeof id !== 'string' || !id.trim())
  )
    throw new UnconfirmedPayableWriteoffError()
}
export async function automaticPayableWriteoff(
  request: PayableAutomaticWriteoffRequest,
  planToken?: string
): Promise<PayableAutomaticWriteoffPlan> {
  const { data } = await responseHandle<PayableAutomaticWriteoffPlan>(
    () =>
      supabase.rpc('fms_auto_payable_writeoff_secure', {
        p_scheme_id: request.schemeId,
        p_date: request.date,
        p_query: keysToSnakeDeep(request.query),
        p_execute: planToken !== undefined,
        p_plan_token: planToken ?? null
      }),
    options
  )
  if (!data || !Array.isArray(data.items) || typeof data.planToken !== 'string')
    throw new Error('自动核销预览未加载，请重新预览后再试')
  return data
}
export async function reversePayableWriteoff(id: string, reason: string): Promise<void> {
  await responseHandle(
    () => supabase.rpc('fms_reverse_payable_writeoff_secure', { p_id: id, p_reason: reason }),
    options
  )
}
export async function payableSettlementVoucher(
  id: string,
  kind: 'payment' | 'refund' | 'writeoff',
  preview = false
): Promise<PayableVoucherResult> {
  const { data } = await responseHandle<PayableVoucherResult>(
    () =>
      supabase.rpc('fms_payable_settlement_voucher_secure', {
        p_id: id,
        p_kind: kind,
        p_preview: preview
      }),
    options
  )
  if (!data || (!Array.isArray(data.lines) && !Array.isArray(data.voucherIds)))
    throw new Error('凭证处理未完成，请重试')
  return data
}
