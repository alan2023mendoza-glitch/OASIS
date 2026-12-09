import { useMemo, useState } from 'react'
import { CheckCircle2, Clock3, Receipt, Wallet } from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useLanguage } from '../context/LanguageContext'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Select } from '../components/ui/Field'
import { EmptyState } from '../components/ui/EmptyState'
import { computePayroll, payrollRecordFromRow, type PayrollRow } from '../lib/metrics'
import { markPayrollPaid, saveCompanySettings, savePayrollRecord } from '../lib/services'
import { formatMinutes, formatMoney, initials, todayKey } from '../lib/utils'

type PeriodMode = 'todo' | 'semana' | 'mes'

function periodKeyFor(mode: PeriodMode): string {
  if (mode === 'todo') return 'todo'
  if (mode === 'semana') return 'semana'
  return todayKey().slice(0, 7)
}

/** Módulo de Pagos y Nómina General: total a pagar y lista ordenada por trabajador. */
export function PayrollPage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const toast = useToast()
  const { t } = useLanguage()
  const bundle = getBundle(company.id)

  const [rateInput, setRateInput] = useState(String(bundle.settings?.hourlyRate ?? 5))
  const [periodMode, setPeriodMode] = useState<PeriodMode>('todo')
  const [sortMode, setSortMode] = useState<'name' | 'net'>('name')
  const [busy, setBusy] = useState(false)

  const periodKey = periodKeyFor(periodMode)
  const since = periodMode === 'semana' ? todayKey(new Date(Date.now() - 6 * 86400000)) : undefined

  const rows = useMemo(
    () =>
      computePayroll(bundle, {
        hourlyRate: Math.max(0, Number(rateInput) || 0),
        periodKey,
        attendanceSince: since,
      }),
    [bundle, rateInput, periodKey, since],
  )

  const ordered = useMemo(() => {
    const list = [...rows]
    if (sortMode === 'net') list.sort((a, b) => b.net - a.net)
    return list
  }, [rows, sortMode])

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, row) => ({
          gross: acc.gross + row.gross,
          deductions: acc.deductions + row.deductionsTotal,
          net: acc.net + row.net,
          paidNet: acc.paidNet + (row.status === 'paid' ? row.net : 0),
        }),
        { gross: 0, deductions: 0, net: 0, paidNet: 0 },
      ),
    [rows],
  )

  const saveRate = async () => {
    if (!bundle.settings) return
    setBusy(true)
    try {
      await saveCompanySettings(company.id, { ...bundle.settings, hourlyRate: Math.max(0, Number(rateInput) || 0) })
      toast.success('Valor/hora guardado', 'Se aplicará al cálculo de la nómina general.')
    } catch (error) {
      toast.error('No se pudo guardar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const markPaid = async (row: PayrollRow) => {
    setBusy(true)
    try {
      const record = payrollRecordFromRow(company.id, row, periodKey, 'paid', row.paymentId)
      await savePayrollRecord(record)
      toast.success('Pago registrado', `${row.name} · ${formatMoney(row.net)}`)
    } catch (error) {
      toast.error('No se pudo registrar el pago', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const payAll = async () => {
    const pending = rows.filter((row) => row.status !== 'paid')
    if (pending.length === 0) return
    setBusy(true)
    try {
      for (const row of pending) {
        await savePayrollRecord(payrollRecordFromRow(company.id, row, periodKey, 'paid', row.paymentId))
      }
      toast.success('Nómina pagada', `${pending.length} trabajador(es) · ${formatMoney(pending.reduce((sum, row) => sum + row.net, 0))}`)
    } catch (error) {
      toast.error('No se pudo pagar todo', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <h2 className="w-full break-words font-display text-lg font-semibold leading-snug text-content">
            Pagos y Nómina General
          </h2>
          <p className="mt-1 w-full text-[11px] leading-relaxed text-muted">
            Horas efectivas × valor/hora menos descuentos directos o cuotas del periodo, por trabajador.
          </p>
        </div>
        <Button onClick={() => void payAll()} loading={busy} disabled={rows.length === 0 || rows.every((row) => row.status === 'paid')}>
          <CheckCircle2 className="h-4 w-4" />
          Marcar todo pagado
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('hourlyRate')} htmlFor="payroll-rate">
          <Input id="payroll-rate" type="number" min={0} step="0.25" value={rateInput} onChange={(event) => setRateInput(event.target.value)} />
        </Field>
        <Field label="Periodo" htmlFor="payroll-period">
          <Select id="payroll-period" value={periodMode} onChange={(event) => setPeriodMode(event.target.value as PeriodMode)}>
            <option value="todo">Todo lo registrado</option>
            <option value="semana">Últimos 7 días</option>
            <option value="mes">Este mes</option>
          </Select>
        </Field>
        <Field label="Orden de la lista" htmlFor="payroll-sort">
          <Select id="payroll-sort" value={sortMode} onChange={(event) => setSortMode(event.target.value as 'name' | 'net')}>
            <option value="name">Por nombre (A–Z)</option>
            <option value="net">Mayor neto primero</option>
          </Select>
        </Field>
      </div>
      <div>
        <Button size="sm" variant="secondary" onClick={() => void saveRate()} loading={busy}>
          Guardar valor/hora de la empresa
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="label">{t('totalToPay')}</p>
            <Wallet className="h-4 w-4 shrink-0 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-content">{formatMoney(totals.net)}</p>
          <p className="text-[10px] text-muted">{rows.length} trabajadores</p>
        </div>
        <div className="card p-4">
          <p className="label">{t('gross')}</p>
          <p className="mt-2 font-display text-xl font-semibold text-content">{formatMoney(totals.gross)}</p>
          <p className="flex items-center gap-1 text-[10px] text-muted"><Clock3 className="h-3 w-3" /> horas efectivas × valor/hora</p>
        </div>
        <div className="card p-4">
          <p className="label">Descuentos del periodo</p>
          <p className="mt-2 font-display text-xl font-semibold text-accent-amber">−{formatMoney(totals.deductions)}</p>
          <p className="text-[10px] text-muted">directos o cuotas</p>
        </div>
        <div className="card p-4">
          <p className="label">Ya pagado</p>
          <p className="mt-2 font-display text-xl font-semibold text-accent-green">{formatMoney(totals.paidNet)}</p>
          <p className="text-[10px] text-muted">en este periodo</p>
        </div>
      </div>

      {ordered.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title="Sin trabajadores para nómina"
          description="Agrega personal en un área para calcular sus pagos generales."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1.4fr_0.9fr_0.8fr_0.9fr_0.9fr_0.7fr_auto] gap-2 border-b border-line px-5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted lg:grid">
            <span>{t('worker')}</span>
            <span>Horas efectivas</span>
            <span>{t('gross')}</span>
            <span>Descuentos</span>
            <span>{t('netToPay')}</span>
            <span>{t('status')}</span>
            <span />
          </div>
          <div className="divide-line">
            {ordered.map((row) => (
              <div key={row.memberId} className="grid gap-2 px-4 py-3.5 sm:px-5 lg:grid-cols-[1.4fr_0.9fr_0.8fr_0.9fr_0.9fr_0.7fr_auto] lg:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2 font-display text-[10px] font-bold text-content">
                    {initials(row.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-content">{row.name}</p>
                    <p className="truncate text-[10px] text-muted">
                      {row.areaName} · {formatMoney(row.hourlyRate)}/h
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-muted">
                  {formatMinutes(row.effectiveMinutes)} <span className="text-muted">({row.effectiveHours.toFixed(2)} h)</span>
                </span>
                <span className="text-[11px] text-content">{formatMoney(row.gross)}</span>
                <span className="text-[11px] text-accent-amber">
                  −{formatMoney(row.deductionsTotal)}
                  {row.deductionCount > 0 && <span className="text-muted"> ({row.deductionCount})</span>}
                </span>
                <span className="font-display text-sm font-semibold text-content">{formatMoney(row.net)}</span>
                <Badge tone={row.status === 'paid' ? 'green' : 'amber'}>{row.status === 'paid' ? t('paid') : t('pending')}</Badge>
                <div>
                  {row.status !== 'paid' ? (
                    <Button size="sm" variant="secondary" onClick={() => void markPaid(row)} loading={busy}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Pagar
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-green">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Pagado
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface2 px-5 py-3.5">
            <span className="text-[11px] text-muted">Neto total a pagar en el periodo</span>
            <span className="font-display text-lg font-bold text-content">{formatMoney(totals.net)}</span>
          </div>
        </Card>
      )}
    </div>
  )
}
