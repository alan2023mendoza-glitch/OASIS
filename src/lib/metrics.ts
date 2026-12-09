import type { AttendanceRecord, CompanyBundle, Deduction, MemberMetrics, PayrollRecord } from './types'
import { isTerminatedStatus, todayKey, weekStartKey } from './utils'

export function memberMetrics(
  records: AttendanceRecord[],
  memberId: string,
): MemberMetrics {
  const today = todayKey()
  const weekStart = weekStartKey()
  const mine = records.filter(
    (record) => record.memberId === memberId && record.kind !== 'absence',
  )
  const todayRecords = mine.filter((record) => record.date === today)
  const weekRecords = mine.filter((record) => record.date >= weekStart)

  const sum = (list: AttendanceRecord[], key: 'effectiveMinutes' | 'nonWorkedMinutes' | 'bathroomMinutes') =>
    list.reduce((total, record) => total + (record[key] || 0), 0)

  return {
    todayEffective: sum(todayRecords, 'effectiveMinutes'),
    todayNonWorked: sum(todayRecords, 'nonWorkedMinutes'),
    todayBathroom: sum(todayRecords, 'bathroomMinutes'),
    weekEffective: sum(weekRecords, 'effectiveMinutes'),
    weekNonWorked: sum(weekRecords, 'nonWorkedMinutes'),
    weekBathroom: sum(weekRecords, 'bathroomMinutes'),
  }
}

export function memberAbsencesThisWeek(records: AttendanceRecord[], memberId: string): number {
  const weekStart = weekStartKey()
  return records.filter(
    (record) =>
      record.memberId === memberId && record.kind === 'absence' && record.date >= weekStart,
  ).length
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
      const own = records.filter((record) => record.memberId === member.id)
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
