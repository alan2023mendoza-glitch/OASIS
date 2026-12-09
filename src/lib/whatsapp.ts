export function normalizePhone(phone: string | null | undefined): string {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0') && digits.length === 10) {
    return `593${digits.slice(1)}`
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return `593${digits}`
  }
  return digits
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
