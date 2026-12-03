<template>
  <div
    ref="screenRef"
    class="domain-command-screen command-screen"
    :class="[
      `is-${kind}`,
      `is-layout-${definition.layout}`,
      {
        'has-no-alerts': !showAlertPanel,
        'has-no-trend': !showTrendPanel,
        'has-no-stage': !showStagePanel
      }
    ]"
    :style="{ '--theme-color': definition.accent }"
  >
    <ArtAsyncState
      class="domain-command-screen__state command-screen__state"
      :loading="state.loading"
      :loading-mode="state.loaded ? 'mask' : 'skeleton'"
      :error="state.loaded ? null : state.error"
      :min-height="0"
      full-height
      @retry="loadData"
    >
      <ElScrollbar class="domain-command-screen__scrollbar command-screen__scrollbar">
        <div
          class="domain-command-screen__stage command-screen__stage"
          :class="{ 'has-refresh-error': state.loaded && state.error }"
        >
          <header class="domain-header command-screen__header">
            <div class="domain-header__identity command-screen__identity">
              <button
                type="button"
                class="domain-icon-button command-screen__icon-button"
                aria-label="返回工作台"
                title="返回工作台"
                @click="exitScreen"
              >
                <ArtSvgIcon icon="ri:arrow-left-line" />
              </button>
              <div>
                <h1>{{ definition.title }}</h1>
              </div>
            </div>

            <nav class="domain-nav command-screen__nav" aria-label="专业大屏场景">
              <ElScrollbar class="domain-nav__scrollbar command-screen__nav-scrollbar">
                <div class="domain-nav__items command-screen__nav-items">
                  <RouterLink to="/dashboard/business-cockpit">
                    <ArtSvgIcon icon="ri:dashboard-3-line" />
                    综合总览
                  </RouterLink>
                  <RouterLink
                    v-for="item in navItems"
                    :key="item.path"
                    :to="item.path"
                    :aria-current="item.kind === kind ? 'page' : undefined"
                    :class="{ 'is-active': item.kind === kind }"
                  >
                    <ArtSvgIcon :icon="item.icon" />
                    {{ item.shortTitle }}
                  </RouterLink>
                </div>
              </ElScrollbar>
            </nav>

            <div class="domain-header__status command-screen__status">
              <div>
                <time :datetime="currentTime">{{ timeText }}</time>
                <span>{{ dateText }}</span>
              </div>
              <span
                class="domain-live-status command-screen__live-status"
                :class="{ 'is-warning': state.error }"
              >
                <i /> {{ state.error ? '数据更新失败' : `数据融合 ${refreshText}` }}
              </span>
              <button
                type="button"
                class="domain-icon-button command-screen__icon-button"
                :aria-label="fullscreenButtonLabel"
                :aria-pressed="isFullscreen"
                :title="fullscreenButtonLabel"
                @click="toggleScreenFullscreen"
              >
                <ArtSvgIcon
                  :icon="isFullscreen ? 'ri:fullscreen-exit-line' : 'ri:fullscreen-line'"
                />
              </button>
              <button
                type="button"
                class="domain-icon-button command-screen__icon-button"
                :disabled="state.loading"
                aria-label="刷新大屏数据"
                title="刷新大屏数据"
                @click="loadData()"
              >
                <ArtSvgIcon icon="ri:refresh-line" :class="{ 'is-spinning': state.loading }" />
              </button>
            </div>
          </header>

          <ScreenRefreshNotice
            v-if="state.loaded && state.error"
            :updated-at="refreshText"
            :loading="state.loading"
            @retry="loadData()"
          />

          <main v-if="!data.metrics.length" class="domain-empty-panel command-screen__panel">
            <ArtEmptyState
              class="domain-empty-state screen-empty-state"
              size="large"
              :title="`当前范围暂无${definition.shortTitle}数据`"
              description="请检查当前租户范围，或在业务记录更新后刷新大屏。"
            />
          </main>
          <main v-else class="domain-content command-screen__content">
            <section
              class="domain-metric-rail command-screen__metric-rail"
              :style="{ '--command-screen-metric-count': visibleMetrics.length }"
              :aria-label="`${definition.shortTitle}核心指标`"
            >
              <article
                v-for="metric in visibleMetrics"
                :key="metric.label"
                class="domain-metric command-screen__metric"
              >
                <div
                  class="domain-metric__icon command-screen__metric-icon"
                  :class="`is-${metric.tone}`"
                >
                  <ArtSvgIcon :icon="metric.icon" />
                </div>
                <div class="domain-metric__content command-screen__metric-content">
                  <span>{{ metric.label }}</span>
                  <strong
                    >{{ metric.value }}<em v-if="metric.unit">{{ metric.unit }}</em></strong
                  >
                  <small>{{ metric.hint }}</small>
                </div>
                <i
                  class="domain-metric__signal command-screen__metric-signal"
                  :class="`is-${metric.tone}`"
                />
              </article>
            </section>

            <section class="domain-layout">
              <div class="domain-column domain-column--left">
                <article
                  v-if="showScorePanel && data.score !== null"
                  class="domain-panel domain-score-panel command-screen__panel"
                >
                  <ScreenPanelHeading title="态势研判" :icon="definition.icon">
                    <template #aside>
                      <span class="domain-status-pill" :class="`is-${scoreTone}`">
                        <i /> {{ scoreStatus }}
                      </span>
                    </template>
                  </ScreenPanelHeading>
                  <div class="domain-score command-screen__score">
                    <ScreenGaugeChart
                      class="domain-score__gauge command-screen__score-gauge"
                      :value="data.score"
                      :label="definition.scoreLabel"
                    />
                    <div class="domain-score__copy command-screen__score-copy">
                      <strong>{{ data.headline }}</strong>
                      <p>{{ data.description }}</p>
                    </div>
                  </div>
                  <div class="domain-score__signals command-screen__score-signals">
                    <div>
                      <span>{{ definition.activeLabel }}</span>
                      <strong
                        >{{ data.activeCount }}<em>{{ definition.activeUnit }}</em></strong
                      >
                    </div>
                    <div v-if="showRiskSignal">
                      <span>风险事项</span>
                      <strong class="is-risk">{{ data.riskCount }}<em>项</em></strong>
                    </div>
                  </div>
                </article>

                <article class="domain-panel domain-distribution-panel command-screen__panel">
                  <ScreenPanelHeading
                    :title="definition.distributionTitle"
                    icon="ri:bar-chart-horizontal-line"
                  />
                  <ArtEmptyState
                    v-if="!distributionItems.length"
                    class="screen-empty-state"
                    title="暂无分类统计"
                    description="当前范围还没有可用于分组的业务记录。"
                    size="compact"
                    :visual-size="64"
                  />
                  <div v-else-if="isTreasury && !hasDistributionData" class="domain-zero-state">
                    <ArtSvgIcon icon="ri:check-double-line" />
                    <strong>暂无应收账龄压力</strong>
                    <span>当前各账龄区间均为 0 {{ data.distributionUnit }}</span>
                  </div>
                  <DomainInsightChart
                    v-else
                    class="domain-distribution-chart"
                    :items="distributionItems"
                    :variant="definition.distributionChart"
                    :title="definition.distributionTitle"
                    :unit="isTreasury ? data.distributionUnit : ''"
                  />
                </article>
              </div>

              <div class="domain-column domain-column--center">
                <article class="domain-panel domain-core-panel command-screen__panel">
                  <ScreenPanelHeading
                    :title="`${definition.shortTitle}数字孪生`"
                    :icon="definition.icon"
                  >
                    <template #aside>
                      <span class="domain-status-pill is-live"><i /> 实时联动</span>
                    </template>
                  </ScreenPanelHeading>
                  <EnterpriseCommandCore
                    class="domain-command-core"
                    :style="{ '--domain-telemetry-count': coreTelemetry.length }"
                    mode="business"
                    :title="data.headline"
                    :score="data.score"
                    :active-count="data.activeCount"
                    :risk-count="data.riskCount"
                    :nodes="data.nodes"
                    :telemetry="coreTelemetry"
                    :score-label="definition.scoreLabel"
                    :active-label="definition.activeLabel"
                    :active-unit="definition.activeUnit"
                    :scene-variant="definition.sceneVariant"
                    core-eyebrow="领域运行指数"
                    online-label="多域数据联动"
                  />
                </article>

                <article
                  v-if="showTrendPanel"
                  class="domain-panel domain-trend-panel command-screen__panel"
                >
                  <ScreenPanelHeading :title="definition.trendTitle" icon="ri:pulse-line" />
                  <ArtEmptyState
                    v-if="!data.trend.length"
                    class="screen-empty-state"
                    :title="`${definition.trendTitle}暂无统计数据`"
                    description="可在业务记录更新后刷新大屏。"
                    size="compact"
                    :visual-size="64"
                  />
                  <ScreenTrendChart
                    v-else
                    class="domain-trend-chart"
                    :points="data.trend"
                    :variant="definition.trendChart"
                    :primary-label="definition.trendPrimaryLabel"
                    :secondary-label="definition.trendSecondaryLabel"
                    :unit="isTreasury ? '元' : ''"
                  />
                </article>
              </div>

              <div class="domain-column domain-column--right">
                <article
                  v-if="showAlertPanel"
                  class="domain-panel domain-alert-panel command-screen__panel"
                  :class="{ 'is-sparse': data.alerts.length <= 2 }"
                >
                  <ScreenPanelHeading :title="definition.alertTitle" icon="ri:alarm-warning-line">
                    <template #aside>
                      <span class="domain-alert-count">{{ data.riskCount }}</span>
                    </template>
                  </ScreenPanelHeading>
                  <ElScrollbar v-if="data.alerts.length" class="domain-alert-scrollbar">
                    <div class="domain-alert-list">
                      <div
                        v-for="alert in data.alerts"
                        :key="alert.id"
                        class="domain-alert command-screen__alert"
                      >
                        <i :class="`is-${alert.tone}`" />
                        <div>
                          <strong>{{ alert.title }}</strong>
                          <span>{{ alert.detail }}</span>
                        </div>
                        <b>{{ alert.value }}</b>
                      </div>
                    </div>
                  </ElScrollbar>
                  <ArtEmptyState
                    v-else
                    class="screen-empty-state"
                    title="风险明细暂未同步"
                    description="请稍后刷新查看处置明细。"
                    size="compact"
                    :visual-size="72"
                  />
                </article>

                <article
                  v-if="showStagePanel"
                  class="domain-panel domain-stage-panel command-screen__panel"
                >
                  <ScreenPanelHeading :title="definition.stageTitle" icon="ri:node-tree" />
                  <ArtEmptyState
                    v-if="!data.stages.length"
                    class="screen-empty-state"
                    :title="
                      isTreasury ? '暂无可用的资金预测' : `${definition.stageTitle}暂无统计数据`
                    "
                    :description="
                      isTreasury
                        ? '预测需要可读取的账户余额、应收和应付金额。'
                        : '可在业务记录更新后刷新大屏。'
                    "
                    size="compact"
                    :visual-size="64"
                  />
                  <div v-else-if="isTreasury && !hasStageData" class="domain-zero-state">
                    <ArtSvgIcon icon="ri:funds-line" />
                    <strong>未来 30 天暂无资金缺口</strong>
                    <span>7 / 15 / 30 天预测余额均为 0 元</span>
                  </div>
                  <DomainInsightChart
                    v-else
                    class="domain-stage-chart"
                    :items="data.stages"
                    :variant="definition.stageChart"
                    :title="definition.stageTitle"
                    :unit="isTreasury ? '元' : ''"
                  />
                </article>
              </div>
            </section>
          </main>
        </div>
      </ElScrollbar>
    </ArtAsyncState>
  </div>
