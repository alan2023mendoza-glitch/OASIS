import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { ecuadorDateKey, ecuadorWeekStartKey, safeDate, safeMillis } from './dateUtils'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function todayKey(date: any = Date.now()): string {
  // "Hoy" de la operación es siempre Ecuador (America/Guayaquil), sin importar
  // la zona horaria del dispositivo.
  const safe = safeDate(date) ?? safeDate(Date.now())
  return ecuadorDateKey(safe ?? Date.now())
}

export function weekStartKey(date: any = Date.now()): string {
  // Semana lunes–domingo en America/Guayaquil (no en la zona del dispositivo).
  const safe = safeDate(date) ?? safeDate(Date.now())
  return ecuadorWeekStartKey(safe ?? Date.now())
}

/**
 * Duración legible para contadores en vivo: minutos y, mientras corre el
 * segundo a segundo, también los segundos ("12m 34s" / "1h 05m 09s").
 */
export function formatLiveDuration(totalSeconds: number | null | undefined, live = false): string {
  const value = Math.max(0, Math.round(totalSeconds ?? 0))
  if (!live) return formatMinutes(Math.floor(value / 60))
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const seconds = value % 60
  if (hours === 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`
  return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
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

export function formatDate(value: any): string {
  const date = safeDate(value)
  if (!date) return '—'
  try {
    return format(date, "d 'de' MMMM 'de' yyyy", { locale: es })
  } catch {
    return '—'
  }
}

export function formatShortDate(value: any): string {
  const date = safeDate(value)
  if (!date) return '—'
  try {
    return format(date, 'dd/MM/yyyy', { locale: es })
  } catch {
    return '—'
  }
}

export function formatDateTime(value: any): string {
  const date = safeDate(value)
  if (!date) return '—'
  try {
    return format(date, "dd/MM/yyyy · HH:mm", { locale: es })
  } catch {
    return '—'
  }
}

export function humanDateKey(key: string): string {
  if (!key) return '—'
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) return key
  const date = safeDate(new Date(year, month - 1, day))
  if (!date) return key
  try {
    return format(date, "EEE d MMM", { locale: es })
  } catch {
    return key
  }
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

/** Quita diacríticos y baja a minúsculas para búsquedas sin importar acentos/mayúsculas. */
export function foldText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Campo nameLowercase de Firestore: minúsculas, sin espacios extra al inicio/final/dobles. */
export function nameLowercaseOf(name: string): string {
  return (name ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Tokens de búsqueda para Firestore (array-contains): palabras normalizadas y sin
 * acentos del nombre, la dirección y demás datos indexables de la empresa.
 */
export function searchTokensOf(...parts: Array<string | null | undefined>): string[] {
  const tokens = new Set<string>()
  for (const part of parts) {
    foldText(part)
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 2)
      .forEach((token) => tokens.add(token))
  }
  return [...tokens]
}

/** Búsqueda de empresas case-insensitive (y sin acentos): parcial por palabras o tokens. */
export function companyMatchesSearch(
  company: { name: string; nameLowercase?: string; searchTokens?: string[] },
  term: string,
): boolean {
  const query = foldText(term)
  if (!query) return true
  const haystacks = [
    foldText(company.name),
    foldText(company.nameLowercase ?? nameLowercaseOf(company.name)),
    foldText((company.searchTokens ?? []).join(' ')),
  ]
  if (haystacks.some((haystack) => haystack.includes(query))) return true
  const words = query.split(' ').filter(Boolean)
  return words.every((word) => haystacks.some((haystack) => haystack.includes(word)))
}

export type AlphabetRange = 'all' | 'A-D' | 'E-H' | 'I-M' | 'N-R' | 'S-Z'
export const ALPHABET_RANGES: AlphabetRange[] = ['all', 'A-D', 'E-H', 'I-M', 'N-R', 'S-Z']
export const ALPHABET_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

export function matchesAlphabet(name: string | null | undefined, filter: string): boolean {
  if (!filter || filter === 'all' || filter === 'Todas') return true
  const initial = foldText(name).charAt(0).toUpperCase()
  if (!initial) return true
  if (filter.length === 1) return initial === filter.toUpperCase()
  const range = filter.toUpperCase()
  const start = range.charAt(0)
  const end = range.charAt(2)
  return initial >= start && initial <= end
}

export function isTerminatedStatus(status: string | null | undefined): boolean {
  return status === 'terminated' || status === 'terminated_auto'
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
  return [...items].sort((a, b) => (safeMillis(b.createdAt) ?? 0) - (safeMillis(a.createdAt) ?? 0))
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
