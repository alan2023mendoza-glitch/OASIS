import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  Clock3,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  TimerOff,
  Trash2,
  UserX,
} from 'lucide-react'
import { useCompanyContext } from './CompanyLayout'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useLanguage } from '../context/LanguageContext'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Field, Input, Select, Textarea } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { WhatsAppAutomationPanel } from '../components/whatsapp/WhatsAppAutomationPanel'
import { PendingSyncBadge } from '../components/offline/PendingSyncBadge'
import { deleteAttendance, saveAttendance } from '../lib/services'
import { movementCategory } from '../lib/dataSource'
import { isPointInsideGeofence } from '../lib/geofence'
import {
  ALPHABET_LETTERS,
  ALPHABET_RANGES,
  foldText,
  formatMinutes,
  humanDateKey,
  initials,
  isTerminatedStatus,
  matchesAlphabet,
  todayKey,
} from '../lib/utils'
import type { AttendanceKind, AttendanceRecord, AttendanceSource, LiveMovement } from '../lib/types'

function minutesBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0
  const [inH, inM] = checkIn.split(':').map(Number)
  const [outH, outM] = checkOut.split(':').map(Number)
  if ([inH, inM, outH, outM].some((value) => Number.isNaN(value))) return 0
  return Math.max(0, outH * 60 + outM - (inH * 60 + inM))
}

function movementLabel(movement: LiveMovement): string {
  switch (movementCategory(movement.type)) {
    case 'entry': return 'Entrada'
    case 'exit': return 'Salida'
    case 'pause': return 'Pausa'
    case 'inside': return 'Dentro de geocerca'
    case 'outside': return 'Fuera de geocerca'
    case 'absence': return 'Inasistencia'
    case 'workday': return 'Jornada'
    default: return movement.type || 'Movimiento'
  }
}

function sourceLabel(source: AttendanceSource): string {
  if (source === 'auto') return 'Automático'
  if (source === 'worker') return 'Mi Camello'
  return 'Manual'
}

type MetricFilter = 'all' | 'records-today' | 'effective' | 'nonworked' | 'absences'

