import { useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock4,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { LocationPicker, type LocationValue } from '../components/maps/LocationPicker'
import { Field, Input, Select } from '../components/ui/Field'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { createCompany } from '../lib/services'
import { resolvePlan } from '../lib/plans'
import { guessTimezone } from '../lib/geo'
import { timezoneList } from '../lib/utils'

export function RegisterCompanyPage() {
  const { user, coordinates } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const baseLat = coordinates?.lat ?? -0.180653
  const baseLng = coordinates?.lng ?? -78.467838

  const [name, setName] = useState('')
  const [email, setEmail] = useState(user?.email ?? '')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState<LocationValue>({
    name: '',
    address: '',
    lat: baseLat,
    lng: baseLng,
    timezone: guessTimezone(baseLat, baseLng),
  })
  const [timezone, setTimezone] = useState(location.timezone)
  const [busy, setBusy] = useState(false)

  const plan = useMemo(() => resolvePlan(email), [email])

  const updateLocation = (next: LocationValue) => {
    setLocation(next)
    setTimezone(next.timezone)
  }

  const submit = async () => {
    if (!name.trim()) {
      toast.error('Falta el nombre', 'Escribe el nombre comercial de tu empresa.')
      return
    }
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error('Correo inválido', 'Usa un correo válido para determinar tu plan y verificación.')
      return
    }
    if (!location.address.trim()) {
      toast.error('Falta la ubicación', 'Busca tu empresa o escribe la dirección y marca el pin.')
      return
    }
    if (!user) return

    setBusy(true)
    try {
      const company = await createCompany(user.uid, {
        name,
        contactEmail: email,
        phone,
        address: location.address,
        lat: location.lat,
        lng: location.lng,
        timezone,
      })
      toast.success(
        'Empresa registrada en stand-by',
        'Los datos quedaron guardados. Verifica la empresa para emitir códigos activos.',
      )
      navigate(`/companies/${company.id}`)
    } catch (error) {
      toast.error('No se pudo registrar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition hover:text-content"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al panel
          </Link>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-content sm:text-3xl">
            Registrar mi empresa
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Completa los datos de tu negocio y fija la sede exacta en el mapa. El plan y el límite de
            trabajadores se determinan automáticamente por el dominio del correo.
          </p>
        </div>
        <Badge tone="amber" dot>
          Alta en verificación · stand-by
        </Badge>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface2 text-accent-green">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-content">Datos de la empresa</p>
              <p className="text-[11px] text-muted">Identidad, contacto y ubicación de la sede</p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Nombre de la empresa" htmlFor="company-name" className="sm:col-span-2">
              <Input
                id="company-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setLocation((current) => ({ ...current, name: event.target.value }))
                }}
                placeholder="Ej. Café del Valle"
                autoFocus
              />
            </Field>
            <Field label="Correo de la empresa" htmlFor="company-email" hint="define tu plan">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  id="company-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="gerencia@empresa.com"
                  className="pl-9"
                />
              </div>
            </Field>
            <Field label="Teléfono" htmlFor="company-phone" hint="opcional">
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input
                  id="company-phone"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+593 99 000 0000"
                  className="pl-9"
                />
              </div>
            </Field>
          </div>

          <div className="mt-6">
            <div className="mb-2 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-accent-green" />
              <p className="text-sm font-semibold text-content">Ubicación de la sede</p>
            </div>
            <p className="mb-3 text-[11px] leading-relaxed text-muted">
              Busca tu empresa con Google Maps / Places o marca el pin exacto en el mapa interactivo.
              La dirección, latitud, longitud y zona horaria se completan automáticamente.
            </p>
            <LocationPicker value={location} onChange={updateLocation} height={340} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Zona horaria" htmlFor="company-tz">
                <Select
                  id="company-tz"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                >
                  {Array.from(new Set([timezone, ...timezoneList()])).map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Dirección confirmada" htmlFor="company-address">
                <Input
                  id="company-address"
                  value={location.address}
                  onChange={(event) => setLocation((current) => ({ ...current, address: event.target.value }))}
                  placeholder="Dirección de la sede"
                />
              </Field>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="max-w-md text-[11px] leading-relaxed text-muted">
              Al guardar, la empresa queda en <span className="font-semibold text-accent-amber">stand-by</span>{' '}
              hasta que el sistema valide su creación formal. No se emiten códigos activos mientras
              tanto.
            </p>
            <div className="flex items-center gap-2">
              <Link to="/">
                <Button variant="ghost">Cancelar</Button>
              </Link>
              <Button onClick={submit} loading={busy} size="lg">
                <Building2 className="h-4 w-4" />
                Registrar empresa
              </Button>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="label">Plan detectado</p>
                <p className="mt-1 font-display text-lg font-semibold text-content">{plan.label}</p>
              </div>
              <Badge tone={plan.tier === 'corporate' ? 'violet' : plan.tier === 'edu' ? 'blue' : 'neutral'}>
                {plan.badge}
              </Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">{plan.description}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-line bg-surface2 p-3">
                <Users className="h-4 w-4 text-accent-green" />
                <p className="mt-2 font-display text-xl font-semibold text-content">
                  {plan.workerLimit}
                </p>
                <p className="text-[10px] text-muted">trabajadores</p>
              </div>
              <div className="rounded-xl border border-line bg-surface2 p-3">
                <Clock4 className="h-4 w-4 text-accent-amber" />
                <p className="mt-2 font-display text-xl font-semibold text-content">Stand-by</p>
                <p className="text-[10px] text-muted">hasta verificación</p>
              </div>
            </div>
            <div className="mt-3 space-y-1.5 text-[11px] text-muted">
              <p className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
                Datos guardados de inmediato
              </p>
              <p className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
                Sin emisión de códigos en stand-by
              </p>
              <p className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-accent-green" />
                Activación según dominio de correo
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent-amber" />
              <p className="text-sm font-semibold text-content">Límites por plan</p>
            </div>
            <div className="mt-3 space-y-2 text-[11px]">
              <div className="rounded-xl border border-line bg-surface2 px-3 py-2.5">
                <p className="font-semibold text-content">Personal / común</p>
                <p className="text-muted">@gmail.com, @hotmail.com… · 50 trabajadores</p>
              </div>
              <div className="rounded-xl border border-line bg-surface2 px-3 py-2.5">
                <p className="font-semibold text-content">Universitario / institucional</p>
                <p className="text-muted">@*.edu.ec · 150 trabajadores</p>
              </div>
              <div className="rounded-xl border border-line bg-surface2 px-3 py-2.5">
                <p className="font-semibold text-content">Corporativo</p>
                <p className="text-muted">Dominio propio · 500 trabajadores multi-sucursal</p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
