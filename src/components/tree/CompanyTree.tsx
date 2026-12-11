import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  ChevronRight,
  Layers,
  MapPin,
  Plus,
  Settings2,
  ShieldCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react'
import { useData } from '../../context/DataContext'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/Button'
import { Badge, CompanyStatusBadge, MemberStatusBadge, PlanBadge } from '../ui/Badge'
import { EmptyState } from '../ui/EmptyState'
import { MemberDetails } from './MemberDetails'
import {
  AbsenceModal,
  AddAreaModal,
  AddMemberModal,
  DeductionModal,
  TerminateModal,
} from './CompanyModals'
import { computeLiveMemberMetrics, useNowTick } from '../../lib/metrics'
import { formatLiveDuration, initials , isTerminatedStatus} from '../../lib/utils'
import { settleDeduction, verifyCompany } from '../../lib/services'
import type { Area, Company, Deduction, Member } from '../../lib/types'

interface ActionState {
  company: Company
  member: Member
}

export function CompanyTree({ companies: companiesProp }: { companies?: Company[] } = {}) {
  const { companies: allCompanies, bundles, getBundle } = useData()
  const companies = companiesProp ?? allCompanies
  const { user } = useAuth()
  const toast = useToast()

  const [expandedCompanies, setExpandedCompanies] = useState<Set<string>>(new Set())
  const [expandedAreas, setExpandedAreas] = useState<Set<string>>(new Set())
  const [expandedMembers, setExpandedMembers] = useState<Set<string>>(new Set())

  const [areaCompany, setAreaCompany] = useState<Company | null>(null)
  const [memberTarget, setMemberTarget] = useState<{ company: Company; areaId?: string } | null>(null)
  const [deductionTarget, setDeductionTarget] = useState<ActionState | null>(null)
  const [absenceTarget, setAbsenceTarget] = useState<ActionState | null>(null)
  const [terminateTarget, setTerminateTarget] = useState<ActionState | null>(null)
  const [verifying, setVerifying] = useState<string | null>(null)

  useEffect(() => {
    if (companies.length === 0) return
    setExpandedCompanies((current) => {
      if (current.size > 0) return current
      const next = new Set(current)
      next.add(companies[0].id)
      return next
    })
  }, [companies])

  useEffect(() => {
    if (companies.length === 0) return
    const first = getBundle(companies[0].id)
    const firstArea = first.areas[0]
    if (firstArea) {
      setExpandedAreas((current) => {
        if (current.size > 0) return current
        return new Set([firstArea.id])
      })
    }
  }, [companies, getBundle])

  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleVerify = async (company: Company) => {
    setVerifying(company.id)
    try {
      const result = await verifyCompany(company)
      toast.success(
        'Empresa verificada',
        `Estado activo. ${result.codesIssued} código(s) emitidos y solicitudes cruzadas.`,
      )
    } catch (error) {
      toast.error('Verificación fallida', error instanceof Error ? error.message : undefined)
    } finally {
      setVerifying(null)
    }
  }

  const handleSettle = async (company: Company, deduction: Deduction) => {
    try {
      await settleDeduction(company.id, deduction.id)
      toast.success('Descuento pagado', deduction.concept)
    } catch (error) {
      toast.error('No se pudo actualizar', error instanceof Error ? error.message : undefined)
    }
  }

  const totals = useMemo(() => {
    let active = 0
    let standby = 0
    let pendingDeductions = 0
    companies.forEach((company) => {
      const bundle = getBundle(company.id)
      active += bundle.members.filter((member) => member.status === 'active').length
      standby += bundle.members.filter((member) => member.status === 'standby').length
      pendingDeductions += bundle.deductions.filter((deduction) => deduction.status !== 'paid').length
    })
    return { active, standby, pendingDeductions }
  }, [companies, getBundle, bundles])

  if (companies.length === 0) {
    return (
      <EmptyState
        icon={<Building2 className="h-6 w-6" />}
        title="Tu oasis comienza con una empresa"
        description="Registra tu primera empresa con ubicación en mapa, define áreas y agrega trabajadores para emitir sus códigos de acceso."
        action={
          <Link to="/companies/new">
            <Button>
              <Plus className="h-4 w-4" />
              Registrar mi empresa
            </Button>
          </Link>
        }
      />
    )
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <Badge tone="green" dot>
          {totals.active} activos
        </Badge>
        <Badge tone="amber" dot>
          {totals.standby} en stand-by
        </Badge>
        <Badge tone="neutral">{totals.pendingDeductions} descuentos activos</Badge>
        <span className="ml-auto">Árbol interactivo · {companies.length} empresa(s)</span>
      </div>

      <div className="space-y-4">
        {companies.map((company) => {
          const bundle = getBundle(company.id)
          const expanded = expandedCompanies.has(company.id)
          const companyAreas = bundle.areas
          const activeMembers = bundle.members.filter(
            (member) => !isTerminatedStatus(member.status) && member.areaId,
          )
          const terminated = bundle.members.filter((member) => isTerminatedStatus(member.status))
          const readyCodes = bundle.members.filter(
            (member) => member.codeStatus === 'ready' && !isTerminatedStatus(member.status),
          ).length

          return (
            <section key={company.id} className="card overflow-hidden">
              <div className="p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  {/* Fila 1 · Identidad (móvil) / bloque izquierdo (escritorio) */}
                  <button
                    type="button"
                    onClick={() => toggle(setExpandedCompanies, company.id)}
                    className="flex w-full min-w-0 flex-1 items-start gap-3 text-left"
                    aria-expanded={expanded}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2 font-display text-xs font-bold text-content">
                      {initials(company.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 max-w-full break-words font-display text-base font-semibold leading-snug text-content">
                          {company.name}
                        </span>
                        <CompanyStatusBadge status={company.status} />
                        <PlanBadge tier={company.planTier} />
                      </span>
                      <span className="mt-1.5 flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        <span className="inline-flex min-w-0 max-w-full items-start gap-1">
                          <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                          <span className="break-words">{company.address || 'Sin dirección'}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3 shrink-0" />
                          {activeMembers.length}/{company.workerLimit}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3 shrink-0" />
                          {companyAreas.length} áreas
                        </span>
                        {readyCodes > 0 && <span className="text-accent-green">{readyCodes} códigos listos</span>}
                      </span>
                    </span>
                    <ChevronRight
                      className={`mt-1 h-4 w-4 shrink-0 text-muted transition-transform ${
                        expanded ? 'rotate-90' : ''
                      }`}
                    />
                  </button>

                  {/* Fila 2 · Acciones (móvil: 3 columnas) / inline (escritorio) */}
                  <div className="grid w-full shrink-0 grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-11 w-full justify-center px-2 text-[10px] sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                      onClick={() => setAreaCompany(company)}
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      Área
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-11 w-full justify-center px-2 text-[10px] sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                      onClick={() => setMemberTarget({ company })}
                      disabled={companyAreas.length === 0}
                      title={companyAreas.length === 0 ? 'Crea un área primero' : undefined}
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      Trabajador
                    </Button>
                    <Link to={`/companies/${company.id}/settings`} className="w-full sm:w-auto">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-11 w-full justify-center border border-line px-2 text-[10px] sm:h-8 sm:w-auto sm:border-0 sm:px-3 sm:text-xs"
                      >
                        <Settings2 className="h-3.5 w-3.5 shrink-0" />
                        Configurar
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>

              {company.status === 'standby' && (
                <div className="mx-4 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-xs text-muted sm:mx-5">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-accent-amber" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-accent-amber">En verificación del sistema</p>
                    <p className="mt-0.5 leading-relaxed">
                      Los datos están guardados, pero no se emiten códigos activos hasta validar la
                      empresa según su plan por dominio de correo.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="amber"
                    onClick={() => void handleVerify(company)}
                    loading={verifying === company.id}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verificar empresa
                  </Button>
                </div>
              )}

              {expanded && (
                <div className="border-t border-line bg-canvas p-4 sm:p-5">
                  {companyAreas.length === 0 ? (
                    <EmptyState
                      icon={<Layers className="h-5 w-5" />}
                      title="Sin áreas todavía"
                      description="Crea Bodega, Ventas, Planta, Caja o cualquier área de tu empresa para organizar a los trabajadores."
                      className="border-line bg-surface"
                      action={
                        <Button size="sm" onClick={() => setAreaCompany(company)}>
                          <Plus className="h-3.5 w-3.5" />
                          Crear primera área
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-3">
                      {companyAreas.map((area) => (
                        <AreaBranch
                          key={area.id}
                          company={company}
                          area={area}
                          members={bundle.members.filter(
                            (member) => member.areaId === area.id && !isTerminatedStatus(member.status),
                          )}
                          expanded={expandedAreas.has(area.id)}
                          onToggle={() => toggle(setExpandedAreas, area.id)}
                          expandedMembers={expandedMembers}
                          onToggleMember={(memberId) => toggle(setExpandedMembers, memberId)}
                          onAddMember={() => setMemberTarget({ company, areaId: area.id })}
                          onAddDeduction={(member) => setDeductionTarget({ company, member })}
                          onAbsence={(member) => setAbsenceTarget({ company, member })}
                          onTerminate={(member) => setTerminateTarget({ company, member })}
                          onSettle={(deduction) => void handleSettle(company, deduction)}
                        />
                      ))}
                    </div>
                  )}

                  {terminated.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
                      <div className="flex items-center gap-2">
                        <UserX className="h-4 w-4 text-accent-red" />
                        <p className="text-sm font-semibold text-content">Bajas automáticas</p>
                        <Badge tone="red">{terminated.length}</Badge>
                      </div>
                      <div className="mt-3 space-y-2">
                        {terminated.map((member) => (
                          <div
                            key={member.id}
                            className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5"
                          >
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface font-display text-[10px] font-bold text-content">
                              {initials(member.name)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-content">{member.name}</p>
                              <p className="truncate text-[10px] text-muted">
                                {member.email} · {member.absenceCount} faltas · variante{' '}
                                {member.termination?.variantId ?? '—'}
                              </p>
                            </div>
                            <MemberStatusBadge status={member.status} />
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => toggle(setExpandedMembers, member.id)}
                            >
                              <ChevronRight
                                className={`h-3.5 w-3.5 transition-transform ${
                                  expandedMembers.has(member.id) ? 'rotate-90' : ''
                                }`}
                              />
                              Ficha
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>

      {areaCompany && (
        <AddAreaModal
          open={!!areaCompany}
          onClose={() => setAreaCompany(null)}
          company={areaCompany}
        />
      )}

      {memberTarget && (
        <AddMemberModal
          open={!!memberTarget}
          onClose={() => setMemberTarget(null)}
          company={memberTarget.company}
          areas={getBundle(memberTarget.company.id).areas}
          defaultAreaId={memberTarget.areaId}
        />
      )}

      {deductionTarget && (
        <DeductionModal
          open={!!deductionTarget}
          onClose={() => setDeductionTarget(null)}
          company={deductionTarget.company}
          member={deductionTarget.member}
          createdBy={user?.uid ?? 'admin'}
        />
      )}

      {absenceTarget && (
        <AbsenceModal
          open={!!absenceTarget}
          onClose={() => setAbsenceTarget(null)}
          company={absenceTarget.company}
          member={absenceTarget.member}
          settings={getBundle(absenceTarget.company.id).settings}
          areaName={
            getBundle(absenceTarget.company.id).areas.find(
              (area) => area.id === absenceTarget.member.areaId,
            )?.name ?? ''
          }
        />
      )}

      {terminateTarget && (
        <TerminateModal
          open={!!terminateTarget}
          onClose={() => setTerminateTarget(null)}
          company={terminateTarget.company}
          member={terminateTarget.member}
          areaName={
            getBundle(terminateTarget.company.id).areas.find(
              (area) => area.id === terminateTarget.member.areaId,
            )?.name ?? ''
          }
        />
      )}
    </>
  )
}

function AreaBranch({
  company,
  area,
  members,
  expanded,
  onToggle,
  expandedMembers,
  onToggleMember,
  onAddMember,
  onAddDeduction,
  onAbsence,
  onTerminate,
  onSettle,
}: {
  company: Company
  area: Area
  members: Member[]
  expanded: boolean
  onToggle: () => void
  expandedMembers: Set<string>
  onToggleMember: (memberId: string) => void
  onAddMember: () => void
  onAddDeduction: (member: Member) => void
  onAbsence: (member: Member) => void
  onTerminate: (member: Member) => void
  onSettle: (deduction: Deduction) => void
}) {
  const { getBundle } = useData()
  const bundle = getBundle(company.id)

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center gap-2 px-4 py-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          aria-expanded={expanded}
        >
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-muted transition-transform ${expanded ? 'rotate-90' : ''}`}
          />
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface2 text-[10px] font-bold text-content">
            {area.name.slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-content">{area.name}</span>
            <span className="block truncate text-[10px] text-muted">
              {area.description || 'Área operativa'}
            </span>
          </span>
          <Badge tone="neutral" className="ml-auto hidden sm:inline-flex">
            {members.length} {members.length === 1 ? 'trabajador' : 'trabajadores'}
          </Badge>
        </button>
        <Link to={`/companies/${company.id}/areas/${area.id}`}>
          <Button size="sm" variant="primary">
            Abrir área
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
        <Button size="sm" variant="secondary" onClick={onAddMember}>
          <UserPlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">+ Contratar</span>
        </Button>
      </div>

      {expanded && (
        <div className="border-t border-line">
          {members.length === 0 ? (
            <div className="px-4 py-5 text-center">
              <p className="text-xs text-muted">
                No hay trabajadores en {area.name}. Agrega el correo de una persona para cruzar
                solicitudes y emitir su código.
              </p>
              <Button size="sm" className="mt-3" onClick={onAddMember}>
                <UserPlus className="h-3.5 w-3.5" />
                + Contratar / Agregar personal
              </Button>
            </div>
          ) : (
            <div className="divide-line">
              {members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  company={company}
                  area={area}
                  expanded={expandedMembers.has(member.id)}
                  onToggle={() => onToggleMember(member.id)}
                  attendance={bundle.attendance}
                  movements={bundle.movements}
                  deductions={bundle.deductions}
                  templates={bundle.templates}
                  settings={bundle.settings}
                  onAddDeduction={() => onAddDeduction(member)}
                  onAbsence={() => onAbsence(member)}
                  onTerminate={() => onTerminate(member)}
                  onSettle={onSettle}
                  areaName={area.name}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MemberRow({
  member,
  company,
  area,
  areaName,
  expanded,
  onToggle,
  attendance,
  movements,
  deductions,
  templates,
  settings,
  onAddDeduction,
  onAbsence,
  onTerminate,
  onSettle,
}: {
  member: Member
  company: Company
  area: Area
  areaName: string
  expanded: boolean
  onToggle: () => void
  attendance: ReturnType<typeof useData>['bundles'][string]['attendance']
  movements: ReturnType<typeof useData>['bundles'][string]['movements']
  deductions: Deduction[]
  templates: ReturnType<typeof useData>['bundles'][string]['templates']
  settings: ReturnType<typeof useData>['bundles'][string]['settings']
  onAddDeduction: () => void
  onAbsence: () => void
  onTerminate: () => void
  onSettle: (deduction: Deduction) => void
}) {
  // Hoy en vivo: refresca cada segundo mientras trabaja dentro de la geocerca.
  const firstPass = computeLiveMemberMetrics(member, attendance, movements, Date.now())
  const nowMs = useNowTick(Boolean(firstPass.isLive))
  const metrics = firstPass.isLive
    ? computeLiveMemberMetrics(member, attendance, movements, nowMs)
    : firstPass
  const memberDeductions = deductions.filter((deduction) => deduction.memberId === member.id)
  const limit = settings?.absenceLimit ?? 3

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-surface2 sm:px-4"
        aria-expanded={expanded}
      >
        <ChevronRight
          className={`h-4 w-4 shrink-0 text-muted transition-transform ${expanded ? 'rotate-90' : ''}`}
        />
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2 font-display text-[10px] font-bold text-content">
          {initials(member.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-content">{member.name}</span>
            <MemberStatusBadge status={member.status} />
            {member.absenceCount > 0 && (
              <span
                className={`text-[10px] font-semibold ${
                  member.absenceCount >= limit ? 'text-accent-red' : 'text-accent-amber'
                }`}
              >
                {member.absenceCount}/{limit} faltas
              </span>
            )}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[10px] text-muted">
            <span className="truncate">{member.email}</span>
            {member.phone && <span className="hidden sm:inline">{member.phone}</span>}
            <span className="inline-flex items-center gap-1 text-accent-green">
              hoy {formatLiveDuration(metrics.todayEffectiveSeconds ?? metrics.todayEffective * 60, Boolean(metrics.isLive && metrics.liveBuckets?.includes('effective')))}
              {metrics.isLive && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-green" aria-label="En vivo" />
              )}
            </span>
            {memberDeductions.filter((deduction) => deduction.status !== 'paid').length > 0 && (
              <span className="text-accent-amber">
                {memberDeductions.filter((deduction) => deduction.status !== 'paid').length} descuento(s)
              </span>
            )}
          </span>
        </span>
        <span className="hidden items-center gap-2 sm:flex">
          <span className="rounded-lg border border-line bg-surface2 px-2 py-1 font-mono text-[10px] tracking-widest text-muted">
            {member.code ?? '—'}
          </span>
          <Badge
            tone={
              member.codeStatus === 'used'
                ? 'neutral'
                : member.codeStatus === 'ready'
                  ? 'green'
                  : member.codeStatus === 'held'
                    ? 'amber'
                    : 'blue'
            }
          >
            {member.codeStatus === 'held'
              ? 'retenido'
              : member.codeStatus === 'used'
                ? 'usado'
                : member.codeStatus ?? 'sin código'}
          </Badge>
        </span>
      </button>

      {expanded && (
        <MemberDetails
          member={member}
          company={company}
          areaName={areaName}
          settings={settings}
          attendance={attendance}
          movements={movements}
          deductions={deductions}
          templates={templates}
          onAddDeduction={() => onAddDeduction()}
          onRegisterAbsence={() => onAbsence()}
          onTerminate={() => onTerminate()}
          onSettleDeduction={onSettle}
        />
      )}
    </div>
  )
}
