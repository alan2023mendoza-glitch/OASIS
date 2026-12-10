import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { Building2, Check, Crosshair, Layers, MapPin, Minus, Pentagon, Plus, RotateCw, Search, Undo2, X } from 'lucide-react'
import { googleMapsApiKey } from '../../lib/firebase'
import {
  detectBuildingFootprint,
  normalizeDegrees,
  polygonAreaM2,
  polygonCentroid,
  polygonFootprintM,
  rectanglePolygon,
  rotatePolygon,
} from '../../lib/geofence'
import { guessTimezone, parseLatLngInput, requestGeolocation, resolveMapsInput, reverseGeocode } from '../../lib/geo'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import { Toggle } from '../ui/Toggle'
import { cn } from '../../lib/utils'
import type { GeoPoint } from '../../lib/types'

export interface LocationValue {
  name: string
  address: string
  lat: number
  lng: number
  timezone: string
}

export type MapLayer = 'standard' | 'satellite' | 'hybrid' | 'terrain'

export const MAP_LAYERS: Array<{ id: MapLayer; label: string; googleType: string }> = [
  { id: 'standard', label: 'Estándar', googleType: 'roadmap' },
  { id: 'satellite', label: 'Satélite', googleType: 'satellite' },
  { id: 'hybrid', label: 'Híbrido', googleType: 'hybrid' },
  { id: 'terrain', label: 'Relieve / Terreno', googleType: 'terrain' },
]

declare global {
  interface Window {
    __oasisMapsReady?: () => void
    google?: { maps: typeof google.maps }
  }
}

let mapsPromise: Promise<void> | null = null

