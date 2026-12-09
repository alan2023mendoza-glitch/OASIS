import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Clock3,
  Inbox,
  KeyRound,
  Layers,
  MessageSquare,
  ShieldCheck,
  UserX,
  Users,
  Wallet,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useCompanyContext } from './CompanyLayout'
import { Badge, MemberStatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { formatDateTime, formatMinutes, formatMoney, humanDateKey, initials } from '../lib/utils'
import { memberMetrics } from '../lib/metrics'

export function CompanyOverviewPage() {
  const { company } = useCompanyContext()
  const { getBundle, pendingRequests } = useData()
  const bundle = getBundle(company.id)

  const activeMembers = bundle.members.filter((member) => member.status !== 'terminated_auto')
  const terminated = bundle.members.filter((member) => member.status === 'terminated_auto')
  const readyCodes = activeMembers.filter((member) => member.codeStatus === 'ready').length
  const pendingWorkerChoice = bundle.deductions.filter(
    (deduction) => deduction.status === 'pending_worker_choice',
  ).length
  const activeDeductions = bundle.deductions.filter((deduction) => deduction.status !== 'paid')
  const deductionTotal = activeDeductions.reduce((total, deduction) => total + deduction.amount, 0)
  const requests = pendingRequests.filter(
    (request) => request.companyId === company.id || (request.status === 'pending_area_match' && !request.companyId),
  )

  const weeklyEffective = activeMembers.reduce(
    (total, member) => total + memberMetrics(bundle.attendance, member.id).weekEffective,
    0,
  )
  const weeklyBathroom = activeMembers.reduce(
    (total, member) => total + memberMetrics(bundle.attendance, member.id).weekBathroom,
    0,
  )

  const stats = [
    { label: 'Trabajadores activos', value: activeMembers.length, hint: `${terminated.length} bajas`, icon: Users },
    { label: 'Áreas', value: bundle.areas.length, hint: 'operativas', icon: Layers },
    { label: 'Códigos listos', value: readyCodes, hint: 'de un solo uso', icon: KeyRound },
    { label: 'Tiempo efectivo semanal', value: formatMinutes(weeklyEffective), hint: 'equipo', icon: Clock3 },
    { label: 'Descanso semanal', value: formatMinutes(weeklyBathroom), hint: 'acumulado', icon: Clock3 },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-4">
            <div className="flex items-center justify-between">
              <p className="label">{stat.label}</p>
              <stat.icon className="h-4 w-4 text-accent-green" />
            </div>
            <p className="mt-3 font-display text-xl font-semibold text-content">{stat.value}</p>
            <p className="text-[10px] text-muted">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <p className="text-sm font-semibold text-content">Áreas y trabajadores</p>
              <p className="text-[11px] text-muted">Estructura operativa de {company.name}</p>
            </div>
            <Link to="/" className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green hover:underline">
              Ver árbol <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {bundle.areas.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-muted">
              Aún no hay áreas. Créalas desde Configuración.
            </div>
          ) : (
            <div className="divide-line">
              {bundle.areas.map((area) => {
                const members = activeMembers.filter((member) => member.areaId === area.id)
                return (
                  <div key={area.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface2 text-[10px] font-bold text-content">
                      {area.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-content">{area.name}</p>
                      <p className="truncate text-[10px] text-muted">{area.description || 'Área operativa'}</p>
                    </div>
                    <div className="flex -space-x-1.5">
                      {members.slice(0, 4).map((member) => (
                        <span
                          key={member.id}
                          title={member.name}
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-surface bg-surface2 text-[8px] font-bold text-content"
                        >
                          {initials(member.name)}
                        </span>
                      ))}
                      {members.length > 4 && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full border border-surface bg-surface2 text-[8px] font-bold text-muted">
                          +{members.length - 4}
                        </span>
                      )}
                    </div>
                    <Badge tone="neutral">{members.length}</Badge>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-accent-amber" />
              <p className="text-sm font-semibold text-content">Descuentos</p>
            </div>
            <p className="mt-3 font-display text-2xl font-semibold text-content">{formatMoney(deductionTotal)}</p>
            <p className="text-[11px] text-muted">
              {activeDeductions.length} activos · {pendingWorkerChoice} esperando elección del trabajador
            </p>
            <Link to={`/companies/${company.id}/deductions`}>
              <Button variant="secondary" size="sm" className="mt-3 w-full">
                Ver módulo de descuentos
              </Button>
            </Link>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent-green" />
              <p className="text-sm font-semibold text-content">Geocercas</p>
            </div>
            {bundle.settings ? (
              <div className="mt-3 space-y-2 text-[11px] text-muted">
                <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                  <span>Perímetro principal</span>
                  <span className="font-semibold text-content">{bundle.settings.perimeterRadiusM} m</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                  <span>Sub-zona baño</span>
                  <span className="font-semibold text-content">
                    {bundle.settings.bathroom.enabled
                      ? `${bundle.settings.bathroom.radiusM} m · -${bundle.settings.bathroom.paymentPercent}%`
                      : 'Desactivada'}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-line bg-surface2 px-3 py-2">
                  <span>Límite de faltas</span>
                  <span className="font-semibold text-content">{bundle.settings.absenceLimit} días</span>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">Sin configuración.</p>
            )}
            <Link to={`/companies/${company.id}/settings`}>
              <Button variant="secondary" size="sm" className="mt-3 w-full">
                Ajustar geocercas
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-accent-amber" />
              <p className="text-sm font-semibold text-content">Solicitudes y códigos</p>
            </div>
            <Link to="/requests" className="text-[11px] font-semibold text-accent-green hover:underline">
              Gestionar
            </Link>
          </div>
          {requests.length === 0 ? (
            <p className="px-5 py-6 text-xs text-muted">Sin solicitudes pendientes.</p>
          ) : (
            <div className="divide-line">
              {requests.slice(0, 5).map((request) => (
                <div key={request.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface2 text-[10px] font-bold text-content">
                    {(request.workerName ?? request.workerEmail).slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-content">{request.workerName ?? 'Trabajador'}</p>
                    <p className="truncate text-[10px] text-muted">{request.workerEmail}</p>
                  </div>
                  <Badge tone={request.status === 'ready' ? 'green' : 'amber'}>{request.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-accent-green" />
              <p className="text-sm font-semibold text-content">Últimos registros de asistencia</p>
            </div>
            <Link
              to={`/companies/${company.id}/attendance`}
              className="text-[11px] font-semibold text-accent-green hover:underline"
            >
              Ver todo
            </Link>
          </div>
          {bundle.attendance.length === 0 ? (
            <p className="px-5 py-6 text-xs text-muted">Sin registros aún.</p>
          ) : (
            <div className="divide-line">
              {bundle.attendance.slice(0, 5).map((record) => {
                const member = bundle.members.find((item) => item.id === record.memberId)
                return (
                  <div key={record.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="w-14 text-[10px] font-semibold text-muted">{humanDateKey(record.date)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-content">{member?.name ?? 'Trabajador'}</p>
                      <p className="text-[10px] text-muted">
                        {record.kind === 'absence' ? 'Inasistencia' : `${formatMinutes(record.effectiveMinutes)} efectivos`}
                      </p>
                    </div>
                    <Badge tone={record.kind === 'absence' ? 'red' : 'green'}>{record.source}</Badge>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {terminated.length > 0 && (
        <div className="card p-5">
          <div className="flex items-center gap-2">
            <UserX className="h-4 w-4 text-accent-red" />
            <p className="text-sm font-semibold text-content">Cierre de ciclos recientes</p>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {terminated.slice(0, 4).map((member) => (
              <div key={member.id} className="rounded-xl border border-line bg-surface2 p-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface text-[10px] font-bold text-content">
                    {initials(member.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-content">{member.name}</p>
                    <p className="text-[10px] text-muted">
                      {formatDateTime(member.terminatedAt)} · {member.absenceCount} faltas
                    </p>
                  </div>
                  <MemberStatusBadge status={member.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Link to={`/companies/${company.id}/attendance`} className="card group p-4 transition hover:border-accent-green/40">
          <Clock3 className="h-4 w-4 text-accent-green" />
          <p className="mt-2 text-sm font-semibold text-content">Asistencia manual</p>
          <p className="mt-1 text-[11px] text-muted">Ajusta entradas, salidas y novedades visibles en solo lectura.</p>
          <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green">
            Abrir <ArrowUpRight className="h-3 w-3" />
          </span>
        </Link>
        <Link to={`/companies/${company.id}/deductions`} className="card group p-4 transition hover:border-accent-green/40">
          <Wallet className="h-4 w-4 text-accent-amber" />
          <p className="mt-2 text-sm font-semibold text-content">Descuentos y cuotas</p>
          <p className="mt-1 text-[11px] text-muted">Registra insumos con cobro directo o elección de cuotas.</p>
          <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green">
            Abrir <ArrowUpRight className="h-3 w-3" />
          </span>
        </Link>
        <Link to={`/companies/${company.id}/templates`} className="card group p-4 transition hover:border-accent-green/40">
          <MessageSquare className="h-4 w-4 text-accent-green" />
          <p className="mt-2 text-sm font-semibold text-content">Plantillas de WhatsApp</p>
          <p className="mt-1 text-[11px] text-muted">Edita mensajes cálidos y formales con variables dinámicas.</p>
          <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green">
            Abrir <ArrowUpRight className="h-3 w-3" />
          </span>
        </Link>
      </div>
    </div>
  )
}
