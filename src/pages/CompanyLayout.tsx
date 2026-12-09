import { useState } from 'react'
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Clock3,
  MapPin,
  Settings2,
  ShieldCheck,
  Users,
  Wallet,
  MessageSquare,
  LayoutDashboard,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { Badge, CompanyStatusBadge, PlanBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { verifyCompany } from '../lib/services'
import { cn, initials } from '../lib/utils'
import type { Company } from '../lib/types'

export interface CompanyOutletContext {
  company: Company
}

export function useCompanyContext(): CompanyOutletContext {
  return useOutletContext<CompanyOutletContext>()
}

const TABS = [
  { to: '', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: 'settings', label: 'Configuración', icon: Settings2 },
  { to: 'attendance', label: 'Asistencia', icon: Clock3 },
  { to: 'deductions', label: 'Descuentos', icon: Wallet },
  { to: 'templates', label: 'Plantillas', icon: MessageSquare },
]

export function CompanyLayout() {
  const { companyId } = useParams<{ companyId: string }>()
  const { companies, getBundle, loading } = useData()
  const toast = useToast()
  const [verifying, setVerifying] = useState(false)

  const company = companies.find((item) => item.id === companyId)
  const bundle = company ? getBundle(company.id) : null

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="card p-6">
          <div className="skeleton h-6 w-56" />
          <div className="mt-3 skeleton h-3 w-80" />
        </div>
        <div className="skeleton h-12 w-full" />
        <div className="skeleton h-48 w-full" />
      </div>
    )
  }

  if (!company) {
    return (
      <EmptyState
        icon={<Building2 className="h-6 w-6" />}
        title="Empresa no encontrada"
        description="Es posible que la empresa haya sido eliminada o que no tengas acceso a ella."
        action={
          <Link to="/">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              Volver al panel
            </Button>
          </Link>
        }
      />
    )
  }

  const activeMembers = bundle?.members.filter((member) => member.status !== 'terminated_auto').length ?? 0
  const readyCodes = bundle?.members.filter(
    (member) => member.codeStatus === 'ready' && member.status !== 'terminated_auto',
  ).length ?? 0

  const handleVerify = async () => {
    setVerifying(true)
    try {
      const result = await verifyCompany(company)
      toast.success(
        'Empresa verificada',
        `Activada según su plan. ${result.codesIssued} código(s) emitidos y solicitudes cruzadas.`,
      )
    } catch (error) {
      toast.error('No se pudo verificar', error instanceof Error ? error.message : undefined)
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className="space-y-5">
      <Link
        to="/"
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition hover:text-content"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Panel general
      </Link>

      <div className="card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface2 font-display text-sm font-bold text-content">
            {initials(company.name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold tracking-tight text-content sm:text-2xl">
                {company.name}
              </h1>
              <CompanyStatusBadge status={company.status} />
              <PlanBadge tier={company.planTier} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {company.address || 'Sin dirección'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {activeMembers}/{company.workerLimit} trabajadores
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                {company.lat.toFixed(5)}, {company.lng.toFixed(5)}
              </span>
              <span className="inline-flex items-center gap-1">{company.timezone}</span>
              {readyCodes > 0 && <Badge tone="green">{readyCodes} códigos listos</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {company.status === 'standby' && (
              <Button variant="amber" onClick={handleVerify} loading={verifying}>
                <ShieldCheck className="h-4 w-4" />
                Verificar empresa
              </Button>
            )}
            <Link to={`/companies/${company.id}/settings`}>
              <Button variant="secondary">
                <Settings2 className="h-4 w-4" />
                Configuración
              </Button>
            </Link>
          </div>
        </div>

        {company.status === 'standby' && (
          <div className="mt-4 rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-xs leading-relaxed text-muted">
            <span className="font-semibold text-accent-amber">En verificación del sistema.</span>{' '}
            La empresa está registrada y sus datos guardados. Los códigos de trabajadores permanecen
            retenidos hasta la activación. Plan {company.planTier === 'corporate' ? 'corporativo' : company.planTier === 'edu' ? 'institucional' : 'personal'} ·{' '}
            {company.workerLimit} trabajadores.
          </div>
        )}
      </div>

      <div className="hide-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1.5">
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to ? `/companies/${company.id}/${tab.to}` : `/companies/${company.id}`}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition',
                isActive
                  ? 'bg-surface2 text-content shadow-soft'
                  : 'text-muted hover:bg-surface2 hover:text-content',
              )
            }
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label}
          </NavLink>
        ))}
      </div>

      <Outlet context={{ company } satisfies CompanyOutletContext} />
    </div>
  )
}
