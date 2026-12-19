<template>
  <div class="art-address-picker">
    <ElRow :gutter="gutter">
      <ElCol v-if="!hideRegionSelector" :xs="24" :sm="24" :md="regionSpan">
        <ElFormItem
          ref="regionFormItemRef"
          :label="regionLabel"
          :label-width="labelWidth"
          :prop="regionPathProp"
        >
          <ArtCascader
            v-model="pickerRegionPath"
            class="art-address-picker__control"
            :options="resolvedRegionOptions"
            :props="mergedCascaderProps"
            :placeholder="regionPlaceholder"
            :clearable="clearable"
            :filterable="filterable"
            :disabled="disabled || regionLoading || regionError"
            :loading="regionLoading"
            @change="handleRegionChange"
          >
            <template #empty>
              <ArtPickerEmpty :loading="regionLoading" title="暂无可选地区" />
            </template>
          </ArtCascader>
          <ArtOverlayLoading
            v-if="regionLoading"
            loading
            size="compact"
            :min-height="112"
            text="正在加载地区…"
          />
          <div v-else-if="regionError" class="art-address-picker__region-status" role="alert">
            地区选项加载失败。<ElButton link type="primary" @click="loadRegionOptions"
              >重新加载</ElButton
            >
          </div>
        </ElFormItem>
      </ElCol>

      <ElCol :xs="24" :sm="24" :md="resolvedDetailSpan">
        <ElFormItem
          ref="detailFormItemRef"
          :label="detailLabel"
          :label-width="labelWidth"
          :prop="addressDetailProp"
        >
          <div class="art-address-picker__detail">
            <ElInput
              v-model.trim="addressDetail"
              class="art-address-picker__control art-address-picker__address-input"
              :maxlength="detailMaxlength"
              :placeholder="detailPlaceholder"
              :disabled="disabled"
              :readonly="!!mapSource"
              :clearable="clearable && !mapSource"
              :show-word-limit="!mapSource"
              @click="mapSource && handleOpenPicker()"
              @keydown="handleDetailKeydown"
              @focus="!mapSource && openPickerOnFocus && handleOpenPicker()"
              @input="handleDetailChange"
              @clear="handleDetailClear"
            >
              <template #prefix>
                <ElIcon><Location /></ElIcon>
              </template>
              <template #append>
                <div class="art-address-picker__actions">
                  <ElButton
                    v-if="showLocateButton && !mapSource"
                    class="art-address-picker__action"
                    text
                    :disabled="disabled || locating"
                    aria-label="定位当前位置"
                    title="定位当前位置"
                    @click="() => void locateCurrent()"
                  >
                    <span class="art-address-picker__action-content">
                      <ElIcon v-if="locating" class="is-loading"><Loading /></ElIcon>
                      <ElIcon v-else><Aim /></ElIcon>
                      <span>当前位置</span>
                    </span>
                  </ElButton>
                  <ElButton
                    class="art-address-picker__action"
                    text
                    :disabled="disabled"
                    :aria-label="mapSource?.labels?.open || '打开地图选择地址'"
                    :title="mapSource?.labels?.open || '打开地图选择地址'"
                    @click="handleOpenPicker"
                  >
                    <span class="art-address-picker__action-content">
                      <ElIcon><MapLocation /></ElIcon>
                      <span>{{ mapSource?.labels?.open || '地图选择' }}</span>
                    </span>
                  </ElButton>
                </div>
              </template>
            </ElInput>

            <div class="art-address-picker__mobile-actions">
              <ElButton
                v-if="showLocateButton && !mapSource"
                :disabled="disabled || locating"
                aria-label="定位当前位置"
                @click="() => void locateCurrent()"
              >
                <span class="art-address-picker__action-content">
                  <ElIcon v-if="locating" class="is-loading"><Loading /></ElIcon>
                  <ElIcon v-else><Aim /></ElIcon>
                  <span>当前位置</span>
                </span>
              </ElButton>
              <ElButton
                :disabled="disabled"
                :aria-label="mapSource?.labels?.open || '打开地图选择地址'"
                @click="handleOpenPicker"
              >
                <span class="art-address-picker__action-content">
                  <ElIcon><MapLocation /></ElIcon>
                  <span>{{ mapSource?.labels?.open || '地图选择' }}</span>
                </span>
              </ElButton>
            </div>

            <div v-if="showCoordinateHint" class="art-address-picker__hint">
              <ElTag :type="statusMeta.type" effect="light" round>{{ statusMeta.label }}</ElTag>
              <span v-if="hasCoordinate">经度 {{ longitude }} · 纬度 {{ latitude }}</span>
              <span v-else>地图选择后自动回填地址和坐标</span>
            </div>
          </div>
        </ElFormItem>
      </ElCol>
    </ElRow>

    <Teleport to="body">
      <ArtDialog
        ref="dialogRef"
        width="1080px"
        :show-footer="true"
        :use-scrollbar="false"
        append-to-body
        :close-on-click-modal="false"
        show-fullscreen-button
        @opened="handleDialogOpened"
        @close="handleDialogClose"
        @fullscreen-change="handleMapFullscreenChange"
      >
        <div class="art-address-picker-map" :class="{ 'is-source': !!mapSource }">
          <ArtAddressMap
            ref="mapRef"
            class="art-address-picker-map__canvas"
            v-model:search-keyword="searchKeyword"
            :map-source="mapSource"
            :amap-key="amapKey"
            :amap-security-js-code="amapSecurityJsCode"
            :show-poi-search="true"
            enable-map-pick
            :search-scope="searchScope"
            :city-limit="limitSearchCity"
            :region-path="regionPath"
            :region-adcode="regionAdcode"
            :region-search-text="regionSearchText"
            :district-level="districtLevel"
            :fallback-address="fullAddress || addressDetail"
            :message="mapMessage"
            @draft-reset="resetSourceDraft"
            @location-pick="setDraftLocation"
            @view-interaction="initialView.cancel"
            @error="mapMessage = $event"
          />
          <slot v-if="mapSource && sourceDraft" name="mapAttribution" />
        </div>

        <template #footer="{ api }">
          <div class="art-address-picker-map__footer" :class="{ 'is-source': !!mapSource }">
            <div class="art-address-picker-map__selected" role="status">
              <span class="art-address-picker-map__selected-label">{{
                mapSource?.labels?.selected || '已选地址'
              }}</span>
              <strong>{{
                draftAddress ||
                sourceMessage ||
                mapSource?.labels?.prompt ||
                '请搜索或点击地图选择地址'
              }}</strong>
            </div>
            <div class="art-address-picker-map__coordinate">
              <span>{{ mapSource?.labels?.coordinate || '地址坐标' }}</span>
              <strong>{{ draftCoordinateText || '-' }}</strong>
            </div>
            <div>
              <ElButton @click="api.handleClose()">取消</ElButton>
              <ElButton
                type="primary"
                :disabled="!canConfirmPick"
                @click="() => void api.handleConfirm()"
              >
                {{ mapSource?.labels?.confirm || '保存地址' }}
              </ElButton>
            </div>
          </div>
        </template>
      </ArtDialog>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
  import { useEventListener } from '@vueuse/core'
  import { normalizeCoordinatePair } from '@/utils/geo'
  import { formatCoordinateValue } from '@/utils/ui/coordinates'
  import { getFriendlySupabaseErrorMessage } from '@/utils/supabase'
  import { Aim, Loading, Location, MapLocation } from '@element-plus/icons-vue'
  import { ElMessage } from 'element-plus'
  import { trim } from 'lodash-es'
  import ArtCascader from '@/components/core/forms/art-cascader/index.vue'
  import ArtDialog from '@/components/core/dialogs/art-dialog/index.vue'
  import ArtPickerEmpty from '@/components/core/feedback/art-picker-empty/index.vue'
  import ArtOverlayLoading from '@/components/core/feedback/art-overlay-loading/index.vue'
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import {
    useAmapGeolocation,
    type AmapLocationAddressComponent
  } from '@/hooks/core/useAmapGeolocation'
  import { artOverlayRequestScopeKey } from '@/hooks/core/useArtOverlay'
  import { useAmapInitialView } from '@/hooks/core/useAmapInitialView'
  import { resolveAddressPickerRegionPath, stripRegionPrefix } from './address'
  import ArtAddressMap from './modules/map.vue'
  import type {
    AddressCoordinateSource,
    AddressCoordinateStatus,
    AddressCoordinateSystem,
    AddressLocateOptions,
    AddressLocationPayload,
    AddressMapPickResult,
    AddressMapSource,
    AddressRegionOption
  } from './types'

  defineOptions({ name: 'ArtAddressPicker' })

  type DistrictLevel = 'province' | 'city' | 'district'

  interface Props {
    mapSource?: AddressMapSource
    regionOptions?: AddressRegionOption[]
    regionApi?: () => Promise<AddressRegionOption[]>
    amapKey?: string
    amapSecurityJsCode?: string
    disabled?: boolean
    clearable?: boolean
    filterable?: boolean
    gutter?: number
    regionSpan?: number
    detailSpan?: number
    regionLabel?: string
    detailLabel?: string
    regionPlaceholder?: string
    detailPlaceholder?: string
    detailMaxlength?: number
    labelWidth?: string | number
    regionPathProp?: string
    addressDetailProp?: string
    cascaderProps?: Record<string, unknown>
    openPickerOnFocus?: boolean
    showCoordinateHint?: boolean
    showLocateButton?: boolean
    hideRegionSelector?: boolean
  }

  interface MapExpose {
    initialize: (options: { center?: [number, number]; zoom?: number }) => Promise<unknown>
    setMarker: (longitude: number | string, latitude: number | string) => void
    setZoomAndCenter: (zoom: number, center: [number, number]) => void
    centerByRegion: () => void
    resize: () => void
    searchPoi: (options?: { silent?: boolean; fallbackKeyword?: string }) => void
    setSearchKeyword: (value: string) => void
    setPickedLocation: (payload: AddressMapPickResult) => void
    clearPoi: () => void
    destroy: () => void
  }

  interface FormItemExpose {
    clearValidate: () => void
  }

  const props = withDefaults(defineProps<Props>(), {
    regionOptions: () => [],
    regionApi: undefined,
    amapKey: '',
    amapSecurityJsCode: '',
    disabled: false,
    clearable: true,
    filterable: true,
    gutter: 20,
    regionSpan: 8,
    detailSpan: 16,
    regionLabel: '区域',
    detailLabel: '详细地址',
    regionPlaceholder: '请选择省 / 市 / 区',
    detailPlaceholder: '请输入道路、门牌号、小区、楼栋等，或点击地图选择',
    detailMaxlength: 200,
    labelWidth: '100px',
    regionPathProp: 'regionPath',
    addressDetailProp: 'addressDetail',
    cascaderProps: () => ({}),
    openPickerOnFocus: false,
    showCoordinateHint: true,
    showLocateButton: false,
    hideRegionSelector: false
  })

  const emit = defineEmits<{
    (event: 'picker-open'): void
    (event: 'address-change', payload: AddressLocationPayload): void
    (event: 'locate-error', message: string): void
    (event: 'locate-success', payload: AddressLocationPayload): void
    (event: 'pick-confirm', payload: AddressLocationPayload): void
  }>()

  const regionPath = defineModel<string[]>('regionPath', { default: () => [] })
  const addressDetail = defineModel<string>('addressDetail', { default: '' })
  const regionAdcode = defineModel<string | null | undefined>('regionAdcode', {
    default: undefined
  })
  const longitude = defineModel<number | string | null | undefined>('longitude', { default: null })
  const latitude = defineModel<number | string | null | undefined>('latitude', { default: null })
  const coordinateSystem = defineModel<AddressCoordinateSystem | null | undefined>(
    'coordinateSystem',
    {
      default: 'gcj02'
    }
  )
  const coordinateSource = defineModel<AddressCoordinateSource | '' | null | undefined>(
    'coordinateSource',
    {
      default: ''
    }
  )
  const coordinateStatus = defineModel<AddressCoordinateStatus | null | undefined>(
    'coordinateStatus',
    {
      default: 'pending'
    }
  )
  const geocodeProvider = defineModel<string | null | undefined>('geocodeProvider', {
    default: undefined
  })
  const geocodedAt = defineModel<string | null | undefined>('geocodedAt', { default: undefined })

  const dialogRef = ref<ArtDialogExpose>()
  const mapRef = ref<MapExpose>()
  const regionFormItemRef = ref<FormItemExpose>()
  const detailFormItemRef = ref<FormItemExpose>()
  const regionLoading = ref(false)
  const regionError = ref(false)
  const loadedRegionOptions = ref<AddressRegionOption[]>([])
  const searchKeyword = ref('')
  const sourceDraft = shallowRef<AddressMapPickResult>()
  const sourceMessage = ref('')
  const draftAddress = ref('')
  const draftLongitude = ref<number | string | null>(null)
  const draftLatitude = ref<number | string | null>(null)
  const draftRegionPath = ref<string[]>([])
  const draftRegionAdcode = ref<string>()
  const mapMessage = ref('')
  const locating = ref(false)
  const overlayScope = inject(artOverlayRequestScopeKey, undefined)
  let locationRequest: AbortController | undefined
  let locationPending: Promise<AddressLocationPayload | undefined> | undefined
  let applyingLocation = false
  let pickerSession = 0
  const { getCurrentLocation } = useAmapGeolocation({
    key: () => props.amapKey || import.meta.env.VITE_AMAP_KEY,
    securityJsCode: () => props.amapSecurityJsCode || import.meta.env.VITE_AMAP_SECURITY_JS_CODE
  })
  const initialView = useAmapInitialView(getCurrentLocation)

  const cancelLocate = (): void => {
    const request = locationRequest
    if (!request) return
    locationRequest = undefined
    locationPending = undefined
    locating.value = false
    request.abort()
  }
  watch(
    [addressDetail, regionPath, regionAdcode, longitude, latitude, coordinateSystem],
    () => {
      if (!applyingLocation) cancelLocate()
      initialView.cancel()
    },
    { deep: true, flush: 'sync' }
  )
  watch(
    [() => props.disabled, () => overlayScope?.visible.value, () => overlayScope?.version.value],
    () => {
      cancelLocate()
      initialView.cancel()
      if (props.mapSource) mapRef.value?.clearPoi()
    },
    { flush: 'sync' }
  )
  onBeforeUnmount(cancelLocate)
  onDeactivated(cancelLocate)

  const resolvedRegionOptions = computed(() =>
    props.regionOptions.length ? props.regionOptions : loadedRegionOptions.value
  )

  const resolvedDetailSpan = computed(() => (props.hideRegionSelector ? 24 : props.detailSpan))

  const mergedCascaderProps = computed<Record<string, unknown>>(() => ({
    label: 'name',
    value: 'name',
    children: 'children',
    emitPath: true,
    checkStrictly: true,
    ...props.cascaderProps
  }))

  const hasCoordinate = computed(
    () => normalizeCoordinatePair(longitude.value, latitude.value) !== null
  )

  const canConfirmPick = computed(
    () =>
      (!props.mapSource || (!!sourceDraft.value && !props.disabled)) &&
      Boolean(draftAddress.value) &&
      normalizeCoordinatePair(draftLongitude.value, draftLatitude.value) !== null
  )

  const draftCoordinateText = computed(() =>
    formatCoordinateValue(draftLongitude.value, draftLatitude.value, {
      emptyText: '',
      fractionDigits: props.mapSource ? 6 : undefined
    })
  )

  const effectiveCoordinateStatus = computed<AddressCoordinateStatus>(() => {
    if (!hasCoordinate.value && coordinateStatus.value === 'located') return 'unconfirmed'
    if (hasCoordinate.value && (!coordinateStatus.value || coordinateStatus.value === 'pending')) {
      return 'located'
    }
    return coordinateStatus.value || 'pending'
  })

  const currentRegionPath = computed(() =>
    Array.isArray(regionPath.value) ? regionPath.value : []
  )

  const pickerRegionPath = computed({
    get: () =>
      mergedCascaderProps.value.value === 'name' &&
      mergedCascaderProps.value.children === 'children' &&
      mergedCascaderProps.value.emitPath === true &&
      mergedCascaderProps.value.multiple !== true
        ? resolveAddressPickerRegionPath(currentRegionPath.value, resolvedRegionOptions.value)
        : currentRegionPath.value,
    set: (path: string[]) => {
      regionPath.value = path
    }
  })

  const regionText = computed(() => currentRegionPath.value.filter(Boolean).join('/'))

  const fullAddress = computed(() => {
    if (props.hideRegionSelector) return trim(addressDetail.value)
    const region = currentRegionPath.value.filter(Boolean).join('')
    return trim([region, addressDetail.value].filter(Boolean).join(' '))
  })

  const searchScope = computed(
    () =>
      findRegionAdcode(resolvedRegionOptions.value, currentRegionPath.value) ||
      currentRegionPath.value.at(-1) ||
      currentRegionPath.value[1] ||
      currentRegionPath.value[0] ||
      '全国'
  )

  const limitSearchCity = computed(() => searchScope.value !== '全国')

  const regionSearchText = computed(() => currentRegionPath.value.filter(Boolean).join(''))

  const districtLevel = computed<DistrictLevel>(() => {
    if (currentRegionPath.value.length >= 3) return 'district'
    if (currentRegionPath.value.length === 2) return 'city'
    return 'province'
  })

  const statusMeta = computed(() => {
    if (locating.value) return { label: '定位中…', type: 'info' as const }
    const statusMap: Record<
      string,
      { label: string; type: 'success' | 'warning' | 'info' | 'danger' }
    > = {
      located: { label: '已选点', type: 'success' },
      unconfirmed: { label: '待确认', type: 'warning' },
      failed: { label: '选点失败', type: 'danger' },
      pending: { label: '未选点', type: 'info' }
    }
    return statusMap[effectiveCoordinateStatus.value] ?? statusMap.pending
  })

  const createPayload = (): AddressLocationPayload => ({
    regionPath: [...currentRegionPath.value],
    region: regionText.value,
    regionAdcode: regionAdcode.value ?? undefined,
    addressDetail: addressDetail.value,
    fullAddress: fullAddress.value,
    longitude: longitude.value,
    latitude: latitude.value,
    coordinateSystem: coordinateSystem.value ?? 'gcj02',
    coordinateSource: coordinateSource.value ?? '',
    coordinateStatus: effectiveCoordinateStatus.value,
    geocodeProvider: geocodeProvider.value ?? undefined,
    geocodedAt: geocodedAt.value ?? undefined
  })

  const findRegionAdcode = (options: AddressRegionOption[], path: string[]): string | undefined => {
    let currentOptions = options
    let matchedCode: string | undefined
    for (const name of path) {
      const matched = currentOptions.find((item) => item.name === name)
      if (!matched) return matchedCode
      matchedCode = matched.code
      currentOptions = matched.children ?? []
    }
    return matchedCode
  }

  const findRegionPathByCode = (
    options: AddressRegionOption[],
    code: string,
    ancestors: string[] = []
  ): string[] | undefined => {
    for (const option of options) {
      const currentPath = [...ancestors, option.name]
      if (option.code === code) return currentPath
      const childPath = findRegionPathByCode(option.children ?? [], code, currentPath)
      if (childPath) return childPath
    }
    return undefined
  }

  const isSameRegionName = (first?: string, second?: string): boolean => {
    if (!first || !second) return false
    const normalize = (value: string) => value.replace(/[省市区县]/g, '')
    return first === second || normalize(first) === normalize(second)
  }

  const containsNamesInOrder = (path: string[], names: string[]): boolean => {
    if (!names.length) return false
    let nameIndex = 0
    for (const pathName of path) {
      if (isSameRegionName(pathName, names[nameIndex])) nameIndex += 1
      if (nameIndex >= names.length) return true
    }
    return false
  }

  const findRegionPathByNames = (
    options: AddressRegionOption[],
    names: string[],
    ancestors: string[] = []
  ): string[] | undefined => {
    for (const option of options) {
      const currentPath = [...ancestors, option.name]
      if (containsNamesInOrder(currentPath, names)) return currentPath
      const childPath = findRegionPathByNames(option.children ?? [], names, currentPath)
      if (childPath) return childPath
    }
    return undefined
  }

  const resolveRegionPath = (payload: AddressMapPickResult): string[] => {
    const options = resolvedRegionOptions.value
    const matchedByCode = payload.regionAdcode
      ? findRegionPathByCode(options, payload.regionAdcode)
      : undefined
    if (matchedByCode?.length) return matchedByCode
    const names = payload.regionPath.filter(Boolean)
    return findRegionPathByNames(options, names) ?? names
  }

  const normalizeLocatedRegionPath = (component?: AmapLocationAddressComponent): string[] => {
    const city = Array.isArray(component?.city) ? component?.city[0] : component?.city
    return [component?.province, city, component?.district]
      .map((value) => trim(String(value ?? '')))
      .filter(Boolean)
  }

  const applyLocatedAddress = (payload: AddressMapPickResult): AddressLocationPayload => {
    const nextRegionPath = resolveRegionPath(payload)
    addressDetail.value = props.hideRegionSelector
      ? trim(payload.address)
      : stripRegionPrefix(payload.address, nextRegionPath)
    regionPath.value = nextRegionPath
    regionAdcode.value =
      payload.regionAdcode ?? findRegionAdcode(resolvedRegionOptions.value, nextRegionPath)
    longitude.value = payload.longitude
    latitude.value = payload.latitude
    coordinateSystem.value = 'gcj02'
    coordinateSource.value = 'device_geolocation'
    coordinateStatus.value = 'located'
    geocodeProvider.value = 'amap'
    geocodedAt.value = new Date().toISOString()
    setDraftLocation(payload)
    mapRef.value?.setPickedLocation(payload)
    mapRef.value?.setZoomAndCenter(17, [Number(payload.longitude), Number(payload.latitude)])
    const result = createPayload()
    void nextTick(() => {
      regionFormItemRef.value?.clearValidate()
      detailFormItemRef.value?.clearValidate()
    })
    emit('address-change', result)
    emit('locate-success', result)
    return result
  }

  const locateCurrent = (
    options: AddressLocateOptions = {}
  ): Promise<AddressLocationPayload | undefined> => {
    if (props.mapSource) return Promise.resolve(undefined)
    if (locationRequest && locationPending) return locationPending
    if (props.disabled || locating.value || (overlayScope && !overlayScope.visible.value))
      return Promise.resolve(undefined)
    const request = new AbortController()
    locationRequest = request
    locating.value = true
    locationPending = performLocate(options, request)
    return locationPending
  }

  const performLocate = async (
    options: AddressLocateOptions,
    request: AbortController
  ): Promise<AddressLocationPayload | undefined> => {
    try {
      const result = await getCurrentLocation(request.signal)
      if (locationRequest !== request || request.signal.aborted) return undefined
      const position = {
        longitude: Number(result.longitude.toFixed(7)),
        latitude: Number(result.latitude.toFixed(7))
      }
      const regionPath = normalizeLocatedRegionPath(result.addressComponent)
      const address = trim(result.formattedAddress || '')
      const payload: AddressMapPickResult = {
        address: address || `${position.longitude}, ${position.latitude}`,
        longitude: position.longitude,
        latitude: position.latitude,
        regionPath,
        regionAdcode: result.addressComponent?.adcode
      }
      applyingLocation = true
      const located = applyLocatedAddress(payload)
      if (!options.silent && !request.signal.aborted)
        ElMessage.success('当前位置已回填，请核对地址与坐标')
      return located
    } catch (error) {
      if (request.signal.aborted || locationRequest !== request) return undefined
      const message = getFriendlySupabaseErrorMessage(error, '当前位置获取失败，请重试')
      if (!hasCoordinate.value) coordinateStatus.value = 'failed'
      emit('locate-error', message)
      if (!options.silent) ElMessage.warning(message)
      return undefined
    } finally {
      applyingLocation = false
      if (locationRequest === request) {
        locationRequest = undefined
        locationPending = undefined
        locating.value = false
      }
    }
  }

  const markCoordinateUnconfirmed = (): void => {
    if (!hasCoordinate.value || coordinateStatus.value === 'unconfirmed') return
    coordinateStatus.value = 'unconfirmed'
  }

  const clearCoordinateState = (): void => {
    longitude.value = null
    latitude.value = null
    coordinateSource.value = ''
    coordinateStatus.value = 'pending'
    geocodeProvider.value = undefined
    geocodedAt.value = undefined
    draftLongitude.value = null
    draftLatitude.value = null
  }

  const clearLocationState = (): void => {
    addressDetail.value = ''
    clearCoordinateState()
    draftAddress.value = ''
    draftRegionPath.value = []
    draftRegionAdcode.value = undefined
    searchKeyword.value = ''
  }

  const handleRegionChange = (): void => {
    cancelLocate()
    if (!currentRegionPath.value.length) {
      regionAdcode.value = undefined
      clearLocationState()
      emit('address-change', createPayload())
      return
    }
    regionAdcode.value = findRegionAdcode(resolvedRegionOptions.value, currentRegionPath.value)
    markCoordinateUnconfirmed()
    emit('address-change', createPayload())
  }

  const handleDetailChange = (): void => {
    cancelLocate()
    markCoordinateUnconfirmed()
    emit('address-change', createPayload())
  }

  const handleDetailClear = (): void => {
    cancelLocate()
    clearCoordinateState()
    draftAddress.value = ''
    searchKeyword.value = ''
    emit('address-change', createPayload())
  }

  const resetSourceDraft = (message = ''): void => {
    sourceDraft.value = undefined
    sourceMessage.value = message
    draftAddress.value = ''
    draftLongitude.value = null
    draftLatitude.value = null
    draftRegionPath.value = [...currentRegionPath.value]
    draftRegionAdcode.value = regionAdcode.value ?? undefined
  }

  const setDraftLocation = (payload: AddressMapPickResult): void => {
    initialView.cancel()
    if (props.mapSource) {
      sourceDraft.value = payload
      sourceMessage.value = ''
    }
    const nextRegionPath = resolveRegionPath(payload)
    draftAddress.value = payload.address
    draftLongitude.value = payload.longitude
    draftLatitude.value = payload.latitude
    draftRegionPath.value = nextRegionPath.length ? nextRegionPath : draftRegionPath.value
    draftRegionAdcode.value =
      payload.regionAdcode ??
      findRegionAdcode(resolvedRegionOptions.value, nextRegionPath) ??
      draftRegionAdcode.value
    if (!props.mapSource) mapRef.value?.setMarker(payload.longitude, payload.latitude)
  }

  const initializeMap = async (session: number): Promise<void> => {
    mapMessage.value = ''
    const existingCoordinate = normalizeCoordinatePair(longitude.value, latitude.value)
    const center: [number, number] | undefined = existingCoordinate
      ? [existingCoordinate.longitude, existingCoordinate.latitude]
      : props.mapSource?.center
    await mapRef.value?.initialize({
      center,
      zoom: existingCoordinate ? 15 : 11
    })
    if (session !== pickerSession) return

    if (props.mapSource) {
      if (
        !props.mapSource.initial &&
        existingCoordinate &&
        !sourceDraft.value &&
        !sourceMessage.value &&
        !searchKeyword.value
      )
        mapRef.value?.setMarker(existingCoordinate.longitude, existingCoordinate.latitude)
    } else if (hasCoordinate.value) {
      setDraftLocation({
        address: fullAddress.value || addressDetail.value,
        longitude: longitude.value!,
        latitude: latitude.value!,
        regionPath: currentRegionPath.value,
        regionAdcode: regionAdcode.value ?? undefined
      })
    } else {
      void centerOnCurrentLocation(session)
    }

    mapRef.value?.resize()
  }

  const centerOnCurrentLocation = async (session: number): Promise<void> => {
    try {
      const center = await initialView.resolveCenter()
      if (center && session === pickerSession) mapRef.value?.setZoomAndCenter(15, center)
    } catch (error) {
      if (session !== pickerSession) return
      mapMessage.value = getFriendlySupabaseErrorMessage(
        error,
        '暂时无法获取当前位置，可搜索或点击地图选择地址'
      )
    }
  }

  const waitForMapLayout = async (): Promise<void> => {
    await nextTick()
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve())
    })
  }

  const handleDetailKeydown = (event: Event): void => {
    if (!props.mapSource || !(event instanceof KeyboardEvent) || event.key !== 'Enter') return
    event.preventDefault()
    void handleOpenPicker()
  }

  const handleOpenPicker = async (): Promise<void> => {
    if (props.disabled || unref(dialogRef.value?.visible)) return
    emit('picker-open')
    cancelLocate()
    initialView.cancel()
    pickerSession += 1
    if (props.mapSource) {
      searchKeyword.value = ''
      resetSourceDraft()
    } else {
      regionAdcode.value = findRegionAdcode(resolvedRegionOptions.value, currentRegionPath.value)
      searchKeyword.value = fullAddress.value
      draftAddress.value = fullAddress.value || addressDetail.value
      draftLongitude.value = longitude.value ?? null
      draftLatitude.value = latitude.value ?? null
      draftRegionPath.value = [...currentRegionPath.value]
      draftRegionAdcode.value = regionAdcode.value ?? undefined
    }
    mapMessage.value = ''
    await dialogRef.value?.handleOpen(undefined, {
      title: props.mapSource?.labels?.title || '选择地址',
      width: '1080px',
      confirmText: props.mapSource?.labels?.confirm || '保存地址',
      onConfirm: () => {
        if (props.mapSource && !canConfirmPick.value) return false
        confirmPick()
      },
      dialogProps: {
        class: props.mapSource
          ? 'art-address-picker-dialog art-address-picker-dialog--source'
          : 'art-address-picker-dialog'
      }
    })
  }

  const handleDialogOpened = async (): Promise<void> => {
    const session = pickerSession
    try {
      await waitForMapLayout()
      if (session !== pickerSession) return
      await initializeMap(session)
      if (session !== pickerSession || props.mapSource) return
      mapRef.value?.setSearchKeyword(searchKeyword.value)
      if (hasCoordinate.value) {
        mapRef.value?.setPickedLocation({
          address: draftAddress.value,
          longitude: draftLongitude.value!,
          latitude: draftLatitude.value!,
          regionPath: draftRegionPath.value,
          regionAdcode: draftRegionAdcode.value
        })
      } else if (searchKeyword.value) {
        mapRef.value?.searchPoi({ silent: true, fallbackKeyword: fullAddress.value })
      }
      await waitForMapLayout()
      if (session !== pickerSession) return
      mapRef.value?.resize()
    } catch (error) {
      if (session !== pickerSession) return
      mapMessage.value = getFriendlySupabaseErrorMessage(
        error,
        props.mapSource ? '地图加载失败，仍可搜索地点' : '地图加载失败，请稍后重试或手动填写地址'
      )
    }
  }

  const handleDialogClose = (): void => {
    initialView.cancel()
    pickerSession += 1
    mapRef.value?.destroy()
    mapMessage.value = ''
  }
  onBeforeUnmount(handleDialogClose)

  const handleMapFullscreenChange = async (): Promise<void> => {
    await waitForMapLayout()
    await waitForMapLayout()
    mapRef.value?.resize()
  }

  const confirmPick = (): void => {
    if (!canConfirmPick.value) return
    const nextRegionPath = draftRegionPath.value.length
      ? draftRegionPath.value
      : currentRegionPath.value
    addressDetail.value = props.hideRegionSelector
      ? trim(draftAddress.value)
      : stripRegionPrefix(draftAddress.value, nextRegionPath)
    longitude.value = draftLongitude.value
    latitude.value = draftLatitude.value
    coordinateSystem.value = 'gcj02'
    coordinateSource.value = 'map_pick'
    coordinateStatus.value = 'located'
    geocodeProvider.value = 'amap'
    geocodedAt.value = new Date().toISOString()
    if (nextRegionPath.length) {
      regionPath.value = nextRegionPath
      regionAdcode.value =
        draftRegionAdcode.value ?? findRegionAdcode(resolvedRegionOptions.value, nextRegionPath)
    }
    void nextTick(() => {
      regionFormItemRef.value?.clearValidate()
      detailFormItemRef.value?.clearValidate()
    })
    const result = createPayload()
    if (sourceDraft.value) result.data = sourceDraft.value.data
    emit('pick-confirm', result)
  }

  const loadRegionOptions = async (): Promise<void> => {
    if (props.hideRegionSelector || !props.regionApi || props.regionOptions.length) return
    regionError.value = false
    regionLoading.value = true
    try {
      loadedRegionOptions.value = await props.regionApi()
      regionAdcode.value = findRegionAdcode(loadedRegionOptions.value, regionPath.value)
    } catch {
      regionError.value = !props.regionOptions.length
    } finally {
      regionLoading.value = false
    }
  }

  watch(
    () => props.regionOptions,
    (options) => {
      if (!options.length) return
      regionError.value = false
      regionAdcode.value = findRegionAdcode(options, regionPath.value)
    },
    { deep: true }
  )

  const handleViewportResize = (): void => {
    if (!unref(dialogRef.value?.visible)) return
    void nextTick(() => {
      mapRef.value?.resize()
    })
  }

  onMounted(() => {
    void loadRegionOptions()
  })

  useEventListener(window, 'resize', handleViewportResize)
  useEventListener(window.visualViewport, 'resize', handleViewportResize)

  defineExpose({
    locateCurrent,
    cancelLocate,
    openPicker: handleOpenPicker
  })
