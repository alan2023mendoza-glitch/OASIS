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
