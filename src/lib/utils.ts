import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, startOfWeek } from 'date-fns'
import { es } from 'date-fns/locale'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function todayKey(date = new Date()): string {
  return format(date, 'yyyy-MM-dd')
}

export function weekStartKey(date = new Date()): string {
  return format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

export function formatMinutes(total: number | null | undefined): string {
  const value = Math.max(0, Math.round(total ?? 0))
  const hours = Math.floor(value / 60)
  const minutes = value % 60
  if (hours === 0) return `${minutes}m`
  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}

export function formatMoney(value: number | null | undefined): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(value ?? 0)
}

export function formatDate(value: number | null | undefined): string {
  if (!value) return '—'
  return format(new Date(value), "d 'de' MMMM 'de' yyyy", { locale: es })
}

export function formatShortDate(value: number | null | undefined): string {
  if (!value) return '—'
  return format(new Date(value), 'dd/MM/yyyy', { locale: es })
}

export function formatDateTime(value: number | null | undefined): string {
  if (!value) return '—'
  return format(new Date(value), "dd/MM/yyyy · HH:mm", { locale: es })
}

export function humanDateKey(key: string): string {
  if (!key) return '—'
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return format(new Date(year, month - 1, day), "EEE d MMM", { locale: es })
}

export function initials(name: string | null | undefined): string {
  if (!name) return '??'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '??'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function uid(prefix = 'id'): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}${random}`
}

export function batchId(prefix = 'batch'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}

export function sortByName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
}

export function sortByCreatedDesc<T extends { createdAt: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.createdAt - a.createdAt)
}

export function timezoneList(): string[] {
  return [
    'America/Guayaquil',
    'America/Bogota',
    'America/Lima',
    'America/Mexico_City',
    'America/Santiago',
    'America/Argentina/Buenos_Aires',
    'America/New_York',
    'America/Los_Angeles',
    'Europe/Madrid',
    'UTC',
  ]
}
