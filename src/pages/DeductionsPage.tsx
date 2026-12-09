import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock4,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { createDeduction, deleteDeduction, settleDeduction } from '../lib/services'
import { formatDate, formatMoney, initials , isTerminatedStatus} from '../lib/utils'
import type { Deduction } from '../lib/types'

function statusMeta(status: Deduction['status']): {
  label: string
  tone: 'green' | 'amber' | 'red' | 'neutral' | 'blue'
} {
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

export function DeductionsPage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const { user } = useAuth()
  const toast = useToast()
  const bundle = getBundle(company.id)
  const { t } = useLanguage()

  const [modalOpen, setModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'paid'>('all')

  const [memberId, setMemberId] = useState('')
  const [concept, setConcept] = useState('')
  const [amount, setAmount] = useState('10.00')
  const [mode, setMode] = useState<'direct' | 'installments'>('direct')
  const [maxMonths, setMaxMonths] = useState('3')
  const [note, setNote] = useState('')

  const members = useMemo(
    () =>
      bundle.members
        .filter((member) => !isTerminatedStatus(member.status))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [bundle.members],
  )

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return bundle.deductions.filter((deduction) => {
      if (statusFilter === 'active' && deduction.status === 'paid') return false
      if (statusFilter === 'pending' && deduction.status !== 'pending_worker_choice') return false
      if (statusFilter === 'paid' && deduction.status !== 'paid') return false
      if (!term) return true
      const member = bundle.members.find((item) => item.id === deduction.memberId)
      return (
        member?.name.toLowerCase().includes(term) ||
        deduction.concept.toLowerCase().includes(term)
      )
    })
  }, [bundle.deductions, bundle.members, search, statusFilter])

  const active = bundle.deductions.filter((deduction) => deduction.status !== 'paid')
  const pending = bundle.deductions.filter((deduction) => deduction.status === 'pending_worker_choice')
  const paid = bundle.deductions.filter((deduction) => deduction.status === 'paid')
  const activeTotal = active.reduce((total, deduction) => total + deduction.amount, 0)

  const openCreate = () => {
    setMemberId(members[0]?.id ?? '')
    setConcept('')
    setAmount('10.00')
    setMode('direct')
    setMaxMonths('3')
    setNote('')
    setModalOpen(true)
  }

  const submit = async () => {
    if (!memberId || !concept.trim() || Number(amount) <= 0) {
      toast.error('Datos incompletos', 'Selecciona trabajador, describe el insumo y usa un monto válido.')
      return
    }
    setBusy(true)
    try {
      const member = members.find((item) => item.id === memberId)
      await createDeduction({
        companyId: company.id,
        memberId,
        areaId: member?.areaId ?? null,
        concept: note.trim() ? `${concept.trim()} · ${note.trim()}` : concept,
        amount: Number(amount),
        mode,
        maxMonths: mode === 'installments' ? Number(maxMonths) : undefined,
        createdBy: user?.uid ?? 'admin',
      })
      toast.success(
        'Descuento registrado',
        mode === 'direct'
          ? 'Se aplicará completo en el siguiente cierre.'
          : 'Quedó pendiente de elección del trabajador en Mi Camello.',
      )
      setModalOpen(false)
    } catch (error) {
      toast.error('No se pudo registrar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const settle = async (deduction: Deduction) => {
    try {
      await settleDeduction(company.id, deduction.id)
      toast.success('Descuento marcado como pagado', formatMoney(deduction.amount))
    } catch (error) {
      toast.error('No se pudo actualizar', error instanceof Error ? error.message : undefined)
    }
  }

  const remove = async (deduction: Deduction) => {
    try {
      await deleteDeduction(company.id, deduction.id)
      toast.success('Descuento eliminado')
    } catch (error) {
      toast.error('No se pudo eliminar', error instanceof Error ? error.message : undefined)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="w-full break-words font-display text-lg font-semibold leading-snug text-content">{t('deductions')} por insumos</h2>
          <p className="text-[11px] text-muted">
            Cobro directo o cuotas elegidas por el trabajador en Mi Camello.
          </p>
        </div>
        <Button onClick={openCreate} disabled={members.length === 0}>
          <Plus className="h-4 w-4" />
          Nuevo descuento
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Monto activo</p>
            <Wallet className="h-4 w-4 text-accent-amber" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{formatMoney(activeTotal)}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Activos</p>
            <Receipt className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{active.length}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Esperando elección</p>
            <Clock4 className="h-4 w-4 text-accent-amber" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{pending.length}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Pagados</p>
            <CheckCircle2 className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{paid.length}</p>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por trabajador o concepto…"
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface2 p-1">
            {(
              [
                ['all', 'Todos'],
                ['active', 'Activos'],
                ['pending', 'Elección'],
                ['paid', 'Pagados'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  statusFilter === value ? 'bg-surface text-content shadow-soft' : 'text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-5 w-5" />}
            title="Sin descuentos"
            description="Registra insumos, herramientas o materiales. Podrás elegir cobro directo o permitir cuotas."
            className="border-0 bg-transparent"
            action={
              members.length > 0 ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo descuento
                </Button>
              ) : (
                <p className="text-[11px] text-muted">Agrega trabajadores primero.</p>
              )
            }
          />
        ) : (
          <div className="divide-line">
            {filtered.map((deduction) => {
              const member = bundle.members.find((item) => item.id === deduction.memberId)
              const meta = statusMeta(deduction.status)
              const totalInstallments = deduction.installments?.length ?? 0
              const paidInstallments = deduction.installments?.filter((item) => item.paid).length ?? 0
              return (
                <div key={deduction.id} className="flex flex-wrap items-start gap-3 px-4 py-3.5 sm:px-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface2 font-display text-[10px] font-bold text-content">
                    {initials(member?.name ?? '??')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-semibold text-content">{member?.name ?? 'Trabajador'}</p>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <Badge tone="neutral">{deduction.mode === 'direct' ? 'Directo' : `Máx. ${deduction.maxMonths ?? 3} meses`}</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">{deduction.concept}</p>
                    <p className="mt-0.5 text-[10px] text-muted">
                      Registrado {formatDate(deduction.createdAt)}
                      {totalInstallments > 0 && ` · ${paidInstallments}/${totalInstallments} cuotas pagadas`}
                      {deduction.workerChoice &&
                        ` · Elección: ${deduction.workerChoice.type === 'weekly' ? 'semanal' : deduction.workerChoice.type === 'monthly' ? 'mensual' : 'directo'} (${deduction.workerChoice.count}x ${formatMoney(deduction.workerChoice.amountPerInstallment)})`}
                    </p>
                    {deduction.installments && deduction.installments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {deduction.installments.map((installment) => (
                          <span
                            key={installment.index}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              installment.paid
                                ? 'border-accent-green/30 bg-accent-green/10 text-accent-green'
                                : 'border-line bg-surface2 text-muted'
                            }`}
                          >
                            Cuota {installment.index}: {formatMoney(installment.amount)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-display text-base font-semibold text-content">{formatMoney(deduction.amount)}</p>
                    <p className="text-[10px] text-muted">
                      {deduction.status === 'pending_worker_choice' ? 'pendiente en Mi Camello' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {deduction.status !== 'paid' && (
                      <Button size="sm" variant="secondary" onClick={() => void settle(deduction)}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Marcar pagado</span>
                      </Button>
                    )}
                    <Button size="icon-sm" variant="ghost" onClick={() => void remove(deduction)} aria-label="Eliminar">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nuevo descuento"
        description="Selecciona al trabajador y define si el cobro es directo o si permites cuotas."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submit} loading={busy}>
              <Receipt className="h-4 w-4" />
              Registrar descuento
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Trabajador" htmlFor="ded-worker">
              <Select id="ded-worker" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Monto (USD)" htmlFor="ded-amount-page">
              <Input
                id="ded-amount-page"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
          </div>
          <Field label="Concepto" htmlFor="ded-concept-page">
            <Input
              id="ded-concept-page"
              value={concept}
              onChange={(event) => setConcept(event.target.value)}
              placeholder="Ej. Insumos, herramientas, materiales…"
            />
          </Field>
          <Field label="Detalle" hint="opcional" htmlFor="ded-note-page">
            <Textarea
              id="ded-note-page"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              placeholder="Referencia o justificación"
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode('direct')}
              className={`rounded-2xl border p-4 text-left transition ${
                mode === 'direct'
                  ? 'border-accent-green/50 bg-accent-green/5'
                  : 'border-line bg-surface2'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-content">Descuento directo</p>
                {mode === 'direct' && <CheckCircle2 className="h-4 w-4 text-accent-green" />}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">100% en el siguiente cierre.</p>
            </button>
            <button
              type="button"
              onClick={() => setMode('installments')}
              className={`rounded-2xl border p-4 text-left transition ${
                mode === 'installments'
                  ? 'border-accent-amber/50 bg-accent-amber/5'
                  : 'border-line bg-surface2'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-content">Permitir cuotas</p>
                {mode === 'installments' && <CheckCircle2 className="h-4 w-4 text-accent-amber" />}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                El trabajador elige directo, semanal o mensual.
              </p>
            </button>
          </div>
          {mode === 'installments' && (
            <Field label="Plazo máximo (meses)" htmlFor="ded-months-page">
              <div className="flex items-center gap-3">
                <input
                  id="ded-months-page"
                  type="range"
                  min={1}
                  max={12}
                  value={maxMonths}
                  onChange={(event) => setMaxMonths(event.target.value)}
                  className="flex-1"
                />
                <span className="w-16 rounded-lg border border-line bg-surface2 px-2 py-1.5 text-center text-xs font-semibold text-content">
                  {maxMonths} m
                </span>
              </div>
            </Field>
          )}
          <div className="rounded-xl border border-accent-amber/25 bg-accent-amber/5 px-3.5 py-3 text-[10px] leading-relaxed text-muted">
            Si eliges cuotas, el descuento queda en <span className="font-mono text-accent-amber">pending_worker_choice</span>{' '}
            hasta que el trabajador decida desde Mi Camello. Las cuotas se calculan automáticamente.
          </div>
        </div>
      </Modal>
    </div>
  )
}
