export type AddressCoordinateSystem = 'gcj02' | 'wgs84' | 'bd09' | (string & {})

export type AddressCoordinateSource =
  'device_geolocation' | 'geocode' | 'map_pick' | 'import' | (string & {})

export type AddressCoordinateStatus =
  'pending' | 'located' | 'failed' | 'unconfirmed' | (string & {})

export interface AddressRegionOption {
  name: string
  code?: string
  children?: AddressRegionOption[]
  [key: string]: unknown
}

export interface AddressLocationPayload {
  /** Opaque data from a custom source, only returned after confirmation. */
  data?: unknown
  regionPath: string[]
  region: string
  regionAdcode?: string
  addressDetail: string
  fullAddress: string
  longitude?: number | string | null
  latitude?: number | string | null
  coordinateSystem: AddressCoordinateSystem
  coordinateSource?: AddressCoordinateSource | ''
  coordinateStatus: AddressCoordinateStatus
  geocodeProvider?: string
  geocodedAt?: string
}

export interface AddressMapOpenData {
  regionPath: string[]
  regionAdcode?: string
  addressDetail: string
  fullAddress: string
  longitude?: number | string | null
  latitude?: number | string | null
}

export interface AddressMapPickResult {
  data?: unknown
  address: string
  longitude: number | string
  latitude: number | string
  regionPath: string[]
  regionAdcode?: string
}

export interface AddressMapPoint {
  longitude: number
  latitude: number
  name?: string
  zoom?: number
  source: 'map' | 'search' | 'locate'
}

export interface AddressMapResult {
  longitude: number
  latitude: number
  address: string
  /** Optional supporting text for the selected result. */
  description?: string
  /** Optional viewport zoom after accepting this point. */
  zoom?: number
  regionPath?: string[]
  regionAdcode?: string
  data?: unknown
  overlay?: {
    type: 'polygon' | 'line'
    points: [number, number][]
    holes?: [number, number][][]
  }
}

/** All coordinates use GCJ-02. Reject with a user-facing Error when a point is not eligible. */
export interface AddressMapSource {
  configure?: () => void
  center?: [number, number]
  /** An optional validated selection to preview when the dialog opens. */
  initial?: (signal: AbortSignal) => Promise<AddressMapResult | undefined>
  search: (
    query: string,
    page: number,
    signal: AbortSignal
  ) => Promise<{
    items: Array<{ longitude: number; latitude: number; name: string; address?: string }>
    more: boolean
  }>
  resolve: (point: AddressMapPoint, signal: AbortSignal) => Promise<AddressMapResult>
  locate?: (signal: AbortSignal) => Promise<{ longitude: number; latitude: number }>
  labels?: {
    title?: string
    search?: string
    suggestions?: string
    empty?: string
    more?: string
    locate?: string
    selected?: string
    prompt?: string
    confirm?: string
    checking?: string
    open?: string
    coordinate?: string
  }
}

export interface AddressGeocodeResult {
  longitude: number | string
  latitude: number | string
  coordinateSystem?: AddressCoordinateSystem
  coordinateSource?: AddressCoordinateSource
  coordinateStatus?: AddressCoordinateStatus
  regionPath?: string[]
  regionAdcode?: string
  geocodeProvider?: string
  geocodedAt?: string
}

export type AddressGeocodeFn = (
  payload: AddressLocationPayload
) => Promise<AddressGeocodeResult | null | undefined>

export interface AddressLocateOptions {
  silent?: boolean
}

export interface ArtAddressPickerExpose {
  locateCurrent: (options?: AddressLocateOptions) => Promise<AddressLocationPayload | undefined>
  /** End this control's wait and ignore late device-location callbacks. */
  cancelLocate: () => void
  openPicker: () => Promise<void>
}
