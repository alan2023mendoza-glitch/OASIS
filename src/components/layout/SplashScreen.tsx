import { useEffect, useState } from 'react'
import { BrandMark } from '../BrandMark'
import { cn } from '../../lib/utils'

interface SplashScreenProps {
  /** Duración total máxima de la animación (ms). Por defecto 1100 ≤ 1.2s. */
  durationMs?: number
  /** Si es true, no se auto-cierra (fallback mientras Auth resuelve, sin texto blanco). */
  persist?: boolean
  onFinish?: () => void
}

/**
 * Pantalla de presentación tipo banca móvil: fondo oscuro ejecutivo #0D0F12,
 * imagotipo con resplandor esmeralda, logotipo OASIS + "para tu Camello" con
 * scale-in + fade-up y barra de pulso sutil de 1.1s. Nunca espera red: se
 * cierra sola al terminar la animación, incluso sin conexión (modo avión).
 */
export function SplashScreen({ durationMs = 1100, persist = false, onFinish }: SplashScreenProps) {
  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    if (persist) return
    const total = Math.min(Math.max(durationMs, 300), 1200)
    const fadeAt = Math.max(0, total - 180)
    const t1 = window.setTimeout(() => setLeaving(true), fadeAt)
    const t2 = window.setTimeout(() => {
      setGone(true)
      onFinish?.()
    }, total)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
    // onFinish es estable en el uso actual (setState del padre); no reiniciar por él.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durationMs, persist])

  if (gone) return null

  return (
    <div
      className={cn(
        'fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0D0F12] transition-opacity duration-200',
        leaving ? 'pointer-events-none opacity-0' : 'opacity-100',
      )}
      role="status"
      aria-label="Oasis de Mi Camello"
      style={{
        backgroundImage:
          'radial-gradient(560px 320px at 50% 38%, rgba(16,185,129,0.16), transparent 65%), radial-gradient(700px 420px at 50% 115%, rgba(16,185,129,0.07), transparent 60%)',
      }}
    >
      <div className="splash-scale-in flex flex-col items-center">
        <div
          style={{
            filter: 'drop-shadow(0 0 26px rgba(16,185,129,0.55)) drop-shadow(0 10px 28px rgba(0,0,0,0.6))',
          }}
        >
          <BrandMark size={104} />
        </div>
      </div>

      <div className="splash-fade-up mt-7 flex flex-col items-center text-center">
        <p className="font-display text-[2rem] font-extrabold leading-none tracking-[0.34em] text-[#F4F4F0]">
          OASIS
        </p>
        <p className="mt-2 text-sm font-medium tracking-[0.08em] text-[#10B981]">para tu Camello</p>
      </div>

      <div className="mt-10 h-[3px] w-32 overflow-hidden rounded-full bg-[#232830]">
        <div className="splash-pulse-bar h-full rounded-full bg-[#10B981]" />
      </div>
    </div>
  )
}
