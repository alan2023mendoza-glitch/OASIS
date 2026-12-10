import { useEffect, useState } from 'react'
import { Download, Share, PlusSquare, Smartphone, X } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isIOS, setIsIOS] = useState(false)
  const [isStandalone, setIsStandalone] = useState(true)
  const [showIOSModal, setShowIOSModal] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    // Verificar si ya está en modo standalone (PWA instalada)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true

    setIsStandalone(standalone)
    if (standalone) return

    // Detectar iOS / iPadOS
    const userAgent = window.navigator.userAgent.toLowerCase()
    const iosDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    setIsIOS(iosDevice)

    // Capturar el evento nativo de instalación en Android / Chromium
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }

    const handleAppInstalled = () => {
      setIsStandalone(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  // Si ya está instalada o fue descartada en la sesión, no mostrar nada
  if (isStandalone || dismissed) {
    return null
  }

  // En Android solo mostramos si hay prompt disponible; en iOS mostramos la opción con guía
  const canInstall = Boolean(deferredPrompt) || isIOS

  if (!canInstall) {
    return null
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        setIsStandalone(true)
      }
      setDeferredPrompt(null)
    } else if (isIOS) {
      setShowIOSModal(true)
    }
  }

  return (
    <>
      <div className="relative flex flex-col gap-3 rounded-2xl border border-accent-green/30 bg-gradient-to-r from-surface2 via-surface to-surface2 p-3.5 shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-green/10 text-accent-green">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-content">
              Instalar Oasis en tu teléfono
              <span className="rounded-full bg-accent-green/20 px-1.5 py-0.5 text-[9px] font-bold text-accent-green">
                PWA
              </span>
            </p>
            <p className="text-[11px] text-muted">
              {isIOS
                ? 'Agrega la app a tu pantalla de inicio para acceso instantáneo y modo sin conexión.'
                : 'Instálala como app nativa: abre al instante en modo avión con Firestore offline.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <Button
            size="sm"
            onClick={handleInstallClick}
            className="h-8 gap-1.5 px-3 text-xs font-semibold shadow-sm"
          >
            <Download className="h-3.5 w-3.5" />
            Instalar App
          </Button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Cerrar aviso"
            className="rounded-lg p-1 text-muted transition hover:bg-surface3 hover:text-content"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Modal de guía visual de 2 pasos para iPhone / iPad */}
      <Modal
        open={showIOSModal}
        onClose={() => setShowIOSModal(false)}
        size="sm"
        title="Instalar Oasis en iPhone / iPad"
        description="Sigue estos 2 sencillos pasos en Safari para tener Oasis como app nativa:"
        footer={
          <Button variant="secondary" onClick={() => setShowIOSModal(false)}>
            Entendido
          </Button>
        }
      >
        <div className="space-y-3.5 py-1">
          <div className="flex items-start gap-3 rounded-xl border border-line bg-surface2 p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface font-display text-xs font-bold text-accent-green">
              1
            </div>
            <div className="text-xs">
              <p className="font-semibold text-content">Toca el botón Compartir</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-muted">
                En la barra inferior de Safari, toca el ícono{' '}
                <span className="inline-flex items-center rounded border border-line bg-surface px-1.5 py-0.5 font-semibold text-content">
                  <Share className="mr-1 h-3 w-3 text-accent-green" /> Compartir ⬆️
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-line bg-surface2 p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface font-display text-xs font-bold text-accent-green">
              2
            </div>
            <div className="text-xs">
              <p className="font-semibold text-content">Agregar a pantalla de inicio</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-muted">
                Desplaza hacia abajo y selecciona{' '}
                <span className="inline-flex items-center rounded border border-line bg-surface px-1.5 py-0.5 font-semibold text-content">
                  <PlusSquare className="mr-1 h-3 w-3 text-accent-green" /> Agregar a pantalla de inicio
                </span>
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-muted">
            ¡Listo! Oasis aparecerá en tu pantalla de inicio como una aplicación independiente, a pantalla completa y con soporte offline.
          </p>
        </div>
      </Modal>
    </>
  )
}
