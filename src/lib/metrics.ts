import { useEffect, useState } from 'react'
import type {
  AttendanceRecord,
  CompanyBundle,
  Deduction,
  LiveMovement,
  MemberMetrics,
  PayrollRecord,
} from './types'
import { isTerminatedStatus, weekStartKey } from './utils'
import {
  ecuadorTodayKey,
  ecuadorWeekEndKey,
  ecuadorWeekStartKey,
  recordEcuadorDateKey,
} from './dateUtils'

export interface MemberIdentity {
  id: string
  userId?: string | null
  workerUid?: string | null
  email?: string | null
  isWorking?: boolean
  activeShift?: boolean
  lastLocation?: { insideGeofence?: boolean | null; updatedAt?: number } | null
}

/**
 * Cruce flexible Mi Camello ⇄ Oasis: coincide por memberId, por userId
 * (o workerUid) O por correo — basta UNA coincidencia.
 */
export function recordMatchesMember(
  record: { memberId?: string | null; userId?: string | null; userEmail?: string | null; email?: string | null },
  member: MemberIdentity,
): boolean {
  if (record.memberId && record.memberId === member.id) return true
  const memberUserId = member.userId ?? member.workerUid ?? null
  if (record.userId && memberUserId && record.userId === memberUserId) return true
  const recordEmail = (record.userEmail || record.email)?.toLowerCase()
  if (recordEmail && member.email?.toLowerCase() === recordEmail) return true
  return false
}

export function movementMatchesMember(
  movement: {
    memberId?: string | null
    userId?: string | null
    workerUid?: string | null
    userEmail?: string | null
    email?: string | null
  },
  member: MemberIdentity,
): boolean {
  if (movement.memberId && movement.memberId === member.id) return true
  const movementUserId = movement.userId ?? movement.workerUid ?? null
  const memberUserId = member.userId ?? member.workerUid ?? null
  if (movementUserId && memberUserId && movementUserId === memberUserId) return true
  const movementEmail = (movement.userEmail || movement.email)?.toLowerCase()
  if (movementEmail && member.email?.toLowerCase() === movementEmail) return true
  return false
}

function recordDateKey(record: AttendanceRecord): string | null {
  return recordEcuadorDateKey(record as unknown as Record<string, unknown>) ??
    (typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(record.date) ? record.date.slice(0, 10) : null)
}

function secondsOf(minutes: number | undefined, seconds: number | undefined): number {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) return seconds
  return Math.max(0, Math.round((minutes ?? 0) * 60))
}

/** Tick de 1 segundo para contadores en vivo (solo cuando hay tramo en vivo). */
export function useNowTick(active: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [active, intervalMs])
  return now
}

type LiveBucket = 'effective' | 'nonWorked' | 'bathroom'

/**
 * Métricas del trabajador con conteo en vivo segundo a segundo:
 * base = registros (companies/attendance) cruzados por userId/memberId/email,
 * más el acumulado de attendance_logs si trae segundos, más el tramo abierto
 * desde `lastHeartbeat` hasta `now` cuando está trabajando dentro de la
 * geocerca (efectivo), fuera (no trabajado) o en pausa/baño.
 * Semana = lunes a domingo en America/Guayaquil.
 */
