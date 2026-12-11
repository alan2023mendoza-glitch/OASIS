import type { MemberGender } from './types'
import { extractEcuadorPhone, normalizeEcuadorPhone } from './whatsapp'

export interface ParsedCV {
  name?: string
  email?: string
  phone?: string
  cedula?: string
  cargo?: string
  gender?: MemberGender
  /** Texto/base legible encontrada (para depurar lo detectado). */
  excerpt?: string
  fileName: string
}

function cleanText(raw: string): string {
  return raw
    .replace(/\u0000/g, ' ')
    .replace(/[^\S\n\r]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .slice(0, 60000)
}

async function decompress(data: Uint8Array, format: 'deflate-raw' | 'deflate'): Promise<Uint8Array> {
  const stream = new DecompressionStream(format)
  const writer = stream.writable.getWriter()
  void writer.write(data as BufferSource)
  void writer.close()
  const buf = await new Response(stream.readable).arrayBuffer()
  return new Uint8Array(buf)
}

/** DOCX = ZIP: lee word/document.xml (deflate) y quita etiquetas. */
async function readDocx(file: File): Promise<string> {
  const buffer = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  let offset = 0
  const chunks: string[] = []
  const decoder = new TextDecoder('utf-8')
  while (offset + 30 <= buffer.length) {
    const signature = view.getUint32(offset, true)
    if (signature !== 0x04034b50) break
    const method = view.getUint16(offset + 8, true)
    const compressedSize = view.getUint32(offset + 18, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)
    const name = decoder.decode(buffer.slice(offset + 30, offset + 30 + nameLen))
    const dataStart = offset + 30 + nameLen + extraLen
    const raw = buffer.slice(dataStart, dataStart + compressedSize)
    if (name === 'word/document.xml') {
      try {
        const inflated = method === 8 ? await decompress(raw, 'deflate-raw') : raw
        chunks.push(new TextDecoder().decode(inflated))
      } catch {
        chunks.push(new TextDecoder('latin1').decode(raw))
      }
      break
    }
    offset = dataStart + compressedSize
  }
  return chunks.join('\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
}

/** PDF: intenta descomprimir flujos FlateDecode y rescatar texto entre paréntesis Tj. */
async function readPdf(file: File): Promise<string> {
  const buffer = new Uint8Array(await file.arrayBuffer())
  const latin = new TextDecoder('latin1').decode(buffer)
  const parts: string[] = [latin]
  const streamKeyword = 'stream'
  let index = 0
  while (index < latin.length) {
    const start = latin.indexOf(streamKeyword, index)
    if (start < 0) break
    let dataStart = start + streamKeyword.length
    if (latin[dataStart] === '\r') dataStart += 1
    if (latin[dataStart] === '\n') dataStart += 1
    const end = latin.indexOf('endstream', dataStart)
    if (end < 0) break
    const slice = latin.slice(dataStart, end)
    const bytes = Uint8Array.from(slice, (char) => char.charCodeAt(0) & 0xff)
    try {
      const inflated = await decompress(bytes, 'deflate')
      parts.push(new TextDecoder('latin1').decode(inflated))
    } catch {
      // flujo sin comprimir o con otro filtro: se conserva el texto crudo
    }
    index = end + 9
  }
  const joined = parts.join('\n')
  const tj = [...joined.matchAll(/\(([^()]*)\)\s*Tj/g)].map((match) => match[1]).join(' ')
  const arrays = [...joined.matchAll(/\[([^\]]*)\]\s*TJ/g)]
    .flatMap((match) => [...match[1].matchAll(/\(([^()]*)\)/g)].map((inner) => inner[1]))
    .join(' ')
  return `${tj} ${arrays} ${joined}`
}

/**
 * OCR de imagen si el entorno provee Tesseract global (p. ej. cargado por el
 * WebView/host). Sin OCR disponible se conserva el nombre del archivo y el
 * formulario pide revisión manual; nunca bloquea la carga del CV.
 */
async function readImageOcr(file: File): Promise<string> {
  try {
    const tesseract = (typeof window !== 'undefined' ? (window as any).Tesseract : undefined) as
      | { recognize?: (source: File, lang: string) => Promise<{ data?: { text?: string }; text?: string }> }
      | undefined
    if (tesseract?.recognize) {
      const result = await tesseract.recognize(file, 'spa+eng').catch(() => tesseract.recognize!(file, 'eng'))
      const text = result?.data?.text ?? result?.text ?? ''
      if (text.trim()) return text
    }
  } catch {
    // OCR no disponible: fallback al nombre de archivo.
  }
  return file.name.replace(/[-_]+/g, ' ')
}

async function extractRawText(file: File): Promise<string> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.docx') || file.type.includes('wordprocessingml')) return readDocx(file)
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return readPdf(file)
  if (file.type.startsWith('image/')) {
    return readImageOcr(file)
  }
  return file.text().catch(() => '')
}

