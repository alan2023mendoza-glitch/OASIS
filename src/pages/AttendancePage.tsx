import { useMemo, useState } from 'react'
import {
  CalendarDays,
  Clock3,
  Edit3,
  Plus,
  Search,
  TimerOff,
  Trash2,
  UserX,
} from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { deleteAttendance, saveAttendance } from '../lib/services'
import { formatMinutes, humanDateKey, todayKey } from '../lib/utils'
import type { AttendanceKind, AttendanceRecord, AttendanceSource } from '../lib/types'

function minutesBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0
  const [inH, inM] = checkIn.split(':').map(Number)
  const [outH, outM] = checkOut.split(':').map(Number)
  if ([inH, inM, outH, outM].some((value) => Number.isNaN(value))) return 0
  const diff = outH * 60 + outM - (inH * 60 + inM)
  return Math.max(0, diff)
}

function sourceLabel(source: AttendanceSource): string {
  if (source === 'auto') return 'Automático'
  if (source === 'worker') return 'Mi Camello'
  return 'Manual'
}

export function AttendancePage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const toast = useToast()
  const bundle = getBundle(company.id)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<AttendanceRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState<'all' | AttendanceKind>('all')

  const [memberId, setMemberId] = useState('')
  const [date, setDate] = useState(todayKey())
  const [kind, setKind] = useState<AttendanceKind>('workday')
  const [checkIn, setCheckIn] = useState('08:00')
  const [checkOut, setCheckOut] = useState('16:00')
  const [effective, setEffective] = useState('420')
  const [nonWorked, setNonWorked] = useState('0')
  const [bathroom, setBathroom] = useState('0')
  const [source, setSource] = useState<AttendanceSource>('manual')
  const [note, setNote] = useState('')

  const members = useMemo(
    () =>
      bundle.members
        .filter((member) => member.status !== 'terminated_auto')
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [bundle.members],
  )

  const records = useMemo(() => {
    const term = search.trim().toLowerCase()
    return bundle.attendance.filter((record) => {
      if (kindFilter !== 'all' && record.kind !== kindFilter) return false
      if (!term) return true
      const member = bundle.members.find((item) => item.id === record.memberId)
      return (
        member?.name.toLowerCase().includes(term) ||
        member?.email.toLowerCase().includes(term) ||
        record.note?.toLowerCase().includes(term)
      )
    })
  }, [bundle.attendance, bundle.members, kindFilter, search])

  const today = todayKey()
  const todayRecords = bundle.attendance.filter((record) => record.date === today)
  const todayEffective = todayRecords.reduce((total, record) => total + record.effectiveMinutes, 0)
  const absences = bundle.attendance.filter((record) => record.kind === 'absence').length
  const totalNonWorked = todayRecords.reduce((total, record) => total + record.nonWorkedMinutes, 0)

  const openCreate = () => {
    setEditing(null)
    setMemberId(members[0]?.id ?? '')
    setDate(todayKey())
    setKind('workday')
    setCheckIn('08:00')
    setCheckOut('16:00')
    setEffective('420')
    setNonWorked('0')
    setBathroom('0')
    setSource('manual')
    setNote('')
    setModalOpen(true)
  }

  const openEdit = (record: AttendanceRecord) => {
    setEditing(record)
    setMemberId(record.memberId)
    setDate(record.date)
    setKind(record.kind)
    setCheckIn(record.checkIn ?? '')
    setCheckOut(record.checkOut ?? '')
    setEffective(String(record.effectiveMinutes))
    setNonWorked(String(record.nonWorkedMinutes))
    setBathroom(String(record.bathroomMinutes))
    setSource(record.source)
    setNote(record.note ?? '')
    setModalOpen(true)
  }

  const recomputeEffective = (nextIn: string, nextOut: string) => {
    const diff = minutesBetween(nextIn, nextOut)
    if (diff > 0) setEffective(String(diff))
  }

  const submit = async () => {
    if (!memberId || !date) {
      toast.error('Datos incompletos', 'Selecciona trabajador y fecha.')
      return
    }
    setBusy(true)
    try {
      await saveAttendance({
        id: editing?.id,
        companyId: company.id,
        memberId,
        areaId: members.find((member) => member.id === memberId)?.areaId ?? null,
        date,
        kind,
        checkIn: kind === 'workday' ? checkIn : undefined,
        checkOut: kind === 'workday' ? checkOut : undefined,
        effectiveMinutes: kind === 'absence' ? 0 : Number(effective) || 0,
        nonWorkedMinutes: Number(nonWorked) || 0,
        bathroomMinutes: Number(bathroom) || 0,
        source,
        note,
      })
      toast.success(
        editing ? 'Registro actualizado' : 'Registro creado',
        'El trabajador lo verá en modo solo lectura en Mi Camello.',
      )
      setModalOpen(false)
    } catch (error) {
      toast.error('No se pudo guardar', error instanceof Error ? error.message : undefined)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (record: AttendanceRecord) => {
    try {
      await deleteAttendance(company.id, record.id)
      toast.success('Registro eliminado')
    } catch (error) {
      toast.error('No se pudo eliminar', error instanceof Error ? error.message : undefined)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-content">Asistencia y novedades</h2>
          <p className="text-[11px] text-muted">
            Registros manuales o automáticos · el trabajador los ve en solo lectura.
          </p>
        </div>
        <Button onClick={openCreate} disabled={members.length === 0}>
          <Plus className="h-4 w-4" />
          Nuevo registro
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Registros hoy</p>
            <CalendarDays className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{todayRecords.length}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Efectivo hoy</p>
            <Clock3 className="h-4 w-4 text-accent-green" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{formatMinutes(todayEffective)}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">No trabajado hoy</p>
            <TimerOff className="h-4 w-4 text-accent-red" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{formatMinutes(totalNonWorked)}</p>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <p className="label">Inasistencias</p>
            <UserX className="h-4 w-4 text-accent-amber" />
          </div>
          <p className="mt-2 font-display text-xl font-semibold text-content">{absences}</p>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por trabajador o nota…"
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface2 p-1">
            {(['all', 'workday', 'absence'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setKindFilter(value)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  kindFilter === value ? 'bg-surface text-content shadow-soft' : 'text-muted'
                }`}
              >
                {value === 'all' ? 'Todos' : value === 'workday' ? 'Jornadas' : 'Faltas'}
              </button>
            ))}
          </div>
        </div>

        {records.length === 0 ? (
          <EmptyState
            icon={<Clock3 className="h-5 w-5" />}
            title="Sin registros"
            description="Crea el primer registro de asistencia o inasistencia para esta empresa."
            className="border-0 bg-transparent"
            action={
              members.length > 0 ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo registro
                </Button>
              ) : (
                <p className="text-[11px] text-muted">Agrega trabajadores primero.</p>
              )
            }
          />
        ) : (
          <>
            <div className="hidden grid-cols-[1.5fr_0.8fr_0.8fr_0.7fr_0.7fr_0.7fr_0.6fr_auto] gap-2 border-b border-line px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted lg:grid">
              <span>Trabajador</span>
              <span>Fecha</span>
              <span>Entrada / salida</span>
              <span>Efectivo</span>
              <span>No trabajado</span>
              <span>Baño</span>
              <span>Fuente</span>
              <span />
            </div>
            <div className="divide-line">
              {records.slice(0, 120).map((record) => {
                const member = bundle.members.find((item) => item.id === record.memberId)
                return (
                  <div
                    key={record.id}
                    className="grid gap-2 px-4 py-3 sm:px-5 lg:grid-cols-[1.5fr_0.8fr_0.8fr_0.7fr_0.7fr_0.7fr_0.6fr_auto] lg:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-content">{member?.name ?? 'Trabajador'}</p>
                      <p className="truncate text-[10px] text-muted">
                        {member?.email}
                        {record.note ? ` · ${record.note}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] text-content">{humanDateKey(record.date)}</span>
                    <span className="text-[11px] text-muted">
                      {record.kind === 'absence'
                        ? '—'
                        : `${record.checkIn ?? '—'} / ${record.checkOut ?? '—'}`}
                    </span>
                    <span className="text-[11px] font-medium text-accent-green">
                      {formatMinutes(record.effectiveMinutes)}
                    </span>
                    <span className="text-[11px] font-medium text-accent-red">
                      {formatMinutes(record.nonWorkedMinutes)}
                    </span>
                    <span className="text-[11px] font-medium text-accent-amber">
                      {formatMinutes(record.bathroomMinutes)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={record.kind === 'absence' ? 'red' : 'green'}>
                        {record.kind === 'absence' ? 'Falta' : 'Jornada'}
                      </Badge>
                      <span className="hidden text-[10px] text-muted xl:inline">{sourceLabel(record.source)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon-sm" variant="ghost" onClick={() => openEdit(record)} aria-label="Editar">
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon-sm" variant="ghost" onClick={() => void remove(record)} aria-label="Eliminar">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar registro de asistencia' : 'Nuevo registro de asistencia'}
        description="Entradas, salidas y novedades se sincronizan en solo lectura con Mi Camello."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submit} loading={busy}>
              <Clock3 className="h-4 w-4" />
              {editing ? 'Guardar cambios' : 'Crear registro'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Trabajador" htmlFor="att-member">
              <Select id="att-member" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Fecha" htmlFor="att-date">
              <Input id="att-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo" htmlFor="att-kind">
              <Select
                id="att-kind"
                value={kind}
                onChange={(event) => {
                  const value = event.target.value as AttendanceKind
                  setKind(value)
                  if (value === 'absence') {
                    setEffective('0')
                    setNonWorked('480')
                    setBathroom('0')
                  }
                }}
              >
                <option value="workday">Jornada de trabajo</option>
                <option value="absence">Inasistencia / novedad</option>
              </Select>
            </Field>
            <Field label="Origen" htmlFor="att-source">
              <Select
                id="att-source"
                value={source}
                onChange={(event) => setSource(event.target.value as AttendanceSource)}
              >
                <option value="manual">Manual (administrador)</option>
                <option value="auto">Automático (geocerca)</option>
                <option value="worker">Mi Camello (trabajador)</option>
              </Select>
            </Field>
          </div>

          {kind === 'workday' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Entrada" htmlFor="att-in">
                <Input
                  id="att-in"
                  type="time"
                  value={checkIn}
                  onChange={(event) => {
                    setCheckIn(event.target.value)
                    recomputeEffective(event.target.value, checkOut)
                  }}
                />
              </Field>
              <Field label="Salida" htmlFor="att-out">
                <Input
                  id="att-out"
                  type="time"
                  value={checkOut}
                  onChange={(event) => {
                    setCheckOut(event.target.value)
                    recomputeEffective(checkIn, event.target.value)
                  }}
                />
              </Field>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Min. efectivos" htmlFor="att-effective">
              <Input
                id="att-effective"
                type="number"
                min={0}
                value={effective}
                onChange={(event) => setEffective(event.target.value)}
                disabled={kind === 'absence'}
              />
            </Field>
            <Field label="Min. no trabajados" htmlFor="att-nonworked">
              <Input
                id="att-nonworked"
                type="number"
                min={0}
                value={nonWorked}
                onChange={(event) => setNonWorked(event.target.value)}
              />
            </Field>
            <Field label="Min. baño / descanso" htmlFor="att-bathroom">
              <Input
                id="att-bathroom"
                type="number"
                min={0}
                value={bathroom}
                onChange={(event) => setBathroom(event.target.value)}
              />
            </Field>
          </div>

          <Field label="Nota / novedad" hint="opcional" htmlFor="att-note">
            <Textarea
              id="att-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              placeholder="Ej. pausa por salida de perímetro autorizada"
            />
          </Field>

          <div className="rounded-xl border border-line bg-surface2 px-3.5 py-3 text-[10px] leading-relaxed text-muted">
            El trabajador verá este registro en modo <span className="font-semibold text-content">solo lectura</span>{' '}
            dentro de Mi Camello. Las inasistencias registradas aquí no modifican el contador de bajas
            automáticas; usa la acción “Registrar falta” en la ficha del trabajador para ese flujo.
          </div>
        </div>
      </Modal>
    </div>
  )
}
