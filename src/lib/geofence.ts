import { distanceMeters } from './geo'
import type { Company, GeoPoint, GeofenceMode } from './types'

export interface GeofenceOptions {
  /** Radio en metros para el modo circular (por defecto usa 80 m). */
  radiusM?: number
  /** Tolerancia GPS en metros sumada al borde del área (por defecto 4 m). */
  toleranceM?: number
}

export interface GeofenceResult {
  inside: boolean
  mode: GeofenceMode
  /** Distancia al centro (radio) o al borde del polígono. 0 si está dentro. */
  distanceM: number
  toleranceM: number
  vertexCount: number
  reason: 'inside' | 'tolerance' | 'outside' | 'invalid'
}

export const DEFAULT_GEOFENCE_RADIUS_M = 80
export const DEFAULT_GPS_TOLERANCE_M = 4

const M_PER_DEG_LAT = 110574
const M_PER_DEG_LNG = 111320

function metersPerDegLng(lat: number): number {
  return M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180)
}

/** Área aproximada (m²) de un polígono lat/lng usando proyección local + shoelace. */
export function polygonAreaM2(points: GeoPoint[]): number {
  if (points.length < 3) return 0
  const meanLat = points.reduce((sum, point) => sum + point.lat, 0) / points.length
  const mx = metersPerDegLng(meanLat)
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    area += a.lng * mx * (b.lat * M_PER_DEG_LAT) - b.lng * mx * (a.lat * M_PER_DEG_LAT)
  }
  return Math.abs(area / 2)
}

/** Ray-Casting clásico: indica si el punto cae dentro del polígono. */
export function isPointInPolygon(point: GeoPoint, polygon: GeoPoint[]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].lng
    const yi = polygon[i].lat
    const xj = polygon[j].lng
    const yj = polygon[j].lat
    const intersects =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi || Number.EPSILON) + xi
    if (intersects) inside = !inside
  }
  return inside
}

/** Distancia (m) de un punto a un segmento, proyectando a un plano local en metros. */
export function distancePointToSegmentMeters(point: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const mx = metersPerDegLng(point.lat)
  const px = (point.lng - a.lng) * mx
  const py = (point.lat - a.lat) * M_PER_DEG_LAT
  const vx = (b.lng - a.lng) * mx
  const vy = (b.lat - a.lat) * M_PER_DEG_LAT
  const lenSq = vx * vx + vy * vy
  if (lenSq === 0) return Math.hypot(px, py)
  let t = (px * vx + py * vy) / lenSq
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - t * vx, py - t * vy)
}

/** Distancia (m) del punto al borde más cercano del polígono. 0 si está dentro. */
export function distanceToPolygonMeters(point: GeoPoint, polygon: GeoPoint[]): number {
  if (polygon.length < 2) return Infinity
  if (polygon.length >= 3 && isPointInPolygon(point, polygon)) return 0
  let min = Infinity
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    min = Math.min(min, distancePointToSegmentMeters(point, a, b))
  }
  return min
}

function validPolygon(points: GeoPoint[] | undefined | null): GeoPoint[] {
  if (!Array.isArray(points)) return []
  return points.filter(
    (point) =>
      point &&
      Number.isFinite(point.lat) &&
      Number.isFinite(point.lng) &&
      Math.abs(point.lat) <= 90 &&
      Math.abs(point.lng) <= 180,
  )
}

/** Evalúa si una ubicación está dentro de la geocerca configurada de la empresa. */
export function checkGeofence(
  lat: number,
  lng: number,
  company: Pick<Company, 'lat' | 'lng' | 'geofenceMode' | 'geofencePolygon'> | null | undefined,
  options: GeofenceOptions = {},
): GeofenceResult {
  const toleranceM = options.toleranceM ?? DEFAULT_GPS_TOLERANCE_M
  const mode: GeofenceMode = company?.geofenceMode === 'polygon' ? 'polygon' : 'radius'
  const point: GeoPoint = { lat, lng }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { inside: false, mode, distanceM: Infinity, toleranceM, vertexCount: 0, reason: 'invalid' }
  }

  if (mode === 'polygon') {
    const polygon = validPolygon(company?.geofencePolygon)
    if (polygon.length < 3) {
      return { inside: false, mode, distanceM: Infinity, toleranceM, vertexCount: polygon.length, reason: 'invalid' }
    }
    const inside = isPointInPolygon(point, polygon)
    if (inside) {
      return { inside: true, mode, distanceM: 0, toleranceM, vertexCount: polygon.length, reason: 'inside' }
    }
    const distanceM = distanceToPolygonMeters(point, polygon)
    if (distanceM <= toleranceM) {
      return { inside: true, mode, distanceM, toleranceM, vertexCount: polygon.length, reason: 'tolerance' }
    }
    return { inside: false, mode, distanceM, toleranceM, vertexCount: polygon.length, reason: 'outside' }
  }

  const center: GeoPoint = { lat: company?.lat ?? 0, lng: company?.lng ?? 0 }
  const radiusM = options.radiusM ?? DEFAULT_GEOFENCE_RADIUS_M
  const distanceM = distanceMeters(point, center)
  if (distanceM <= radiusM) {
    return { inside: true, mode, distanceM, toleranceM, vertexCount: 0, reason: 'inside' }
  }
  if (distanceM <= radiusM + toleranceM) {
    return { inside: true, mode, distanceM, toleranceM, vertexCount: 0, reason: 'tolerance' }
  }
  return { inside: false, mode, distanceM, toleranceM, vertexCount: 0, reason: 'outside' }
}

/** Atajo booleano para usar en badges/paneles. */
export function isPointInsideGeofence(
  lat: number,
  lng: number,
  company: Pick<Company, 'lat' | 'lng' | 'geofenceMode' | 'geofencePolygon'> | null | undefined,
  options: GeofenceOptions = {},
): boolean {
  return checkGeofence(lat, lng, company, options).inside
}
