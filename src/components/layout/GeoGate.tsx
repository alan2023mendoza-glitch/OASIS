import { useState } from 'react'
import { LocateFixed, MapPin, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'

export function GeoGate() {
  const { user, geoStatus, geoError, requestGeo, useDemoLocation } = useAuth()
  const [loading, setLoading] = useState(false)

  if (!user) return null

  const handleRequest = async () => {
    setLoading(true)
    await requestGeo()
    setLoading(false)
  }

  return (
    <Modal
      open={geoStatus !== 'granted'}
      onClose={() => undefined}
      dismissible={false}
      size="sm"
      title="Ubicación administrativa obligatoria"
      description="La cuenta administradora de Oasis de Mi Camello requiere acceso a la geolocalización para validar perímetros, geocercas y registrar la sede de tus empresas."
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-accent-amber/25 bg-accent-amber/5 p-4">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-amber/15 text-accent-amber">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-content">Permiso requerido</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Sin este permiso no es posible calcular el tiempo dentro y fuera del perímetro ni
              configurar la sub-zona de baño/descanso. El permiso se usa únicamente para la
              operación de tu cuenta empresarial.
            </p>
          </div>
        </div>

        {geoError && (
          <div className="rounded-xl border border-accent-red/25 bg-accent-red/5 px-3.5 py-3 text-xs leading-relaxed text-accent-red">
            {geoError}. Revisa los permisos del navegador o del dispositivo e inténtalo nuevamente.
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Button onClick={handleRequest} loading={loading} size="lg">
            <LocateFixed className="h-4 w-4" />
            Permitir mi ubicación
          </Button>
          {user.isDemo && (
            <Button variant="secondary" onClick={() => void useDemoLocation()} size="lg">
              <MapPin className="h-4 w-4" />
              Usar ubicación de demostración (Quito)
            </Button>
          )}
        </div>

        <p className="text-center text-[10px] leading-relaxed text-muted">
          Puedes administrar la ubicación exacta de cada sede dentro de la configuración de la
          empresa.
        </p>
      </div>
    </Modal>
  )
}
