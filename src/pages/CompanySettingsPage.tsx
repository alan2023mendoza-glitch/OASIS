import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  Clock4,
  Edit3,
  Layers,
  MapPin,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useCompanyContext } from './CompanyLayout'
import { WhatsAppAutomationPanel } from '../components/whatsapp/WhatsAppAutomationPanel'
import { useLanguage } from '../context/LanguageContext'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Field, Input, Textarea } from '../components/ui/Field'
import { Badge, CompanyStatusBadge, PlanBadge } from '../components/ui/Badge'
import { Toggle } from '../components/ui/Toggle'
import { Modal } from '../components/ui/Modal'
import { LocationPicker, type LocationValue } from '../components/maps/LocationPicker'
import { AddAreaModal } from '../components/tree/CompanyModals'
import {
  defaultCompanySettings,
  deleteArea,
  deleteCompany,
  saveCompanySettings,
  updateArea,
  updateCompany,
  verifyCompany,
} from '../lib/services'
import { formatDate , isTerminatedStatus} from '../lib/utils'
import type { Area, CompanySettings, GeoPoint, GeofenceMode } from '../lib/types'

export function CompanySettingsPage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const toast = useToast()
  const navigate = useNavigate()
  const { t } = useLanguage()
  const bundle = getBundle(company.id)

  const [form, setForm] = useState<CompanySettings>(
    () => bundle.settings ?? defaultCompanySettings(company),
  )
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [areaModalOpen, setAreaModalOpen] = useState(false)
  const [editingArea, setEditingArea] = useState<Area | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [deletingArea, setDeletingArea] = useState<Area | null>(null)
  const [areaBusy, setAreaBusy] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteSafety, setDeleteSafety] = useState(false)
  const [deletingCompany, setDeletingCompany] = useState(false)
  const [polygon, setPolygon] = useState<GeoPoint[]>(company.geofencePolygon ?? [])
  const [polygonMode, setPolygonMode] = useState(company.geofenceMode === 'polygon')
  const [polygonClosed, setPolygonClosed] = useState((company.geofencePolygon?.length ?? 0) >= 3)
  const [polygonRotation, setPolygonRotation] = useState(company.geofenceRotation ?? 0)

  const settingsStamp = bundle.settings?.updatedAt

  useEffect(() => {
    if (bundle.settings) {
      setForm(bundle.settings)
      setDirty(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id, settingsStamp])

  useEffect(() => {
    setPolygon(company.geofencePolygon ?? [])
    setPolygonMode(company.geofenceMode === 'polygon')
    setPolygonClosed((company.geofencePolygon?.length ?? 0) >= 3)
    setPolygonRotation(company.geofenceRotation ?? 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id, company.updatedAt])

  const effectiveGeofenceMode: GeofenceMode =
    polygonMode && polygon.length >= 3 ? 'polygon' : 'radius'

  const deleteNameMatches =
    deleteConfirmText.trim().toLowerCase() === company.name.trim().toLowerCase()
  const deleteArmed = deleteNameMatches && deleteSafety

  const patch = (next: Partial<CompanySettings>) => {
    setForm((current) => ({ ...current, ...next }))
    setDirty(true)
  }

  const patchBathroom = (next: Partial<CompanySettings['bathroom']>) => {
    setForm((current) => ({ ...current, bathroom: { ...current.bathroom, ...next } }))
    setDirty(true)
  }

  const centerValue: LocationValue = useMemo(
    () => ({
      name: company.name,
      address: company.address,
      lat: form.centerLat,
      lng: form.centerLng,
      timezone: company.timezone,
    }),
    [company, form.centerLat, form.centerLng],
  )

  const bathroomValue: LocationValue = useMemo(
    () => ({
      name: 'Zona de baño / descanso',
      address: '',
      lat: form.bathroom.lat,
      lng: form.bathroom.lng,
      timezone: company.timezone,
    }),
    [company.timezone, form.bathroom.lat, form.bathroom.lng],
  )

  const bathroomPolygon = form.bathroom.geofencePolygon ?? []
  const bathroomPolygonMode = form.bathroom.geofenceMode === 'polygon'
  const bathroomPolygonClosed = bathroomPolygon.length >= 3
  const bathroomRotation = form.bathroom.geofenceRotation ?? 0

  const save = async () => {
    setSaving(true)
    try {
      await saveCompanySettings(company.id, form)
      await updateCompany(company.id, {
        geofenceMode: effectiveGeofenceMode,
        geofencePolygon: polygon,
        geofenceRotation: polygonRotation,
      })
      setDirty(false)
      toast.success('Configuración guardada', 'Geocercas y reglas actualizadas en tiempo real.')
    } catch (error) {
      toast.error('No se pudo guardar', error instanceof Error ? error.message : undefined)
    } finally {
      setSaving(false)
    }
  }

  const handleVerify = async () => {
    setVerifying(true)
    try {
      const result = await verifyCompany(company)
      toast.success('Empresa verificada', `${result.codesIssued} código(s) emitidos.`)
    } catch (error) {
      toast.error('No se pudo verificar', error instanceof Error ? error.message : undefined)
    } finally {
      setVerifying(false)
    }
  }

  const startEditArea = (area: Area) => {
    setEditingArea(area)
    setEditName(area.name)
    setEditDescription(area.description ?? '')
  }

  const saveArea = async () => {
    if (!editingArea) return
    if (!editName.trim()) {
      toast.error('Nombre requerido')
      return
    }
    setAreaBusy(true)
    try {
      await updateArea(company.id, editingArea.id, {
        name: editName,
        description: editDescription,
      })
      toast.success('Área actualizada')
      setEditingArea(null)
    } catch (error) {
      toast.error('No se pudo actualizar', error instanceof Error ? error.message : undefined)
    } finally {
      setAreaBusy(false)
    }
  }

  const confirmDeleteCompany = async () => {
    if (!deleteArmed) {
      toast.error(
        'Confirmación requerida',
        'Escribe el nombre exacto de la empresa y marca la casilla de seguridad.',
      )
      return
    }
    setDeletingCompany(true)
    try {
      await deleteCompany(company.id)
      toast.success('Empresa eliminada', `${company.name} y sus áreas fueron eliminadas y los miembros desvinculados.`)
      navigate('/', { replace: true })
    } catch (error) {
      toast.error('No se pudo eliminar', error instanceof Error ? error.message : undefined)
    } finally {
      setDeletingCompany(false)
    }
  }

  const confirmDeleteArea = async () => {
    if (!deletingArea) return
    const withMembers = bundle.members.some(
      (member) => member.areaId === deletingArea.id && !isTerminatedStatus(member.status),
    )
    if (withMembers) {
      toast.error('Área con trabajadores', 'Mueve o da de baja a los trabajadores antes de eliminar el área.')
      setDeletingArea(null)
      return
    }
    setAreaBusy(true)
    try {
      await deleteArea(company.id, deletingArea.id)
      toast.success('Área eliminada')
      setDeletingArea(null)
    } catch (error) {
      toast.error('No se pudo eliminar', error instanceof Error ? error.message : undefined)
    } finally {
      setAreaBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="w-full break-words font-display text-lg font-semibold leading-snug text-content">{t('settings')} de empresa</h2>
          <p className="text-[11px] text-muted">
            Perímetro, sub-zona de descanso, faltas y automatizaciones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <Badge tone="amber" dot>Cambios sin guardar</Badge>}
          <Button onClick={save} loading={saving} disabled={!dirty}>
            Guardar cambios
          </Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[0.72fr_1.28fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-accent-green" />
                <p className="text-sm font-semibold text-content">Datos y plan</p>
              </div>
              <CompanyStatusBadge status={company.status} />
            </div>
            <div className="mt-3 space-y-2 text-[11px]">
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">Correo</span>
                <span className="truncate font-medium text-content">{company.contactEmail}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">Plan</span>
                <PlanBadge tier={company.planTier} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">Límite</span>
                <span className="font-semibold text-content">{company.workerLimit} trabajadores</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">{t('hourlyRate')}</span>
                <span className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    step="0.25"
                    value={form.hourlyRate ?? 5}
                    onChange={(event) => patch({ hourlyRate: Number(event.target.value) || 0 })}
                    className="w-20 px-2 py-1 text-right"
                    aria-label="Valor por hora"
                  />
                  <span className="text-[10px] text-muted">USD</span>
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">Zona horaria</span>
                <span className="font-medium text-content">{company.timezone}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                <span className="text-muted">Registro</span>
                <span className="font-medium text-content">{formatDate(company.createdAt)}</span>
              </div>
            </div>
            {company.status === 'standby' && (
              <div className="mt-3 rounded-xl border border-accent-amber/25 bg-accent-amber/5 p-3">
                <p className="text-xs font-semibold text-accent-amber">En verificación del sistema</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  Activa la empresa para emitir los códigos retenidos y cruzar solicitudes con Mi
                  Camello.
                </p>
                <Button
                  size="sm"
                  variant="amber"
                  className="mt-2 w-full"
                  onClick={handleVerify}
                  loading={verifying}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verificar empresa
                </Button>
              </div>
            )}
            {company.verification?.note && company.status === 'active' && (
              <p className="mt-3 rounded-xl border border-accent-green/20 bg-accent-green/5 px-3 py-2 text-[10px] leading-relaxed text-accent-green">
                {company.verification.note}
              </p>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-accent-green" />
                <p className="text-sm font-semibold text-content">Áreas</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setAreaModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Nueva
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {bundle.areas.length === 0 && (
                <p className="rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">
                  Sin áreas. Crea Bodega, Ventas, Planta, Caja o las que necesites.
                </p>
              )}
              {bundle.areas.map((area) => {
                const count = bundle.members.filter(
                  (member) => member.areaId === area.id && !isTerminatedStatus(member.status),
                ).length
                return (
                  <div key={area.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface text-[10px] font-bold text-content">
                      {area.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/companies/${company.id}/areas/${area.id}`} className="block truncate text-xs font-semibold text-content hover:text-accent-green">
                        {area.name}
                      </Link>
                      <p className="text-[10px] text-muted">
                        {count} {count === 1 ? 'trabajador' : 'trabajadores'} · Abrir área para contratar
                      </p>
                    </div>
                    <Button size="icon-sm" variant="ghost" onClick={() => startEditArea(area)} aria-label="Editar área">
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon-sm" variant="ghost" onClick={() => setDeletingArea(area)} aria-label="Eliminar área">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              })}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-accent-amber" />
              <p className="text-sm font-semibold text-content">Faltas y automatización</p>
            </div>
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="label">Límite de faltas</span>
                  <span className="text-xs font-semibold text-content">{form.absenceLimit} días</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={1}
                  value={form.absenceLimit}
                  onChange={(event) => patch({ absenceLimit: Number(event.target.value) })}
                  className="mt-2 w-full"
                />
              </div>
              <Toggle
                checked={form.autoTermination}
                onChange={(value) => patch({ autoTermination: value })}
                label="Baja automática al superar faltas"
                description="Desvincula del área y genera mensaje empático por género."
              />
              <Toggle
                checked={form.whatsappEnabled}
                onChange={(value) => patch({ whatsappEnabled: value })}
                label={t('whatsappAutomation')}
                description="Alertas de descanso, perímetro e inasistencias."
              />
              <p className="text-[10px] leading-relaxed text-muted">
                Al activar o desplegar la automatización verás las casillas editables precargadas con modelos listos.
              </p>
              <div className="rounded-xl border border-line bg-surface2 px-3 py-2.5 text-[10px] leading-relaxed text-muted">
                <Users className="mb-1 inline h-3 w-3" /> Máximo configurado:{' '}
                <span className="font-semibold text-content">{form.absenceLimit}</span> inasistencias.
                Al superarlo se aplica <span className="font-mono text-content">terminated</span>.
              </div>
            </div>
          </Card>

          {form.whatsappEnabled && <WhatsAppAutomationPanel company={company} defaultOpen />}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader
              icon={<MapPin className="h-4 w-4" />}
              title="Perímetro principal de trabajo"
              description="Dibuja el polígono exacto de la sede punto por punto o usa un radio. Dentro del área en horario laboral = tiempo activo; fuera = pausa automática y tiempo no trabajado."
              action={
                <Badge tone="green">
                  {effectiveGeofenceMode === 'polygon'
                    ? `${polygon.length} vértices`
                    : `${form.perimeterRadiusM} m`}
                </Badge>
              }
            />
            <div className="p-5 pt-4">
              <LocationPicker
                value={centerValue}
                radiusM={effectiveGeofenceMode === 'polygon' ? undefined : form.perimeterRadiusM}
                bathroomCircle={form.bathroom.enabled ? { lat: form.bathroom.lat, lng: form.bathroom.lng, radiusM: form.bathroom.radiusM } : undefined}
                height={300}
                polygon={polygon}
                polygonMode={polygonMode}
                polygonClosed={polygonClosed}
                onPolygonModeChange={(enabled) => {
                  setPolygonMode(enabled)
                  setDirty(true)
                }}
                onPolygonChange={(next) => {
                  setPolygon(next)
                  setDirty(true)
                }}
                onPolygonClosedChange={(closed) => {
                  setPolygonClosed(closed)
                  setDirty(true)
                }}
                rotation={polygonRotation}
                onRotationChange={(value) => {
                  setPolygonRotation(value)
                  setDirty(true)
                }}
                onChange={(next) => patch({ centerLat: next.lat, centerLng: next.lng })}
              />
              {effectiveGeofenceMode === 'radius' ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_120px]">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="label">Radio a la redonda</span>
                      <span className="text-[10px] text-muted">10 m a 500 m</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={500}
                      step={5}
                      value={form.perimeterRadiusM}
                      onChange={(event) => patch({ perimeterRadiusM: Number(event.target.value) })}
                      className="mt-2 w-full"
                    />
                  </div>
                  <Field label="Metros" htmlFor="perimeter-input">
                    <Input
                      id="perimeter-input"
                      type="number"
                      min={10}
                      max={500}
                      value={form.perimeterRadiusM}
                      onChange={(event) =>
                        patch({ perimeterRadiusM: Number(event.target.value) || 10 })
                      }
                    />
                  </Field>
                </div>
              ) : (
                <p className="mt-4 rounded-xl border border-accent-green/25 bg-accent-green/5 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                  Geocerca poligonal activa con{' '}
                  <span className="font-semibold text-accent-green">{polygon.length} vértices</span>. El
                  radio se ignora mientras el polígono tenga 3 o más puntos.
                </p>
              )}
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-accent-green/20 bg-accent-green/5 px-3 py-2 text-[11px] text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-accent-green" />
                Regla automática activa: el trabajador ve su tiempo efectivo y sus pausas.
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              icon={<Clock4 className="h-4 w-4" />}
              title="Sub-zona especial · baño / descanso"
              description="Fija un segundo punto y radio dentro de la sede. Define el porcentaje de descuento durante el tiempo en esa zona y el máximo antes de alertar."
              action={
                <Toggle
                  checked={form.bathroom.enabled}
                  onChange={(value) => patchBathroom({ enabled: value })}
                />
              }
            />
            <div className="p-5 pt-2">
              <div className={form.bathroom.enabled ? 'space-y-4' : 'space-y-4 opacity-60'}>
                <LocationPicker
                  value={bathroomValue}
                  radiusM={bathroomPolygonMode ? undefined : form.bathroom.radiusM}
                  height={240}
                  polygon={bathroomPolygon}
                  polygonMode={bathroomPolygonMode}
                  polygonClosed={bathroomPolygonClosed}
                  onPolygonModeChange={(enabled) =>
                    patchBathroom({ geofenceMode: enabled ? 'polygon' : 'radius' })
                  }
                  onPolygonChange={(next) => patchBathroom({ geofencePolygon: next })}
                  onPolygonClosedChange={() => undefined}
                  rotation={bathroomRotation}
                  onRotationChange={(value) => patchBathroom({ geofenceRotation: value })}
                  onChange={(next) => patchBathroom({ lat: next.lat, lng: next.lng })}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="label">Radio de la sub-zona</span>
                      <span className="text-xs font-semibold text-content">{form.bathroom.radiusM} m</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={200}
                      step={1}
                      value={form.bathroom.radiusM}
                      disabled={!form.bathroom.enabled || bathroomPolygonMode}
                      onChange={(event) => patchBathroom({ radiusM: Number(event.target.value) })}
                      className="mt-2 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="label">Descuento en zona</span>
                      <span className="text-xs font-semibold text-accent-amber">
                        {form.bathroom.paymentPercent}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={form.bathroom.paymentPercent}
                      disabled={!form.bathroom.enabled}
                      onChange={(event) =>
                        patchBathroom({ paymentPercent: Number(event.target.value) })
                      }
                      className="mt-2 w-full"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Tiempo máximo permitido (min)" htmlFor="bathroom-max">
                    <Input
                      id="bathroom-max"
                      type="number"
                      min={1}
                      max={180}
                      value={form.bathroom.maxMinutes}
                      disabled={!form.bathroom.enabled}
                      onChange={(event) =>
                        patchBathroom({ maxMinutes: Number(event.target.value) || 10 })
                      }
                    />
                  </Field>
                  <div className="rounded-xl border border-line bg-surface2 px-3 py-2.5 text-[10px] leading-relaxed text-muted">
                    0% = pago completo dentro de la zona. 100% = sin pago. Por defecto se descuenta
                    <span className="font-semibold text-accent-amber"> 50%</span>.
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[25, 50, 75, 100].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => patchBathroom({ paymentPercent: value })}
                      className={`rounded-full border px-3 py-1 text-[10px] font-semibold transition ${
                        form.bathroom.paymentPercent === value
                          ? 'border-accent-amber/50 bg-accent-amber/10 text-accent-amber'
                          : 'border-line bg-surface2 text-muted hover:text-content'
                      }`}
                    >
                      {value}% menos
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card className="border-accent-red/30 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-accent-red">
              <Trash2 className="h-4 w-4" /> Zona de riesgo · Eliminar empresa
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Borra la empresa, todas sus áreas, registros y desvincula a sus miembros de Mi Camello. Esta acción es permanente e irreversible.
            </p>
          </div>
          <Button
            variant="danger"
            onClick={() => {
              setDeleteConfirmText('')
              setDeleteSafety(false)
              setDeleteOpen(true)
            }}
          >
            <Trash2 className="h-4 w-4" />
            Eliminar empresa
          </Button>
        </div>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        size="sm"
        title="Seguridad de doble paso"
        description={`Vas a eliminar ${company.name}. Esta acción no se puede deshacer.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancelar (recomendado)
            </Button>
            <Button
              variant="danger"
              onClick={confirmDeleteCompany}
              loading={deletingCompany}
              disabled={!deleteArmed}
            >
              <Trash2 className="h-4 w-4" />
              Sí, eliminar empresa definitivamente
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-accent-red/40 bg-accent-red/10 p-3">
            <p className="flex items-start gap-2 text-xs font-semibold text-accent-red">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Acción irreversible
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Se eliminará <span className="font-semibold text-content">{company.name}</span>, todas
              sus áreas, registros y se desvinculará a los trabajadores activos en Mi Camello. No se
              puede deshacer.
            </p>
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Escribe el nombre exacto de la empresa:{' '}
            <span className="font-semibold text-content">{company.name}</span>
          </p>
          <Field label="Nombre de la empresa" htmlFor="delete-company-confirm">
            <Input
              id="delete-company-confirm"
              value={deleteConfirmText}
              onChange={(event) => setDeleteConfirmText(event.target.value)}
              placeholder={company.name}
              autoFocus
            />
          </Field>
          <label className="flex items-start gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5">
            <input
              type="checkbox"
              checked={deleteSafety}
              onChange={(event) => setDeleteSafety(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#10B981]"
            />
            <span className="text-[11px] leading-relaxed text-muted">
              Confirmo que entiendo que esta acción elimina la empresa y todos sus datos para
              siempre. Es obligatorio junto con el nombre exacto.
            </span>
          </label>
          <p className="text-[10px] leading-relaxed text-muted">
            El botón rojo se habilita al escribir el nombre exacto y marcar la casilla de
            seguridad. Cancelar es la opción segura por defecto.
          </p>
        </div>
      </Modal>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={() => { setForm(bundle.settings ?? defaultCompanySettings(company)); setDirty(false) }} disabled={!dirty}>
          Descartar cambios
        </Button>
        <Button onClick={save} loading={saving} disabled={!dirty}>
          Guardar configuración
        </Button>
      </div>

      <AddAreaModal
        open={areaModalOpen}
        onClose={() => setAreaModalOpen(false)}
        company={company}
      />

      <Modal
        open={!!editingArea}
        onClose={() => setEditingArea(null)}
        title="Editar área"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingArea(null)}>
              Cancelar
            </Button>
            <Button onClick={saveArea} loading={areaBusy}>
              Guardar área
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nombre" htmlFor="edit-area-name">
            <Input
              id="edit-area-name"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Descripción" htmlFor="edit-area-desc">
            <Textarea
              id="edit-area-desc"
              value={editDescription}
              onChange={(event) => setEditDescription(event.target.value)}
              rows={3}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!deletingArea}
        onClose={() => setDeletingArea(null)}
        size="sm"
        title="Eliminar área"
        description={deletingArea ? `Se eliminará el área ${deletingArea.name}.` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingArea(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={confirmDeleteArea} loading={areaBusy}>
              <Trash2 className="h-4 w-4" />
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-muted">
          Solo se puede eliminar un área sin trabajadores activos. Esta acción no afecta los
          registros históricos de asistencia.
        </p>
      </Modal>
    </div>
  )
}