</template>

<script setup lang="ts">
  import './command-screen-shell.scss'
  import dayjs from 'dayjs'
  import ArtEmptyState from '@/components/core/feedback/art-empty-state/index.vue'
  import {
    createEmptyDomainCommandData,
    domainCommandDefinitions,
    fetchDomainCommandData,
    type DomainCommandDefinition,
    type DomainCommandChartItem,
    type DomainCommandData,
    type DomainCommandKind,
    type DomainCommandTone
  } from '@/api/domain-command'
  import DomainInsightChart from './domain-insight-chart.vue'
  import EnterpriseCommandCore from './enterprise-command-core.vue'
  import ScreenGaugeChart from './screen-gauge-chart.vue'
  import ScreenPanelHeading from './screen-panel-heading.vue'
  import ScreenRefreshNotice from './screen-refresh-notice.vue'
  import { formatScreenDate } from './screen-format'
  import ScreenTrendChart from './screen-trend-chart.vue'

  interface Props {
    kind: DomainCommandKind
  }

  interface ScreenState {
    loading: boolean
    loaded: boolean
    error: Error | null
    requestId: number
  }

  const props = defineProps<Props>()
  const router = useRouter()
  const screenRef = ref<HTMLElement | null>(null)
  const currentTime = ref(new Date().toISOString())
  const state = reactive<ScreenState>({ loading: false, loaded: false, error: null, requestId: 0 })
  const data = reactive<DomainCommandData>(createEmptyDomainCommandData())
  const definition = computed(() => domainCommandDefinitions[props.kind])
  const navItems = Object.values(domainCommandDefinitions)
  const {
    isFullscreen,
    isSupported: isFullscreenSupported,
    toggle: toggleFullscreen
  } = useFullscreen(screenRef, { autoExit: true })

  const timeText = computed(() => dayjs(currentTime.value).format('HH:mm:ss'))
  const dateText = computed(() => formatScreenDate(currentTime.value))
  const refreshText = computed(() => dayjs(data.generatedAt).format('HH:mm:ss'))
  const fullscreenButtonLabel = computed(() => {
    if (!isFullscreenSupported.value) return '当前浏览器不支持全屏'
    return isFullscreen.value ? '退出全屏' : '进入全屏'
  })
  const scoreTone = computed<DomainCommandTone>(() => {
    if (data.score === null) return 'info'
    if (data.score >= 90) return 'success'
    if (data.score >= 75) return 'primary'
    if (data.score >= 60) return 'warning'
    return 'danger'
  })
  const scoreStatus = computed(() => {
    if (data.score === null) return '暂无评分'
    if (data.score >= 90) return '运行稳健'
    if (data.score >= 75) return '总体可控'
    if (data.score >= 60) return '需要关注'
    return '优先处置'
  })
  const visibleMetrics = computed(() => {
    const limitByLayout: Record<DomainCommandDefinition['layout'], number> = {
      sentinel: 4,
      field: 5,
      treasury: 5,
      flow: 4,
      fleet: 4,
      topology: 5,
      people: 4
    }
    return data.metrics.slice(0, limitByLayout[definition.value.layout])
  })
  const showScorePanel = computed(
    () =>
      !['field', 'flow', 'fleet', 'people'].includes(definition.value.layout) &&
      (definition.value.layout !== 'treasury' || showTrendPanel.value)
  )
  const showAlertPanel = computed(() => data.riskCount > 0 || data.alerts.length > 0)
  const isTreasury = computed(() => definition.value.layout === 'treasury')
  const hasDistributionData = computed(() =>
    distributionItems.value.some((item) => Math.abs(item.value) > 0)
  )
  const hasStageData = computed(() => data.stages.some((item) => Math.abs(item.value) > 0))
  const showTrendPanel = computed(
    () => !isTreasury.value || data.trend.some((point) => point.primary || point.secondary)
  )
  const showStagePanel = computed(() => {
    if (definition.value.layout !== 'fleet') return true
    return (
      data.distribution.length !== data.stages.length ||
      data.distribution.some((item, index) => item.value !== data.stages[index]?.value)
    )
  })
  const showRiskSignal = computed(
    () => definition.value.activeLabel !== '风险事项' || data.activeCount !== data.riskCount
  )
  const distributionItems = computed(() => {
    if (definition.value.layout === 'field') {
      const sourceByLabel = new Map(data.distribution.map((item) => [item.label, item]))
      const baseline: DomainCommandChartItem[] = [
        { label: '重大风险', value: 0, tone: 'danger' },
        { label: '较大风险', value: 0, tone: 'warning' },
        { label: '一般风险', value: 0, tone: 'info' },
        { label: '低风险', value: 0, tone: 'success' }
      ]
      const knownLabels = new Set(baseline.map((item) => item.label))

      return [
        ...baseline.map((item) => ({ ...item, ...sourceByLabel.get(item.label) })),
        ...data.distribution.filter((item) => !knownLabels.has(item.label))
      ]
    }

    return data.distribution
  })
  const coreTelemetry = computed(() => [
    ...data.metrics.slice(visibleMetrics.value.length),
    ...(!showScorePanel.value && showRiskSignal.value
      ? [
          {
            label: '风险事项',
            value: data.riskCount,
            unit: '项',
            tone: data.riskCount ? ('danger' as const) : ('success' as const)
          }
        ]
      : [])
  ])
  const clockInterval = useIntervalFn(() => {
    currentTime.value = new Date().toISOString()
  }, 1000)
  const dataRefreshInterval = useIntervalFn(() => {
    void loadData(false)
  }, 60000)
  let wasDeactivated = false

  onActivated(() => {
    clockInterval.resume()
    dataRefreshInterval.resume()
    if (wasDeactivated) void loadData(false)
    wasDeactivated = false
  })

  onDeactivated(() => {
    wasDeactivated = true
    clockInterval.pause()
    dataRefreshInterval.pause()
    state.requestId += 1
    state.loading = false
  })

  watch(
    () => props.kind,
    () => void loadData(),
    { immediate: true }
  )

  async function loadData(showLoading = true): Promise<void> {
    const requestId = ++state.requestId
    if (showLoading) state.loading = true
    state.error = null
    try {
      const result = await fetchDomainCommandData(props.kind)
      if (requestId !== state.requestId) return
      Object.assign(data, result)
      state.loaded = true
    } catch (error) {
      if (requestId !== state.requestId) return
      state.error = error instanceof Error ? error : new Error(`${definition.value.title}加载失败`)
    } finally {
      if (requestId === state.requestId) state.loading = false
    }
  }

  async function toggleScreenFullscreen(): Promise<void> {
    if (!isFullscreenSupported.value) {
      ElMessage.warning('当前浏览器不支持全屏显示')
      return
    }
    try {
      await toggleFullscreen()
    } catch {
      ElMessage.error('全屏切换失败，请检查浏览器权限后重试')
    }
  }

  function exitScreen(): void {
    void router.push('/dashboard/console')
  }
</script>

<style scoped lang="scss" src="./domain-command-screen.scss"></style>
