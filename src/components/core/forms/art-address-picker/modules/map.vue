<template>
  <div class="art-address-map" :class="{ 'art-address-map--source': !!mapSource }">
    <div ref="mapRef" class="art-address-map__canvas"></div>

    <section
      v-if="showPoiSearch"
      class="art-address-map__panel art-card-xs"
      :class="{ 'is-compact': mapSource && !showResults }"
      :role="mapSource ? 'group' : undefined"
      :aria-label="mapSource?.labels?.suggestions"
      :aria-busy="busy || undefined"
      @keydown="handlePanelKeydown"
    >
      <div class="art-address-map__search">
        <ElInput
          ref="searchInput"
          v-model.trim="searchKeyword"
          :placeholder="mapSource?.labels?.search || '搜索地点、园区、道路、仓库名称'"
          :aria-label="mapSource?.labels?.search"
          clearable
          @input="handleSearchInput"
          @clear="handleSearchClear"
        >
          <template #prefix>
            <ElIcon><Search /></ElIcon>
          </template>
          <template v-if="mapSource && busy" #suffix>
            <ElIcon
              class="is-loading"
              :size="16"
              color="var(--el-color-primary)"
              aria-hidden="true"
            >
              <Loading />
            </ElIcon>
          </template>
        </ElInput>
      </div>

      <div class="art-address-map__poi-list">
        <ElScrollbar class="art-address-map__poi-scroll" height="100%">
          <button
            v-for="poi in poiList"
            ref="poiButtons"
            :key="poi.id || `${poi.name}-${poi.address}`"
            type="button"
            class="art-address-map__poi"
            :class="{ 'is-active': selectedPoi?.id === poi.id }"
            @click="selectPoi(poi)"
          >
            <ElIcon class="art-address-map__poi-icon"><LocationFilled /></ElIcon>
            <span class="art-address-map__poi-main">
              <strong>{{ poi.name }}</strong>
              <small v-if="getPoiDisplayText(poi)">{{ getPoiDisplayText(poi) }}</small>
            </span>
          </button>
          <div
            v-if="mapSource && (searchError || (busy && !poiList.length))"
            class="p-3 text-center text-sm"
            role="status"
          >
            {{ searchError || (picking ? checkingText : '正在搜索…') }}
          </div>
          <ArtEmptyState
            v-else-if="!poiList.length"
            title="暂无搜索结果"
            :description="mapSource?.labels?.empty || '尝试输入更完整的地址或更换关键词。'"
            :visual-size="82"
            size="compact"
          />
          <ElButton
            v-if="hasMore"
            text
            type="primary"
            class="w-full"
            :loading="poiLoading"
            @click="searchSource(searchKeyword, page + 1)"
          >
            {{ mapSource?.labels?.more || '加载更多' }}
          </ElButton>
        </ElScrollbar>
      </div>
    </section>

    <div v-if="mapSource?.locate" class="art-address-map__locate">
      <ArtIconButton
        :label="mapSource.labels?.locate || '定位到我'"
        icon="ri:focus-3-line"
        class="size-10!"
        :loading="picking === 'locate'"
        @click="pickSource()"
      />
    </div>
    <div v-if="displayMessage" class="art-address-map__message">
      {{ displayMessage }}
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtIconButton from '@/components/core/widget/art-icon-button/index.vue'
  import ArtEmptyState from '@/components/core/feedback/art-empty-state/index.vue'
  import { Loading, LocationFilled, Search } from '@element-plus/icons-vue'
  import { ElMessage } from 'element-plus'
  import { debounce, trim } from 'lodash-es'
  import { normalizeCoordinatePair } from '@/utils/geo'
  import { normalizeAmapCoordinate } from '@/utils/amap'
  import { useAmapSdk, type AmapBrowserNamespace } from '@/hooks/core/useAmapSdk'
  import { stripRegionPrefix } from '../address'
  import type {
    AddressMapPickResult,
    AddressMapPoint,
    AddressMapResult,
    AddressMapSource
  } from '../types'

  defineOptions({ name: 'ArtAddressMap' })

  type DistrictLevel = 'province' | 'city' | 'district'

  interface Props {
    mapSource?: AddressMapSource
    amapKey?: string
    amapSecurityJsCode?: string
    plugins?: string[]
    showPoiSearch?: boolean
    enableMapPick?: boolean
    searchScope?: string
    cityLimit?: boolean
    regionPath?: string[]
    regionAdcode?: string | null
    regionSearchText?: string
    districtLevel?: DistrictLevel
    fallbackAddress?: string
    message?: string
  }

  interface InitOptions {
    center?: [number, number]
    zoom?: number
  }

  interface AMapLngLatLike {
    lng?: number
    lat?: number
    getLng?: () => number
    getLat?: () => number
  }

  interface AMapPoi {
    id?: string
    name: string
    address?: string
    district?: string
    pname?: string
    cityname?: string
    adname?: string
    adcode?: string
    location?: AMapLngLatLike
  }

  interface AMapErrorLike {
    info?: unknown
    message?: unknown
  }

  interface AMapAddressComponent {
    province?: unknown
    city?: unknown
    district?: unknown
    adcode?: string
  }

  interface AMapReverseGeocodeResult extends AMapErrorLike {
    regeocode?: {
      addressComponent?: AMapAddressComponent
      formattedAddress?: string
    }
  }

  interface AMapGeocodeItem {
    location?: AMapLngLatLike
    province?: unknown
    city?: unknown
    district?: unknown
    adcode?: string
  }

  interface AMapGeocodeResult extends AMapErrorLike {
    geocodes?: AMapGeocodeItem[]
  }

  interface AMapAutoCompleteResult extends AMapErrorLike {
    tips?: Partial<AMapPoi>[]
  }

  interface AMapPlaceSearchResult extends AMapErrorLike {
    poiList?: {
      pois?: Partial<AMapPoi>[]
    }
  }

  interface AMapDistrictSearchResult extends AMapErrorLike {
    districtList?: Array<{
      center?: AMapLngLatLike
    }>
  }

  interface AMapMarkerInstance {
    on?: (
      event: 'dragstart' | 'dragend',
      handler: (event: { lnglat: AMapLngLatLike }) => void
    ) => void
    setPosition: (position: [number, number]) => void
  }

  interface AMapMarkerOptions {
    draggable?: boolean
    position: [number, number]
    anchor?: 'bottom-center'
    content?: HTMLElement
  }

  interface AMapMapInstance {
    add: (overlay: object) => void
    remove?: (overlay: object) => void
    getZoom?: () => number
    addControl: (control: unknown) => void
    destroy?: () => void
    on(event: 'click', handler: (event: { lnglat: { lng: number; lat: number } }) => void): void
    on(event: 'dragstart' | 'zoomstart', handler: (event: { originEvent?: unknown }) => void): void
    resize?: () => void
    setCenter: (center: [number, number]) => void
    setZoomAndCenter?: (zoom: number, center: [number, number]) => void
  }

  interface AMapCityScopedService {
    setCity?: (city: string) => void
  }

  interface AMapPlaceSearchInstance extends AMapCityScopedService {
    search: (
      keyword: string,
      callback: (status: string, result: AMapPlaceSearchResult) => void
    ) => void
  }

  interface AMapAutoCompleteInstance extends AMapCityScopedService {
    search: (
      keyword: string,
      callback: (status: string, result: AMapAutoCompleteResult) => void
    ) => void
  }

  interface AMapGeocoderInstance extends AMapCityScopedService {
    getAddress: (
      location: [number, number],
      callback: (status: string, result: AMapReverseGeocodeResult) => void
    ) => void
    getLocation: (
      address: string,
      callback: (status: string, result: AMapGeocodeResult) => void
    ) => void
  }

  interface AMapDistrictSearchInstance {
    search: (
      keyword: string,
      callback: (status: string, result: AMapDistrictSearchResult) => void
    ) => void
    setLevel?: (level: DistrictLevel) => void
  }

  interface AMapConstructor extends AmapBrowserNamespace {
    Polygon?: new (options: Record<string, unknown>) => object
    Polyline?: new (options: Record<string, unknown>) => object
    AutoComplete: new (options: Record<string, unknown>) => AMapAutoCompleteInstance
    DistrictSearch: new (options: Record<string, unknown>) => AMapDistrictSearchInstance
    Geocoder: new (options: Record<string, unknown>) => AMapGeocoderInstance
    Map: new (container: HTMLElement, options: Record<string, unknown>) => AMapMapInstance
    Marker: new (options: AMapMarkerOptions) => AMapMarkerInstance
    PlaceSearch: new (options: Record<string, unknown>) => AMapPlaceSearchInstance
    Scale: new () => unknown
    ToolBar: new (options: Record<string, unknown>) => unknown
  }

  const props = withDefaults(defineProps<Props>(), {
    amapKey: '',
    amapSecurityJsCode: '',
    plugins: () => [
      'AMap.AutoComplete',
      'AMap.PlaceSearch',
      'AMap.DistrictSearch',
      'AMap.Geocoder',
      'AMap.ToolBar',
      'AMap.Scale'
    ],
    showPoiSearch: false,
    enableMapPick: false,
    searchScope: '全国',
    cityLimit: false,
    regionPath: () => [],
    regionAdcode: undefined,
    regionSearchText: '',
    districtLevel: 'province',
    fallbackAddress: '',
    message: ''
  })

  const emit = defineEmits<{
    (event: 'draft-reset', message: string): void
    (event: 'view-interaction'): void
    (event: 'map-click', payload: { lng: number; lat: number }): void
    (event: 'location-pick', payload: AddressMapPickResult): void
    (event: 'error', message: string): void
  }>()

  const searchInput = ref<{ focus: () => void }>()
  const poiButtons = ref<HTMLButtonElement[]>([])
  const picking = ref<AddressMapPoint['source'] | 'initial'>()
  const checkingText = computed(() => props.mapSource?.labels?.checking || '正在确认位置…')
  const page = ref(0)
  const hasMore = ref(false)
  const searchError = ref('')
  const showResults = computed(
    () => !props.mapSource || !!(page.value || poiLoading.value || searchError.value)
  )
  const mapRef = ref<HTMLDivElement>()
  const searchKeyword = defineModel<string>('searchKeyword', { default: '' })
  const poiList = ref<AMapPoi[]>([])
  const selectedPoi = ref<AMapPoi>()
  const poiLoading = ref(false)
  const busy = computed(() => poiLoading.value || !!picking.value)
  const mapMessage = ref('')

  const displayMessage = computed(() => props.message || mapMessage.value)

  let amapInstance: AMapMapInstance | undefined
  let amapNamespace: AMapConstructor | undefined
  let markerInstance: AMapMarkerInstance | undefined
  let placeSearchInstance: AMapPlaceSearchInstance | undefined
  let autoCompleteInstance: AMapAutoCompleteInstance | undefined
  let geocoderInstance: AMapGeocoderInstance | undefined
  let districtSearchInstance: AMapDistrictSearchInstance | undefined
  let sourceRequest: AbortController | undefined
  let outline: object | undefined
  let resolvedPoint: AddressMapResult | undefined
  let searchSequence = 0
  let mapVersion = 0
  let pickSequence = 0
  let centerSequence = 0

  const amapKey = computed(() => props.amapKey || import.meta.env.VITE_AMAP_KEY || '')

  const amapSecurityJsCode = computed(
    () => props.amapSecurityJsCode || import.meta.env.VITE_AMAP_SECURITY_JS_CODE || ''
  )
  const { loadAmap } = useAmapSdk<AMapConstructor>({
    key: amapKey,
    plugins: () => (props.mapSource ? ['AMap.Scale', 'AMap.ToolBar'] : props.plugins),
    securityJsCode: amapSecurityJsCode
  })

  const getAmapErrorMessage = (result: AMapErrorLike | undefined, fallback: string): string => {
    const info = String(result?.info ?? result?.message ?? '')
    if (info === 'INVALID_USER_DOMAIN') return '地图服务未授权当前站点，请联系管理员检查配置。'
    if (info) console.warn('[ArtAddressMap] 地图服务响应异常:', info)
    return fallback
  }

  const normalizeCityName = (value: unknown): string => {
    if (Array.isArray(value)) return String(value[0] ?? '')
    return String(value ?? '')
  }

  const normalizeRegionPath = (params: {
    province?: unknown
    city?: unknown
    district?: unknown
  }): string[] =>
    [
      String(params.province ?? ''),
      normalizeCityName(params.city),
      String(params.district ?? '')
    ].filter(Boolean)

  const getPoiDistrict = (poi: Partial<AMapPoi>): string =>
    trim(String(poi.district || poi.adname || ''))

  const getPoiDisplayText = (poi: AMapPoi): string =>
    trim([getPoiDistrict(poi), poi.address].filter(Boolean).join(' '))

  const getPoiAddress = (poi: AMapPoi): string =>
    trim([poi.name, poi.address].filter(Boolean).join(' '))

  const getPoiLocation = (poi: AMapPoi): { lng: number; lat: number } | undefined => {
    const location = poi.location
    if (!location) return undefined
    const pair = normalizeAmapCoordinate(location)
    return pair ? { lng: pair.longitude, lat: pair.latitude } : undefined
  }

  const normalizePoi = (poi: Partial<AMapPoi>): AMapPoi | undefined => {
    if (!poi.name) return undefined
    const district = getPoiDistrict(poi)
    const adcode = trim(String(poi.adcode || ''))
    if (!district && !adcode) return undefined
    return {
      id: poi.id,
      name: poi.name,
      address: poi.address,
      district,
      pname: poi.pname,
      cityname: poi.cityname,
      adname: poi.adname,
      adcode: poi.adcode,
      location: poi.location
    }
  }

  const createSelectedPoi = (params: AddressMapPickResult): AMapPoi => ({
    id: `map-click-${params.longitude}-${params.latitude}`,
    name: stripRegionPrefix(params.address, params.regionPath ?? []),
    address: props.mapSource ? resolvedPoint?.description : params.address,
    district: params.regionPath?.at(-1),
    adcode: params.regionAdcode,
    location: {
      lng: Number(params.longitude),
      lat: Number(params.latitude)
    }
  })

  const setSearchKeyword = (value: string): void => {
    searchKeyword.value = value
  }

  const emitPick = (payload: AddressMapPickResult, poi?: AMapPoi): void => {
    searchSequence += 1
    debouncedPoiSearch.cancel()
    poiLoading.value = false
    const nextPoi = poi ?? createSelectedPoi(payload)
    selectedPoi.value = nextPoi
    poiList.value = props.showPoiSearch ? (poi ? poiList.value : [nextPoi]) : []
    setSearchKeyword(payload.address)
    setMarker(payload.longitude, payload.latitude)
    emit('location-pick', payload)
  }

  const setPickedLocation = (payload: AddressMapPickResult): void => {
    pickSequence += 1
    searchSequence += 1
    debouncedPoiSearch.cancel()
    poiLoading.value = false
    const nextPoi = createSelectedPoi(payload)
    selectedPoi.value = nextPoi
    poiList.value = props.showPoiSearch ? [nextPoi] : []
    setSearchKeyword(payload.address)
    setMarker(payload.longitude, payload.latitude)
  }

  const updateSearchScope = (): void => {
    placeSearchInstance?.setCity?.(props.searchScope)
    autoCompleteInstance?.setCity?.(props.searchScope)
    geocoderInstance?.setCity?.(props.searchScope)
  }

  const initializeServices = (AMap: AMapConstructor): void => {
    placeSearchInstance = new AMap.PlaceSearch({
      city: props.searchScope,
      citylimit: props.cityLimit,
      pageSize: 12,
      pageIndex: 1
    })
    autoCompleteInstance = new AMap.AutoComplete({
      city: props.searchScope,
      citylimit: props.cityLimit
    })
    geocoderInstance = new AMap.Geocoder({ city: props.searchScope })
    districtSearchInstance = new AMap.DistrictSearch({
      subdistrict: 0,
      extensions: 'all',
      level: props.districtLevel
    })
  }

  const reverseGeocode = (lng: number, lat: number): void => {
    const request = ++pickSequence
    const version = mapVersion
    if (!geocoderInstance) {
      emitPick({
        address: props.fallbackAddress || `${lng}, ${lat}`,
        longitude: lng,
        latitude: lat,
        regionPath: props.regionPath,
        regionAdcode: props.regionAdcode ?? undefined
      })
      return
    }

    geocoderInstance.getAddress([lng, lat], (status: string, result) => {
      if (version !== mapVersion || request !== pickSequence) return
      if (status !== 'complete' && result?.info) {
        const message = getAmapErrorMessage(result, '地点信息读取失败，请重新选点')
        ElMessage.warning(message)
      }

      const component = result?.regeocode?.addressComponent
      const nextAddress =
        status === 'complete'
          ? (result?.regeocode?.formattedAddress ?? `${lng}, ${lat}`)
          : `${lng}, ${lat}`
      const nextRegionPath = normalizeRegionPath({
        province: component?.province,
        city: component?.city,
        district: component?.district
      })

      emitPick({
        address: nextAddress,
        longitude: lng,
        latitude: lat,
        regionPath: nextRegionPath,
        regionAdcode: component?.adcode
      })
    })
  }

  const searchPoi = (
    options: { silent?: boolean; keyword?: string; fallbackKeyword?: string } = {}
  ): void => {
    const currentSequence = ++searchSequence
    const keyword = trim(options.keyword ?? (searchKeyword.value || options.fallbackKeyword || ''))
    if (!keyword) {
      poiList.value = []
      if (!options.silent) ElMessage.warning('请输入搜索关键词')
      return
    }
    if (props.mapSource) {
      void searchSource(keyword, 1)
      return
    }
    if (!autoCompleteInstance && !placeSearchInstance) {
      if (options.silent) return
      ElMessage.warning('地图尚未加载完成，请稍后重试')
      return
    }

    poiLoading.value = true
    updateSearchScope()
    autoCompleteInstance?.search(keyword, (autoStatus: string, autoResult) => {
      if (currentSequence !== searchSequence) return
      const tips = ((autoResult?.tips ?? []) as Partial<AMapPoi>[])
        .map(normalizePoi)
        .filter((poi): poi is AMapPoi => Boolean(poi))
      if (autoStatus === 'complete' && tips.length) {
        poiLoading.value = false
        poiList.value = tips.slice(0, 12)
        return
      }

      updateSearchScope()
      placeSearchInstance?.search(keyword, (placeStatus: string, placeResult) => {
        if (currentSequence !== searchSequence) return
        poiLoading.value = false
        if (placeStatus !== 'complete') {
          poiList.value = []
          return
        }
        mapMessage.value = ''
        poiList.value = ((placeResult?.poiList?.pois ?? []) as Partial<AMapPoi>[])
          .map(normalizePoi)
          .filter((poi): poi is AMapPoi => Boolean(poi))
      })
    })
  }

  const debouncedPoiSearch = debounce((keyword: string) => {
    searchPoi({ silent: true, keyword })
  }, 350)

  const clearOutline = (): void => {
    if (outline) amapInstance?.remove?.(outline)
    outline = undefined
  }

  const drawOutline = (shape: AddressMapResult['overlay']): void => {
    if (!shape || !amapInstance || !mapRef.value) return
    const polygon = shape.type === 'polygon'
    const Overlay = polygon ? amapNamespace?.Polygon : amapNamespace?.Polyline
    if (!Overlay || shape.points.length < (polygon ? 3 : 2)) return
    const color = getComputedStyle(mapRef.value).getPropertyValue('--el-color-primary').trim()
    outline = new Overlay({
      path: polygon && shape.holes?.length ? [shape.points, ...shape.holes] : shape.points,
      strokeColor: color,
      strokeWeight: 2,
      fillColor: color,
      fillOpacity: 0.22,
      bubble: true
    })
    amapInstance.add(outline)
  }

  // A new query or pick invalidates both the previous request and its unconfirmed draft.
  const searchSource = async (keyword: string, nextPage: number): Promise<void> => {
    const source = props.mapSource
    if (!source || (nextPage > 1 && poiLoading.value)) return
    if (nextPage === 1) clearPoi()
    sourceRequest = new AbortController()
    const { signal } = sourceRequest
    poiLoading.value = true
    searchError.value = ''
    try {
      const result = await source.search(keyword, nextPage, signal)
      if (signal.aborted) return
      const items = result.items
        .filter((item) => normalizeCoordinatePair(item.longitude, item.latitude))
        .map((item, index) => ({
          id: `${nextPage}-${index}`,
          name: item.name,
          address: item.address,
          location: { lng: item.longitude, lat: item.latitude }
        }))
      poiList.value.push(...items)
      page.value = nextPage
      hasMore.value = result.more
    } catch (error) {
      if (!signal.aborted)
        searchError.value = error instanceof Error ? error.message : '搜索失败，请重试'
    } finally {
      if (!signal.aborted) poiLoading.value = false
    }
  }

  const resolveSourcePoint = async (
    source: AddressMapSource,
    signal: AbortSignal,
    point?: AddressMapPoint
  ) => {
    const position = point ?? (await source.locate?.(signal))
    signal.throwIfAborted()
    const pair = normalizeCoordinatePair(position?.longitude, position?.latitude)
    if (!pair) throw new Error('无法获取位置，请重新选择')
    return source.resolve(
      {
        ...pair,
        source: point?.source ?? 'locate',
        name: point?.name,
        zoom: amapInstance?.getZoom?.()
      },
      signal
    )
  }

  const pickSource = async (point?: AddressMapPoint | 'initial'): Promise<void> => {
    const source = props.mapSource
    if (!source) return
    clearPoi()
    emit('draft-reset', checkingText.value)
    setSearchKeyword(point === 'initial' ? '' : point?.name || '')
    sourceRequest = new AbortController()
    const { signal } = sourceRequest
    picking.value = point === 'initial' ? point : (point?.source ?? 'locate')
    try {
      const result =
        point === 'initial'
          ? await source.initial?.(signal)
          : await resolveSourcePoint(source, signal, point)
      if (signal.aborted) return
      if (!result) {
        emit('draft-reset', '')
        return
      }
      if (!result.address?.trim() || !normalizeCoordinatePair(result.longitude, result.latitude)) {
        throw new Error('无法确认位置，请重新选择')
      }
      resolvedPoint = result
      drawOutline(result.overlay)
      emitPick({ ...result, regionPath: result.regionPath ?? [] })
      if (point === 'initial') setSearchKeyword('')
    } catch (error) {
      if (signal.aborted) return
      resolvedPoint = undefined
      clearOutline()
      emit('draft-reset', error instanceof Error ? error.message : '位置确认失败，请重新选择')
    } finally {
      if (!signal.aborted) picking.value = undefined
    }
  }

  const handlePanelKeydown = (event: KeyboardEvent): void => {
    if (!props.mapSource || event.isComposing) return
    const button = poiButtons.value.indexOf(event.target as HTMLButtonElement)
    if (event.key === 'Escape' && showResults.value) {
      event.stopPropagation()
      clearPoi()
      searchInput.value?.focus()
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      event.stopPropagation()
      if (poiList.value.length) selectPoi(poiList.value[0])
      else if (searchKeyword.value && !poiLoading.value) void searchSource(searchKeyword.value, 1)
    } else if (event.key === 'ArrowDown' && poiButtons.value.length) {
      event.preventDefault()
      poiButtons.value[Math.min(button + 1, poiButtons.value.length - 1)]?.focus()
    } else if (event.key === 'ArrowUp' && button >= 0) {
      event.preventDefault()
      if (!button) searchInput.value?.focus()
      else poiButtons.value[button - 1]?.focus()
    }
  }

  const handleSearchInput = (value: string): void => {
    emit('view-interaction')
    searchSequence += 1
    selectedPoi.value = undefined
    if (!trim(value)) {
      debouncedPoiSearch.cancel()
      handleSearchClear()
      return
    }
    if (props.mapSource) {
      clearPoi()
      poiLoading.value = true
    }
    debouncedPoiSearch(value)
  }

  const handleSearchClear = (): void => {
    searchKeyword.value = ''
    clearPoi()
  }

  const geocodePoi = (poi: AMapPoi): void => {
    const request = ++pickSequence
    const version = mapVersion
    const address = getPoiAddress(poi)
    if (!geocoderInstance || !address) return
    geocoderInstance.getLocation(address, (status: string, result) => {
      if (version !== mapVersion || request !== pickSequence) return
      const geocode = result?.geocodes?.[0]
      const location = geocode?.location
      const pair = normalizeAmapCoordinate(location)
      if (status !== 'complete' || !pair) {
        const message = getAmapErrorMessage(result, '地址解析失败，请重新搜索或点击地图选点')
        ElMessage.warning(message)
        return
      }

      emitPick(
        {
          address,
          longitude: pair.longitude,
          latitude: pair.latitude,
          regionPath: normalizeRegionPath({
            province: geocode?.province || poi.pname,
            city: geocode?.city || poi.cityname,
            district: geocode?.district || poi.adname
          }),
          regionAdcode: geocode?.adcode || poi.adcode
        },
        poi
      )
    })
  }

  const selectPoi = (poi: AMapPoi): void => {
    emit('view-interaction')
    const location = getPoiLocation(poi)
    if (props.mapSource) {
      if (location)
        void pickSource({
          source: 'search',
          name: poi.name,
          longitude: location.lng,
          latitude: location.lat
        })
      return
    }
    if (!location) {
      geocodePoi(poi)
      return
    }

    pickSequence += 1
    emitPick(
      {
        address: getPoiAddress(poi),
        longitude: location.lng,
        latitude: location.lat,
        regionPath: normalizeRegionPath({
          province: poi.pname,
          city: poi.cityname,
          district: poi.adname
        }),
        regionAdcode: poi.adcode
      },
      poi
    )
  }

  const centerMapByGeocoder = (region: string, request: number, version: number): void => {
    if (!region || !geocoderInstance) return
    geocoderInstance.getLocation(region, (status: string, result) => {
      if (version !== mapVersion || request !== centerSequence) return
      const location = result?.geocodes?.[0]?.location
      const pair = normalizeAmapCoordinate(location)
      if (status !== 'complete' || !pair) return
      setZoomAndCenter(13, [pair.longitude, pair.latitude])
    })
  }

  const centerByRegion = (): void => {
    const request = ++centerSequence
    const version = mapVersion
    const region = props.regionSearchText
    if (!region) return
    if (districtSearchInstance) {
      districtSearchInstance.setLevel?.(props.districtLevel)
      districtSearchInstance.search(props.regionAdcode || region, (status: string, result) => {
        if (version !== mapVersion || request !== centerSequence) return
        const center = result?.districtList?.[0]?.center
        const pair = normalizeAmapCoordinate(center)
        if (status === 'complete' && pair) {
          setZoomAndCenter(props.districtLevel === 'district' ? 13 : 11, [
            pair.longitude,
            pair.latitude
          ])
          return
        }
        centerMapByGeocoder(region, request, version)
      })
      return
    }
    centerMapByGeocoder(region, request, version)
  }

  const initialize = async (options: InitOptions): Promise<AMapConstructor | undefined> => {
    const version = ++mapVersion
    searchSequence += 1
    pickSequence += 1
    centerSequence += 1
    const element = mapRef.value
    if (!element) return undefined

    if (props.mapSource?.initial && !searchKeyword.value && !sourceRequest && !poiLoading.value)
      void pickSource('initial')
    props.mapSource?.configure?.()
    const AMap = await loadAmap()
    if (version !== mapVersion || mapRef.value !== element) return undefined
    destroyMap()
    try {
      amapNamespace = AMap
      amapInstance = new AMap.Map(element, {
        zoom: options.zoom ?? 11,
        ...(options.center ? { center: options.center } : {}),
        viewMode: '2D',
        mapStyle: 'amap://styles/normal',
        features: ['bg', 'road', 'building', 'point'],
        resizeEnable: true
      })
      amapInstance.addControl(new AMap.Scale())
      amapInstance.addControl(new AMap.ToolBar({ position: 'RT' }))
      const handleViewInteraction = (event: { originEvent?: unknown }): void => {
        if (version !== mapVersion || !event.originEvent) return
        if (props.mapSource && sourceRequest && !resolvedPoint && !poiLoading.value) clearPoi()
        emit('view-interaction')
      }
      amapInstance.on('dragstart', handleViewInteraction)
      amapInstance.on('zoomstart', handleViewInteraction)
      amapInstance.on('click', (event: { lnglat: { lng: number; lat: number } }) => {
        if (version !== mapVersion) return
        emit('view-interaction')
        const pair = normalizeCoordinatePair(event.lnglat.lng, event.lnglat.lat)
        if (!pair) return
        emit('map-click', {
          lng: pair.longitude,
          lat: pair.latitude
        })
        if (props.enableMapPick || props.showPoiSearch) {
          if (props.mapSource) void pickSource({ ...pair, source: 'map' })
          else reverseGeocode(pair.longitude, pair.latitude)
        }
      })
      if (!props.mapSource) initializeServices(AMap)
      else if (resolvedPoint) {
        setMarker(resolvedPoint.longitude, resolvedPoint.latitude)
        drawOutline(resolvedPoint.overlay)
      }
      return AMap
    } catch (error) {
      destroy()
      throw error
    }
  }

  const setMarker = (longitude: number | string, latitude: number | string): void => {
    if (!amapInstance || !amapNamespace) return
    const pair = normalizeCoordinatePair(longitude, latitude)
    if (!pair) return
    centerSequence += 1
    const position: [number, number] = [pair.longitude, pair.latitude]
    if (!markerInstance) {
      const markerContent = document.createElement('span')
      markerContent.className = 'art-address-map-marker'
      markerContent.setAttribute('role', 'img')
      markerContent.setAttribute('aria-label', '当前选择位置')
      markerInstance = new amapNamespace.Marker({
        position,
        anchor: 'bottom-center',
        content: markerContent,
        ...(props.mapSource ? { draggable: true } : {})
      })
      if (props.mapSource) {
        const marker = markerInstance
        marker.on?.('dragstart', () => {
          if (marker === markerInstance) clearPoi(true)
        })
        marker.on?.('dragend', ({ lnglat }) => {
          if (marker !== markerInstance) return
          const pair = normalizeAmapCoordinate(lnglat)
          if (pair) void pickSource({ ...pair, source: 'map' })
        })
      }
      amapInstance.add(markerInstance)
    } else {
      markerInstance.setPosition(position)
    }
    const zoom = resolvedPoint?.zoom
    if (zoom !== undefined && Number.isFinite(zoom) && amapInstance.setZoomAndCenter)
      amapInstance.setZoomAndCenter(zoom, position)
    else amapInstance.setCenter(position)
    resize()
  }

  const setZoomAndCenter = (zoom: number, center: [number, number]): void => {
    amapInstance?.setZoomAndCenter?.(zoom, center)
    resize()
  }

  const resize = (): void => {
    amapInstance?.resize?.()
  }

  const clearPoi = (dragging = false): void => {
    if (props.mapSource || sourceRequest) {
      if (markerInstance && !dragging) {
        amapInstance?.remove?.(markerInstance)
        markerInstance = undefined
      }
      sourceRequest?.abort()
      sourceRequest = undefined
      page.value = 0
      hasMore.value = false
      searchError.value = ''
      picking.value = undefined
      resolvedPoint = undefined
      clearOutline()
      emit('draft-reset', '')
    }
    searchSequence += 1
    poiList.value = []
    selectedPoi.value = undefined
    poiLoading.value = false
    debouncedPoiSearch.cancel()
  }

  const destroyMap = (): void => {
    clearOutline()
    amapInstance?.destroy?.()
    amapInstance = undefined
    amapNamespace = undefined
    markerInstance = undefined
  }

  const destroy = (): void => {
    mapVersion += 1
    pickSequence += 1
    centerSequence += 1
    clearPoi()
    destroyMap()
    placeSearchInstance = undefined
    autoCompleteInstance = undefined
    geocoderInstance = undefined
    districtSearchInstance = undefined
    mapMessage.value = ''
  }

  watch(
    () => [props.searchScope, props.cityLimit],
    () => updateSearchScope()
  )

  watch(
    () => props.mapSource,
    () => clearPoi(),
    { flush: 'sync' }
  )
  onBeforeUnmount(destroy)

  defineExpose({
    initialize,
    setMarker,
    setZoomAndCenter,
    centerByRegion,
    resize,
    searchPoi,
    setSearchKeyword,
    setPickedLocation,
    clearPoi,
    destroy,
    getMap: () => amapInstance,
    getAMap: () => amapNamespace
  })
