export type LoginVision = {
  label: string
  kicker: string
  eyebrow: string
  title?: string
  description?: string
  features: readonly { icon: string; label: string }[]
  workflow: string
  steps: readonly { icon: string; title: string; description: string }[]
  footer: string
}

export const defaultLoginVision: LoginVision = {
  label: '运输运营平台介绍',
  kicker: 'TRANSPORT OPERATIONS CLOUD',
  eyebrow: '智慧运输 · 实时协同',
  features: [
    { icon: 'ri:route-line', label: '全链路追踪' },
    { icon: 'ri:radar-line', label: '风险预警' },
    { icon: 'ri:bar-chart-box-line', label: '经营洞察' }
  ],
  workflow: '运输业务协同链路',
  steps: [
    { icon: 'ri:file-list-3-line', title: '订单协同', description: '统一承接业务需求' },
    { icon: 'ri:route-line', title: '智能调度', description: '连接运力与执行计划' },
    { icon: 'ri:map-pin-time-line', title: '在途可视', description: '持续掌握运输进程' },
    { icon: 'ri:line-chart-line', title: '经营洞察', description: '汇聚运营决策信息' }
  ],
  footer: '可信赖的企业级运输协同平台'
}
