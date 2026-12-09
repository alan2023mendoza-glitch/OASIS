import { useState } from 'react'
import { LocateFixed, MapPin, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../ui/Button'

export function GeoGate() {
  const { user, geoStatus, geoError, requestGeo, useDemoLocation } = useAuth()
  const [loading, setLoading] = useState(false)
  const [hidden, setHidden] = useState(false)

  if (!user || geoStatus === 'granted' || hidden) return null

  const handleRequest = async () => {
    setLoading(true)
    await requestGeo()
    setLoading(false)
  }

  return (
    <aside
      role="status"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl rounded-2xl border border-accent-amber/30 bg-surface p-4 shadow-panel sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[420px]"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-amber/15 text-accent-amber">
          <MapPin className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-content">Activa tu ubicación cuando quieras</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Ya puedes usar el panel. La geolocalización se usará para validar perímetros,
            geocercas y la sede de tus empresas.
          </p>
          {geoError && (
            <p className="mt-2 rounded-lg border border-accent-red/25 bg-accent-red/5 px-2.5 py-2 text-[11px] leading-relaxed text-accent-red">
              {geoError}. Revisa los permisos del dispositivo e inténtalo nuevamente.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={handleRequest} loading={loading} size="sm">
              <LocateFixed className="h-3.5 w-3.5" />
              Permitir ubicación
            </Button>
            {user.isDemo && (
              <Button variant="secondary" onClick={() => void useDemoLocation()} size="sm">
                <MapPin className="h-3.5 w-3.5" />
                Ubicación demo
              </Button>
            )}
            <Button variant="ghost" onClick={() => setHidden(true)} size="sm">
              Ahora no
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHidden(true)}
          className="rounded-lg p-1.5 text-muted transition hover:bg-surface2 hover:text-content"
          aria-label="Ocultar aviso de ubicación"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
