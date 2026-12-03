import dayjs from 'dayjs'
import type { Page } from '@playwright/test'
import type {
  AssetMaintenanceDashboardData,
  EnterpriseDashboardSummary
} from '../../../src/api/enterprise-dashboard'

/** Exercise the real screen loaders with local, synthetic business records. */
export function commandScreenResponses(populated: boolean) {
  const count = (value: number) => (populated ? value : 0)
  const rows = <T>(...items: T[]) => (populated ? items : [])
  const now = dayjs()
  const date = now.format('YYYY-MM-DD')
  const generatedAt = now.toISOString()
  const enterprise: EnterpriseDashboardSummary = {
    generatedAt,
    fleet: {
      total: count(52),
      operating: count(45),
      pendingAudit: count(2),
      dueDocuments: count(3)
    },
    finance: {
      voucherCount: count(8),
      postedAmount: count(120000),
      cashInflow: count(94300),
      cashOutflow: count(61200),
      receivable: count(20000),
      payable: count(8000),
      approvedWaybillCost: count(15000)
    },
    workforce: {
      total: count(75),
      active: count(70),
      probation: count(5),
      expiringContracts: count(2)
    },
    safety: {
      openHazards: count(3),
      overdueHazards: count(1),
      overdueInspections: count(2),
      recentAccidents: 0,
      equipmentTotal: count(30),
      equipmentNormal: count(25),
      criticalEquipment: count(2)
    }
  }
  const assets: AssetMaintenanceDashboardData = {
    generatedAt,
    equipment: {
      total: count(30),
      enabled: count(30),
      normal: count(25),
      maintenance: count(3),
      fault: count(2),
      idle: 0,
      critical: count(4),
      connected: count(28),
      unassigned: 0
    },
    inspection: {
      todayTotal: count(10),
      todayCompleted: count(8),
      pending: count(2),
      overdue: count(1),
      abnormal30d: count(3)
    },
    maintenance: {
      enabledPlans: count(4),
      pending: count(2),
      overdue: 0,
      pendingConfirm: count(1),
      completedMonth: count(12),
      scheduled30Days: count(2)
    },
    repair: {
      open: count(3),
      reported: count(1),
      inProgress: count(1),
      pendingConfirm: count(1),
      overdue: 0,
      emergency: 0,
      completedMonth: count(6)
    },
    departmentLoad: rows(
      { departmentName: '测试装配车间', equipmentTotal: 20, faultCount: 1, openRepairCount: 2 },
      { departmentName: '测试运输组', equipmentTotal: 10, faultCount: 1, openRepairCount: 1 }
    ),
    categoryDistribution: rows(
      { categoryName: '起重设备', value: 18 },
      { categoryName: '搬运设备', value: 12 }
    ),
    activeWorkOrders: rows({
      id: 'repair-1',
      workOrderNo: 'TEST-001',
      equipmentCode: 'A-01',
      equipmentName: '演示起重机',
      departmentName: '测试装配车间',
      urgency: 'urgent',
      status: 'in_progress',
      faultSymptom: '制动复检',
      reportedAt: generatedAt,
      requiredCompleteAt: generatedAt,
      repairerName: '测试维修组',
      priority: 'high'
    }),
    upcomingTasks: rows({
      id: 'plan-1',
      taskNo: 'PLAN-01',
      equipmentCode: 'A-01',
      equipmentName: '演示起重机',
      planKind: 'maintenance',
      planName: '制动系统例行保养',
      departmentName: '测试装配车间',
      plannedDate: date,
      dueDate: now.add(3, 'day').format('YYYY-MM-DD'),
      status: 'pending',
      responsibleName: '测试维修组'
    })
  }
  const transportOrder = {
    id: 'order-1',
    orderNo: 'DEMO-001',
    dispatchStatus: 'dispatched',
    orderStatus: 'transporting',
    originStation: '测试东站',
    destinationStation: '测试西站',
    dispatchDriverName: '测试司机',
    dispatchPlateNo: '测试车辆',
    totalFee: 10800,
    createTime: generatedAt
  }
  return {
    get_dashboard_console: {
      todayOrderCount: count(14),
      todayFreightAmount: count(42150),
      pendingDispatchCount: count(4),
      inTransitCount: count(9),
      vehicleCount: count(52),
      operatingVehicleCount: count(45),
      pendingAuditVehicleCount: count(2),
      completedTodayCount: count(6),
      trend: populated
        ? Array.from({ length: 14 }, (_, i) => ({
            date: now.subtract(13 - i, 'day').format('YYYY-MM-DD'),
            orderCount: 3 + (i % 5),
            freightAmount: (2 + (i % 4)) * 7500
          }))
        : [],
      statusCounts: { transporting: count(9), pending: count(4), completed: count(6) },
      transitOrders: rows(transportOrder),
      recentOrders: rows(transportOrder),
      reminders: rows({ key: 'maintenance', label: '到期保养', count: 2, severity: 'warning' })
    },
    get_enterprise_dashboard: enterprise,
    get_asset_maintenance_dashboard: assets,
    tms_get_mainline_screen_overview_secure: {
      asOf: generatedAt,
      totals: {
        orders: count(1),
        active: count(1),
        pending: 0,
        exception: 0,
        closed: 0,
        vehicles: count(1),
        drivers: count(1),
        linkedVehicles: count(1),
        linkedDrivers: count(1),
        executions: count(1)
      },
      orders: rows({
        id: 'order-1',
        orderNo: 'DEMO-001',
        status: 'transporting',
        origin: '测试东站',
        destination: '测试西站',
        signal: 'active',
        executionCount: 1,
        vehicleCount: 1,
        driverCount: 1,
        vehicles: [{ id: 'vehicle-1', label: '测试车辆' }],
        drivers: [{ id: 'driver-1', label: '测试司机' }],
        updatedAt: generatedAt
      })
    },
    ai_operations_overview: {
      totalRuns: count(24),
      succeededRuns: count(22),
      failedRuns: count(2),
      successRate: count(92),
      topErrors: [],
      dailyTrend: rows({ date, total: 24 }),
      featureBreakdown: rows(
        { feature: 'chat', total: 16, succeeded: 15 },
        { feature: 'ocr', total: 8, succeeded: 7 }
      )
    },
    ai_quality_feedback_overview: null,
    get_workflow_operational_analytics: {
      generatedAt,
      summary: {
        totalCount: count(18),
        runningCount: count(6),
        approvedCount: count(10),
        rejectedCount: count(2),
        interruptedCount: 0,
        overdueCount: count(2),
        averageDurationHours: count(4),
        approvalRate: count(90)
      },
      daily: rows({ date, startedCount: 5, rejectedCount: 1 }),
      businessTypes: rows({ businessType: 'vehicle', totalCount: 8, approvalRate: 90 })
    },
    get_workflow_bottleneck_analytics: {
      generatedAt,
      summary: {
        taskCount: count(25),
        pendingCount: count(8),
        overduePendingCount: count(2),
        slaBreachedCount: count(1),
        slaComplianceRate: count(92),
        transferredCount: count(3),
        p90HandleHours: count(6),
        averageHandleHours: count(2)
      },
      nodes: []
    },
    get_workflow_callback_outbox: {
      summary: { deadLetter: count(1), delivered: count(10), retryWait: 0 },
      items: []
    },
    smis_list_risk_map_points_secure: rows({
      id: 'risk-1',
      pointNo: 'R-01',
      pointName: '测试装卸区',
      riskType: '现场作业',
      siteName: '测试东站',
      riskLevelCode: 'major',
      riskLevelName: '重大风险'
    }),
    vms_get_fleet_health_workspace: {
      records: [],
      total: count(12),
      overview: {
        total: count(12),
        critical: count(1),
        high: count(2),
        medium: count(3),
        low: count(6),
        openWorkOrders: count(2)
      }
    },
    mdm_get_governance_control_overview_secure: {
      generatedAt,
      stewards: count(3),
      activeRules: count(12),
      openIssues: count(4),
      overdueIssues: count(1),
      pendingChanges: count(3),
      pendingMatches: count(1),
      pendingDeliveries: count(5),
      deadLetters: 0
    },
    mdm_quality_issue: rows({
      id: 'issue-1',
      domain_key: 'customer',
      source_name: '测试客户资料',
      source_code: 'M-01',
      state: 'open',
      severity: 'high'
    }),
    hr_get_workforce_risk_secure: { activeEmployeeCount: count(60) },
    hr_people_analytics_overview_secure: {
      generatedAt,
      overview: {
        endingFte: count(60),
        endingHeadcount: count(60),
        netChange: count(4),
        hires: count(6),
        exits: count(2),
        turnoverRate: count(3),
        averageTenureYears: count(4),
        dataCompletenessRate: count(94)
      },
      organizationDistribution: rows(
        { name: '测试运营组', headcount: 36, share: 60 },
        { name: '测试调度组', headcount: 24, share: 40 }
      ),
      flowTrend: rows({ month: date, headcount: 60, exits: 2 })
    },
    fms_get_fund_account_overview_secure: {
      accountCount: count(1),
      baseCurrencyAvailableBalance: count(120000)
    },
    fms_get_receivable_aging_secure: {
      records: rows({
        id: 'demo-aging',
        statementNo: 'DEMO-AR-001',
        customerId: 'demo-customer',
        customerName: '演示客户',
        periodEnd: date,
        agingDays: 20,
        outstandingAmount: 23000
      })
    },
    tms_list_customer_statements_secure: {
      total: count(1),
      records: rows({ status: 'confirmed', outstandingAmount: 23000 })
    },
    tms_list_carrier_statements_secure: {
      total: count(1),
      records: rows({ status: 'confirmed', outstandingAmount: 8400 })
    }
  }
}

export async function mockCommandScreenReads(page: Page, populated = true) {
  const data = new Map(Object.entries(commandScreenResponses(populated)))
  await page.route('**/rest/v1/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    return data.has(name) ? route.fulfill({ json: data.get(name) }) : route.fallback()
  })
}