function labelled(text: string, labels: string[]): string | undefined {
  for (const label of labels) {
    const pattern = new RegExp(`${label}\\s*[:\\-]?\\s*([^\\n\\r]{2,80})`, 'i')
    const match = text.match(pattern)
    const value = match?.[1]?.trim().replace(/\s+/g, ' ')
    if (value) return value
  }
  return undefined
}

function guessGender(text: string, name?: string): MemberGender | undefined {
  const labelledGender = labelled(text, ['género', 'genero', 'sexo'])
  const source = `${labelledGender ?? ''} ${text}`
  if (/\b(femenino|mujer|señora|senora)\b/i.test(source)) return 'femenino'
  if (/\b(masculino|hombre|señor|senor)\b/i.test(source)) return 'masculino'
  const first = (name ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (['maria', 'ana', 'fernanda', 'andrea', 'sofia', 'valeria', 'gabriela', 'carmen', 'luisa'].includes(first)) return 'femenino'
  if (['carlos', 'juan', 'luis', 'diego', 'pedro', 'miguel', 'jose', 'andres', 'pablo'].includes(first)) return 'masculino'
  return undefined
}

/** Extrae datos de un CV en texto/foto/PDF/Word y los deja listos para autocompletar el formulario. */
export async function parseCVFile(file: File): Promise<ParsedCV> {
  const raw = cleanText(await extractRawText(file))

  const email = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0]?.toLowerCase()
  // WhatsApp Ecuador: (?:\+593\s?|593\s?|0)9\d{8} con o sin espacios/guiones,
  // normalizado siempre a +5939XXXXXXXX.
  const phone = extractEcuadorPhone(raw) || normalizeEcuadorPhone(raw) || undefined

  const cedulaLabelled = labelled(raw, ['cédula', 'cedula', 'documento de identidad', 'DNI', 'CI\\b'])
  const cedula =
    cedulaLabelled?.match(/\d[\d.-]{8,}\d/)?.[0]?.replace(/[.-]/g, '') ??
    raw.match(/\b\d{10}\b/)?.[0]

  let name = labelled(raw, ['nombres? completos?', 'nombre completo', 'nombre', 'curriculum de', 'cv de'])
  if (!name) {
    const emailPrefix = email?.split('@')[0]?.replace(/[._-]+/g, ' ').trim()
    if (emailPrefix && emailPrefix.length > 2) {
      name = emailPrefix.replace(/\b\w/g, (char) => char.toUpperCase())
    }
  }
  // Descarta etiquetas que no son nombres.
  if (name && /^(correo|email|tel[eé]fono|c[eé]dula|cargo|género|direcci[oó]n)$/i.test(name)) name = undefined
  if (name) name = name.replace(/\s{2,}.*$/, '').slice(0, 80).trim()

  const cargo =
    labelled(raw, ['cargo', 'puesto', 'perfil profesional', 'profesi[oó]n', 'ocupaci[oó]n'])?.slice(0, 80)

  return {
    name,
    email,
    phone,
    cedula,
    cargo,
    gender: guessGender(raw, name),
    excerpt: raw.replace(/\s+/g, ' ').slice(0, 500),
    fileName: file.name,
  }
}
