import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { cn, initials } from '../../lib/utils'
import type { Company, GeoPoint } from '../../lib/types'

export interface LiveMapMarker {
  id: string
  name: string
  photoURL?: string | null
  lat: number
  lng: number
  inside: boolean | null
  /** Hora exacta de última señal (Ecuador) ya formateada. */
  signalLabel: string
  areaName?: string | null
}

type BaseLayerId = 'satellite' | 'standard'

const BASE_LAYERS: Record<BaseLayerId, { label: string; url: string; attribution: string }> = {
  // Esri World Imagery (satélite, sin marca de agua de Google).
  satellite: {
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, Maxar, Earthstar Geographics',
  },
  // Carto estándar (claro, limpio).
  standard: {
    label: 'Estándar',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function markerIcon(marker: LiveMapMarker, focused: boolean): L.DivIcon {
  const color = marker.inside === false ? '#DC2626' : '#10B981'
  const ring = focused ? '0 0 0 3px #F4F4F0, 0 0 0 6px #10B981' : `0 0 0 2px ${color}`
  const avatar = marker.photoURL
    ? `<img src="${escapeHtml(marker.photoURL)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block" />`
    : `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font:700 11px Inter,system-ui,sans-serif;color:#F4F4F0;background:#14171C">${escapeHtml(initials(marker.name))}</span>`
  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none">
      <div style="width:34px;height:34px;border-radius:999px;overflow:hidden;border:2px solid ${color};box-shadow:${ring};background:#14171C">${avatar}</div>
      <div style="max-width:130px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:999px;background:rgba(13,15,18,0.88);border:1px solid ${color};color:#F4F4F0;font:600 10px Inter,system-ui,sans-serif;padding:2px 7px">${escapeHtml(marker.name)}</div>
    </div>`
  return L.divIcon({ html, className: 'oasis-live-marker', iconSize: [130, 58], iconAnchor: [65, 17], popupAnchor: [0, -14] })
}

interface LiveMapProps {
  company: Company
  /** Radio del modo circular (settings.perimeterRadiusM) cuando no hay polígono. */
  radiusM?: number
  markers: LiveMapMarker[]
  /** Trabajador a centrar (tap en la lista). Cambiar focusSignal re-centra el mismo trabajador. */
  focusMemberId?: string | null
  focusSignal?: number
  height?: number
}

/**
 * Mapa en vivo de "Ver asistencias": Leaflet con zoom táctil de dos dedos
 * (touchZoom: true), capas Esri Satélite / Carto Estándar, polígono verde
 * #10B981 de la empresa y marcadores con foto/iniciales, nombre, última
 * señal y estado dentro/fuera en tiempo real.
 */
export function LiveMap({ company, radiusM = 80, markers, focusMemberId, focusSignal = 0, height = 320 }: LiveMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const baseRef = useRef<L.TileLayer | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)
  const geofenceRef = useRef<L.Layer | null>(null)
  const markersByIdRef = useRef(new Map<string, LiveMapMarker>())
  const [baseId, setBaseId] = useState<BaseLayerId>('satellite')
  const baseIdRef = useRef(baseId)
  baseIdRef.current = baseId

  const polygon: GeoPoint[] = useMemo(
    () => ((company.geofencePolygon?.length ?? 0) >= 3 ? (company.geofencePolygon as GeoPoint[]) : []),
    [company.geofencePolygon],
  )

  // Inicialización única del mapa.
  useEffect(() => {
    if (!hostRef.current || mapRef.current) return
    const center: [number, number] = [company.lat || -0.180653, company.lng || -78.467838]
    const map = L.map(hostRef.current, {
      touchZoom: true,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      dragging: true,
    }).setView(center, 17)
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    mapRef.current = map
    markersRef.current = L.layerGroup().addTo(map)
    const base = BASE_LAYERS.satellite
    baseRef.current = L.tileLayer(base.url, { attribution: base.attribution, maxZoom: 19 }).addTo(map)
    const t = window.setTimeout(() => map.invalidateSize(), 60)
    return () => {
      window.clearTimeout(t)
      map.remove()
      mapRef.current = null
      baseRef.current = null
      markersRef.current = null
      geofenceRef.current = null
    }
    // Solo al montar: el centro inicial se ajusta con bounds al pintar marcadores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cambio de capa base Esri/Carto.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !baseRef.current) return
    if (baseId === 'satellite' && baseRef.current.options.attribution === BASE_LAYERS.satellite.attribution) return
    baseRef.current.remove()
    const layer = BASE_LAYERS[baseId]
    baseRef.current = L.tileLayer(layer.url, { attribution: layer.attribution, maxZoom: 19 }).addTo(map)
    baseRef.current.bringToBack()
  }, [baseId])

  // Polígono verde de la empresa (o círculo en modo radio).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    geofenceRef.current?.remove()
    if (polygon.length >= 3) {
      geofenceRef.current = L.polygon(
        polygon.map((point) => [point.lat, point.lng] as [number, number]),
        { color: '#10B981', weight: 2, fillColor: '#10B981', fillOpacity: 0.12 },
      ).addTo(map)
    } else if (Number.isFinite(company.lat) && Number.isFinite(company.lng)) {
      geofenceRef.current = L.circle([company.lat, company.lng], {
        radius: Math.max(10, radiusM),
        color: '#10B981',
        weight: 2,
        fillColor: '#10B981',
        fillOpacity: 0.1,
      }).addTo(map)
    }
  }, [polygon, company.lat, company.lng, radiusM])

  // Marcadores en tiempo real (se reconstruyen solo si cambia la foto de datos).
  const markersKey = markers.map((m) => `${m.id}:${m.lat},${m.lng}:${m.name}:${m.inside}:${m.signalLabel}:${m.photoURL ?? ''}`).join('|')
  useEffect(() => {
    const map = mapRef.current
    const group = markersRef.current
    if (!map || !group) return
    group.clearLayers()
    markersByIdRef.current = new Map(markers.map((marker) => [marker.id, marker]))
    const latLngs: Array<[number, number]> = []
    for (const marker of markers) {
      const state = marker.inside === false ? 'Fuera de perímetro' : 'Dentro del área'
      const stateColor = marker.inside === false ? '#DC2626' : '#10B981'
      const latlng: [number, number] = [marker.lat, marker.lng]
      latLngs.push(latlng)
      L.marker(latlng, { icon: markerIcon(marker, marker.id === focusMemberId) })
        .bindPopup(
          `<div style="font-family:Inter,system-ui,sans-serif;min-width:150px">
             <strong style="font-size:13px;color:#14171C">${escapeHtml(marker.name)}</strong>
             ${marker.areaName ? `<div style="font-size:11px;color:#5f6673">${escapeHtml(marker.areaName)}</div>` : ''}
             <div style="font-size:11px;color:#5f6673">Última señal: ${escapeHtml(marker.signalLabel)}</div>
             <div style="font-size:11px;font-weight:700;color:${stateColor}">${state}</div>
           </div>`,
        )
        .addTo(group)
    }
    if (latLngs.length > 0 && !focusMemberId) {
      const bounds = L.latLngBounds([...latLngs, [company.lat, company.lng] as [number, number]])
      map.flyToBounds(bounds.pad(0.25), { duration: 0.6 })
    }
    // markers/focusMemberId/company cambian a través de markersKey + props primitivas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markersKey])

  // Centrar sobre el trabajador tocado en la lista.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusMemberId) return
    const marker = markersByIdRef.current.get(focusMemberId)
    if (!marker) return
    map.flyTo([marker.lat, marker.lng], Math.max(map.getZoom(), 17), { duration: 0.7 })
    // focusSignal fuerza el recentrado aunque el trabajador sea el mismo.
  }, [focusMemberId, focusSignal, markersKey])

  return (
    <div className="relative overflow-hidden rounded-xl border border-line">
      <div ref={hostRef} style={{ height, width: '100%', background: '#14171C' }} />
      <div className="absolute left-2 top-2 z-[500] flex overflow-hidden rounded-full border border-line bg-[#0D0F12]/90 p-0.5 backdrop-blur">
        {(Object.keys(BASE_LAYERS) as BaseLayerId[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setBaseId(id)}
            aria-pressed={baseId === id}
            className={cn(
              'rounded-full px-2.5 py-1 text-[10px] font-bold transition',
              baseId === id ? 'bg-[#10B981] text-[#0D0F12]' : 'text-[#F4F4F0]/70 hover:text-[#F4F4F0]',
            )}
          >
            {BASE_LAYERS[id].label}
          </button>
        ))}
      </div>
      <style>{`.oasis-live-marker{background:transparent;border:none}.leaflet-container{font-family:Inter,system-ui,sans-serif}`}</style>
    </div>
  )
}
