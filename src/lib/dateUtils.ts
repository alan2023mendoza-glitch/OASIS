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
