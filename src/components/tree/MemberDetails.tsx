import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileText,
  MessageCircle,
  Plus,
  Receipt,
  ShieldAlert,
  ShowerHead,
  TimerOff,
  UserX,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { useToast } from '../../context/ToastContext'
import { openWhatsApp } from '../../lib/whatsapp'
import { dismissalTemplateKey, renderTemplate } from '../../lib/templates'
import { downloadCertificate, printCertificate } from '../../lib/certificate'
import { recordCertificate } from '../../lib/services'
import { activeDeductionsFor, computeLiveMemberMetrics, useNowTick } from '../../lib/metrics'
import { formatLiveDuration, formatMoney, formatMinutes , isTerminatedStatus} from '../../lib/utils'
import type {
  AttendanceRecord,
  Company,
  CompanySettings,
  Deduction,
  LiveMovement,
  Member,
  WhatsAppTemplate,
} from '../../lib/types'

function deductionStatus(status: Deduction['status']): { label: string; tone: 'green' | 'amber' | 'red' | 'neutral' | 'blue' } {
  switch (status) {
    case 'paid':
      return { label: 'Pagado', tone: 'green' }
    case 'pending_worker_choice':
      return { label: 'Esperando elección', tone: 'amber' }
    case 'installments_agreed':
      return { label: 'En cuotas', tone: 'blue' }
    case 'direct':
      return { label: 'Cobro directo', tone: 'neutral' }
    default:
      return { label: status, tone: 'neutral' }
  }
}

interface Props {
  member: Member
  company: Company
  areaName: string
  settings: CompanySettings | null
  attendance: AttendanceRecord[]
  movements?: LiveMovement[]
  deductions: Deduction[]
  templates: WhatsAppTemplate[]
  onAddDeduction: (member: Member) => void
  onRegisterAbsence: (member: Member) => void
  onTerminate: (member: Member) => void
  onSettleDeduction: (deduction: Deduction) => void
}

