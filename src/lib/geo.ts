import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'

export interface Coordinates {
  lat: number
  lng: number
  accuracy: number
}

export type GeoPermission = 'granted' | 'denied' | 'prompt' | 'unavailable'

export function isNative(): boolean {
  return Capacitor.isNativePlatform()
}

export async function requestGeolocation(): Promise<Coordinates> {
  if (isNative()) {
    const permission = await Geolocation.requestPermissions()
    if (permission.location !== 'granted') {
      throw new Error('Permiso de ubicación denegado')
    }
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
    })
    return {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Geolocalización no disponible en este dispositivo')
  }

  return new Promise<Coordinates>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        })
      },
      (error) => {
        reject(new Error(error.message || 'No se pudo obtener la ubicación'))
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    )
  })
}

export async function geolocationPermission(): Promise<GeoPermission> {
  if (isNative()) {
    const permission = await Geolocation.checkPermissions()
    if (permission.location === 'granted') return 'granted'
    if (permission.location === 'denied') return 'denied'
    return 'prompt'
  }
  if (typeof navigator === 'undefined' || !navigator.permissions) return 'prompt'
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' })
    if (status.state === 'granted') return 'granted'
    if (status.state === 'denied') return 'denied'
    return 'prompt'
  } catch {
    return 'prompt'
  }
}

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000
  const toRad = (value: number) => (value * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const haversine =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

export function isInsidePerimeter(
  point: { lat: number; lng: number },
  center: { lat: number; lng: number },
  radiusM: number,
): boolean {
  return distanceMeters(point, center) <= radiusM
}

export interface LatLngPoint {
  lat: number
  lng: number
}

function inRange(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  )
}

function normalizePair(a: number, b: number): LatLngPoint | null {
  if (inRange(a, b)) return { lat: a, lng: b }
  if (inRange(b, a)) return { lat: b, lng: a }
  return null
}

/** Par decimal simple: "lat, lng", "lat lng", "lat;lng" (con signos y decimales). */
function parseDecimalPair(input: string): LatLngPoint | null {
  const match = input.match(
    /^\s*([+-]?\d{1,3}(?:\.\d+)?)\s*(?:,|;|\s)\s*([+-]?\d{1,3}(?:\.\d+)?)\s*$/,
  )
  if (!match) return null
  return normalizePair(Number(match[1]), Number(match[2]))
}

/** Enlaces de Google Maps: @lat,lng, ?q=, ll=, !3d!4d, /place/lat,lng… */
function parseGoogleMapsUrl(input: string): LatLngPoint | null {
  if (!/google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(input)) return null

  const bang = input.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
  if (bang) {
    const point = normalizePair(Number(bang[1]), Number(bang[2]))
    if (point) return point
  }

  const at = input.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (at) {
    const point = normalizePair(Number(at[1]), Number(at[2]))
    if (point) return point
  }

  const param = input.match(
    /[?&](?:q|query|ll|center|destination|coordinate|viewpoint)=(-?\d+(?:\.\d+)?)(?:,|%2C|\s|\+)+(-?\d+(?:\.\d+)?)/i,
  )
  if (param) {
    const point = normalizePair(Number(param[1]), Number(param[2]))
    if (point) return point
  }

  const place = input.match(/\/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/)
  if (place) {
    const point = normalizePair(Number(place[1]), Number(place[2]))
    if (point) return point
  }

  return null
}

const DMS_RE =
  /(\d{1,3})\s*[°º]\s*(\d{1,2})(?:\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?)?\s*([NSEW])/gi

/** Grados/minutos/segundos: 2°10'15.6"S 79°55'20.5"W */
function parseDmsPair(input: string): LatLngPoint | null {
  const found: Array<{ value: number; hemi: string }> = []
  DMS_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = DMS_RE.exec(input)) !== null) {
    const degrees = Number(match[1])
    const minutes = Number(match[2] ?? 0)
    const seconds = Number(match[3] ?? 0)
    const hemi = match[4].toUpperCase()
    const value = degrees + minutes / 60 + seconds / 3600
    found.push({ value: /[SW]/.test(hemi) ? -value : value, hemi })
    if (found.length === 2) break
  }
  if (found.length < 2) return null
  const lat = found.find((item) => /[NS]/.test(item.hemi))
  const lng = found.find((item) => /[EW]/.test(item.hemi))
  if (!lat || !lng) return null
  return inRange(lat.value, lng.value) ? { lat: lat.value, lng: lng.value } : null
}

/** Detecta coordenadas decimales, DMS o un enlace de Google Maps pegado/escrito. */
export function parseLatLngInput(raw: string | null | undefined): LatLngPoint | null {
  const input = (raw ?? '').trim()
  if (!input) return null
  return parseGoogleMapsUrl(input) ?? parseDecimalPair(input) ?? parseDmsPair(input)
}

/** Resuelve enlaces cortos compartidos (goo.gl / maps.app.goo.gl) siguiendo la redirección. */
export async function resolveMapsInput(raw: string | null | undefined): Promise<LatLngPoint | null> {
  const input = (raw ?? '').trim()
  if (!input) return null
  const direct = parseLatLngInput(input)
  if (direct) return direct
  if (!/^https?:\/\//i.test(input)) return null
  if (!/goo\.gl|google\.[a-z.]+/i.test(input)) return null
  try {
    const response = await fetch(input, { redirect: 'follow' })
    return parseLatLngInput(response.url || input)
  } catch {
    return null
  }
}

interface GeocoderLike {
  geocode: (request: { location: { lat: number; lng: number } }) => Promise<{
    results?: Array<{ formatted_address?: string }>
  }>
}

interface GoogleMapsWindow {
  google?: { maps?: { Geocoder?: new () => GeocoderLike } }
}

/** Geocodificación inversa: Google si está cargado; si no, Nominatim (OpenStreetMap). */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  if (typeof window !== 'undefined') {
    const maps = (window as unknown as GoogleMapsWindow).google?.maps
    if (maps?.Geocoder) {
      try {
        const geocoder = new maps.Geocoder()
        const result = await geocoder.geocode({ location: { lat, lng } })
        const address = result.results?.[0]?.formatted_address
        if (address) return address
      } catch {
        // cae a Nominatim
      }
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=es&zoom=18`
    const response = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!response.ok) return null
    const data = (await response.json()) as { display_name?: string }
    return data.display_name?.trim() || null
  } catch {
    return null
  }
}

export function guessTimezone(lat: number, lng: number): string {
  if (lat >= -5.2 && lat <= 1.5 && lng >= -81.2 && lng <= -75.0) {
    return 'America/Guayaquil'
  }
  if (lat >= -5 && lat <= 13 && lng >= -82 && lng <= -66) {
    return 'America/Bogota'
  }
  if (lat >= -18 && lat <= 0 && lng >= -82 && lng <= -68) {
    return 'America/Lima'
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Guayaquil'
  } catch {
    return 'America/Guayaquil'
  }
}
