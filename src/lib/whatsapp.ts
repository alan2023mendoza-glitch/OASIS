/**
 * WhatsApp Ecuador: extracción y normalización a `+5939XXXXXXXX`.
 * Patrón principal pedido: `(?:\+593\s?|593\s?|0)9\d{8}` (con o sin espacios),
 * más una variante tolerante a guiones/espacios entre grupos.
 */
export const ECUADOR_MOBILE_REGEX = /(?:\+593\s?|593\s?|0)9\d{8}/g
export const ECUADOR_MOBILE_REGEX_SPACED = /(?:\+593|593|0)[\s-]?9(?:[\s-]?\d){8}/g

const PHONE_FIELD_NAMES = [
  'whatsapp',
  'whatsappNumber',
  'whatsApp',
  'phone',
  'phoneNumber',
  'workerPhone',
  'mobile',
  'celular',
  'telefono',
  'teléfono',
  'tel',
] as const

/** Normaliza cualquier móvil ecuatoriano a `+5939XXXXXXXX`. Vacío/`"0"`/inválido → `''`. */
export function normalizeEcuadorPhone(input: string | null | undefined): string {
  if (input === null || input === undefined) return ''
  const raw = String(input).trim()
  if (!raw || raw === '0') return ''
  // Primero intenta extraer un móvil EC tal cual está escrito en el texto.
  const extracted = extractEcuadorPhone(raw)
  if (extracted) return extracted
  const digits = raw.replace(/\D/g, '')
  if (!digits || /^0+$/.test(digits)) return ''
  const m = digits.match(/^(?:593)?(9\d{8})$/) ?? digits.match(/^0(9\d{8})$/)
  if (m) return `+593${m[1]}`
  if (/^9\d{8}$/.test(digits)) return `+593${digits}`
  return ''
}

/** Alias histórico: wa.me necesita solo dígitos (`5939...`). */
export function normalizePhone(phone: string | null | undefined): string {
  const ec = normalizeEcuadorPhone(phone)
  if (ec) return ec.replace('+', '')
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits || /^0+$/.test(digits)) return ''
  if (digits.startsWith('0') && digits.length === 10) return `593${digits.slice(1)}`
  if (digits.length === 9 && digits.startsWith('9')) return `593${digits}`
  return digits
}

export function isEmptyPhone(phone: string | null | undefined): boolean {
  if (phone === null || phone === undefined) return true
  const raw = String(phone).trim()
  return !raw || raw === '0' || /^0+$/.test(raw.replace(/\D/g, ''))
}

/** Extrae el primer móvil ecuatoriano válido de un texto (CV, correo, perfil) normalizado. */
export function extractEcuadorPhone(text: string | null | undefined): string | null {
  if (!text) return null
  const source = String(text)
  const patterns = [/(?:\+593\s?|593\s?|0)9\d{8}/g, /(?:\+593|593|0)[\s-]?9(?:[\s-]?\d){8}/g]
  for (const pattern of patterns) {
    pattern.lastIndex = 0
    const matches = source.match(pattern)
    if (!matches) continue
    for (const candidate of matches) {
      const normalized = normalizeEcuadorPhoneFromDigits(candidate)
      if (normalized) return normalized
    }
  }
  return null
}

function normalizeEcuadorPhoneFromDigits(candidate: string): string {
  const digits = candidate.replace(/\D/g, '')
  const m = digits.match(/^(?:593)?(9\d{8})$/) ?? digits.match(/^0(9\d{8})$/)
  if (m) return `+593${m[1]}`
  if (/^9\d{8}$/.test(digits)) return `+593${digits}`
  return ''
}

/** Busca WhatsApp en los campos conocidos de un documento de Mi Camello/Oasis. */
export function phoneFromRecord(record: Record<string, unknown> | null | undefined): string {
  if (!record) return ''
  for (const field of PHONE_FIELD_NAMES) {
    const value = record[field]
    if (typeof value === 'string' && !isEmptyPhone(value)) {
      const normalized = normalizeEcuadorPhone(value)
      if (normalized) return normalized
      const extracted = extractEcuadorPhone(value)
      if (extracted) return extracted
    }
    if (typeof value === 'number' && value > 0) {
      const normalized = normalizeEcuadorPhone(String(value))
      if (normalized) return normalized
    }
  }
  // Objeto de contacto anidado ocasional: { whatsapp: { number } } / { phone: { value } }
  for (const field of PHONE_FIELD_NAMES) {
    const value = record[field]
    if (value && typeof value === 'object') {
      const inner = value as Record<string, unknown>
      const candidate = inner.number ?? inner.value ?? inner.phone ?? inner.mobile
      if (typeof candidate === 'string') {
        const normalized = normalizeEcuadorPhone(candidate)
        if (normalized) return normalized
      }
    }
  }
  return ''
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizePhone(phone)
  const text = encodeURIComponent(message)
  return normalized ? `https://wa.me/${normalized}?text=${text}` : `https://wa.me/?text=${text}`
}

export function openWhatsApp(phone: string | null | undefined, message: string): void {
  const url = buildWhatsAppUrl(phone, message)
  window.open(url, '_blank', 'noopener,noreferrer')
}
