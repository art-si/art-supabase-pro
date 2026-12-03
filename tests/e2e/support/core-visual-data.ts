import type { Page } from '@playwright/test'
import type {
  DashboardCertificateRisk,
  DashboardData
} from '../../../src/api/providers/supabase/dashboard'
import type { AiPlannerCapabilities, AiPlannerState } from '../../../src/types/ai-project-planner'

export async function mockCoreVisualDictionaries(page: Page): Promise<void> {
  const dictionaries = {
    aiSuggestionEffort: [
      ['small', '小'],
      ['medium', '中'],
      ['large', '大'],
      ['mixed', '不限']
    ],
    sysWatermarkContentType: [['username', '当前用户名']],
    vehicleCertificateType: [
      ['driving_license', '驾驶证'],
      ['vehicle_license', '行驶证']
    ]
  }
  const rows = Object.entries(dictionaries).flatMap(([type, entries]) =>
    entries.map(([value, label], sort) => ({
      id: `${type}-${value}`,
      code: value,
      value,
      label,
      sort,
      status: '1',
      dict_type_table: { code: type }
    }))
  )
  await page.route('**/rest/v1/sys_dictionary?*', (route) => {
    const dictType = new URL(route.request().url()).searchParams.get('dict_type_table.code')
    return route.fulfill({
      json: dictType ? rows.filter((row) => `eq.${row.dict_type_table.code}` === dictType) : rows
    })
  })
}

export async function mockDashboardVisualData(page: Page): Promise<void> {
  const overview: DashboardData = {
    todayOrderCount: 8,
    todayFreightAmount: 12400,
    pendingDispatchCount: 2,
    inTransitCount: 1,
    vehicleCount: 12,
    operatingVehicleCount: 10,
    pendingAuditVehicleCount: 2,
    completedTodayCount: 5,
    trend: [],
    statusCounts: {},
    transitOrders: [],
    recentOrders: [],
    reminders: []
  }
  const risks: DashboardCertificateRisk[] = [
    {
      id: 'driver-certificate',
      subjectType: 'driver',
      subjectId: 'visual-driver',
      subjectLabel: '示例驾驶员',
      certificateType: 'driving_license',
      expiresOn: '2026-08-07',
      responsibleName: '值班调度员',
      status: 'expired'
    },
    {
      id: 'vehicle-certificate',
      subjectType: 'vehicle',
      subjectId: 'visual-vehicle',
      subjectLabel: '示例车辆 01',
      certificateType: 'vehicle_license',
      expiresOn: '2026-08-20',
      responsibleName: '车队管理员',
      status: 'due_15'
    }
  ]
  await page.route('**/rest/v1/rpc/get_dashboard_console', (route) =>
    route.fulfill({ json: overview })
  )
  await page.route('**/rest/v1/rpc/vms_list_certificates_secure', (route) => {
    const { p_status: status } = route.request().postDataJSON() as { p_status: string }
    const records = risks.filter((record) => record.status === status)
    return route.fulfill({ json: { total: records.length, records } })
  })
}

export async function mockPlannerVisualData(page: Page): Promise<void> {
  const snapshot = {
    schemaVersion: '1',
    generatedAt: '2026-08-10T00:00:00Z',
    sourceHash: 'visual',
    sourceVersion: 'visual'
  }
  const capabilities: AiPlannerCapabilities = {
    version: '1',
    providerConfigured: true,
    provider: 'test',
    model: 'test',
    providers: [],
    protocol: 'openai_compatible',
    structuredOutput: true,
    access: { mode: 'platform_write', canManageWorkflow: true },
    repositorySnapshot: snapshot,
    categories: ['quality'],
    efforts: ['mixed'],
    events: []
  }
  const state: AiPlannerState = {
    latestBatch: null,
    suggestions: [],
    preferenceSummary: {
      totalSignals: 0,
      categoryScores: {
        product: 0,
        business: 0,
        ui_ux: 0,
        security: 0,
        performance: 0,
        quality: 0,
        developer_experience: 0
      },
      preferredCategories: [],
      avoidedCategories: []
    },
    statusCounts: { active: 0, accepted: 0, completed: 0, dismissed: 0, expired: 0 },
    snapshot
  }
  await page.route('**/functions/v1/ai-project-planner', (route) => {
    const { action } = route.request().postDataJSON() as { action: string }
    if (action === 'capabilities') return route.fulfill({ json: capabilities })
    if (action === 'list') return route.fulfill({ json: state })
    return route.abort()
  })
}

export async function mockAssistantVisualData(page: Page): Promise<void> {
  await page.route('**/functions/v1/ai-project-assistant', (route) => {
    const request: unknown = route.request().postDataJSON()
    const payload = request && typeof request === 'object' ? request : {}
    const action = 'action' in payload ? payload.action : ''
    const catalogAction = 'catalogAction' in payload ? payload.catalogAction : ''
    if (action === 'capabilities')
      return route.fulfill({
        json: {
          version: 'test',
          features: {},
          access: {},
          allowedSafetyModes: ['read_only']
        }
      })
    const data: Record<string, unknown> = {
      overview: { projectRef: 'test-project', databaseVersion: 'PostgreSQL 16', tables: 1 },
      schemas: ['public'],
      edge_functions: { projectRef: 'test-project', source: 'management_api', functions: [] },
      list_objects: [
        {
          schemaName: 'public',
          objectName: 'test_orders',
          objectType: 'table',
          description: '测试订单表'
        }
      ],
      object_detail: {
        schemaName: 'public',
        objectName: 'test_orders',
        objectType: 'table',
        description: '测试订单表'
      },
      relationships: []
    }
    return route.fulfill({ json: { data: data[String(catalogAction)] ?? [] } })
  })
}
