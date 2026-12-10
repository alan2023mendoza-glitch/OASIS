import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Inbox,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { companyMatchesSearch } from '../lib/utils'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { CompanyTree } from '../components/tree/CompanyTree'
import { InstallBanner } from '../components/pwa/InstallBanner'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { formatDateTime , isTerminatedStatus} from '../lib/utils'

export function DashboardPage() {
  const { user } = useAuth()
  const { companies, bundles, pendingRequests } = useData()
  const { t } = useLanguage()
  const [companySearch, setCompanySearch] = useState('')
  const visibleCompanies = companies.filter((company) => companyMatchesSearch(company, companySearch))

  const stats = useMemo(() => {
    let activeWorkers = 0
    let standbyWorkers = 0
    let readyCodes = 0
    let activeDeductions = 0
    let totalDeductionAmount = 0
    companies.forEach((company) => {
      const bundle = bundles[company.id]
      if (!bundle) return
      activeWorkers += bundle.members.filter((member) => member.status === 'active').length
      standbyWorkers += bundle.members.filter((member) => member.status === 'standby').length
      readyCodes += bundle.members.filter(
        (member) => member.codeStatus === 'ready' && !isTerminatedStatus(member.status),
      ).length
      bundle.deductions
        .filter((deduction) => deduction.status !== 'paid')
        .forEach((deduction) => {
          activeDeductions += 1
          totalDeductionAmount += deduction.amount
        })
    })
    return {
      activeWorkers,
      standbyWorkers,
      readyCodes,
      activeDeductions,
      totalDeductionAmount,
    }
  }, [companies, bundles])

  const pending = pendingRequests.filter((request) => request.status === 'pending_area_match')

  const firstCompanyId = companies[0]?.id
  const cards = [
    {
      label: 'Empresas',
      value: companies.length,
      hint: `${companies.filter((company) => company.status === 'active').length} activas`,
      icon: Building2,
      tone: 'text-accent-green',
      href: '#empresas',
    },
    {
      label: t('activeWorkers'),
      value: stats.activeWorkers,
      hint: `${stats.standbyWorkers} en stand-by`,
      icon: Users,
      tone: 'text-sky-400',
      href: firstCompanyId ? `/companies/${firstCompanyId}/attendance` : '#empresas',
    },
    {
      label: 'Solicitudes pendientes',
      value: pending.length,
      hint: 'esperando área',
      icon: Inbox,
      tone: 'text-accent-amber',
      href: '/requests',
    },
    {
      label: 'Códigos listos',
      value: stats.readyCodes,
      hint: 'entrega automática',
      icon: KeyRound,
      tone: 'text-accent-green',
      href: '/requests',
    },
    {
      label: 'Descuentos activos',
      value: stats.activeDeductions,
      hint: `$${stats.totalDeductionAmount.toFixed(2)} acumulados`,
      icon: Wallet,
      tone: 'text-accent-amber',
      href: firstCompanyId ? `/companies/${firstCompanyId}/deductions` : '#empresas',
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="chip border-accent-green/30 bg-accent-green/10 text-accent-green">
              <Sparkles className="h-3 w-3" />
              Panel gerencial
            </span>
            <span className="text-[11px] text-muted">Tiempo real · Mi Camello</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-content sm:text-3xl">
            {user?.displayName ? `Hola, ${user.displayName.split(' ')[0]}` : 'Panel general'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Administra tus empresas, áreas y trabajadores desde un árbol jerárquico. Los códigos,
            descansos y descuentos se sincronizan con la app del trabajador.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/requests">
            <Button variant="secondary">
              <Inbox className="h-4 w-4" />
              Solicitudes
              {pending.length > 0 && (
                <Badge tone="amber" className="ml-1">
                  {pending.length}
                </Badge>
              )}
            </Button>
          </Link>
          <Link to="/companies/new">
            <Button>
              <Plus className="h-4 w-4" />
              Registrar mi empresa
            </Button>
          </Link>
        </div>
      </div>

      <InstallBanner />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => (
          <Link key={card.label} to={card.href} className="card p-4 transition hover:border-accent-green/50">
            <div className="flex items-center justify-between gap-2">
              <p className="label">{card.label}</p>
              <card.icon className={`h-4 w-4 shrink-0 ${card.tone}`} />
            </div>
            <p className="mt-3 font-display text-2xl font-bold tracking-tight text-content">
              {card.value}
            </p>
            <p className="mt-0.5 text-[10px] text-accent-green">{card.hint}</p>
          </Link>
        ))}
      </div>

      {pending.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent-amber/30 bg-accent-amber/10 text-accent-amber">
                <Inbox className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-content">
                  Solicitudes de código en espera
                </p>
                <p className="text-[11px] text-muted">
                  No se envía nada hasta que agregues el correo dentro de un área.
                </p>
              </div>
            </div>
            <Link
              to="/requests"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green hover:underline"
            >
              Ver todas <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-line">
            {pending.slice(0, 3).map((request) => (
              <div key={request.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface2 text-[10px] font-bold text-content">
                  {(request.workerName ?? request.workerEmail).slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-content">
                    {request.workerName ?? 'Trabajador'}
                  </p>
                  <p className="truncate text-[10px] text-muted">{request.workerEmail}</p>
                </div>
                <Badge tone="amber">{request.areaHint || 'Área por asignar'}</Badge>
                <span className="text-[10px] text-muted">{formatDateTime(request.createdAt)}</span>
                <Badge tone="neutral" dot>
                  pending_area_match
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <CheckCircle2 className="h-4 w-4 text-accent-green" />
          <p className="mt-2 text-xs font-semibold text-content">1 · Registra la empresa</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Fija la sede en el mapa. Queda en stand-by hasta la verificación automática.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <KeyRound className="h-4 w-4 text-accent-amber" />
          <p className="mt-2 text-xs font-semibold text-content">2 · Agrega el correo en un área</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Cruzamos solicitudes de Mi Camello y emitimos un código alfanumérico de un solo uso.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <Wallet className="h-4 w-4 text-accent-green" />
          <p className="mt-2 text-xs font-semibold text-content">3 · Controla en tiempo real</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Perímetros, descansos, descuentos y alertas de WhatsApp desde un mismo panel.
          </p>
        </div>
      </div>

      <div id="empresas" className="scroll-mt-24">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-content">
            Jerarquía de empresas
          </h2>
          <span className="text-[11px] text-muted">Empresa › Área › Trabajador</span>
        </div>
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={companySearch}
            onChange={(event) => setCompanySearch(event.target.value)}
            placeholder="Buscar empresa… (sin importar mayúsculas, minúsculas ni espacios)"
            className="field pl-9"
            aria-label="Buscar empresa"
          />
        </div>
        <CompanyTree companies={visibleCompanies} />
      </div>
    </div>
  )
}