export function computeLiveMemberMetrics(
  member: MemberIdentity,
  records: AttendanceRecord[],
  movements: LiveMovement[] = [],
  nowMs: number = Date.now(),
): MemberMetrics {
  const today = ecuadorTodayKey(nowMs)
  const weekStart = ecuadorWeekStartKey(nowMs)
  const weekEnd = ecuadorWeekEndKey(nowMs)

  const mine = records.filter(
    (record) => record.kind !== 'absence' && recordMatchesMember(record, member),
  )
  const recToday = mine.filter((record) => recordDateKey(record) === today)
  const recWeek = mine.filter((record) => {
    const key = recordDateKey(record)
    return key !== null && key >= weekStart && key <= weekEnd
  })

  const sumSeconds = (
    list: AttendanceRecord[],
    secondsKey: 'effectiveSeconds' | 'nonWorkedSeconds' | 'bathroomSeconds',
    minutesKey: 'effectiveMinutes' | 'nonWorkedMinutes' | 'bathroomMinutes',
  ) => list.reduce((total, record) => total + secondsOf(record[minutesKey], record[secondsKey]), 0)

  // Acumulados que Mi Camello reporte en attendance_logs (máx. por bucket/día).
  const logs = movements.filter(
    (movement) => movement.source === 'attendance_logs' && movementMatchesMember(movement, member),
  )
  const maxLogSeconds = (
    inRange: (dateKey: string) => boolean,
    secondsKey: 'effectiveSeconds' | 'nonWorkedSeconds' | 'bathroomSeconds',
    minutesKey: 'effectiveMinutes' | 'nonWorkedMinutes' | 'bathroomMinutes',
  ) =>
    logs
      .filter((movement) => inRange(movement.dateKey))
      .reduce((max, movement) => Math.max(max, secondsOf(movement[minutesKey], movement[secondsKey])), 0)

  const isToday = (key: string) => key === today
  const inWeek = (key: string) => key >= weekStart && key <= weekEnd

  const base = {
    todayEffectiveSeconds: Math.max(
      sumSeconds(recToday, 'effectiveSeconds', 'effectiveMinutes'),
      maxLogSeconds(isToday, 'effectiveSeconds', 'effectiveMinutes'),
    ),
    todayNonWorkedSeconds: Math.max(
      sumSeconds(recToday, 'nonWorkedSeconds', 'nonWorkedMinutes'),
      maxLogSeconds(isToday, 'nonWorkedSeconds', 'nonWorkedMinutes'),
    ),
    todayBathroomSeconds: Math.max(
      sumSeconds(recToday, 'bathroomSeconds', 'bathroomMinutes'),
      maxLogSeconds(isToday, 'bathroomSeconds', 'bathroomMinutes'),
    ),
    weekEffectiveSeconds: Math.max(
      sumSeconds(recWeek, 'effectiveSeconds', 'effectiveMinutes'),
      maxLogSeconds(inWeek, 'effectiveSeconds', 'effectiveMinutes'),
    ),
    weekNonWorkedSeconds: Math.max(
      sumSeconds(recWeek, 'nonWorkedSeconds', 'nonWorkedMinutes'),
      maxLogSeconds(inWeek, 'nonWorkedSeconds', 'nonWorkedMinutes'),
    ),
    weekBathroomSeconds: Math.max(
      sumSeconds(recWeek, 'bathroomSeconds', 'bathroomMinutes'),
      maxLogSeconds(inWeek, 'bathroomSeconds', 'bathroomMinutes'),
    ),
  }

  // ---- Tramo en vivo desde lastHeartbeat ----
  interface Candidate {
    bucket: LiveBucket
    heartbeat: number | null
  }
  const bucketFor = (
    status: string | null | undefined,
    type: string,
    inside: boolean | null,
  ): LiveBucket | null => {
    const text = `${status ?? ''} ${type}`.toLowerCase()
    if (/pause|pausa|bathroom|bano|descanso|rest|break/.test(text)) return 'bathroom'
    if (inside === false) return 'nonWorked'
    if (inside === true) return 'effective'
    return null
  }
  const memberInside = member.lastLocation?.insideGeofence ?? null

  const fromRecords: Candidate[] = recToday.flatMap((record) => {
    const working = record.status === 'working' || record.isWorking === true
    if (!working) return []
    const inside = record.insideGeofence ?? memberInside
    const bucket = bucketFor(record.status, 'working', inside)
    return bucket
      ? [{ bucket, heartbeat: record.lastHeartbeat ?? record.updatedAt ?? member.lastLocation?.updatedAt ?? null }]
      : []
  })
  const fromLogs: Candidate[] = logs
    .filter((movement) => movement.dateKey === today)
    .flatMap((movement) => {
      const working =
        movement.status === 'working' ||
        movement.isWorking === true ||
        /entry|check.?in|entrada|ingreso/i.test(movement.type)
      if (!working) return []
      const inside = movement.insideGeofence ?? memberInside
      const bucket = bucketFor(movement.status, movement.type, inside)
      return bucket
        ? [{ bucket, heartbeat: movement.lastHeartbeat ?? movement.at ?? member.lastLocation?.updatedAt ?? null }]
        : []
    })
  const fromMember: Candidate[] = (() => {
    if (!member.isWorking && !member.activeShift) return []
    const bucket = bucketFor('working', 'working', memberInside)
    return bucket
      ? [{ bucket, heartbeat: member.lastLocation?.updatedAt ?? null }]
      : []
  })()

  // Prioridad: registro de hoy > logs > bandera del miembro (evita doble conteo).
  const candidates = fromRecords.length > 0 ? fromRecords : fromLogs.length > 0 ? fromLogs : fromMember

  const liveBuckets: LiveBucket[] = []
  const liveDelta = { effective: 0, nonWorked: 0, bathroom: 0 } as Record<LiveBucket, number>
  let lastHeartbeat: number | null = null
  for (const candidate of candidates) {
    if (candidate.heartbeat === null) continue
    lastHeartbeat = Math.max(lastHeartbeat ?? 0, candidate.heartbeat)
    const delta = Math.min(
      12 * 3600,
      Math.max(0, Math.floor((nowMs - candidate.heartbeat) / 1000)),
    )
    if (delta > liveDelta[candidate.bucket]) liveDelta[candidate.bucket] = delta
    if (!liveBuckets.includes(candidate.bucket)) liveBuckets.push(candidate.bucket)
  }
  const isLive = candidates.length > 0 && lastHeartbeat !== null

  // El tramo en vivo suma hoy y semana (hoy siempre cae dentro de la semana).
  if (liveDelta.effective > 0) base.todayEffectiveSeconds += liveDelta.effective
  if (liveDelta.nonWorked > 0) base.todayNonWorkedSeconds += liveDelta.nonWorked
  if (liveDelta.bathroom > 0) base.todayBathroomSeconds += liveDelta.bathroom
  if (liveDelta.effective > 0) base.weekEffectiveSeconds += liveDelta.effective
  if (liveDelta.nonWorked > 0) base.weekNonWorkedSeconds += liveDelta.nonWorked
  if (liveDelta.bathroom > 0) base.weekBathroomSeconds += liveDelta.bathroom

  const toMinutes = (seconds: number) => Math.floor(seconds / 60)
  return {
    todayEffective: toMinutes(base.todayEffectiveSeconds),
    todayNonWorked: toMinutes(base.todayNonWorkedSeconds),
    todayBathroom: toMinutes(base.todayBathroomSeconds),
    weekEffective: toMinutes(base.weekEffectiveSeconds),
    weekNonWorked: toMinutes(base.weekNonWorkedSeconds),
    weekBathroom: toMinutes(base.weekBathroomSeconds),
    ...base,
    isLive,
    liveBuckets,
    lastHeartbeat,
  }
}

