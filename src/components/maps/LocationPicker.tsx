import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { Crosshair, MapPin, Search } from 'lucide-react'
import { googleMapsApiKey } from '../../lib/firebase'
import { guessTimezone } from '../../lib/geo'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import { cn } from '../../lib/utils'

export interface LocationValue {
  name: string
  address: string
  lat: number
  lng: number
  timezone: string
}

declare global {
  interface Window {
    __oasisMapsReady?: () => void
    google?: {
      maps: typeof google.maps
    }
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
}: {
  value: LocationValue
  onChange: (next: LocationValue) => void
  className?: string
  height?: number
  radiusM?: number
}) {
  const [mode, setMode] = useState<'loading' | 'places' | 'fallback'>(
    googleMapsApiKey ? 'loading' : 'fallback',
  )
  const [query, setQuery] = useState(value.name)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const mapHostRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const markerRef = useRef<google.maps.Marker | null>(null)
  const circleRef = useRef<google.maps.Circle | null>(null)
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const apply = useCallback(
    (patch: Partial<LocationValue>) => {
      const next = { ...value, ...patch }
      onChange(next)
    },
    [onChange, value],
  )

  useEffect(() => {
    setQuery(value.name)
  }, [value.name])

  const setPoint = useCallback(
    (lat: number, lng: number, patch: Partial<LocationValue> = {}) => {
      const next = {
        ...value,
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
    [onChange, value],
  )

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
        const center = value.lat && value.lng ? { lat: value.lat, lng: value.lng } : DEFAULT_CENTER
        const map = new window.google.maps.Map(mapHostRef.current, {
          center,
          zoom: value.lat ? 16 : 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
          styles: [
            { elementType: 'geometry', stylers: [{ color: '#1b1f26' }] },
            { elementType: 'labels.text.stroke', stylers: [{ color: '#14171c' }] },
            { elementType: 'labels.text.fill', stylers: [{ color: '#9aa3af' }] },
            { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#9aa3af' }] },
            { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#18211d' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2f38' }] },
            { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#14171c' }] },
            { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3f49' }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e141a' }] },
            { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#1f242c' }] },
          ],
        })
        mapRef.current = map
        const marker = new window.google.maps.Marker({
          position: center,
          map,
          draggable: true,
          title: 'Ubicación de la empresa',
        })
        markerRef.current = marker

        if (typeof radiusM === 'number') {
          const circle = new window.google.maps.Circle({
            map,
            center,
            radius: radiusM,
            strokeColor: '#10B981',
            strokeOpacity: 0.85,
            strokeWeight: 2,
            fillColor: '#10B981',
            fillOpacity: 0.12,
            editable: false,
            clickable: false,
          })
          circleRef.current = circle
        }

        map.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (!event.latLng) return
          const lat = event.latLng.lat()
          const lng = event.latLng.lng()
          setPoint(lat, lng, { address: value.address || `Pin en ${lat.toFixed(5)}, ${lng.toFixed(5)}` })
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
            const address = place.formatted_address || place.name || value.address
            const name = place.name || value.name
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
    circle.setCenter({ lat: value.lat, lng: value.lng })
  }, [radiusM, value.lat, value.lng])

  const locateMe = async () => {
    if (!('geolocation' in navigator)) {
      setError('Geolocalización no disponible en este navegador.')
      return
    }
    setLocating(true)
    setError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPoint(pos.coords.latitude, pos.coords.longitude)
        setLocating(false)
      },
      () => {
        setError('No se pudo obtener tu ubicación actual.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 12000 },
    )
  }

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              apply({ name: event.target.value })
            }}
            placeholder={
              mode === 'places'
                ? 'Busca el nombre de tu empresa o dirección…'
                : 'Nombre de la empresa (referencia) — marca el pin en el mapa'
            }
            className="pl-9"
          />
        </div>
        <Button type="button" variant="secondary" onClick={locateMe} loading={locating}>
          <Crosshair className="h-4 w-4" />
          Mi ubicación
        </Button>
      </div>

      {mode !== 'places' && (
        <div className="rounded-xl border border-accent-amber/20 bg-accent-amber/5 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
          <span className="font-semibold text-accent-amber">Mapa interactivo de respaldo.</span>{' '}
          {googleMapsApiKey
            ? 'Cargando Google Places… si no carga, puedes marcar el pin exacto en el mapa.'
            : 'No hay clave de Google Maps configurada; marca el pin exacto en el mapa para fijar la sede.'}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-[#0b0e12]">
        {mode === 'places' ? (
          <div ref={mapHostRef} style={{ height }} className="w-full" />
        ) : (
          <FallbackMap
            lat={value.lat || DEFAULT_CENTER.lat}
            lng={value.lng || DEFAULT_CENTER.lng}
            onPick={(lat, lng) => setPoint(lat, lng)}
            height={height}
            radiusM={radiusM}
          />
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
            onChange={(event) => apply({ address: event.target.value })}
            placeholder="Ej. Av. Amazonas N34-120, Quito"
          />
        </div>
      )}

      {error && <p className="text-xs text-accent-red">{error}</p>}
    </div>
  )
}

function FallbackMap({
  lat,
  lng,
  onPick,
  height,
  radiusM,
}: {
  lat: number
  lng: number
  onPick: (lat: number, lng: number) => void
  height: number
  radiusM?: number
}) {
  const size = 0.045
  const minLat = lat - size
  const maxLat = lat + size
  const minLng = lng - size
  const maxLng = lng + size
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${lat}%2C${lng}`

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const xRatio = (event.clientX - rect.left) / rect.width
    const yRatio = (event.clientY - rect.top) / rect.height
    const nextLng = minLng + xRatio * (maxLng - minLng)
    const nextLat = maxLat - yRatio * (maxLat - minLat)
    onPick(nextLat, nextLng)
  }

  return (
    <div className="relative" style={{ height }}>
      <iframe
        title="Mapa de ubicación"
        src={src}
        className="h-full w-full border-0 grayscale-[0.2] contrast-[1.05]"
        loading="lazy"
      />
      <button
        type="button"
        onClick={handleClick}
        className="absolute inset-0 cursor-crosshair bg-transparent"
        aria-label="Marcar ubicación en el mapa"
        title="Haz clic para fijar el pin"
      />
      {typeof radiusM === 'number' && radiusM > 0 && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent-green/70 bg-accent-green/10"
          style={{
            width: Math.min(Math.max(radiusM * 0.12, 14), height * 1.4),
            height: Math.min(Math.max(radiusM * 0.12, 14), height * 1.4),
          }}
        />
      )}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] text-muted backdrop-blur">
        <MapPin className="h-3.5 w-3.5 text-accent-green" />
        Clic en el mapa para fijar el pin exacto
      </div>
    </div>
  )
}