function loadGoogleMaps(): Promise<void> {
  if (!googleMapsApiKey) return Promise.reject(new Error('Sin clave de Google Maps'))
  if (window.google?.maps?.places) return Promise.resolve()
  if (mapsPromise) return mapsPromise
  mapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-oasis-maps]')
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('No se pudo cargar Google Maps')))
      return
    }
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${googleMapsApiKey}&libraries=places&language=es&region=EC&v=weekly`
    script.async = true
    script.defer = true
    script.dataset.oasisMaps = '1'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('No se pudo cargar Google Maps'))
    document.head.appendChild(script)
  })
  return mapsPromise
}

const DEFAULT_CENTER = { lat: -0.180653, lng: -78.467838 }

export function LocationPicker({
  value,
  onChange,
  className,
  height = 320,
  radiusM,
  bathroomCircle,
  polygon,
  polygonMode,
  polygonClosed,
  onPolygonModeChange,
  onPolygonChange,
  onPolygonClosedChange,
  rotation,
  onRotationChange,
}: {
  value: LocationValue
  onChange: (next: LocationValue) => void
  className?: string
  height?: number
  radiusM?: number
  bathroomCircle?: { lat: number; lng: number; radiusM: number }
  /** Vértices del polígono exacto (lat/lng). */
  polygon?: GeoPoint[]
  /** Modo dibujo: cada toque agrega un vértice en lugar de mover el pin. */
  polygonMode?: boolean
  /** El polígono está cerrado (ya no se agregan más vértices). */
  polygonClosed?: boolean
  onPolygonModeChange?: (enabled: boolean) => void
  onPolygonChange?: (next: GeoPoint[]) => void
  onPolygonClosedChange?: (closed: boolean) => void
  /** Orientación guardada del cuadro/polígono (0–360°). */
  rotation?: number
  onRotationChange?: (value: number) => void
}) {
  const [mode, setMode] = useState<'loading' | 'places' | 'fallback'>(
    googleMapsApiKey ? 'loading' : 'fallback',
  )
  const [query, setQuery] = useState(value.name)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [layer, setLayer] = useState<MapLayer>('standard')
  const [zoomSignal, setZoomSignal] = useState(0)
  const focusZoomRef = useRef(18)
  const mapHostRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markerRef = useRef<google.maps.Marker | null>(null)
  const circleRef = useRef<google.maps.Circle | null>(null)
  const bathroomCircleRef = useRef<google.maps.Circle | null>(null)
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const valueRef = useRef(value)
  valueRef.current = value
  const radiusRef = useRef(radiusM)
  radiusRef.current = radiusM
  const bathroomRef = useRef(bathroomCircle)
  bathroomRef.current = bathroomCircle

  const [mapReady, setMapReady] = useState(false)
  const polygonShapeRef = useRef<google.maps.Polygon | null>(null)
  const polygonDataRef = useRef<GeoPoint[]>(polygon ?? [])
  polygonDataRef.current = polygon ?? []
  const polygonModeRef = useRef(false)
  polygonModeRef.current = !!polygonMode
  const polygonClosedRef = useRef(false)
  polygonClosedRef.current = !!polygonClosed
  const onPolygonChangeRef = useRef(onPolygonChange)
  onPolygonChangeRef.current = onPolygonChange
  const onPolygonClosedChangeRef = useRef(onPolygonClosedChange)
  onPolygonClosedChangeRef.current = onPolygonClosedChange
  const onPolygonModeChangeRef = useRef(onPolygonModeChange)
  onPolygonModeChangeRef.current = onPolygonModeChange
  const onRotationChangeRef = useRef(onRotationChange)
  onRotationChangeRef.current = onRotationChange

  const [rotationState, setRotationState] = useState(() => normalizeDegrees(rotation ?? 0))
  const rotationRef = useRef(rotationState)
  rotationRef.current = rotationState
  const [detecting, setDetecting] = useState(false)
  const [detectMode, setDetectMode] = useState(false)
  const detectModeRef = useRef(false)
  detectModeRef.current = detectMode
  const [detectInfo, setDetectInfo] = useState<string | null>(null)
  const dialRef = useRef<HTMLDivElement | null>(null)
  const [boxWidth, setBoxWidth] = useState(12)
  const [boxLength, setBoxLength] = useState(15)

  useEffect(() => {
    if (typeof rotation === 'number' && Number.isFinite(rotation)) {
      const next = normalizeDegrees(rotation)
      setRotationState(next)
      rotationRef.current = next
    }
  }, [rotation])

  useEffect(() => {
    const footprint = polygonFootprintM(polygon ?? [], rotationState)
    if (footprint.widthM > 0 && footprint.lengthM > 0) {
      setBoxWidth(Math.round(footprint.widthM))
      setBoxLength(Math.round(footprint.lengthM))
    }
  }, [polygon, rotationState])

  const addPolygonVertex = useCallback((lat: number, lng: number) => {
    if (polygonClosedRef.current) return
    onPolygonChangeRef.current?.([...polygonDataRef.current, { lat, lng }])
  }, [])

  const movePolygonVertex = useCallback((index: number, point: GeoPoint) => {
    const current = polygonDataRef.current
    if (index < 0 || index >= current.length) return
    onPolygonChangeRef.current?.(
      current.map((item, position) => (position === index ? { ...item, ...point } : item)),
    )
  }, [])

  const apply = useCallback(
    (patch: Partial<LocationValue>) => {
      const next = { ...valueRef.current, ...patch }
      onChange(next)
    },
    [onChange],
  )

  useEffect(() => {
    setQuery(value.name)
  }, [value.name])

  const setPoint = useCallback(
    (lat: number, lng: number, patch: Partial<LocationValue> = {}) => {
      const next = {
        ...valueRef.current,
        lat,
        lng,
        timezone: guessTimezone(lat, lng),
        ...patch,
      }
      onChange(next)
      if (markerRef.current) markerRef.current.setPosition({ lat, lng })
      if (circleRef.current) circleRef.current.setCenter({ lat, lng })
      if (mapRef.current) {
        mapRef.current.panTo({ lat, lng })
        if ((mapRef.current.getZoom() ?? 0) < 15) mapRef.current.setZoom(16)
      }
    },
    [onChange],
  )

  const focusPoint = useCallback((lat: number, lng: number, zoom = 18) => {
    focusZoomRef.current = zoom
    setZoomSignal((value) => value + 1)
    if (mapRef.current) {
      mapRef.current.setCenter({ lat, lng })
      mapRef.current.setZoom(zoom)
    }
  }, [])

  /** Detecta coordenadas decimales/DMS o un enlace de Google Maps, mueve el pin y rellena la dirección. */
  const applyParsedInput = useCallback(
    async (raw: string) => {
      const point = parseLatLngInput(raw) ?? (await resolveMapsInput(raw))
      if (!point) return false
      setError(null)
      setPoint(point.lat, point.lng)
      focusPoint(point.lat, point.lng, 18)
      setQuery(`${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`)
      const label = await reverseGeocode(point.lat, point.lng)
      if (label) {
        // Las coordenadas exactas se conservan; solo se completa calle/sector.
        setPoint(point.lat, point.lng, { address: label, name: valueRef.current.name || label })
        setQuery(valueRef.current.name || label)
      }
      return true
    },
    [focusPoint, setPoint],
  )

  const applyRotation = useCallback((nextValue: number) => {
    const next = normalizeDegrees(nextValue)
    const delta = ((next - rotationRef.current + 540) % 360) - 180
    const points = polygonDataRef.current
    if (points.length >= 3 && Math.abs(delta) > 1e-6) {
      onPolygonChangeRef.current?.(rotatePolygon(points, polygonCentroid(points), delta))
    }
    rotationRef.current = next
    setRotationState(next)
    onRotationChangeRef.current?.(next)
  }, [])

  const rebuildBox = useCallback((widthM: number, lengthM: number) => {
    const points = polygonDataRef.current
    const center =
      points.length >= 3
        ? polygonCentroid(points)
        : {
            lat: valueRef.current.lat || DEFAULT_CENTER.lat,
            lng: valueRef.current.lng || DEFAULT_CENTER.lng,
          }
    onPolygonChangeRef.current?.(
      rectanglePolygon(center, Math.max(2, widthM), Math.max(2, lengthM), rotationRef.current),
    )
    onPolygonClosedChangeRef.current?.(true)
  }, [])

  const runDetection = useCallback(
    async (lat: number, lng: number) => {
      setDetecting(true)
      setError(null)
      setDetectInfo(null)
      try {
        const result = await detectBuildingFootprint(lat, lng)
        onPolygonChangeRef.current?.(result.polygon)
        onPolygonClosedChangeRef.current?.(true)
        onPolygonModeChangeRef.current?.(true)
        const nextRotation = normalizeDegrees(result.rotationDeg)
        rotationRef.current = nextRotation
        setRotationState(nextRotation)
        onRotationChangeRef.current?.(nextRotation)
        setDetectInfo(
          `${result.source === 'osm-building' ? 'Huella catastral' : 'Cuadro inteligente'} · ${result.label} · ${Math.round(
            result.areaM2,
          ).toLocaleString('es-EC')} m²`,
        )
        setPoint(result.center.lat, result.center.lng)
        focusPoint(result.center.lat, result.center.lng, 19)
      } catch {
        setError('No se pudo detectar la vivienda en OSM. Dibuja el polígono manualmente.')
      } finally {
        setDetecting(false)
      }
    },
    [focusPoint, setPoint],
  )

  const rotateFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = dialRef.current?.getBoundingClientRect()
    if (!rect) return
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = event.clientX - cx
    const dy = event.clientY - cy
    if (Math.hypot(dx, dy) < 6) return
    applyRotation((Math.atan2(dx, -dy) * 180) / Math.PI)
  }

  useEffect(() => {
    if (!googleMapsApiKey) {
      setMode('fallback')
      return
    }
    let cancelled = false
    loadGoogleMaps()
      .then(() => {
        if (cancelled || !mapHostRef.current || !window.google?.maps) return
        setMode('places')
        const current = valueRef.current
        const center = current.lat && current.lng ? { lat: current.lat, lng: current.lng } : DEFAULT_CENTER
        const map = new window.google.maps.Map(mapHostRef.current, {
          center,
          zoom: current.lat ? 16 : 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          zoomControl: true,
          scaleControl: true,
          clickableIcons: false,
          // greedy = pinch-to-zoom con dos dedos y arrastre suave en móvil y escritorio.
          gestureHandling: 'greedy',
        })
        mapRef.current = map
        setMapReady(true)
        const marker = new window.google.maps.Marker({
          position: center,
          map,
          draggable: true,
          title: 'Ubicación de la empresa',
        })
        markerRef.current = marker

        const drawCircle = (target: { lat: number; lng: number }, radius: number, color: string) =>
          new window.google.maps.Circle({
            map,
            center: target,
            radius,
            strokeColor: color,
            strokeOpacity: 0.85,
            strokeWeight: 2,
            fillColor: color,
            fillOpacity: 0.12,
            editable: false,
            clickable: false,
          })

        if (typeof radiusRef.current === 'number') circleRef.current = drawCircle(center, radiusRef.current, '#10B981')
        if (bathroomRef.current) {
          bathroomCircleRef.current = drawCircle(
            { lat: bathroomRef.current.lat, lng: bathroomRef.current.lng },
            bathroomRef.current.radiusM,
            '#D97706',
          )
        }

        map.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (!event.latLng) return
          const lat = event.latLng.lat()
          const lng = event.latLng.lng()
          if (detectModeRef.current) {
            detectModeRef.current = false
            setDetectMode(false)
            void runDetection(lat, lng)
            return
          }
          if (polygonModeRef.current && !polygonClosedRef.current) {
            addPolygonVertex(lat, lng)
            return
          }
          setPoint(lat, lng, { address: valueRef.current.address || `Pin en ${lat.toFixed(5)}, ${lng.toFixed(5)}` })
        })

        marker.addListener('dragend', () => {
          const pos = marker.getPosition()
          if (!pos) return
          setPoint(pos.lat(), pos.lng())
        })

        if (searchInputRef.current) {
          const autocomplete = new window.google.maps.places.Autocomplete(searchInputRef.current, {
            fields: ['name', 'formatted_address', 'geometry', 'address_components'],
            types: ['establishment', 'geocode'],
          })
          autocomplete.bindTo('bounds', map)
          autocompleteRef.current = autocomplete
          autocomplete.addListener('place_changed', () => {
            const place = autocomplete.getPlace()
            if (!place.geometry?.location) {
              setError('Selecciona un resultado de la lista para fijar la ubicación.')
              return
            }
            const lat = place.geometry.location.lat()
            const lng = place.geometry.location.lng()
            const address = place.formatted_address || place.name || valueRef.current.address
            const name = place.name || valueRef.current.name
            setError(null)
            setPoint(lat, lng, { address, name })
          })
        }
      })
      .catch((err) => {
        if (cancelled) return
        console.warn(err)
        setMode('fallback')
      })

    return () => {
      cancelled = true
      if (autocompleteRef.current) {
        window.google?.maps.event.clearInstanceListeners(autocompleteRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const circle = circleRef.current
    if (!circle || typeof radiusM !== 'number') return
    circle.setRadius(radiusM)
    if (value.lat && value.lng) circle.setCenter({ lat: value.lat, lng: value.lng })
  }, [radiusM, value.lat, value.lng])

  useEffect(() => {
    const circle = bathroomCircleRef.current
    if (!circle || !bathroomCircle) return
    circle.setRadius(bathroomCircle.radiusM)
    circle.setCenter({ lat: bathroomCircle.lat, lng: bathroomCircle.lng })
  }, [bathroomCircle])

  useEffect(() => {
    const map = mapRef.current
    if (mode !== 'places' || !map || !mapReady || !window.google?.maps) return
    const gmaps = window.google.maps
    const points = polygon ?? []
    if (points.length === 0) {
      polygonShapeRef.current?.setMap(null)
      polygonShapeRef.current = null
      return
    }
    const paths = points.map((point) => ({ lat: point.lat, lng: point.lng }))
    if (!polygonShapeRef.current) {
      const shape = new gmaps.Polygon({
        map,
        paths,
        strokeColor: '#10B981',
        strokeOpacity: 0.95,
        strokeWeight: 3,
        fillColor: '#10B981',
        fillOpacity: 0.18,
        editable: !!polygonMode,
        draggable: false,
        clickable: false,
      })
      const syncFromShape = () => {
        const next: GeoPoint[] = []
        shape.getPath().forEach((position) => next.push({ lat: position.lat(), lng: position.lng() }))
        onPolygonChangeRef.current?.(next)
      }
      shape.addListener('set_at', syncFromShape)
      shape.addListener('insert_at', syncFromShape)
      polygonShapeRef.current = shape
    } else {
      polygonShapeRef.current.setPaths(paths)
      polygonShapeRef.current.setEditable(!!polygonMode)
    }
  }, [polygon, polygonMode, mode, mapReady])

  const changeLayer = (next: MapLayer) => {
    setLayer(next)
    const googleType = MAP_LAYERS.find((item) => item.id === next)?.googleType
    if (mapRef.current && googleType) {
      mapRef.current.setMapTypeId(googleType as google.maps.MapTypeId)
    }
  }

  const zoomBy = (delta: number) => {
    if (!mapRef.current) return
    mapRef.current.setZoom((mapRef.current.getZoom() ?? 16) + delta)
  }

  const locateMe = async () => {
    setLocating(true)
    setError(null)
    try {
      const coords = await requestGeolocation()
      setPoint(coords.lat, coords.lng)
    } catch {
      setError('No se pudo obtener tu ubicación actual. Marca el pin en el mapa.')
    } finally {
      setLocating(false)
    }
  }

  const polygonPoints = polygon ?? []
  const polygonArea = polygonAreaM2(polygonPoints)
  const canClosePolygon = polygonPoints.length >= 3 && !polygonClosed

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(event) => {
              const raw = event.target.value
              setQuery(raw)
              apply({ name: raw })
              if (parseLatLngInput(raw)) void applyParsedInput(raw)
            }}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData('text')
              if (parseLatLngInput(pasted)) {
                event.preventDefault()
                void applyParsedInput(pasted)
              }
            }}
            placeholder={
              mode === 'places'
                ? 'Nombre, dirección, coordenadas (-2.17, -79.92) o enlace de Google Maps…'
                : 'Nombre, coordenadas (-2.17 -79.92) o enlace de Google Maps…'
            }
            className="pl-9"
          />
        </div>
        <Button type="button" variant="secondary" onClick={() => void locateMe()} loading={locating}>
          <Crosshair className="h-4 w-4" />
          Mi ubicación (GPS)
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
          <Layers className="h-3.5 w-3.5" /> Vista del mapa
        </span>
        <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-surface2 p-1">
          {MAP_LAYERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => changeLayer(item.id)}
              aria-pressed={layer === item.id}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition',
                layer === item.id ? 'bg-surface text-content shadow-soft' : 'text-muted hover:text-content',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-muted">Pellizca con dos dedos para zoom · arrastra para moverte · toca para fijar la sede · pega coordenadas o un enlace de Google Maps</span>
      </div>

      {onPolygonChange && (
        <div className="rounded-xl border border-accent-green/25 bg-accent-green/5 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => void runDetection(value.lat || DEFAULT_CENTER.lat, value.lng || DEFAULT_CENTER.lng)}
              loading={detecting}
            >
              <Building2 className="h-3.5 w-3.5" />
              Detectar Vivienda / Edificio
            </Button>
            <Button
              type="button"
              size="sm"
              variant={detectMode ? 'primary' : 'secondary'}
              onClick={() => setDetectMode((current) => !current)}
              disabled={detecting}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {detectMode ? 'Toca el techo del mapa…' : 'Tocar techo en el mapa'}
            </Button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted">
            Consulta la huella real de <span className="font-semibold text-content">Overpass / OpenStreetMap</span>. Si el techo aún no está mapeado, se genera un cuadro inteligente de 12 m × 15 m alineado a la calle más cercana.
          </p>
          {detectInfo && (
            <p className="mt-2 rounded-lg border border-accent-green/25 bg-surface px-2.5 py-1.5 text-[10px] font-semibold text-accent-green">
              {detectInfo}
            </p>
          )}
        </div>
      )}

      {onPolygonChange && (
        <div className="rounded-xl border border-line bg-surface2 p-3">
          <Toggle
            checked={!!polygonMode}
            onChange={(enabled) => onPolygonModeChange?.(enabled)}
            label="Delimitar área exacta punto por punto (Polígono)"
            description="Activa el dibujo y toca el mapa para agregar vértices; arrástralos para ajustar. Con 3 o más puntos puedes cerrar el área."
          />
          {polygonMode && (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-green/30 bg-accent-green/10 px-2.5 py-1 font-semibold text-accent-green">
                  <Pentagon className="h-3.5 w-3.5" />
                  {polygonPoints.length} {polygonPoints.length === 1 ? 'vértice' : 'vértices'}
                </span>
                <span className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-content">
                  {polygonArea > 0 ? `${Math.round(polygonArea).toLocaleString('es-EC')} m²` : 'Área sin cerrar'}
                </span>
                <span
                  className={cn(
                    'rounded-full border px-2.5 py-1 font-semibold',
                    polygonClosed
                      ? 'border-accent-green/40 bg-accent-green/15 text-accent-green'
                      : 'border-accent-amber/40 bg-accent-amber/10 text-accent-amber',
                  )}
                >
                  {polygonClosed ? 'Cerrada' : 'En edición'}
                </span>
              </div>
              <p className="text-[10px] leading-relaxed text-muted">
                {polygonMode && !polygonClosed
                  ? 'Toca el mapa para sumar el siguiente vértice. Arrastra un vértice para corregirlo.'
                  : 'El área está cerrada. Reábrela para ajustar o arrastra los vértices para corregir bordes.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={polygonPoints.length === 0}
                  onClick={() => onPolygonChange(polygonPoints.slice(0, -1))}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Deshacer último
                </Button>
                {polygonClosed ? (
                  <Button type="button" size="sm" variant="secondary" onClick={() => onPolygonClosedChange?.(false)}>
                    <Pentagon className="h-3.5 w-3.5" />
                    Reabrir área
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canClosePolygon}
                    onClick={() => onPolygonClosedChange?.(true)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Cerrar área
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={polygonPoints.length === 0}
                  onClick={() => {
                    onPolygonChange([])
                    onPolygonClosedChange?.(false)
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Limpiar
                </Button>
              </div>

              {polygonPoints.length >= 3 && (
                <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="label">Orientación · girador 0°–360°</span>
                    <span className="rounded-md border border-line bg-surface2 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-green">
                      {Math.round(rotationState)}°
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      ref={dialRef}
                      onPointerDown={(event) => {
                        event.currentTarget.setPointerCapture(event.pointerId)
                        rotateFromPointer(event)
                      }}
                      onPointerMove={(event) => {
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) rotateFromPointer(event)
                      }}
                      className="relative h-24 w-24 shrink-0 cursor-grab touch-none rounded-full border border-line bg-surface2 active:cursor-grabbing"
                      role="slider"
                      aria-label="Girar orientación del cuadro"
                      aria-valuemin={0}
                      aria-valuemax={360}
                      aria-valuenow={Math.round(rotationState)}
                    >
                      <span className="pointer-events-none absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted" />
                      <span
                        className="pointer-events-none absolute left-1/2 top-1/2 h-10 w-[3px] origin-bottom rounded-full bg-accent-green"
                        style={{ transform: `translate(-50%, -100%) rotate(${rotationState}deg)` }}
                      />
                      <span className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 text-[9px] font-bold text-muted">
                        N
                      </span>
                    </div>
                    <div className="min-w-[170px] flex-1 space-y-2">
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={1}
                        value={Math.round(rotationState)}
                        onChange={(event) => applyRotation(Number(event.target.value))}
                        className="w-full"
                        aria-label="Ángulo de orientación"
                      />
                      <div className="grid grid-cols-4 gap-1.5">
                        {[-5, -1, 1, 5].map((delta) => (
                          <Button
                            key={delta}
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="px-0 text-[10px]"
                            onClick={() => applyRotation(rotationRef.current + delta)}
                          >
                            {delta > 0 ? `+${delta}°` : `${delta}°`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="label">Ancho (m)</span>
                      <Input
                        type="number"
                        min={2}
                        max={200}
                        value={boxWidth}
                        onChange={(event) => setBoxWidth(Number(event.target.value) || 0)}
                        onBlur={() => rebuildBox(boxWidth, boxLength)}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="label">Largo (m)</span>
                      <Input
                        type="number"
                        min={2}
                        max={300}
                        value={boxLength}
                        onChange={(event) => setBoxLength(Number(event.target.value) || 0)}
                        onBlur={() => rebuildBox(boxWidth, boxLength)}
                      />
                    </label>
                  </div>
                  <p className="text-[10px] leading-relaxed text-muted">
                    Arrastra las manijas verdes de cada esquina para ajustar el borde. La orientación se guarda con el polígono y se valida con Ray-Casting exacto.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-line bg-[#0b0e12]">
        {mode === 'places' ? (
          <div ref={mapHostRef} style={{ height }} className="w-full touch-none" />
        ) : (
          <SlippyMap
            lat={value.lat || DEFAULT_CENTER.lat}
            lng={value.lng || DEFAULT_CENTER.lng}
            selectedLat={value.lat}
            selectedLng={value.lng}
            onPick={(lat, lng) => setPoint(lat, lng)}
            height={height}
            radiusM={radiusM}
            bathroomCircle={bathroomCircle}
            layer={layer}
            zoomSignal={zoomSignal}
            targetZoom={focusZoomRef.current}
            polygon={polygon}
            polygonMode={polygonMode}
            polygonClosed={polygonClosed}
            onAddVertex={addPolygonVertex}
            onMoveVertex={movePolygonVertex}
            detectMode={detectMode}
            onDetectTap={(lat, lng) => {
              setDetectMode(false)
              void runDetection(lat, lng)
            }}
          />
        )}
        <div className="absolute right-3 top-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => void locateMe()}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface/95 text-accent-green shadow-soft backdrop-blur transition hover:text-content"
            aria-label="Ir a mi ubicación GPS"
            title="Mi ubicación GPS"
          >
            <Crosshair className="h-4 w-4" />
          </button>
          {mode === 'places' ? (
            <>
              <button type="button" onClick={() => zoomBy(1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface/95 text-content shadow-soft" aria-label="Acercar">
                <Plus className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => zoomBy(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface/95 text-content shadow-soft" aria-label="Alejar">
                <Minus className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
        {mode === 'fallback' && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-[11px] text-muted backdrop-blur">
            <MapPin className="h-3.5 w-3.5 text-accent-green" />
            Arrastra, pellizca o toca para fijar el pin exacto
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
          <p className="label">Dirección seleccionada</p>
          <p className="mt-1.5 min-h-[2.5rem] text-sm leading-relaxed text-content">
            {value.address || 'Sin dirección aún. Busca o marca un pin en el mapa.'}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface2 px-3.5 py-3">
          <div>
            <p className="label">Latitud</p>
            <p className="mt-1.5 font-mono text-xs text-content">{value.lat ? value.lat.toFixed(6) : '—'}</p>
          </div>
          <div>
            <p className="label">Longitud</p>
            <p className="mt-1.5 font-mono text-xs text-content">{value.lng ? value.lng.toFixed(6) : '—'}</p>
          </div>
          <div>
            <p className="label">Zona horaria</p>
            <p className="mt-1.5 truncate text-xs text-content">{value.timezone || '—'}</p>
          </div>
        </div>
      </div>

      {mode === 'fallback' && (
        <div className="space-y-1.5">
          <label className="label" htmlFor="address-manual">
            Dirección (manual / respaldo)
          </label>
          <Input
            id="address-manual"
            value={value.address}
            onChange={(event) => {
              const raw = event.target.value
              apply({ address: raw })
              if (parseLatLngInput(raw)) void applyParsedInput(raw)
            }}
            placeholder="Dirección, coordenadas (-2.17, -79.92) o enlace de Google Maps"
          />
        </div>
      )}

      {error && <p className="text-xs text-accent-red">{error}</p>}
    </div>
  )
}

/* ---------- Mapa interactivo de respaldo (sin clave de Google Maps) ---------- */

function latLngToWorld(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const size = 256 * 2 ** zoom
  const sin = Math.sin((lat * Math.PI) / 180)
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  }
}

function worldToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const size = 256 * 2 ** zoom
  const lng = (x / size) * 360 - 180
  const n = Math.PI - (2 * Math.PI * y) / size
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
  return { lat, lng }
}

function tileUrl(layer: MapLayer, z: number, x: number, y: number): string {
  const n = 2 ** z
  const wrapX = ((x % n) + n) % n
  if (layer === 'satellite' || layer === 'hybrid') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wrapX}`
  }
  if (layer === 'terrain') return `https://a.tile.opentopomap.org/${z}/${wrapX}/${y}.png`
  return `https://tile.openstreetmap.org/${z}/${wrapX}/${y}.png`
}