export function memberMetrics(
  records: AttendanceRecord[],
  member: string | MemberIdentity,
  movements: LiveMovement[] = [],
  nowMs: number = Date.now(),
): MemberMetrics {
  const identity: MemberIdentity = typeof member === 'string' ? { id: member } : member
  return computeLiveMemberMetrics(identity, records, movements, nowMs)
}

export function memberAbsencesThisWeek(
  records: AttendanceRecord[],
  member: string | MemberIdentity,
): number {
  const identity: MemberIdentity = typeof member === 'string' ? { id: member } : member
  const weekStart = weekStartKey()
  const weekEnd = ecuadorWeekEndKey()
  return records.filter((record) => {
    const key = recordDateKey(record)
    return (
      record.kind === 'absence' &&
      recordMatchesMember(record, identity) &&
      key !== null &&
      key >= weekStart &&
      key <= weekEnd
    )
  }).length
}

export function activeDeductionsFor(deductions: Deduction[], memberId: string): Deduction[] {
  return deductions.filter(
    (deduction) => deduction.memberId === memberId && deduction.status !== 'paid',
  )
}

export function deductionTotal(deductions: Deduction[]): number {
  return deductions.reduce((total, deduction) => total + deduction.amount, 0)
}

export function pendingChoiceCount(deductions: Deduction[]): number {
  return deductions.filter((deduction) => deduction.status === 'pending_worker_choice').length
}