/** Tabla Ejecutiva por Área con filtros de nombre, abecedario A–Z y estado. Métricas clicables. */
export function AttendancePage() {
  const { company } = useCompanyContext()
  const { getBundle } = useData()
  const toast = useToast()
  const { t } = useLanguage()
  const bundle = getBundle(company.id)
  const [searchParams, setSearchParams] = useSearchParams()
  const tableRef = useRef<HTMLDivElement | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<AttendanceRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState(searchParams.get('search') ?? '')
  const [kindFilter, setKindFilter] = useState<'all' | AttendanceKind>(
    (searchParams.get('tab') as AttendanceKind | null) === 'absence' || searchParams.get('tab') === 'workday'
      ? (searchParams.get('tab') as AttendanceKind)
      : 'all',
  )
  const [letter, setLetter] = useState<string>('all')
  const [areaFilter, setAreaFilter] = useState<string>(searchParams.get('area') ?? 'all')
  const [metricFilter, setMetricFilter] = useState<MetricFilter>(
    (searchParams.get('metric') as MetricFilter | null) ?? 'all',
  )

  useEffect(() => {
    const metric = searchParams.get('metric')
    if (metric) setMetricFilter(metric as MetricFilter)
    const tab = searchParams.get('tab')
    if (tab === 'absence' || tab === 'workday') setKindFilter(tab)
    // Solo al montar / cuando cambian los params externos (clics en métricas del resumen).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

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
        .filter((member) => !isTerminatedStatus(member.status))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [bundle.members],
  )

  const today = todayKey() // Ecuador (America/Guayaquil)

  const memberById = useMemo(
    () => new Map(bundle.members.map((member) => [member.id, member])),
    [bundle.members],
  )
  const memberByRef = useMemo(() => {
    const map = new Map<string, (typeof bundle.members)[number]>()
    bundle.members.forEach((member) => {
      map.set(member.id, member)
      if (member.workerUid) map.set(member.workerUid, member)
      if (member.email) map.set(member.email.toLowerCase(), member)
    })
    return map
  }, [bundle.members])

  const recordAreaId = (record: AttendanceRecord): string | null =>
    record.areaId ?? memberById.get(record.memberId)?.areaId ?? null

  // Chips de áreas: desde companies/{companyId}/areas (+ huérfanas de miembros si faltara el doc).
  const areaOptions = useMemo(() => {
    const options = bundle.areas.map((area) => ({ id: area.id, name: area.name }))
    const seen = new Set(options.map((option) => option.id))
    bundle.members.forEach((member) => {
      if (member.areaId && !seen.has(member.areaId)) {
        seen.add(member.areaId)
        options.push({ id: member.areaId, name: 'Área' })
      }
    })
    return options
  }, [bundle.areas, bundle.members])

  const applyArea = (next: string) => {
    setAreaFilter(next)
    const params = new URLSearchParams(searchParams)
    if (next === 'all') params.delete('area')
    else params.set('area', next)
    setSearchParams(params, { replace: true })
  }

  const inSelectedArea = (areaId: string | null | undefined): boolean =>
    areaFilter === 'all' || (areaId ?? null) === areaFilter

  const filteredMembers = useMemo(
    () => members.filter((member) => inSelectedArea(member.areaId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, areaFilter],
  )

  const recordsInArea = useMemo(
    () => bundle.attendance.filter((record) => inSelectedArea(recordAreaId(record))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bundle.attendance, bundle.members, areaFilter],
  )

  const todayRecords = recordsInArea.filter((record) => record.date === today)
  const todayEffective = todayRecords.reduce((total, record) => total + record.effectiveMinutes, 0)
  const absences = recordsInArea.filter((record) => record.kind === 'absence').length
  const totalNonWorked = todayRecords.reduce((total, record) => total + record.nonWorkedMinutes, 0)

  const perimeterRadiusM = bundle.settings?.perimeterRadiusM ?? 80
  const geofenceSummary = useMemo(() => {
    let inside = 0
    let outside = 0
    let noSignal = 0
    for (const member of filteredMembers) {
      const loc = member.lastLocation
      if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) {
        noSignal += 1
        continue
      }
      // Mi Camello puede traer insideGeofence ya calculado; si no, se calcula aquí.
      const isInside =
        typeof loc.insideGeofence === 'boolean'
          ? loc.insideGeofence
          : isPointInsideGeofence(loc.lat, loc.lng, company, {
              radiusM: bundle.settings?.perimeterRadiusM,
            })
      if (isInside) inside += 1
      else outside += 1
    }
    return { inside, outside, noSignal }
  }, [filteredMembers, company, bundle.settings?.perimeterRadiusM])

  // Movimientos de hoy (Ecuador): logs de Mi Camello + registros; fallback a registros cacheados.
  const todayMovements = useMemo(() => {
    const term = foldText(search)
    const matchesSearch = (movement: LiveMovement): boolean => {
      if (!term) return true
      const member = memberByRef.get(movement.memberId)
      return (
        foldText(movement.memberName ?? member?.name).includes(term) ||
        foldText(movement.email ?? member?.email).includes(term) ||
        foldText(movement.note).includes(term)
      )
    }
    const inArea = (movement: LiveMovement): boolean => {
      if (areaFilter === 'all') return true
      const member = memberByRef.get(movement.memberId)
      return (movement.areaId ?? member?.areaId ?? null) === areaFilter
    }
    const fromWatchers = (bundle.movements ?? []).filter(
      (movement) => movement.dateKey === today && inArea(movement) && matchesSearch(movement),
    )
    if (fromWatchers.length > 0) return fromWatchers
    const synthesized: LiveMovement[] = []
    for (const record of todayRecords) {
      const member = memberById.get(record.memberId)
      const base = {
        source: 'companies_attendance' as const,
        companyId: record.companyId,
        memberId: record.memberId,
        workerUid: member?.workerUid ?? null,
        memberName: member?.name,
        email: member?.email,
        areaId: record.areaId ?? member?.areaId ?? null,
        dateKey: today,
        effectiveMinutes: record.effectiveMinutes,
        note: record.note,
        lat: member?.lastLocation?.lat ?? null,
        lng: member?.lastLocation?.lng ?? null,
        insideGeofence: member?.lastLocation?.insideGeofence ?? null,
      }
      if (record.kind === 'absence') {
        synthesized.push({ ...base, id: `rec:${record.id}`, type: 'absence', timeLabel: record.date, at: null, checkIn: null, checkOut: null })
      } else {
        if (record.checkIn) synthesized.push({ ...base, id: `rec:${record.id}-in`, type: 'entry', timeLabel: record.checkIn, at: null, checkIn: record.checkIn, checkOut: record.checkOut ?? null })
        if (record.checkOut) synthesized.push({ ...base, id: `rec:${record.id}-out`, type: 'exit', timeLabel: record.checkOut, at: null, checkIn: record.checkIn ?? null, checkOut: record.checkOut })
      }
    }
    return synthesized.filter(matchesSearch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle.movements, todayRecords, areaFilter, search, memberByRef, memberById, today])

  const applyMetric = (metric: MetricFilter) => {
    setMetricFilter(metric)
    const params = new URLSearchParams(searchParams)
    if (metric === 'all') params.delete('metric')
    else params.set('metric', metric)
    if (metric === 'absences') {
      setKindFilter('absence')
      params.set('tab', 'absence')
    } else if (metric === 'records-today' || metric === 'effective' || metric === 'nonworked') {
      setKindFilter('all')
      params.delete('tab')
    }
    setSearchParams(params, { replace: true })
    requestAnimationFrame(() => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const filtered = useMemo(() => {
    const term = foldText(search)
    let list = bundle.attendance.filter((record) => {
      if (kindFilter !== 'all' && record.kind !== kindFilter) return false
      if (metricFilter === 'records-today' && record.date !== today) return false
      if (metricFilter === 'effective' && !(record.date === today && record.kind === 'workday')) return false
      if (metricFilter === 'nonworked' && !(record.date === today && record.nonWorkedMinutes > 0)) return false
      if (metricFilter === 'absences' && record.kind !== 'absence') return false
      const member = bundle.members.find((item) => item.id === record.memberId)
      if (areaFilter !== 'all' && (record.areaId ?? member?.areaId ?? null) !== areaFilter) return false
      if (!matchesAlphabet(member?.name, letter)) return false
      if (!term) return true
      return (
        foldText(member?.name).includes(term) ||
        foldText(member?.email).includes(term) ||
        foldText(record.note).includes(term)
      )
    })
    if (metricFilter === 'effective') {
      list = [...list].sort((a, b) => b.effectiveMinutes - a.effectiveMinutes)
    }
    return list
  }, [bundle.attendance, bundle.members, kindFilter, metricFilter, search, letter, today, areaFilter])

  const grouped = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>()
    for (const record of filtered) {
      const member = bundle.members.find((item) => item.id === record.memberId)
      const areaId = record.areaId ?? member?.areaId ?? 'sin-area'
      const bucket = map.get(areaId) ?? []
      bucket.push(record)
      map.set(areaId, bucket)
    }
    return [...bundle.areas.filter((area) => map.has(area.id)).map((area) => ({ area, records: map.get(area.id) ?? [] }))]
      .concat(
        map.has('sin-area')
          ? [{ area: { id: 'sin-area', companyId: company.id, name: 'Sin área asignada', createdAt: 0 }, records: map.get('sin-area') ?? [] }]
          : [],
      )
      .concat(
        [...map.entries()]
          .filter(([id]) => id !== 'sin-area' && !bundle.areas.some((area) => area.id === id))
          .map(([id, records]) => ({
            area: bundle.areas.find((area) => area.id === id) ?? { id, companyId: company.id, name: 'Área', createdAt: 0 },
            records,
          })),
      )
  }, [bundle.areas, bundle.members, company.id, filtered])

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
      toast.success(editing ? 'Registro actualizado' : 'Registro creado', 'El trabajador lo verá en modo solo lectura en Mi Camello.')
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

  const metricCards: Array<{
    id: MetricFilter
    label: string
    value: string
    icon: typeof CalendarDays
    tone: string
  }> = [
    { id: 'records-today', label: t('recordsToday'), value: String(todayRecords.length), icon: CalendarDays, tone: 'text-accent-green' },
    { id: 'effective', label: t('effectiveToday'), value: formatMinutes(todayEffective), icon: Clock3, tone: 'text-accent-green' },
    { id: 'nonworked', label: t('notWorked'), value: formatMinutes(totalNonWorked), icon: TimerOff, tone: 'text-accent-red' },
    { id: 'absences', label: t('absences'), value: String(absences), icon: UserX, tone: 'text-accent-amber' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <h2 className="w-full break-words font-display text-lg font-semibold leading-snug text-content">{t('attendance')}</h2>
          <p className="mt-1 w-full text-[11px] leading-relaxed text-muted">
            Tabla ejecutiva por área · toca una métrica para filtrar la lista de inmediato.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PendingSyncBadge />
          <Button onClick={openCreate} disabled={members.length === 0}>
            <Plus className="h-4 w-4" />
            Nuevo registro
          </Button>
        </div>
      </div>

      <WhatsAppAutomationPanel company={company} />

      {/* Chips de áreas: filtran tarjetas, contadores GPS y movimientos al instante. */}
      <div className="space-y-2">
        <p className="label">Áreas de {company.name}</p>
        <div className="hide-scrollbar flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => applyArea('all')}
            aria-pressed={areaFilter === 'all'}
            className={`shrink-0 rounded-full border px-3.5 py-2 text-[11px] font-bold transition ${
              areaFilter === 'all'
                ? 'border-[#10B981] bg-[#10B981] text-[#0D0F12]'
                : 'border-line bg-surface2 text-muted hover:text-content'
            }`}
          >
            Todas las áreas
            <span className="ml-1.5 opacity-70">{members.length}</span>
          </button>
          {areaOptions.map((area) => {
            const count = members.filter((member) => member.areaId === area.id).length
            const active = areaFilter === area.id
            return (
              <button
                key={area.id}
                type="button"
                onClick={() => applyArea(active ? 'all' : area.id)}
                aria-pressed={active}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-[11px] font-bold uppercase tracking-wide transition ${
                  active
                    ? 'border-[#10B981] bg-[#10B981] text-[#0D0F12]'
                    : 'border-line bg-surface2 text-muted hover:border-accent-green/50 hover:text-content'
                }`}
              >
                {area.name}
                <span className="ml-1.5 opacity-70">{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {metricCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => applyMetric(metricFilter === card.id ? 'all' : card.id)}
            aria-pressed={metricFilter === card.id}
            className={
              metricFilter === card.id
                ? 'card border-accent-green/50 p-4 text-left ring-2 ring-accent-green/25'
                : 'card p-4 text-left transition hover:border-accent-green/40'
            }
          >
            <div className="flex items-center justify-between gap-2">
              <p className="label">{card.label}</p>
              <card.icon className={`h-4 w-4 shrink-0 ${card.tone}`} />
            </div>
            <p className="mt-2 font-display text-xl font-semibold text-content">{card.value}</p>
            <p className="text-[10px] text-accent-green">{metricFilter === card.id ? 'Filtro activo — toca para quitar' : 'Toca para ver el detalle'}</p>
          </button>
        ))}
      </div>

      <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-content">
          <ShieldCheck className="h-4 w-4 text-accent-green" />
          Geocerca {company.geofenceMode === 'polygon'
            ? `poligonal (${company.geofencePolygon?.length ?? 0} vértices)`
            : `circular (${perimeterRadiusM} m)`}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-green/30 bg-accent-green/10 px-2.5 py-1 text-[11px] font-semibold text-accent-green">
          <ShieldCheck className="h-3.5 w-3.5" />
          {geofenceSummary.inside} dentro
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-red/30 bg-accent-red/10 px-2.5 py-1 text-[11px] font-semibold text-accent-red">
          <ShieldAlert className="h-3.5 w-3.5" />
          {geofenceSummary.outside} fuera
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface2 px-2.5 py-1 text-[11px] font-semibold text-muted">
          {geofenceSummary.noSignal} sin GPS
        </span>
        <span className="text-[10px] text-muted">
          Ubicación sincronizada desde Mi Camello · tolerancia GPS ±4 m en el borde.
        </span>
      </Card>

      {/* Movimientos de hoy desde Mi Camello (filtrados por el chip de área activo). */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold text-content">Movimientos de hoy</h3>
          <Badge tone="neutral">{todayMovements.length} eventos</Badge>
          <span className="text-[10px] text-muted">hora exacta Ecuador · entrada, salida, pausa y geocerca</span>
        </div>
        {todayMovements.length === 0 ? (
          <p className="px-4 py-5 text-[11px] text-muted sm:px-5">
            Sin movimientos hoy para el área seleccionada. Cuando el personal registre entrada,
            salida o cruce de geocerca desde Mi Camello, aparecerá aquí al instante.
          </p>
        ) : (
          <ul className="divide-line">
            {todayMovements.slice(0, 30).map((movement) => {
              const member = memberByRef.get(movement.memberId)
              const name = movement.memberName ?? member?.name ?? 'Trabajador'
              const category = movementCategory(movement.type)
              const areaName =
                bundle.areas.find((area) => area.id === (movement.areaId ?? member?.areaId))?.name ?? null
              const tone =
                category === 'entry' || category === 'inside'
                  ? 'green'
                  : category === 'exit' || category === 'outside' || category === 'absence'
                    ? 'red'
                    : category === 'pause'
                      ? 'amber'
                      : 'neutral'
              return (
                <li key={movement.id} className="flex flex-wrap items-center gap-2.5 px-4 py-2.5 sm:px-5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface2 text-[9px] font-bold text-content">
                    {initials(name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block max-w-[220px] truncate text-xs font-semibold text-content">{name}</span>
                    <span className="block text-[10px] text-muted">
                      {areaName ?? 'Sin área'}
                      {movement.insideGeofence === true
                        ? ' · dentro de geocerca'
                        : movement.insideGeofence === false
                          ? ' · fuera de geocerca'
                          : ''}
                      {movement.note ? ` · ${movement.note}` : ''}
                    </span>
                  </span>
                  <Badge tone={tone}>{movementLabel(movement)}</Badge>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-content">
                    {movement.timeLabel}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {todayMovements.length > 30 && (
          <p className="border-t border-line px-4 py-2 text-[10px] text-muted sm:px-5">
            Mostrando los 30 más recientes de {todayMovements.length} movimientos.
          </p>
        )}
      </Card>

      <div ref={tableRef} className="scroll-mt-24">
        <Card className="overflow-hidden">
          <div className="space-y-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('searchByName')} className="pl-9" />
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface2 p-1">
                {(['all', 'workday', 'absence'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setKindFilter(value)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${kindFilter === value ? 'bg-surface text-content shadow-soft' : 'text-muted'}`}
                  >
                    {value === 'all' ? t('all') : value === 'workday' ? t('workdays') : t('faults')}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="label mr-1">Abecedario</span>
              {ALPHABET_RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setLetter(range)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${letter === range ? 'border-accent-green/50 bg-accent-green/10 text-accent-green' : 'border-line bg-surface2 text-muted hover:text-content'}`}
                >
                  {range === 'all' ? 'Todas' : range}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-line" />
              <div className="hide-scrollbar flex max-w-full gap-1 overflow-x-auto pb-0.5">
                {ALPHABET_LETTERS.map((letterItem) => (
                  <button
                    key={letterItem}
                    type="button"
                    onClick={() => setLetter(letter === letterItem ? 'all' : letterItem)}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-bold transition ${letter === letterItem ? 'border-accent-green/50 bg-accent-green/10 text-accent-green' : 'border-line bg-surface2 text-muted hover:text-content'}`}
                  >
                    {letterItem}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Clock3 className="h-5 w-5" />}
              title="Sin registros para estos filtros"
              description="Ajusta la búsqueda, el abecedario o la pestaña de estado."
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
            <div className="space-y-5 p-4 sm:p-5">
              {grouped.map(({ area, records }) => (
                <section key={area.id}>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-content">{area.name}</h3>
                    <Badge tone="neutral">{records.length} registros</Badge>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[720px] text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-line bg-surface2 text-[10px] uppercase tracking-wider text-muted">
                          <th className="px-3 py-2.5 font-semibold">{t('worker')}</th>
                          <th className="px-3 py-2.5 font-semibold">{t('area')}</th>
                          <th className="px-3 py-2.5 font-semibold">Fecha</th>
                          <th className="px-3 py-2.5 font-semibold">{t('entryExit')}</th>
                          <th className="px-3 py-2.5 font-semibold">{t('effective')}</th>
                          <th className="px-3 py-2.5 font-semibold">{t('bathroom')}</th>
                          <th className="px-3 py-2.5 font-semibold">{t('faults')}</th>
                          <th className="px-3 py-2.5 font-semibold">{t('status')}</th>
                          <th className="px-3 py-2.5" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {records.slice(0, 120).map((record) => {
                          const member = bundle.members.find((item) => item.id === record.memberId)
                          const memberAbsences = bundle.attendance.filter(
                            (item) => item.memberId === record.memberId && item.kind === 'absence',
                          ).length
                          const hasLocation = !!member?.lastLocation
                          const memberInside = member?.lastLocation
                            ? typeof member.lastLocation.insideGeofence === 'boolean'
                              ? member.lastLocation.insideGeofence
                              : isPointInsideGeofence(member.lastLocation.lat, member.lastLocation.lng, company, {
                                  radiusM: bundle.settings?.perimeterRadiusM,
                                })
                            : null
                          return (
                            <tr key={record.id} className="transition hover:bg-surface2/60">
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface2 text-[9px] font-bold text-content">
                                    {initials(member?.name ?? '??')}
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block max-w-[180px] truncate font-semibold text-content">{member?.name ?? 'Trabajador'}</span>
                                    <span className="block max-w-[180px] truncate text-[10px] text-muted">{member?.email ?? ''}</span>
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-muted">{area.name}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-content">{humanDateKey(record.date)}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                                {record.kind === 'absence' ? '—' : `${record.checkIn ?? '—'} / ${record.checkOut ?? '—'}`}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 font-medium text-accent-green">{formatMinutes(record.effectiveMinutes)}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 font-medium text-accent-amber">{formatMinutes(record.bathroomMinutes)}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                                {memberAbsences > 0 ? `${memberAbsences}` : '—'}
                              </td>
                              <td className="px-3 py-2.5">
                                <Badge tone={record.kind === 'absence' ? 'red' : 'green'}>
                                  {record.kind === 'absence' ? 'Falta' : 'Jornada'}
                                </Badge>
                                <span className="block text-[10px] text-muted">{sourceLabel(record.source)}</span>
                                {hasLocation ? (
                                  <span
                                    className={`mt-1 block text-[10px] font-semibold ${
                                      memberInside ? 'text-accent-green' : 'text-accent-red'
                                    }`}
                                  >
                                    {memberInside ? 'Dentro del perímetro' : 'Fuera del perímetro'}
                                  </span>
                                ) : (
                                  <span className="mt-1 block text-[10px] text-muted">Sin señal GPS</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5">
                                <div className="flex items-center gap-1">
                                  <Button size="icon-sm" variant="ghost" onClick={() => openEdit(record)} aria-label="Editar">
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button size="icon-sm" variant="ghost" onClick={() => void remove(record)} aria-label="Eliminar">
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </Card>
      </div>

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
                  <option key={member.id} value={member.id}>{member.name}</option>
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
                  if (value === 'absence') { setEffective('0'); setNonWorked('480'); setBathroom('0') }
                }}
              >
                <option value="workday">Jornada de trabajo</option>
                <option value="absence">Inasistencia / novedad</option>
              </Select>
            </Field>
            <Field label="Origen" htmlFor="att-source">
              <Select id="att-source" value={source} onChange={(event) => setSource(event.target.value as AttendanceSource)}>
                <option value="manual">Manual (administrador)</option>
                <option value="auto">Automático (geocerca)</option>
                <option value="worker">Mi Camello (trabajador)</option>
              </Select>
            </Field>
          </div>
          {kind === 'workday' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Entrada" htmlFor="att-in">
                <Input id="att-in" type="time" value={checkIn} onChange={(event) => { setCheckIn(event.target.value); recomputeEffective(event.target.value, checkOut) }} />
              </Field>
              <Field label="Salida" htmlFor="att-out">
                <Input id="att-out" type="time" value={checkOut} onChange={(event) => { setCheckOut(event.target.value); recomputeEffective(checkIn, event.target.value) }} />
              </Field>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Min. efectivos" htmlFor="att-effective">
              <Input id="att-effective" type="number" min={0} value={effective} onChange={(event) => setEffective(event.target.value)} disabled={kind === 'absence'} />
            </Field>
            <Field label="Min. no trabajados" htmlFor="att-nonworked">
              <Input id="att-nonworked" type="number" min={0} value={nonWorked} onChange={(event) => setNonWorked(event.target.value)} />
            </Field>
            <Field label="Min. baño / descanso" htmlFor="att-bathroom">
              <Input id="att-bathroom" type="number" min={0} value={bathroom} onChange={(event) => setBathroom(event.target.value)} />
            </Field>
          </div>
          <Field label="Nota / novedad" hint="opcional" htmlFor="att-note">
            <Textarea id="att-note" value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Ej. pausa por salida de perímetro autorizada" />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
