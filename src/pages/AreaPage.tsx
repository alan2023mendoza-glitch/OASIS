import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Clock3, FileText, Layers, UserPlus, UserX, Users } from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import { AddMemberModal, AbsenceModal, DeductionModal, TerminateModal } from '../components/tree/CompanyModals'
import { MemberDetails } from '../components/tree/MemberDetails'
import { MemberStatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { printCertificate } from '../lib/certificate'
import { memberMetrics } from '../lib/metrics'
import { settleDeduction } from '../lib/services'
import { formatMinutes, initials, isTerminatedStatus } from '../lib/utils'
import type { Company, Deduction, Member } from '../lib/types'

/** Vista dedicada de un Área: al tocar el área (Bodega, Ventas…) se despliega esta pantalla completa. */
export function AreaPage() {
  const { companyId, areaId } = useParams<{ companyId: string; areaId: string }>()
  const { company } = useCompanyContext()
  void companyId
  const { getBundle } = useData()
  const { user } = useAuth()
  const toast = useToast()
  const bundle = getBundle(company.id)

  const [hireOpen, setHireOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [deductionTarget, setDeductionTarget] = useState<Member | null>(null)
  const [absenceTarget, setAbsenceTarget] = useState<Member | null>(null)
  const [terminateTarget, setTerminateTarget] = useState<Member | null>(null)

  const area = bundle.areas.find((item) => item.id === areaId)
  const members = useMemo(
    () => bundle.members.filter((member) => member.areaId === areaId && !isTerminatedStatus(member.status)),
    [bundle.members, areaId],
  )
  const terminatedHere = useMemo(
    () => bundle.members.filter((member) => member.previousAreaId === areaId && isTerminatedStatus(member.status)),
    [bundle.members, areaId],
  )

  if (!area) {
    return (
      <EmptyState
        icon={<Layers className="h-6 w-6" />}
        title="Área no encontrada"
        description="Esta área ya no existe en la empresa."
        action={
          <Link to={`/companies/${company.id}`}>
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              Volver a la empresa
            </Button>
          </Link>
        }
      />
    )
  }

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const settle = async (deduction: Deduction) => {
    try {
      await settleDeduction(company.id, deduction.id)
      toast.success('Descuento pagado', deduction.concept)
    } catch (error) {
      toast.error('No se pudo actualizar', error instanceof Error ? error.message : undefined)
    }
  }

  const totalEffectiveToday = members.reduce(
    (total, member) => total + memberMetrics(bundle.attendance, member, bundle.movements).todayEffective,
    0,
  )

  return (
    <div className="space-y-5">
      <Link
        to={`/companies/${company.id}`}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition hover:text-content"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {company.name}
      </Link>

      <div className="card w-full p-5">
        <div className="flex w-full flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-surface2 font-display text-sm font-bold text-content">
            {area.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <p className="label">Área de {company.name}</p>
            <h1 className="mt-1 w-full break-words font-display text-2xl font-bold leading-snug text-content">{area.name}</h1>
            <p className="mt-1 text-xs text-muted">{area.description || 'Área operativa'}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" /> {members.length} trabajadores activos
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" /> Efectivo hoy: {formatMinutes(totalEffectiveToday)}
              </span>
            </div>
          </div>
          <Button onClick={() => setHireOpen(true)}>
            <UserPlus className="h-4 w-4" />
            + Contratar / Agregar personal
          </Button>
        </div>
        <p className="mt-4 rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[11px] leading-relaxed text-muted">
          Sube el CV en <span className="font-semibold text-content">foto, PDF o Word (.doc/.docx)</span> y Oasis
          autocompleta nombre, cédula, correo, teléfono, cargo y género. Si ese correo ya pidió código desde Mi
          Camello, se vincula automáticamente y se genera su código único.
        </p>
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon={<UserPlus className="h-6 w-6" />}
          title={`Sin personal en ${area.name}`}
          description="Contrata el primer trabajador subiendo su currículum o completando la ficha manualmente."
          action={
            <Button onClick={() => setHireOpen(true)}>
              <UserPlus className="h-4 w-4" />
              + Contratar / Agregar personal
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {members.map((member) => {
            const metrics = memberMetrics(bundle.attendance, member, bundle.movements)
            const isOpen = expanded.has(member.id)
            return (
              <section key={member.id} className="card overflow-hidden">
                <div className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2 font-display text-xs font-bold text-content">
                    {initials(member.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-content">{member.name}</p>
                      <MemberStatusBadge status={member.status} />
                      {member.cargo && <span className="text-[11px] text-muted">{member.cargo}</span>}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {member.email}
                      {member.cedula ? ` · Cédula ${member.cedula}` : ''}
                      {member.phone ? ` · ${member.phone}` : ''}
                      {' · '}hoy {formatMinutes(metrics.todayEffective)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => void printCertificate(member, company, area.name, { effectiveMinutes: metrics.weekEffective })}>
                      <FileText className="h-3.5 w-3.5" />
                      Certificado Laboral
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setTerminateTarget(member)}>
                      <UserX className="h-3.5 w-3.5" />
                      Despedir
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => toggle(member.id)}>
                      {isOpen ? 'Ocultar ficha' : 'Ver ficha'}
                    </Button>
                  </div>
                </div>
                {isOpen && (
                  <MemberDetails
                    member={member}
                    company={company}
                    areaName={area.name}
                    settings={bundle.settings}
                    attendance={bundle.attendance}
                    movements={bundle.movements}
                    deductions={bundle.deductions}
                    templates={bundle.templates}
                    onAddDeduction={() => setDeductionTarget(member)}
                    onRegisterAbsence={() => setAbsenceTarget(member)}
                    onTerminate={() => setTerminateTarget(member)}
                    onSettleDeduction={(deduction) => void settle(deduction)}
                  />
                )}
              </section>
            )
          })}
        </div>
      )}

      {terminatedHere.length > 0 && (
        <div className="card p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-content">
            <UserX className="h-4 w-4 text-accent-red" /> Bajas de esta área
          </p>
          <div className="mt-3 space-y-2">
            {terminatedHere.map((member) => (
              <div key={member.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-[10px] font-bold text-content">
                  {initials(member.name)}
                </span>
                <p className="min-w-0 flex-1 truncate text-xs text-content">{member.name} · {member.email}</p>
                <Button size="sm" variant="secondary" onClick={() => void printCertificate(member, company, area.name)}>
                  <FileText className="h-3.5 w-3.5" />
                  Certificado Laboral
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <AddMemberModal
        open={hireOpen}
        onClose={() => setHireOpen(false)}
        company={company as Company}
        areas={bundle.areas}
        defaultAreaId={area.id}
      />
      {deductionTarget && (
        <DeductionModal
          open={!!deductionTarget}
          onClose={() => setDeductionTarget(null)}
          company={company}
          member={deductionTarget}
          createdBy={user?.uid ?? 'admin'}
        />
      )}
      {absenceTarget && (
        <AbsenceModal
          open={!!absenceTarget}
          onClose={() => setAbsenceTarget(null)}
          company={company}
          member={absenceTarget}
          settings={bundle.settings}
          areaName={area.name}
        />
      )}
      {terminateTarget && (
        <TerminateModal
          open={!!terminateTarget}
          onClose={() => setTerminateTarget(null)}
          company={company}
          member={terminateTarget}
          areaName={area.name}
        />
      )}
    </div>
  )
}