</script>

<style scoped lang="scss">
  .art-address-map {
    position: relative;
    width: 100%;
    height: 100%;

    &__canvas {
      position: relative;
      z-index: 0;
      width: 100%;
      height: 100%;
    }

    &__panel {
      position: absolute;
      top: 18px;
      left: 18px;
      z-index: 4;
      display: flex;
      flex-direction: column;
      width: min(320px, calc(100% - 36px));
      height: min(420px, calc(100% - 36px));
      max-height: calc(100% - 36px);
      padding: 12px;
      overflow: hidden;
    }

    &--source &__panel,
    &__locate {
      background: var(--el-bg-color-overlay);
      box-shadow: var(--el-box-shadow-light);
    }

    &__locate {
      position: absolute;
      right: 12px;
      bottom: 28px;
      z-index: 3;
      border-radius: var(--el-border-radius-base);
    }

    &__search {
      flex: none;
      margin-bottom: 10px;
    }

    &__poi-list {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    &__poi-scroll {
      height: 100%;
    }

    &__poi {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      width: 100%;
      padding: 10px 8px;
      text-align: left;
      cursor: pointer;
      background: transparent;
      border: 0;
      border-radius: var(--el-border-radius-base);

      &:hover,
      &:focus-visible,
      &.is-active {
        background: var(--el-color-primary-light-9);
      }

      &.is-active {
        .art-address-map__poi-icon {
          color: var(--el-color-primary);
        }
      }
    }

    &__poi-icon {
      flex: none;
      width: 22px;
      height: 22px;
      margin-top: 4px;
      font-size: 22px;
      color: var(--el-text-color-placeholder);
    }

    &__poi-main {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      overflow-wrap: anywhere;

      strong {
        color: var(--el-text-color-primary);
      }

      small {
        line-height: 18px;
        color: var(--el-text-color-secondary);
      }
    }

    &__message {
      position: absolute;
      inset: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      color: var(--el-text-color-secondary);
      pointer-events: none;
      background: var(--el-fill-color-lighter);
    }
  }

  @media (width <= 760px) {
    .art-address-map--source .art-address-map__panel {
      width: min(320px, calc(100% - 70px));

      &.is-compact {
        height: auto;

        .art-address-map__search {
          margin-bottom: 0;
        }

        .art-address-map__poi-list {
          display: none;
        }
      }
    }
  }

  @media (width <= 600px) {
    .art-address-map__panel {
      top: 12px;
      left: 12px;
      width: calc(100% - 24px);
      height: min(260px, 46%);
      max-height: calc(100% - 24px);
      padding: 10px;
    }
  }

  :global(.art-address-map-marker) {
    position: relative;
    display: block;
    width: 34px;
    height: 44px;
    filter: drop-shadow(0 7px 8px rgb(36 33 91 / 26%));
  }

  :global(.art-address-map-marker::before) {
    position: absolute;
    top: 2px;
    left: 4px;
    width: 26px;
    height: 26px;
    content: '';
    background: linear-gradient(135deg, var(--theme-color), var(--el-color-primary-dark-2));
    border: 3px solid var(--el-color-white);
    border-radius: 50% 50% 50% 7px;
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--theme-color) 22%, transparent);
    transform: rotate(-45deg);
  }

  :global(.art-address-map-marker::after) {
    position: absolute;
    top: 11px;
    left: 13px;
    width: 8px;
    height: 8px;
    content: '';
    background: var(--el-color-white);
    border-radius: 50%;
    box-shadow: 0 0 0 3px rgb(255 255 255 / 22%);
  }
</style>
