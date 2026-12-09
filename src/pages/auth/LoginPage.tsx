import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Chrome,
  Clock3,
  Layers,
  MapPinned,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { Button } from '../../components/ui/Button'
import { BrandMark } from '../../components/BrandMark'

const FEATURES = [
  {
    icon: Layers,
    title: 'Jerarquía multi-empresa',
    text: 'Un dueño, varias empresas, áreas y trabajadores en un árbol desplegable.',
  },
  {
    icon: MapPinned,
    title: 'Geocercas en metros',
    text: 'Perímetro principal y sub-zona de baño ajustables con porcentaje de pago.',
  },
  {
    icon: Clock3,
    title: 'Tiempo real',
    text: 'Tiempo efectivo, no trabajado y descansos sincronizados con Mi Camello.',
  },
  {
    icon: Wallet,
    title: 'Descuentos flexibles',
    text: 'Cobro directo o en cuotas elegidas por el trabajador en su app.',
  },
]

export function LoginPage() {
  const { user, signInWithGoogle, enterDemo, firebaseConfigured, loading } = useAuth()
  const { lang, toggleLang, t } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-accent-green" />
          Cargando Oasis…
        </div>
      </div>
    )
  }

  if (user) return <Navigate to="/" replace />

  const handleGoogle = async () => {
    setBusy(true)
    setError(null)
    try {
      await signInWithGoogle()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google. Inténtalo nuevamente.',
      )
    } finally {
      setBusy(false)
    }
  }

  const handleDemo = async () => {
    setBusy(true)
    setError(null)
    try {
      await enterDemo()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar la demostración.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <div className="pointer-events-none absolute inset-0">
        <div className="grid-fade absolute inset-0 opacity-40" />
        <div className="absolute -left-32 -top-32 h-[520px] w-[520px] rounded-full bg-accent-green/10 blur-[120px]" />
        <div className="absolute -bottom-40 right-0 h-[480px] w-[480px] rounded-full bg-accent-amber/10 blur-[120px]" />
      </div>

      <div className="relative mx-auto grid min-h-screen w-full max-w-7xl grid-cols-1 gap-10 px-6 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:px-10">
        <section className="flex flex-col justify-center">
          <div className="flex items-center justify-between">
            <BrandMark size={56} withWordmark />
            <span className="flex items-center gap-2">
              <button type="button" onClick={toggleLang} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-bold text-muted transition hover:text-content" aria-label="ES / EN">
                {lang === 'es' ? 'ES | EN' : 'EN | ES'}
              </button>
              <span className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-muted sm:flex">
                <ShieldCheck className="h-3.5 w-3.5 text-accent-green" />
                Panel empresarial
              </span>
            </span>
          </div>

          <div className="mt-12 max-w-xl">
            <p className="label text-accent-green">Negro · blanco hueso · ejecutivo</p>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-content sm:text-5xl">
              El oasis gerencial de <span className="text-accent-green">Mi Camello</span>.
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              Administra varias empresas, áreas y trabajadores desde un solo lugar. Controla
              perímetros, descansos, descuentos y alertas conectadas en tiempo real con la app del
              trabajador.
            </p>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="rounded-2xl border border-line bg-surface p-4 backdrop-blur"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface2 text-accent-green">
                  <feature.icon className="h-4 w-4" />
                </span>
                <p className="mt-3 text-sm font-semibold text-content">{feature.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{feature.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-muted">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
              Mismo proyecto Firebase
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
              Persistencia offline
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
              Android + Web
            </span>
          </div>
        </section>

        <section className="flex justify-center lg:justify-end">
          <div className="w-full max-w-md">
            <div className="card overflow-hidden">
              <div className="border-b border-line bg-surface2 px-6 py-5">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                  <Building2 className="h-3.5 w-3.5 text-accent-green" />
                  Acceso administrativo
                </div>
                <h2 className="mt-2 font-display text-xl font-semibold text-content">
                  Inicia sesión en tu oasis
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Usa tu cuenta de Google para administrar tus empresas y trabajadores.
                </p>
              </div>

              <div className="space-y-4 px-6 py-6">
                <Button
                  size="lg"
                  className="w-full"
                  onClick={handleGoogle}
                  loading={busy}
                  disabled={!firebaseConfigured}
                >
                  <Chrome className="h-4 w-4" />
                  {t('signInGoogle')}
                </Button>

                {!firebaseConfigured && (
                  <div className="rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-xs leading-relaxed text-muted">
                    <span className="font-semibold text-accent-amber">Firebase pendiente de configuración.</span>{' '}
                    La app incluye los valores reales de <span className="font-mono">google-services.json</span> por
                    defecto; si ves este aviso, revisa tu conexión e inténtalo de nuevo.
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-accent-red/25 bg-accent-red/5 px-3.5 py-3 text-xs leading-relaxed text-accent-red">
                    {error}
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                    o explora
                  </span>
                  <span className="h-px flex-1 bg-line" />
                </div>

                <Button variant="secondary" size="lg" className="w-full" onClick={handleDemo} loading={busy}>
                  <Users className="h-4 w-4" />
                  Entrar al modo demostración
                  <ArrowRight className="ml-auto h-4 w-4" />
                </Button>

                <div className="flex items-start gap-2 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
                  <MapPinned className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-green" />
                  Después de ingresar podrás activar la geolocalización para validar perímetros y
                  sedes sin bloquear el panel.
                </div>
              </div>
            </div>

            <p className="mt-4 text-center text-[10px] leading-relaxed text-muted">
              Podrás activar el uso de tu ubicación para la operación empresarial.
              <br />
              Oasis de Mi Camello · com.micamello.oasis
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