/** Cuánto de un descuento corresponde al periodo de nómina actual. */
export function deductionPeriodAmount(deduction: Deduction): number {
  if (deduction.status === 'paid') return 0
  if (deduction.mode === 'direct' || deduction.status === 'direct') return deduction.amount
  if (deduction.workerChoice) return deduction.workerChoice.amountPerInstallment
  const installments = deduction.installments?.filter((item) => !item.paid) ?? []
  if (installments.length > 0) return installments[0].amount
  const months = Math.max(1, deduction.maxMonths ?? 3)
  return deduction.amount / months
}

export interface PayrollRow {
  memberId: string
  name: string
  areaName: string
  effectiveMinutes: number
  effectiveHours: number
  hourlyRate: number
  gross: number
  deductionsTotal: number
  deductionCount: number
  net: number
  status: 'pending' | 'paid'
  paymentId: string | null
}

export function computePayroll(
  bundle: CompanyBundle,
  opts: { hourlyRate: number; periodKey: string; attendanceSince?: string },
): PayrollRow[] {
  const records = bundle.attendance.filter(
    (record) =>
      record.kind !== 'absence' &&
      (!opts.attendanceSince || record.date >= opts.attendanceSince) &&
      (opts.periodKey === 'todo' || opts.periodKey === 'semana' || record.date.startsWith(opts.periodKey)),
  )
  return bundle.members
    .filter((member) => !isTerminatedStatus(member.status))
    .map((member) => {
      const own = records.filter((record) => recordMatchesMember(record, member))
      const effectiveMinutes = own.reduce((total, record) => total + (record.effectiveMinutes || 0), 0)
      const rate = member.hourlyRate && member.hourlyRate > 0 ? member.hourlyRate : opts.hourlyRate
      const gross = (effectiveMinutes / 60) * rate
      const deductions = activeDeductionsFor(bundle.deductions, member.id)
      const deductionsTotal = deductions.reduce((total, deduction) => total + deductionPeriodAmount(deduction), 0)
      const saved = bundle.payments.find(
        (payment) => payment.memberId === member.id && payment.periodKey === opts.periodKey,
      )
      return {
        memberId: member.id,
        name: member.name,
        areaName: bundle.areas.find((area) => area.id === member.areaId)?.name ?? 'Sin área',
        effectiveMinutes,
        effectiveHours: effectiveMinutes / 60,
        hourlyRate: rate,
        gross,
        deductionsTotal,
        deductionCount: deductions.length,
        net: Math.max(0, gross - deductionsTotal),
        status: saved?.status ?? 'pending',
        paymentId: saved?.id ?? null,
      } satisfies PayrollRow
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export function payrollRecordFromRow(
  companyId: string,
  row: PayrollRow,
  periodKey: string,
  status: PayrollRecord['status'],
  existingId?: string | null,
): PayrollRecord {
  const now = Date.now()
  return {
    id: existingId ?? `pay_${companyId}_${row.memberId}_${periodKey}`,
    companyId,
    memberId: row.memberId,
    periodKey,
    effectiveMinutes: row.effectiveMinutes,
    hourlyRate: row.hourlyRate,
    gross: Number(row.gross.toFixed(2)),
    deductionsTotal: Number(row.deductionsTotal.toFixed(2)),
    net: Number(row.net.toFixed(2)),
    status,
    paidAt: status === 'paid' ? now : null,
    createdAt: now,
    updatedAt: now,
  }
}