/** Etiquetas/nombres para el híbrido: Esri Reference (público, sin API key). */
function labelTileUrl(z: number, x: number, y: number): string {
  const n = 2 ** z
  const wrapX = ((x % n) + n) % n
  return `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${wrapX}`
}

function SlippyMap({
  lat,
  lng,
  selectedLat,
  selectedLng,
  onPick,
  height,
  radiusM,
  bathroomCircle,
  layer,
  zoomSignal,
  targetZoom,
  polygon,
  polygonMode,
  polygonClosed,
  onAddVertex,
  onMoveVertex,
  detectMode,
  onDetectTap,
}: {
  lat: number
  lng: number
  selectedLat?: number
  selectedLng?: number
  onPick: (lat: number, lng: number) => void
  height: number
  radiusM?: number
  bathroomCircle?: { lat: number; lng: number; radiusM: number }
  layer: MapLayer
  zoomSignal: number
  targetZoom: number
  polygon?: GeoPoint[]
  polygonMode?: boolean
  polygonClosed?: boolean
  onAddVertex?: (lat: number, lng: number) => void
  onMoveVertex?: (index: number, point: GeoPoint) => void
  detectMode?: boolean
  onDetectTap?: (lat: number, lng: number) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragVertexRef = useRef<{ index: number; pointerId: number } | null>(null)
  const [zoom, setZoom] = useState(16)
  const [center, setCenter] = useState({ lat, lng })
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<number | null>(null)
  const movedRef = useRef(false)
  const tapStartRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const centerRef = useRef(center)
  centerRef.current = center
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  useEffect(() => {
    setCenter({ lat, lng })
  }, [lat, lng])

  useEffect(() => {
    if (zoomSignal > 0) setZoom(Math.min(19, Math.max(3, Math.round(targetZoom))))
  }, [zoomSignal, targetZoom])

  const clampZoom = (value: number) => Math.min(19, Math.max(3, Math.round(value)))

  const panBy = (dx: number, dy: number) => {
    const world = latLngToWorld(centerRef.current.lat, centerRef.current.lng, zoomRef.current)
    const next = worldToLatLng(world.x - dx, world.y - dy, zoomRef.current)
    setCenter({ lat: Math.max(-85, Math.min(85, next.lat)), lng: next.lng })
  }

  const zoomAt = (factor: number) => {
    setZoom((current) => clampZoom(current + Math.log2(Math.max(0.1, factor))))
  }

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    zoomAt(event.deltaY < 0 ? 1.25 : 0.8)
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    movedRef.current = false
    tapStartRef.current = { x: event.clientX, y: event.clientY, t: Date.now() }
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()]
      pinchRef.current = Math.hypot(a.x - b.x, a.y - b.y)
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointersRef.current.get(event.pointerId)
    if (!previous) return
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (distance > 0 && pinchRef.current > 0) {
        zoomAt(distance / pinchRef.current)
        pinchRef.current = distance
        movedRef.current = true
      }
      return
    }
    const dx = event.clientX - previous.x
    const dy = event.clientY - previous.y
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      movedRef.current = true
      panBy(dx, dy)
    }
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const wasTap = !movedRef.current && tapStartRef.current && Date.now() - tapStartRef.current.t < 400
    pointersRef.current.delete(event.pointerId)
    if (pointersRef.current.size < 2) pinchRef.current = null
    if (wasTap && pointersRef.current.size === 0) {
      const rect = event.currentTarget.getBoundingClientRect()
      const world = latLngToWorld(centerRef.current.lat, centerRef.current.lng, zoomRef.current)
      const next = worldToLatLng(
        world.x + (event.clientX - rect.left - rect.width / 2),
        world.y + (event.clientY - rect.top - rect.height / 2),
        zoomRef.current,
      )
      if (detectMode && onDetectTap) {
        onDetectTap(next.lat, next.lng)
      } else if (polygonMode && !polygonClosed && onAddVertex) {
        onAddVertex(next.lat, next.lng)
      } else {
        onPick(next.lat, next.lng)
        setCenter(next)
      }
    }
    tapStartRef.current = null
  }

  const handleVertexDown = (event: ReactPointerEvent<HTMLDivElement>, index: number) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragVertexRef.current = { index, pointerId: event.pointerId }
  }

  const handleVertexMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragVertexRef.current
    if (!drag || drag.pointerId !== event.pointerId || !onMoveVertex) return
    event.stopPropagation()
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const world = latLngToWorld(centerRef.current.lat, centerRef.current.lng, zoomRef.current)
    const next = worldToLatLng(
      world.x + (event.clientX - rect.left - rect.width / 2),
      world.y + (event.clientY - rect.top - rect.height / 2),
      zoomRef.current,
    )
    onMoveVertex(drag.index, next)
  }

  const handleVertexUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragVertexRef.current?.pointerId === event.pointerId) {
      event.stopPropagation()
      dragVertexRef.current = null
    }
  }

  const world = latLngToWorld(center.lat, center.lng, zoom)
  const centerTileX = Math.floor(world.x / 256)
  const centerTileY = Math.floor(world.y / 256)
  const tiles: Array<{ key: string; x: number; y: number; tx: number; ty: number }> = []
  for (let dx = -3; dx <= 3; dx += 1) {
    for (let dy = -2; dy <= 2; dy += 1) {
      const tx = centerTileX + dx
      const ty = centerTileY + dy
      tiles.push({
        key: `${tx}-${ty}`,
        x: tx * 256 - world.x,
        y: ty * 256 - world.y,
        tx,
        ty,
      })
    }
  }

  const metersPerPixel = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** zoom
  const pinWorld = selectedLat && selectedLng ? latLngToWorld(selectedLat, selectedLng, zoom) : null
  const pinOffset = pinWorld ? { dx: pinWorld.x - world.x, dy: pinWorld.y - world.y } : null
  const circlePx = typeof radiusM === 'number' && radiusM > 0 ? (radiusM * 2) / metersPerPixel : 0
  const bathroomWorld = bathroomCircle ? latLngToWorld(bathroomCircle.lat, bathroomCircle.lng, zoom) : null
  const bathroomOffset = bathroomWorld ? { dx: bathroomWorld.x - world.x, dy: bathroomWorld.y - world.y } : null
  const bathroomPx = bathroomCircle ? (bathroomCircle.radiusM * 2) / metersPerPixel : 0
  const polygonOffsets = (polygon ?? []).map((point) => {
    const pointWorld = latLngToWorld(point.lat, point.lng, zoom)
    return { x: pointWorld.x - world.x, y: pointWorld.y - world.y }
  })
  const polygonPointsAttr = polygonOffsets
    .map((offset) => `${offset.x.toFixed(1)},${offset.y.toFixed(1)}`)
    .join(' ')

  return (
    <div
      ref={containerRef}
      className="relative w-full cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
      style={{ height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={handleWheel}
      role="application"
      aria-label="Mapa interactivo: arrastra, pellizca para zoom y toca para fijar el pin"
    >
      {tiles.map((tile) => (
        <img
          key={tile.key}
          src={tileUrl(layer, zoom, tile.tx, tile.ty)}
          alt=""
          draggable={false}
          className="pointer-events-none absolute left-1/2 top-1/2 h-[256px] w-[256px] max-w-none"
          style={{ transform: `translate(calc(-50% + ${tile.x}px), calc(-50% + ${tile.y}px))` }}
          loading="lazy"
        />
      ))}
      {layer === 'hybrid' &&
        tiles.map((tile) => (
          <img
            key={`label-${tile.key}`}
            src={labelTileUrl(zoom, tile.tx, tile.ty)}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 h-[256px] w-[256px] max-w-none opacity-90"
            style={{ transform: `translate(calc(-50% + ${tile.x}px), calc(-50% + ${tile.y}px))` }}
            loading="lazy"
          />
        ))}

      {bathroomOffset && bathroomPx > 0 && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full border-2 border-dashed border-accent-amber/80 bg-accent-amber/10"
          style={{
            width: bathroomPx,
            height: bathroomPx,
            transform: `translate(calc(-50% + ${bathroomOffset.dx}px), calc(-50% + ${bathroomOffset.dy}px))`,
          }}
        />
      )}
      {pinOffset && circlePx > 0 && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full border-2 border-accent-green/80 bg-accent-green/10"
          style={{
            width: circlePx,
            height: circlePx,
            transform: `translate(calc(-50% + ${pinOffset.dx}px), calc(-50% + ${pinOffset.dy}px))`,
          }}
        />
      )}
      {polygonOffsets.length > 0 && (
        <svg
          className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible"
          width={1}
          height={1}
          aria-hidden
        >
          {polygonOffsets.length >= 3 ? (
            <polygon
              points={polygonPointsAttr}
              fill={polygonClosed ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.10)'}
              stroke="#10B981"
              strokeWidth={2.5}
              strokeDasharray={polygonClosed ? undefined : '6 4'}
              strokeLinejoin="round"
            />
          ) : (
            <polyline
              points={polygonPointsAttr}
              fill="none"
              stroke="#10B981"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              strokeLinejoin="round"
            />
          )}
        </svg>
      )}
      {polygonOffsets.map((offset, index) => (
        <div
          key={`vertex-${index}`}
          role="button"
          tabIndex={0}
          aria-label={`Vértice ${index + 1}`}
          onPointerDown={(event) => handleVertexDown(event, index)}
          onPointerMove={handleVertexMove}
          onPointerUp={handleVertexUp}
          onPointerCancel={handleVertexUp}
          className="absolute left-1/2 top-1/2 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-accent-green shadow-soft"
          style={{
            transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
            cursor: 'grab',
          }}
          title="Arrastra para ajustar el vértice"
        >
          <span className="text-[8px] font-bold text-[#0D0F12]">{index + 1}</span>
        </div>
      ))}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full"
        style={
          pinOffset
            ? { transform: `translate(calc(-50% + ${pinOffset.dx}px), calc(-100% + ${pinOffset.dy}px))` }
            : undefined
        }
      >
        <MapPin className="h-9 w-9 fill-accent-green text-surface drop-shadow-lg" />
      </div>

      <div className="absolute right-3 top-14 flex flex-col gap-1.5">
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setZoom((current) => clampZoom(current + 1))}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface/95 text-content shadow-soft"
          aria-label="Acercar mapa"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setZoom((current) => clampZoom(current - 1))}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface/95 text-content shadow-soft"
          aria-label="Alejar mapa"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-2 right-3 rounded-md bg-black/45 px-1.5 py-0.5 text-[9px] text-white/85">
        {layer === 'satellite' || layer === 'hybrid' ? 'Esri World Imagery' : layer === 'terrain' ? 'OpenTopoMap' : '© OpenStreetMap'}
      </div>
    </div>
  )
}