</script>

<style scoped lang="scss">
  .art-address-picker {
    width: 100%;

    &__control {
      width: 100%;
    }

    &__region-status {
      display: flex;
      gap: var(--art-control-icon-gap-compact, 6px);
      align-items: center;
      min-height: 20px;
      margin-top: 6px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    &__detail {
      width: 100%;
      min-width: 0;
    }

    &__address-input {
      display: inline-flex;
      overflow: hidden;
      background: var(--el-input-bg-color, var(--el-fill-color-blank));
      border-radius: var(--el-input-border-radius, var(--el-border-radius-base));
      box-shadow: var(--art-control-shadow);

      &:hover:not(.is-disabled) {
        box-shadow: var(--art-control-hover-shadow);
      }

      &:focus-within {
        box-shadow: var(--art-control-focus-shadow);
      }

      &.is-disabled {
        background: var(--el-disabled-bg-color);
        box-shadow: var(--art-control-disabled-shadow);
      }

      :deep(.el-input__wrapper) {
        min-width: 0;
        background: transparent;
        box-shadow: none !important;

        --art-control-shadow: none;
        --art-control-hover-shadow: none;
        --art-control-focus-shadow: none;
        --art-control-disabled-shadow: none;
        --art-control-error-shadow: none;
      }

      :deep(.el-input-group__append) {
        display: flex;
        flex-shrink: 0;
        align-items: stretch;
        width: auto;
        padding: 0;
        background: transparent;
        border-inline-start: 1px solid var(--el-border-color-lighter);
        border-radius: 0;
        box-shadow: none;
      }

      :deep(.el-input-group__append .art-address-picker__action) {
        border-radius: 0;
        box-shadow: none;

        &:focus-visible {
          outline: 2px solid var(--el-color-primary);
          outline-offset: -3px;
        }
      }
    }

    .el-form-item.is-error &__address-input:not(.is-disabled) {
      box-shadow: var(--art-control-error-shadow);
    }

    &__actions {
      display: inline-flex;
      align-items: stretch;
      height: 100%;
    }

    &__action {
      height: 100%;
      min-height: var(--el-component-size);
      padding-inline: 14px;
      margin: 0 !important;
      border: 0;
      border-radius: 0;

      & + & {
        border-inline-start: 1px solid var(--el-border-color-lighter);
      }
    }

    &__action-content {
      display: inline-flex;
      gap: var(--art-control-icon-gap);
      align-items: center;
      justify-content: center;
      height: 100%;
      min-height: 16px;
      line-height: 1;
    }

    :deep(.art-address-picker__action > span) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 100%;
    }

    &__action-content :deep(.el-icon) {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      margin: 0;
      font-size: 16px;
      line-height: 1;
    }

    &__action-content :deep(svg) {
      display: block;
    }

    &__action-content > span {
      display: inline-flex;
      align-items: center;
      height: 16px;
      margin-left: 0 !important;
      line-height: 16px;
    }

    &__mobile-actions {
      display: none;
    }

    &__hint {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 6px;
      font-size: 12px;
      line-height: 20px;
      color: var(--el-text-color-secondary);
    }
  }

  .art-address-picker-map {
    position: relative;
    flex: none;
    width: 100%;
    height: calc(min(820px, 100dvh - 32px) - 136px);
    min-height: 0;
    overflow: hidden;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);

    &.is-source {
      flex: 1;
    }

    &__canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    &__footer {
      display: grid;
      grid-template-columns: minmax(220px, 1fr) minmax(180px, 280px) auto auto;
      gap: 12px;
      align-items: center;
      width: 100%;
    }

    &__selected,
    &__coordinate {
      display: flex;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }

    &__footer.is-source {
      grid-template-columns: minmax(0, 1fr) auto auto;

      .art-address-picker-map__selected strong {
        overflow-wrap: anywhere;
        white-space: normal;
      }
    }

    &__selected-label,
    &__coordinate span {
      flex: none;
      color: var(--el-text-color-secondary);
    }

    &__selected strong,
    &__coordinate strong {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--el-text-color-primary);
      white-space: nowrap;
    }
  }

  :global(.art-address-picker-dialog:not(.is-fullscreen)) {
    display: flex;
    flex-direction: column;
    width: min(1080px, calc(100vw - 32px)) !important;
    height: min(820px, calc(100dvh - 32px));
    max-height: calc(100dvh - 32px);
    overflow: hidden;
  }

  :global(.art-address-picker-dialog:not(.is-fullscreen) > .el-dialog__header),
  :global(.art-address-picker-dialog:not(.is-fullscreen) > .el-dialog__footer) {
    flex: none;
  }

  :global(.art-address-picker-dialog:not(.is-fullscreen) > .el-dialog__body) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  :global(.art-address-picker-dialog--source .art-dialog__viewport) {
    flex: 1;
  }

  :global(.art-address-picker-dialog:not(.is-fullscreen) .art-dialog__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  @media (width <= 900px) {
    .art-address-picker-map {
      &__footer,
      &__footer.is-source {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }

  @media (width <= 600px) {
    :deep(.el-form-item) {
      display: block;
    }

    :deep(.el-form-item__label) {
      justify-content: flex-start;
      width: 100% !important;
      height: auto;
      margin-bottom: 8px;
      line-height: 20px;
    }

    :deep(.el-form-item__content) {
      width: 100%;
      margin-left: 0 !important;
    }

    .art-address-picker__address-input :deep(.el-input-group__append) {
      display: none;
    }

    .art-address-picker__mobile-actions {
      display: flex;
      gap: 8px;
      margin-top: 8px;

      :deep(.el-button) {
        flex: 1;
        min-width: 0;
        margin: 0;
      }
    }
  }

  @media (height <= 720px) {
    .art-address-picker-map__footer {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .art-address-picker-map__coordinate {
      display: none;
    }
  }

  @media (height <= 720px) and (width > 600px) {
    .art-address-picker-map__footer.is-source {
      grid-template-columns: minmax(0, 1fr) auto;
    }
  }

  @media (height <= 520px) {
    :global(.art-address-picker-dialog:not(.is-fullscreen)) {
      height: calc(100dvh - 16px);
      max-height: calc(100dvh - 16px);
    }
  }

  :global(.art-address-picker-dialog.is-fullscreen > .el-dialog__body) {
    display: flex;
    flex-direction: column;
    overflow: hidden;

    --art-dialog-content-padding: 20px 24px 0;
    --art-scroll-viewport-inset: 0px;
  }

  :global(.art-address-picker-dialog.is-fullscreen .art-dialog__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  :global(.art-address-picker-dialog.is-fullscreen .art-address-picker-map) {
    flex: 1;
    height: auto;
    min-height: 0;
  }

  :global(.art-address-picker-dialog.is-fullscreen > .el-dialog__footer) {
    flex: none;
  }
</style>
