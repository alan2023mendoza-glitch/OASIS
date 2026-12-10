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

/* ---------- Geometría para el girador de orientación (0°–360°) ---------- */

export function normalizeDegrees(value: number): number {
  const wrapped = value % 360
  return wrapped < 0 ? wrapped + 360 : wrapped
}

/** Centroide (promedio de vértices) del polígono. */
export function polygonCentroid(points: GeoPoint[]): GeoPoint {
  if (points.length === 0) return { lat: 0, lng: 0 }
  const sum = points.reduce(
    (acc, point) => ({ lat: acc.lat + point.lat, lng: acc.lng + point.lng }),
    { lat: 0, lng: 0 },
  )
  return { lat: sum.lat / points.length, lng: sum.lng / points.length }
}

/** Rota un punto alrededor de un centro (grados, sentido horario sobre el mapa). */
export function rotatePoint(point: GeoPoint, center: GeoPoint, deltaDegrees: number): GeoPoint {
  const mx = metersPerDegLng(center.lat)
  const dx = (point.lng - center.lng) * mx
  const dy = (point.lat - center.lat) * M_PER_DEG_LAT
  const rad = (deltaDegrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const rx = dx * cos - dy * sin
  const ry = dx * sin + dy * cos
  return {
    lat: center.lat + ry / M_PER_DEG_LAT,
    lng: center.lng + rx / mx,
  }
}

export function rotatePolygon(points: GeoPoint[], center: GeoPoint, deltaDegrees: number): GeoPoint[] {
  return points.map((point) => rotatePoint(point, center, deltaDegrees))
}

function offsetFromCenter(
  center: GeoPoint,
  alongMeters: number,
  acrossMeters: number,
  rotationDeg: number,
): GeoPoint {
  const rad = (rotationDeg * Math.PI) / 180
  const alongX = Math.sin(rad)
  const alongY = Math.cos(rad)
  const acrossX = Math.cos(rad)
  const acrossY = -Math.sin(rad)
  const x = acrossMeters * acrossX + alongMeters * alongX
  const y = acrossMeters * acrossY + alongMeters * alongY
  return {
    lat: center.lat + y / M_PER_DEG_LAT,
    lng: center.lng + x / metersPerDegLng(center.lat),
  }
}

/** Construye un rectángulo (ancho × largo) centrado y girado `rotationDeg`. */
export function rectanglePolygon(
  center: GeoPoint,
  widthM: number,
  lengthM: number,
  rotationDeg = 0,
): GeoPoint[] {
  const halfW = Math.max(1, widthM) / 2
  const halfL = Math.max(1, lengthM) / 2
  return [
    offsetFromCenter(center, halfL, halfW, rotationDeg),
    offsetFromCenter(center, halfL, -halfW, rotationDeg),
    offsetFromCenter(center, -halfL, -halfW, rotationDeg),
    offsetFromCenter(center, -halfL, halfW, rotationDeg),
  ]
}

/** Orientación (0–360°) del lado más largo del polígono. */
export function polygonBearingDeg(points: GeoPoint[]): number {
  if (points.length < 2) return 0
  const center = polygonCentroid(points)
  const mx = metersPerDegLng(center.lat)
  let best = { length: -1, bearing: 0 }
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const dx = (b.lng - a.lng) * mx
    const dy = (b.lat - a.lat) * M_PER_DEG_LAT
    const length = Math.hypot(dx, dy)
    if (length > best.length) {
      best = { length, bearing: normalizeDegrees((Math.atan2(dx, dy) * 180) / Math.PI) }
    }
  }
  return best.bearing
}

/** Ancho (m) y largo (m) del polígono medidos según su orientación. */
export function polygonFootprintM(
  points: GeoPoint[],
  rotationDeg = 0,
): { widthM: number; lengthM: number } {
  if (points.length < 3) return { widthM: 0, lengthM: 0 }
  const center = polygonCentroid(points)
  const mx = metersPerDegLng(center.lat)
  const rad = (rotationDeg * Math.PI) / 180
  const alongX = Math.sin(rad)
  const alongY = Math.cos(rad)
  const acrossX = Math.cos(rad)
  const acrossY = -Math.sin(rad)
  let minAlong = Infinity
  let maxAlong = -Infinity
  let minAcross = Infinity
  let maxAcross = -Infinity
  points.forEach((point) => {
    const dx = (point.lng - center.lng) * mx
    const dy = (point.lat - center.lat) * M_PER_DEG_LAT
    const along = dx * alongX + dy * alongY
    const across = dx * acrossX + dy * acrossY
    minAlong = Math.min(minAlong, along)
    maxAlong = Math.max(maxAlong, along)
    minAcross = Math.min(minAcross, across)
    maxAcross = Math.max(maxAcross, across)
  })
  return { widthM: maxAcross - minAcross, lengthM: maxAlong - minAlong }
}

/* ---------- Detección automática de vivienda / edificio (Overpass API) ---------- */

export interface BuildingDetection {
  polygon: GeoPoint[]
  center: GeoPoint
  rotationDeg: number
  areaM2: number
  source: 'osm-building' | 'smart-box'
  label: string
}

