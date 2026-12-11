import { useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import {
  Bell,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Sun,
  Wifi,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useLanguage } from '../../context/LanguageContext'
import { useData } from '../../context/DataContext'
import { BrandMark } from '../BrandMark'
import { PendingSyncBadge } from '../offline/PendingSyncBadge'
import { Button } from '../ui/Button'
import { cn, initials } from '../../lib/utils'
import { formatSafeDate } from '../../lib/dateUtils'

function usePageTitle(): string {
  const { pathname } = useLocation()
  const { t } = useLanguage()
  if (pathname === '/') return t('panel')
  if (pathname === '/companies/new') return t('registerCompany')
  if (pathname === '/requests') return t('codeRequests')
  if (pathname.endsWith('/settings')) return `${t('settings')} · Geocercas`
  if (pathname.endsWith('/attendance')) return t('attendance')
  if (pathname.includes('/areas/')) return t('areas')
  if (pathname.endsWith('/deductions')) return t('deductions')
  if (pathname.endsWith('/payroll') || pathname.endsWith('/payments')) return t('payroll')
  if (pathname.endsWith('/templates')) return t('templates')
  if (pathname.startsWith('/companies/')) return 'Detalle de empresa'
  return 'Oasis de Mi Camello'
}

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user, geoStatus, requestGeo, signOut, geoError } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { lang, toggleLang } = useLanguage()
  const { pendingRequests } = useData()
  const title = usePageTitle()
  const pendingCount = pendingRequests.filter((request) => request.status === 'pending_area_match').length

  const today = useMemo(
    () =>
      formatSafeDate(
        Date.now(),
        {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        },
        '',
      ),
    [],
  )

  return (
    <header className="safe-top sticky top-0 z-30 border-b border-line bg-canvas backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:h-[72px] lg:px-8">
        <button
          type="button"
          onClick={onOpenMenu}
          className="rounded-xl border border-line bg-surface p-2 text-muted transition hover:text-content"
          aria-label="Abrir menú (☰)"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="lg:hidden">
          <BrandMark size={34} />
        </div>

        <div className="hidden min-w-0 flex-1 lg:block">
          <p className="truncate font-display text-lg font-semibold text-content">{title}</p>
          <p className="text-[11px] capitalize text-muted">{today}</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <PendingSyncBadge className="hidden sm:inline-flex" />
          <div className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-medium text-muted sm:flex">
            <Wifi className="h-3.5 w-3.5 text-accent-green" />
            <span>En vivo</span>
          </div>

          <button
            type="button"
            onClick={() => void requestGeo()}
            className={cn(
              'hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition sm:flex',
              geoStatus === 'granted'
                ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
                : 'border-accent-amber/30 bg-accent-amber/10 text-accent-amber',
            )}
            title={geoError ?? 'Ubicación administrativa'}
          >
            <MapPin className="h-3.5 w-3.5" />
            {geoStatus === 'granted' ? 'Ubicación activa' : 'Activar ubicación'}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            className="rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-bold tracking-wide text-muted transition hover:text-content"
            aria-label={lang === 'es' ? 'Switch to English' : 'Cambiar a español'}
            title={lang === 'es' ? 'Language: English' : 'Idioma: Español'}
          >
            {lang === 'es' ? 'ES | EN' : 'EN | ES'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-line bg-surface p-2 text-muted transition hover:text-content"
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={theme === 'dark' ? 'Modo claro blanco hueso' : 'Modo oscuro gerencial'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div className="relative hidden sm:block">
            <button
              type="button"
              className="rounded-xl border border-line bg-surface p-2 text-muted transition hover:text-content"
              aria-label="Solicitudes pendientes"
              title={`${pendingCount} solicitudes pendientes`}
            >
              <Bell className="h-4 w-4" />
            </button>
            {pendingCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-amber px-1 text-[9px] font-bold text-[#1b1305]">
                {pendingCount}
              </span>
            )}
          </div>

          {user && (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface p-1 pl-1.5 sm:pl-2">
              <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface2 text-[10px] font-bold text-content">
                {user.photoURL ? (
                  <img src={user.photoURL} alt={user.displayName} className="h-full w-full object-cover" />
                ) : (
                  initials(user.displayName)
                )}
              </div>
              <div className="hidden min-w-0 pr-1 md:block">
                <p className="max-w-[140px] truncate text-[11px] font-semibold leading-tight text-content">
                  {user.displayName}
                </p>
                <p className="max-w-[140px] truncate text-[10px] leading-tight text-muted">
                  {user.isDemo ? 'Modo demostración' : user.email}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void signOut()}
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
              >
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
