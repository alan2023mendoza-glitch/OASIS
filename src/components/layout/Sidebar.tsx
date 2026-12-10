import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  ChevronRight,
  Inbox,
  LayoutDashboard,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { BrandMark } from '../BrandMark'
import { useData } from '../../context/DataContext'
import { cn, companyMatchesSearch, initials, isTerminatedStatus } from '../../lib/utils'
import { useLanguage } from '../../context/LanguageContext'
import { firebaseConfigured } from '../../lib/firebase'
import { CompanyStatusBadge } from '../ui/Badge'

const NAV = [
  { to: '/', label: 'Panel general', icon: LayoutDashboard, end: true },
  { to: '/companies/new', label: 'Registrar mi empresa', icon: Plus },
  { to: '/requests', label: 'Solicitudes de código', icon: Inbox },
]

export function Sidebar({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { companies, pendingRequests, bundles } = useData()
  const { t } = useLanguage()
  const [companySearch, setCompanySearch] = useState('')
  const pendingCount = pendingRequests.filter((request) => request.status === 'pending_area_match').length
  const visibleCompanies = companies.filter((company) => companyMatchesSearch(company, companySearch))
  const NAV_ITEMS = NAV.map((item) => ({
    ...item,
    label: item.to === '/' ? t('panel') : item.to === '/companies/new' ? t('registerCompany') : t('codeRequests'),
  }))

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'safe-top safe-bottom fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-line bg-surface shadow-panel transition-transform duration-300',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-5">
          <BrandMark size={42} withWordmark />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line bg-surface2 p-2 text-muted"
            aria-label="Cerrar menú"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-surface2 text-content'
                    : 'text-muted hover:bg-surface2 hover:text-content',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface2 text-muted transition',
                      isActive && 'border-accent-green/30 bg-accent-green/10 text-accent-green',
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                  </span>
                  <span className="flex-1">{item.label}</span>
                  {item.to === '/requests' && pendingCount > 0 && (
                    <span className="rounded-full bg-accent-amber/15 px-2 py-0.5 text-[10px] font-bold text-accent-amber">
                      {pendingCount}
                    </span>
                  )}
                  <ChevronRight
                    className={cn(
                      'h-3.5 w-3.5 text-muted opacity-0 transition group-hover:opacity-100',
                      isActive && 'opacity-100',
                    )}
                  />
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center justify-between px-5 pb-2 pt-2">
          <p className="label">{t('myCompanies')}</p>
          <span className="text-[10px] font-semibold text-muted">{companies.length}</span>
        </div>
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={companySearch}
              onChange={(event) => setCompanySearch(event.target.value)}
              placeholder="Buscar empresa… (sin importar mayúsculas)"
              className="field py-2 pl-9 text-xs"
              aria-label="Buscar empresa"
            />
          </div>
        </div>

        <div className="hide-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {visibleCompanies.length === 0 && (
            <p className="rounded-xl border border-dashed border-line px-3 py-4 text-xs leading-relaxed text-muted">
              {companies.length === 0
                ? 'Aún no tienes empresas registradas. Crea la primera para comenzar.'
                : 'Sin empresas que coincidan con la búsqueda.'}
            </p>
          )}
          {visibleCompanies.map((company) => {
            const bundle = bundles[company.id]
            const memberCount = bundle?.members.filter((member) => !isTerminatedStatus(member.status)).length ?? 0
            return (
              <NavLink
                key={company.id}
                to={`/companies/${company.id}`}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    'block rounded-xl border border-transparent px-3 py-2.5 transition',
                    isActive
                      ? 'border-line bg-surface2'
                      : 'hover:border-line hover:bg-surface2',
                  )
                }
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-canvas font-display text-[11px] font-bold text-content">
                    {initials(company.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-content">{company.name}</p>
                    <p className="mt-0.5 text-[10px] text-muted">
                      {memberCount} trabajadores · {company.workerLimit} cupos
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <CompanyStatusBadge status={company.status} />
                  <span className="text-[10px] font-medium text-muted">
                    {company.planTier === 'corporate'
                      ? 'Corporativo'
                      : company.planTier === 'edu'
                        ? 'Institucional'
                        : 'Personal'}
                  </span>
                </div>
              </NavLink>
            )
          })}
        </div>

        <div className="border-t border-line px-4 py-4">
          <div className="space-y-2.5 rounded-xl border border-line bg-surface2 p-3">
            <p className="flex items-start gap-2 text-[11px] font-semibold leading-snug text-content">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-green" />
              {t('connectedEncrypted')}
              <span className={cn('ml-auto h-2 w-2 shrink-0 rounded-full', firebaseConfigured ? 'bg-accent-green' : 'bg-accent-amber')} />
            </p>
            <p className="flex items-start gap-2 text-[11px] leading-snug text-muted">
              <span className="relative mt-0.5 flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-green opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-accent-green" />
              </span>
              {t('realtimeSync')}
            </p>
          </div>
        </div>
      </aside>
    </>
  )
}