export function MemberDetails({
  member,
  company,
  areaName,
  settings,
  attendance,
  movements,
  deductions,
  templates,
  onAddDeduction,
  onRegisterAbsence,
  onTerminate,
  onSettleDeduction,
}: Props) {
  const toast = useToast()
  // Conteo en vivo: primera pasada detecta el tramo abierto y useNowTick
  // refresca cada segundo mientras el trabajador sigue dentro de la geocerca.
  const firstPass = computeLiveMemberMetrics(member, attendance, movements ?? [], Date.now())
  const nowMs = useNowTick(Boolean(firstPass.isLive))
  const metrics = firstPass.isLive
    ? computeLiveMemberMetrics(member, attendance, movements ?? [], nowMs)
    : firstPass
  const activeDeductions = activeDeductionsFor(deductions, member.id)
  const deductionTotal = activeDeductions.reduce((total, deduction) => total + deduction.amount, 0)
  const limit = settings?.absenceLimit ?? 3

  const templateFor = (key: string) => templates.find((template) => template.key === key && template.active)

  const sendTemplate = (key: string, extra?: { minutos?: number; dias?: number }) => {
    const template = templateFor(key)
    if (!template) {
      toast.error('Plantilla no disponible', 'Activa una plantilla para este escenario en Plantillas de WhatsApp.')
      return
    }
    if (!member.phone) {
      toast.info('Sin WhatsApp registrado', 'Agrega el número del trabajador para enviar esta alerta.')
      return
    }
    const message = renderTemplate(template.body, {
      nombre: member.name,
      empresa: company.name,
      area: areaName,
      dias_falta: extra?.dias ?? Math.max(member.absenceCount, 1),
      minutos: extra?.minutos ?? 0,
    })
    openWhatsApp(member.phone, message)
    toast.success('WhatsApp preparado', 'Se abrió WhatsApp con el mensaje personalizado.')
  }

  const emitCertificate = async (opts?: { effectiveMinutes?: number; endAt?: number | null }) => {
    await recordCertificate({
      companyId: company.id,
      memberId: member.id,
      memberName: member.name,
      areaName,
      reason: member.termination?.reason ?? 'consulta',
      effectiveMinutes: opts?.effectiveMinutes,
      issuedBy: company.ownerUid,
    }).catch(() => null)
    if (!printCertificate(member, company, areaName, opts)) {
      downloadCertificate(member, company, areaName, opts)
    }
  }

  const alerts: Array<{
    key: string
    tone: 'amber' | 'red'
    title: string
    description: string
    action: () => void
    actionLabel: string
  }> = []

  if (settings?.bathroom.enabled && metrics.todayBathroom > settings.bathroom.maxMinutes) {
    alerts.push({
      key: 'bathroom',
      tone: 'amber',
      title: 'Exceso en baño / descanso',
      description: `${formatMinutes(metrics.todayBathroom)} acumulados hoy frente a un máximo de ${settings.bathroom.maxMinutes} min.`,
      action: () => sendTemplate('bathroom_overstay', { minutos: metrics.todayBathroom }),
      actionLabel: 'Enviar WhatsApp',
    })
  }

  if (metrics.todayNonWorked > 0) {
    alerts.push({
      key: 'perimeter',
      tone: 'amber',
      title: 'Tiempo fuera del perímetro',
      description: `${formatMinutes(metrics.todayNonWorked)} registrados fuera del perímetro hoy.`,
      action: () => sendTemplate('perimeter_exit', { minutos: metrics.todayNonWorked }),
      actionLabel: 'Enviar WhatsApp',
    })
  }

  if (member.absenceCount === 1) {
    alerts.push({
      key: 'absence-1',
      tone: 'amber',
      title: 'Inasistencia día 1',
      description: 'Enviar mensaje cálido de ánimo y apoyo familiar.',
      action: () => sendTemplate('absence_1', { dias: member.absenceCount }),
      actionLabel: 'Enviar WhatsApp',
    })
  } else if (member.absenceCount === 2) {
    alerts.push({
      key: 'absence-2',
      tone: 'amber',
      title: 'Inasistencia día 2',
      description: 'Mensaje motivacional para que no pierda su empleo.',
      action: () => sendTemplate('absence_2', { dias: member.absenceCount }),
      actionLabel: 'Enviar WhatsApp',
    })
  } else if (member.absenceCount >= limit) {
    alerts.push({
      key: 'absence-limit',
      tone: 'red',
      title: 'Límite de faltas alcanzado',
      description: `${member.absenceCount} de ${limit} inasistencias permitidas. Aviso formal suavizado por género.`,
      action: () =>
        sendTemplate(templates.some((item) => item.key === dismissalTemplateKey(member.gender)) ? dismissalTemplateKey(member.gender) : 'absence_limit', { dias: member.absenceCount }),
      actionLabel: 'Enviar aviso',
    })
  }

  const liveBucket = (bucket: 'effective' | 'nonWorked' | 'bathroom') =>
    Boolean(metrics.isLive && metrics.liveBuckets?.includes(bucket))
  const metricTiles = [
    {
      label: 'Tiempo efectivo hoy',
      value: formatLiveDuration(metrics.todayEffectiveSeconds ?? metrics.todayEffective * 60, liveBucket('effective')),
      icon: Clock3,
      tone: 'text-accent-green',
      live: liveBucket('effective'),
    },
    {
      label: 'Efectivo semanal',
      value: formatLiveDuration(metrics.weekEffectiveSeconds ?? metrics.weekEffective * 60, liveBucket('effective')),
      icon: CheckCircle2,
      tone: 'text-accent-green',
      live: liveBucket('effective'),
    },
    {
      label: 'No trabajado hoy',
      value: formatLiveDuration(metrics.todayNonWorkedSeconds ?? metrics.todayNonWorked * 60, liveBucket('nonWorked')),
      icon: TimerOff,
      tone: 'text-accent-red',
      live: liveBucket('nonWorked'),
    },
    {
      label: 'No trabajado semanal',
      value: formatLiveDuration(metrics.weekNonWorkedSeconds ?? metrics.weekNonWorked * 60, liveBucket('nonWorked')),
      icon: TimerOff,
      tone: 'text-accent-red',
      live: liveBucket('nonWorked'),
    },
    {
      label: 'Baño / descanso hoy',
      value: formatLiveDuration(metrics.todayBathroomSeconds ?? metrics.todayBathroom * 60, liveBucket('bathroom')),
      icon: ShowerHead,
      tone: 'text-accent-amber',
      live: liveBucket('bathroom'),
    },
    {
      label: 'Baño / descanso semanal',
      value: formatLiveDuration(metrics.weekBathroomSeconds ?? metrics.weekBathroom * 60, liveBucket('bathroom')),
      icon: ShowerHead,
      tone: 'text-accent-amber',
      live: liveBucket('bathroom'),
    },
  ]

  return (
    <div className="space-y-4 border-t border-line bg-canvas px-4 py-4 sm:px-5">
      {isTerminatedStatus(member.status) && member.termination && (
        <div className="rounded-2xl border border-accent-red/25 bg-accent-red/5 p-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-red/10 text-accent-red">
              <UserX className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-content">
                Contrato finalizado por límite de faltas
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Área anterior: {areaName || '—'} · Variante {member.termination.variantId} · Género{' '}
                {member.termination.gender}
              </p>
              <p className="mt-3 rounded-xl border border-line bg-surface px-3.5 py-3 text-xs leading-relaxed text-content">
                {member.termination.message}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="danger" onClick={() => member.phone && openWhatsApp(member.phone, member.termination?.message ?? '')}>
                  <MessageCircle className="h-3.5 w-3.5" />
                  Enviar cierre de ciclo por WhatsApp
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void emitCertificate({ endAt: member.terminatedAt })}>
                  <FileText className="h-3.5 w-3.5" />
                  Descargar Certificado Laboral
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {metricTiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center gap-1.5 text-muted">
              <tile.icon className={`h-3.5 w-3.5 ${tile.tone}`} />
              <span className="text-[10px] font-semibold uppercase tracking-wide">{tile.label}</span>
              {tile.live && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-green/15 px-1.5 py-px text-[8px] font-bold uppercase tracking-wide text-accent-green">
                  <span className="h-1 w-1 animate-pulse rounded-full bg-accent-green" />
                  En vivo
                </span>
              )}
            </div>
            <p className="mt-2 font-display text-lg font-semibold text-content">{tile.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-accent-green" />
              <p className="text-sm font-semibold text-content">Descuentos activos</p>
            </div>
            <div className="flex items-center gap-2">
              {deductionTotal > 0 && (
                <Badge tone="amber">{formatMoney(deductionTotal)}</Badge>
              )}
              <Button size="sm" variant="secondary" onClick={() => onAddDeduction(member)}>
                <Plus className="h-3.5 w-3.5" />
                Nuevo
              </Button>
            </div>
          </div>

          {activeDeductions.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">
              Sin descuentos activos. Registra insumos, herramientas o materiales cuando sea necesario.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {activeDeductions.map((deduction) => {
                const meta = deductionStatus(deduction.status)
                return (
                  <div
                    key={deduction.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface2 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-content">{deduction.concept}</p>
                      <p className="mt-0.5 text-[10px] text-muted">
                        {deduction.mode === 'direct'
                          ? 'Descuento directo'
                          : `Cuotas · máx. ${deduction.maxMonths ?? 3} meses`}
                      </p>
                    </div>
                    <span className="font-display text-sm font-semibold text-content">
                      {formatMoney(deduction.amount)}
                    </span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onSettleDeduction(deduction)}
                      title="Marcar como pagado"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-accent-amber" />
              <p className="text-sm font-semibold text-content">Alertas y WhatsApp</p>
            </div>
            <Badge tone={isTerminatedStatus(member.status) ? 'red' : 'green'} dot>
              {member.absenceCount}/{limit} faltas
            </Badge>
          </div>

          {alerts.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-xs text-muted">
              Sin alertas activas. El motor vigila tiempos de descanso, perímetro e inasistencias.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {alerts.map((alert) => (
                <div
                  key={alert.key}
                  className={
                    alert.tone === 'red'
                      ? 'rounded-xl border border-accent-red/25 bg-accent-red/5 p-3'
                      : 'rounded-xl border border-accent-amber/25 bg-accent-amber/5 p-3'
                  }
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        alert.tone === 'red' ? 'text-accent-red' : 'text-accent-amber'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-content">{alert.title}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{alert.description}</p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={alert.tone === 'red' ? 'danger' : 'secondary'}
                    className="mt-2 w-full"
                    onClick={alert.action}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {alert.actionLabel}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={() => onAddDeduction(member)}>
          <Receipt className="h-3.5 w-3.5" />
          Descuento rápido
        </Button>
        <Button size="sm" variant="amber" onClick={() => onRegisterAbsence(member)}>
          <AlertTriangle className="h-3.5 w-3.5" />
          Registrar falta
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void emitCertificate({ effectiveMinutes: metrics.weekEffective })}>
          <FileText className="h-3.5 w-3.5" />
          Certificado Laboral
        </Button>
        <Button size="sm" variant="danger" onClick={() => onTerminate(member)}>
          <UserX className="h-3.5 w-3.5" />
          Despedir / Finalizar contrato
        </Button>
        <Link
          to={`/companies/${company.id}/attendance`}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-transparent px-3 text-xs font-semibold text-content transition hover:bg-surface2"
        >
          Ver asistencia
        </Link>
        <Link
          to={`/companies/${company.id}/settings`}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-transparent px-3 text-xs font-semibold text-content transition hover:bg-surface2"
        >
          Configurar geocerca
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[10px] text-muted">Código</span>
          <span className="rounded-lg border border-line bg-surface2 px-2 py-1 font-mono text-[11px] font-semibold tracking-widest text-content">
            {member.code ?? '—'}
          </span>
          {member.codeStatus && (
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
                  : member.codeStatus}
            </Badge>
          )}
        </div>
      </div>

      {!member.phone && (
        <p className="text-[10px] text-muted">
          Este trabajador no tiene WhatsApp registrado; las alertas se muestran pero no se pueden
          enviar hasta agregar un número.
        </p>
      )}
    </div>
  )
}
