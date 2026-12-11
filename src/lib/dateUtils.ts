/**
 * Helpers globales de fechas seguras.
 *
 * Firestore puede devolver Timestamps (objeto con `.toDate()`, o serializado
 * como `{ seconds, nanoseconds }`) en campos que la app tipa como `number`.
 * Pasar ese objeto a `new Date(value)` produce una fecha inválida y cualquier
 * `format()` / `.toISOString()` / `Intl.DateTimeFormat.format()` posterior
 * lanza `RangeError: Invalid time value`, rompiendo el renderizado (`.map()`).
 * Estos helpers normalizan cualquier valor y NUNCA lanzan ese error.
 */

/** Epoch en milisegundos por debajo del cual un número se interpreta como segundos. */
const SECONDS_THRESHOLD = 4102444800 // 2100-01-01T00:00:00Z en segundos

function fromEpochNumber(value: number): Date | null {
  if (!Number.isFinite(value) || value === 0) return null
  const ms = Math.abs(value) <= SECONDS_THRESHOLD ? value * 1000 : value
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Convierte cualquier valor de fecha (Firestore Timestamp, `{seconds,
 * nanoseconds}`, número epoch ms/segundos, string ISO o `Date`) en un `Date`
 * válido, o devuelve `null` si el valor es nulo, indefinido, vacío o inválido.
 */
export function safeDate(value: any): Date | null {
  try {
    if (value === null || value === undefined) return null

    if (value instanceof Date) {
      const time = value.getTime()
      return Number.isNaN(time) ? null : new Date(time)
    }

    if (typeof value === 'number') return fromEpochNumber(value)

    if (typeof value === 'string') {
      const text = value.trim()
      if (!text) return null
      if (/^-?\d+(\.\d+)?$/.test(text)) return fromEpochNumber(Number(text))
      const parsed = new Date(text)
      return Number.isNaN(parsed.getTime()) ? null : parsed
    }

    if (typeof value === 'object') {
      // Firestore Timestamp (tiene .toDate())
      if (typeof value.toDate === 'function') {
        const date = value.toDate()
        return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null
      }
      // Firestore Timestamp (tiene .toMillis())
      if (typeof value.toMillis === 'function') {
        return fromEpochNumber(value.toMillis())
      }
      // Objeto serializado { seconds, nanoseconds } (o {_seconds, _nanoseconds})
      const seconds = value.seconds ?? value._seconds
      if (typeof seconds === 'number' && Number.isFinite(seconds)) {
        const nanoseconds = value.nanoseconds ?? value._nanoseconds ?? 0
        const date = new Date(seconds * 1000 + Math.floor((Number(nanoseconds) || 0) / 1e6))
        return Number.isNaN(date.getTime()) ? null : date
      }
    }

    return null
  } catch {
    return null
  }
}

/** Milisegundos epoch seguros, o `null` si el valor no representa una fecha válida. */
export function safeMillis(value: any): number | null {
  const date = safeDate(value)
  return date ? date.getTime() : null
}

/**
 * Formatea una fecha con `Intl.DateTimeFormat` sin lanzar nunca
 * `RangeError: Invalid time value`: si el valor es inválido devuelve `fallback`.
 */
export function formatSafeDate(
  value: any,
  options?: Intl.DateTimeFormatOptions,
  fallback = 'Reciente',
): string {
  const date = safeDate(value)
  if (!date) return fallback
  try {
    return new Intl.DateTimeFormat('es-EC', options).format(date)
  } catch {
    return fallback
  }
}

/**
 * `.toISOString()` seguro: si el valor es inválido devuelve la fecha actual
 * en ISO, en lugar de lanzar `RangeError: Invalid time value`.
 */
export function safeToISOString(value: any): string {
  const date = safeDate(value)
  if (!date) return new Date().toISOString()
  try {
    return date.toISOString()
  } catch {
    return new Date().toISOString()
  }
}

/* ---------- Zona horaria Ecuador (America/Guayaquil) ---------- */

export const ECUADOR_TIMEZONE = 'America/Guayaquil'

/** Clave `yyyy-MM-dd` de un instante en Ecuador, usando `safeDate` (nunca lanza). */
export function ecuadorDateKey(value: any = Date.now()): string {
  const date = safeDate(value) ?? safeDate(Date.now()) ?? new Date()
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ECUADOR_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    const key = `${get('year')}-${get('month')}-${get('day')}`
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key
  } catch {
    /* fallback inferior */
  }
  return date.toISOString().slice(0, 10)
}

/** Hoy en Ecuador (`yyyy-MM-dd`). */
export function ecuadorTodayKey(value: any = Date.now()): string {
  return ecuadorDateKey(value)
}

function formatUtcYmd(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Lunes de la semana (lunes–domingo) en America/Guayaquil para el instante dado. */
export function ecuadorWeekStartKey(value: any = Date.now()): string {
  const key = ecuadorDateKey(value)
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d, 12))
  const day = date.getUTCDay() // 0=domingo … 6=sábado
  const diffToMonday = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + diffToMonday)
  return formatUtcYmd(date)
}

/** Domingo de la semana (lunes–domingo) en America/Guayaquil para el instante dado. */
export function ecuadorWeekEndKey(value: any = Date.now()): string {
  const start = ecuadorWeekStartKey(value)
  const [y, m, d] = start.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d, 12))
  date.setUTCDate(date.getUTCDate() + 6)
  return formatUtcYmd(date)
}

/** Hora exacta `HH:mm:ss` en Ecuador para un instante (movimientos en vivo). */
export function ecuadorTimeLabel(value: any): string {
  const date = safeDate(value)
  if (!date) return '—'
  try {
    return new Intl.DateTimeFormat('es-EC', {
      timeZone: ECUADOR_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date)
  } catch {
    return date.toTimeString().slice(0, 8)
  }
}

/**
 * Fecha `yyyy-MM-dd` Ecuador de un registro Mi Camello: si trae `date` como
 * string `yyyy-MM-dd` se respeta; si no, se deriva del timestamp con `safeDate`.
 */
export function recordEcuadorDateKey(record: Record<string, unknown> | null | undefined): string | null {
  if (!record) return null
  const dateField = record.date
  if (typeof dateField === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateField.trim())) {
    return dateField.trim().slice(0, 10)
  }
  const candidates = [
    record.timestamp,
    record.eventAt,
    record.checkedAt,
    record.checkInAt,
    record.createdAt,
    record.time,
    record.updatedAt,
    dateField,
  ]
  for (const candidate of candidates) {
    if (candidate !== null && candidate !== undefined && candidate !== '') {
      const parsed = safeDate(candidate)
      if (parsed) return ecuadorDateKey(parsed)
      // Timestamp serializado aún no parseable: seguir probando el resto de campos.
    }
  }
  const fromDate = safeDate(dateField)
  return fromDate ? ecuadorDateKey(fromDate) : null
}
