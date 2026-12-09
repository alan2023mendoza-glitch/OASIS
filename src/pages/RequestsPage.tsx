import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  Copy,
  Inbox,
  KeyRound,
  Link2,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Select } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Input } from '../components/ui/Field'
import { createMember } from '../lib/services'
import { formatDateTime, initials } from '../lib/utils'
import type { CodeRequest, Company } from '../lib/types'

export function RequestsPage() {
  const { companies, bundles, pendingRequests, getBundle } = useData()
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [assigning, setAssigning] = useState<CodeRequest | null>(null)
  const [companyId, setCompanyId] = useState('')
  const [areaId, setAreaId] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)

  const pending = useMemo(
    () =>
      pendingRequests.filter((request) => {
        if (request.status !== 'pending_area_match') return false
        const term = search.trim().toLowerCase()
        if (!term) return true
        return (
          (request.workerName ?? '').toLowerCase().includes(term) ||
          request.workerEmail.toLowerCase().includes(term) ||
          (request.areaHint ?? '').toLowerCase().includes(term)
        )
      }),
    [pendingRequests, search],
  )

  const readyMembers = useMemo(
    () =>
      companies.flatMap((company) => {
        const bundle = getBundle(company.id)
        return bundle.members
          .filter((member) => member.codeStatus === 'ready' && member.code)
          .map((member) => ({
            company,
            member,
            areaName: bundle.areas.find((area) => area.id === member.areaId)?.name ?? 'Sin área',
          }))
      }),
    [companies, getBundle],
  )

  const totalPending = pendingRequests.filter((request) => request.status === 'pending_area_match').length

  const assignAreas = companyId ? getBundle(companyId).areas : []

  const openAssign = (request: CodeRequest) => {
    const preferredCompany =
      companies.find((company) => company.status === 'active' && getBundle(company.id).areas.length > 0) ??
      companies.find((company) => getBundle(company.id).areas.length > 0) ??
      companies[0]
    setAssigning(request)
    setCompanyId(preferredCompany?.id ?? '')
    setAreaId(preferredCompany ? getBundle(preferredCompany.id).areas[0]?.id ?? '' : '')
  }

  const changeCompany = (nextCompanyId: string) => {
    setCompanyId(nextCompanyId)
    setAreaId(getBundle(nextCompanyId).areas[0]?.id ?? '')
  }

  const handleAssign = async () => {
    if (!assigning) return
    const company = companies.find((item) => item.id === companyId)
    const area = getBundle(companyId).areas.find((item) => item.id === areaId)
    if (!company || !area) {
      toast.error('Selección incompleta', 'Elige una empresa y un área con trabajadores.')
      return
    }
    setBusy(true)
    try {
      await createMember(company, {
        name: assigning.workerName?.trim() || assigning.workerEmail.split('@')[0],
        email: assigning.workerEmail,
        phone: assigning.workerPhone ?? undefined,
        gender: 'neutro',
        areaId,
        notes: 'Alta desde solicitud de código de Mi Camello',
      })
      toast.success(
        'Correo vinculado al área',
        company.status === 'active'
          ? 'La solicitud se cruzó automáticamente y el código de un solo uso quedó listo.'
          : 'La empresa está en verificación: el código quedó retenido hasta la activación.',
      )
      setAssigning(null)
    } catch (error) {
      toast.error('No se pudo vincular', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      toast.success('Código copiado', code)
      window.setTimeout(() => setCopiedCode(null), 2000)
    } catch {
      toast.error('No se pudo copiar', 'Selecciona el código manualmente.')
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="chip border-accent-amber/30 bg-accent-amber/10 text-accent-amber">
              <Inbox className="h-3 w-3" />
              Solicitudes Mi Camello
            </span>
            <span className="text-[11px] text-muted">cruce automático por correo</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-content">
            Solicitudes de código
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Los trabajadores piden un código desde Mi Camello con su correo. No se envía nada hasta
            que agregues ese correo dentro de un área de una empresa.
          </p>
        </div>
        <Link to="/">
          <Button variant="secondary">
            Volver al panel
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Pendientes</p>
            <Inbox className="h-4 w-4 text-accent-amber" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{totalPending}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Códigos listos</p>
            <KeyRound className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{readyMembers.length}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Empresas</p>
            <Users className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{companies.length}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent-green/30 bg-accent-green/10 text-accent-green">
            <Link2 className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-semibold text-content">Cómo funciona el cruce automático</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Al vincular el correo, se crea (o reutiliza) el trabajador dentro del área. Si la
              empresa está activa, se genera un código alfanumérico de 8 caracteres de un solo uso
              y la solicitud pasa a <span className="font-mono text-accent-green">ready</span>. Si
              la empresa sigue en verificación, el código queda en{' '}
              <span className="font-mono text-accent-amber">held</span>.
            </p>
          </div>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar nombre, correo o área sugerida…"
              className="pl-9"
            />
          </div>
          <Badge tone="amber">{pending.length} visibles</Badge>
        </div>

        {pending.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Sin solicitudes pendientes"
            description="Cuando un trabajador pida un código desde Mi Camello, aparecerá aquí para vincularlo a un área."
            className="border-0 bg-transparent"
          />
        ) : (
          <div className="divide-line">
            {pending.map((request) => (
              <div key={request.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-amber/25 bg-accent-amber/10 font-display text-[10px] font-bold text-accent-amber">
                  {initials(request.workerName ?? request.workerEmail)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-content">
                    {request.workerName || 'Trabajador sin nombre'}
                  </p>
                  <p className="truncate text-[10px] text-muted">{request.workerEmail}</p>
                  <p className="mt-0.5 text-[10px] text-muted">
                    Solicitada {formatDateTime(request.createdAt)}
                    {request.workerPhone ? ` · ${request.workerPhone}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {request.areaHint && <Badge tone="blue">Área sugerida: {request.areaHint}</Badge>}
                  <Badge tone="neutral" dot>
                    pending_area_match
                  </Badge>
                </div>
                <Button size="sm" onClick={() => openAssign(request)}>
                  <Link2 className="h-3.5 w-3.5" />
                  Vincular a área
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {readyMembers.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-accent-green" />
              <p className="text-sm font-semibold text-content">Códigos listos para entregar</p>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">
              Comparte el código con el trabajador; al usarlo en Mi Camello queda inválido.
            </p>
          </div>
          <div className="divide-line">
            {readyMembers.map(({ company, member, areaName }) => (
              <div key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-content">{member.name}</p>
                  <p className="truncate text-[10px] text-muted">
                    {member.email} · {company.name} · {areaName}
                  </p>
                </div>
                <code className="rounded-lg border border-accent-green/30 bg-accent-green/10 px-2.5 py-1.5 font-mono text-xs font-bold tracking-[0.15em] text-accent-green">
                  {member.code}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => member.code && void copyCode(member.code)}
                >
                  {copiedCode === member.code ? (
                    <Check className="h-3.5 w-3.5 text-accent-green" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copiar
                </Button>
                <Link to={`/companies/${company.id}`}>
                  <Button size="icon-sm" variant="ghost" aria-label="Abrir empresa">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title="Vincular correo a un área"
        description="Al guardar, el sistema cruza la solicitud con el nuevo trabajador y emite el código si la empresa está activa."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssigning(null)}>
              Cancelar
            </Button>
            <Button onClick={handleAssign} loading={busy}>
              <Link2 className="h-4 w-4" />
              Vincular y emitir
            </Button>
          </>
        }
      >
        {assigning && (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3">
              <p className="text-xs font-semibold text-content">
                {assigning.workerName || 'Trabajador sin nombre'}
              </p>
              <p className="text-[11px] text-muted">{assigning.workerEmail}</p>
              {assigning.areaHint && (
                <p className="mt-1 text-[10px] text-muted">
                  Área sugerida por el trabajador: <span className="text-content">{assigning.areaHint}</span>
                </p>
              )}
            </div>

            <Field label="Empresa" htmlFor="req-company">
              <Select
                id="req-company"
                value={companyId}
                onChange={(event) => changeCompany(event.target.value)}
                disabled={companies.length === 0}
              >
                {companies.map((company: Company) => (
                  <option key={company.id} value={company.id}>
                    {company.name} · {company.status === 'active' ? 'activa' : 'en verificación'}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Área"
              hint={assignAreas.length === 0 ? 'sin áreas' : undefined}
              htmlFor="req-area"
            >
              <Select
                id="req-area"
                value={areaId}
                onChange={(event) => setAreaId(event.target.value)}
                disabled={assignAreas.length === 0}
              >
                {assignAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </Select>
            </Field>

            {companies.length === 0 && (
              <p className="text-[11px] leading-relaxed text-accent-red">
                Primero registra una empresa para poder vincular solicitudes.
              </p>
            )}
            {companies.length > 0 && assignAreas.length === 0 && (
              <p className="text-[11px] leading-relaxed text-accent-amber">
                Esta empresa no tiene áreas. Crea un área en Configuración antes de vincular.
              </p>
            )}

            <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[10px] leading-relaxed text-muted">
              Se creará el trabajador con género neutro (editable después) y se reutilizará la
              solicitud pendiente de ese correo. Si ya existe un trabajador con el mismo correo en
              el área, revisa duplicados.
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
