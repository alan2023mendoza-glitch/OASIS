import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Clock3,
  Inbox,
  Layers,
  MapPin,
  Menu,
  MessageSquare,
  Receipt,
  Settings2,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useLanguage } from '../context/LanguageContext'
import { Badge, CompanyStatusBadge, PlanBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { verifyCompany } from '../lib/services'
import { cn, initials, isTerminatedStatus } from '../lib/utils'
import type { Company } from '../lib/types'

export interface CompanyOutletContext {
  company: Company
}

export function useCompanyContext(): CompanyOutletContext {
  return useOutletContext<CompanyOutletContext>()
}

export function CompanyLayout() {
  const { companyId } = useParams<{ companyId: string }>()
  const { companies, getBundle, loading, pendingRequests } = useData()
  const toast = useToast()
  const { t } = useLanguage()
  const location = useLocation()
  const [verifying, setVerifying] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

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
        title={t('companyNotFound')}
        description="Es posible que la empresa haya sido eliminada o que no tengas acceso a ella."
        action={
          <Link to="/">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" />
              {t('backToPanel')}
            </Button>
          </Link>
        }
      />
    )
  }

  const activeMembers = bundle?.members.filter((member) => !isTerminatedStatus(member.status)).length ?? 0
  const readyCodes = bundle?.members.filter(
    (member) => member.codeStatus === 'ready' && !isTerminatedStatus(member.status),
  ).length ?? 0
  const pendingCount = pendingRequests.filter((request) => request.status === 'pending_area_match').length

  const menuItems = [
    { to: `/companies/${company.id}`, label: t('summary'), icon: Building2, end: true },
    { to: `/companies/${company.id}/attendance`, label: t('attendance'), icon: Clock3, end: false },
    { to: `/companies/${company.id}/deductions`, label: t('deductions'), icon: Wallet, end: false },
    { to: `/companies/${company.id}/payroll`, label: t('payroll'), icon: Receipt, end: false },
    { to: `/companies/${company.id}/templates`, label: t('templates'), icon: MessageSquare, end: false },
    { to: `/companies/${company.id}/settings`, label: t('settings'), icon: Settings2, end: false },
    { to: '/requests', label: t('codeRequests'), icon: Inbox, end: false },
  ]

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
      {/* Menú lateral izquierdo desplegable (☰) de la empresa */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity',
          menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'safe-top safe-bottom fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[86vw] flex-col border-r border-line bg-surface shadow-panel transition-transform duration-300',
          menuOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-hidden={!menuOpen}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="label">{t('menu')}</p>
            <p className="truncate text-sm font-semibold text-content">{company.name}</p>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="rounded-lg border border-line bg-surface2 p-2 text-muted"
            aria-label="Cerrar menú"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="space-y-1 px-3 py-4">
          {menuItems.map((item) => (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition',
                  isActive ? 'bg-surface2 text-content' : 'text-muted hover:bg-surface2 hover:text-content',
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.to === '/requests' && pendingCount > 0 && (
                <span className="rounded-full bg-accent-amber/15 px-2 py-0.5 text-[10px] font-bold text-accent-amber">
                  {pendingCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="px-5 py-2">
          <p className="label">{t('areas')}</p>
          <div className="mt-2 space-y-1">
            {(bundle?.areas ?? []).map((area) => (
              <NavLink
                key={area.id}
                to={`/companies/${company.id}/areas/${area.id}`}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition',
                    isActive ? 'bg-surface2 text-content' : 'text-muted hover:bg-surface2 hover:text-content',
                  )
                }
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="truncate">{area.name}</span>
              </NavLink>
            ))}
            {(bundle?.areas.length ?? 0) === 0 && (
              <p className="px-3 py-2 text-[11px] text-muted">Crea áreas en Configuración.</p>
            )}
          </div>
        </div>
        <div className="mt-auto border-t border-line px-4 py-4">
          <p className="flex items-center gap-2 text-[11px] font-medium text-content">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-green" />
            {t('connectedEncrypted')}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[11px] text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-green" />
            {t('realtimeSync')}
          </p>
        </div>
      </aside>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-content shadow-soft transition hover:border-accent-green/40"
          aria-label={`Abrir ${t('menu')}`}
        >
          <Menu className="h-5 w-5" />
          {t('menu')}
        </button>
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted transition hover:text-content"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('panel')}
        </Link>
      </div>

      <div className="card w-full p-5">
        <div className="flex w-full flex-wrap items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-surface2 font-display text-sm font-bold text-content">
            {initials(company.name)}
          </span>
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <h1 className="w-full break-words font-display text-xl font-bold leading-snug tracking-tight text-content sm:text-2xl">
              {company.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <CompanyStatusBadge status={company.status} />
              <PlanBadge tier={company.planTier} />
              {readyCodes > 0 && <Badge tone="green">{readyCodes} códigos listos</Badge>}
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
                {t('settings')}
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

      <div key={location.pathname} className="page-enter">
        <Outlet context={{ company } satisfies CompanyOutletContext} />
      </div>
    </div>
  )
}
