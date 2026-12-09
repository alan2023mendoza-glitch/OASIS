import type { AttendanceRecord, Deduction, MemberMetrics } from './types'
import { todayKey, weekStartKey } from './utils'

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