interface OverpassNode {
  lat: number
  lon: number
}

interface OverpassElement {
  type: 'way' | 'relation' | 'node'
  id: number
  tags?: Record<string, string>
  geometry?: OverpassNode[]
  members?: Array<{ type: string; role?: string; geometry?: OverpassNode[] }>
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

async function fetchOverpass(query: string, timeoutMs = 14000): Promise<OverpassElement[] | null> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      })
      if (!response.ok) continue
      const data = (await response.json()) as { elements?: OverpassElement[] }
      return data.elements ?? []
    } catch {
      // intenta el siguiente endpoint
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

function ringToPolygon(geometry: OverpassNode[] | undefined): GeoPoint[] {
  if (!geometry) return []
  const points = geometry
    .map((node) => ({ lat: node.lat, lng: node.lon }))
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))
  if (points.length > 1) {
    const first = points[0]
    const last = points[points.length - 1]
    if (Math.abs(first.lat - last.lat) < 1e-9 && Math.abs(first.lng - last.lng) < 1e-9) {
      points.pop()
    }
  }
  return points
}

function elementRings(element: OverpassElement): GeoPoint[][] {
  if (element.type === 'way') {
    const ring = ringToPolygon(element.geometry)
    return ring.length >= 3 ? [ring] : []
  }
  if (element.type === 'relation') {
    return (element.members ?? [])
      .filter((member) => member.type === 'way' && member.role !== 'inner')
      .map((member) => ringToPolygon(member.geometry))
      .filter((ring) => ring.length >= 3)
  }
  return []
}

async function nearestStreetBearing(lat: number, lng: number): Promise<number | null> {
  const query = `[out:json][timeout:15];way(around:90,${lat},${lng})["highway"];out geom;`
  const elements = await fetchOverpass(query, 10000)
  if (!elements) return null
  const target: GeoPoint = { lat, lng }
  const best: { distance: number; bearing: number | null } = {
    distance: Infinity,
    bearing: null,
  }
  elements.forEach((element) => {
    const ring = ringToPolygon(
      element.geometry ?? element.members?.find((member) => member.type === 'way')?.geometry,
    )
    if (ring.length < 2) return
    for (let i = 0; i < ring.length - 1; i += 1) {
      const distance = distancePointToSegmentMeters(target, ring[i], ring[i + 1])
      const mx = metersPerDegLng(target.lat)
      const dx = (ring[i + 1].lng - ring[i].lng) * mx
      const dy = (ring[i + 1].lat - ring[i].lat) * M_PER_DEG_LAT
      if (Math.hypot(dx, dy) < 0.5) continue
      if (distance < best.distance) {
        best.distance = distance
        best.bearing = normalizeDegrees((Math.atan2(dx, dy) * 180) / Math.PI)
      }
    }
  })
  return best.bearing
}

/**
 * Busca la huella real del edificio en OpenStreetMap (Overpass API). Si no está
 * mapeada, genera un cuadro inteligente de 12 m × 15 m alineado a la calle cercana.
 */
export async function detectBuildingFootprint(
  lat: number,
  lng: number,
  options: { boxWidthM?: number; boxLengthM?: number } = {},
): Promise<BuildingDetection> {
  const target: GeoPoint = { lat, lng }
  const query = `[out:json][timeout:20];(way(around:40,${lat},${lng})["building"];relation(around:40,${lat},${lng})["building"];);out geom;`
  const elements = await fetchOverpass(query)

  if (elements && elements.length > 0) {
    let best: { polygon: GeoPoint[]; score: number; label: string } | null = null
    for (const element of elements) {
      for (const ring of elementRings(element)) {
        const center = polygonCentroid(ring)
        const inside = isPointInPolygon(target, ring)
        const score = (inside ? -100000 : 0) + distanceMeters(target, center)
        if (best === null || score < best.score) {
          best = {
            polygon: ring,
            score,
            label: element.tags?.name || element.tags?.addr_street || 'Edificio mapeado',
          }
        }
      }
    }
    if (best) {
      const found: { polygon: GeoPoint[]; score: number; label: string } = best
      return {
        polygon: found.polygon,
        center: polygonCentroid(found.polygon),
        rotationDeg: polygonBearingDeg(found.polygon),
        areaM2: polygonAreaM2(found.polygon),
        source: 'osm-building',
        label: found.label,
      }
    }
  }

  const streetBearing = await nearestStreetBearing(lat, lng)
  const rotationDeg = streetBearing ?? 0
  const widthM = options.boxWidthM ?? 12
  const lengthM = options.boxLengthM ?? 15
  const polygon = rectanglePolygon(target, widthM, lengthM, rotationDeg)
  return {
    polygon,
    center: target,
    rotationDeg,
    areaM2: polygonAreaM2(polygon),
    source: 'smart-box',
    label:
      streetBearing === null
        ? 'Cuadro inteligente 12 m × 15 m'
        : 'Cuadro inteligente alineado a la calle',
  }
}
