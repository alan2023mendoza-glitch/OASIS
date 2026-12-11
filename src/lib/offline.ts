import { useSyncExternalStore } from 'react'
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore'
import { db, cleanFirestoreData } from './firebase'

/**
 * Modo offline real de Oasis:
 * - Espejo en localStorage para abrir sin internet al instante.
 * - Cola `offlineSyncQueue` persistida: toda acción sin conexión se refleja
 *   localmente (Firestore persistentLocalCache + esta cola) y se reenvía al
 *   volver `online`. Las operaciones son idempotentes (setDoc merge).
 */
export const OASIS_CACHE_KEYS = {
  companies: 'oasis_cache_companies',
  members: 'oasis_cache_members',
  attendance: 'oasis_cache_attendance',
  areas: 'oasis_cache_areas',
  session: 'oasis_last_user',
} as const

export const OFFLINE_QUEUE_KEY = 'offlineSyncQueue'
export const PENDING_SYNC_LABEL = 'Pendiente de sincronizar'

export interface OfflineOperation {
  id: string
  kind: string
  label: string
  /** Ruta Firestore [colección, doc, subcolección, doc...] para ops de documento. */
  path?: string[]
  mode?: 'set' | 'merge' | 'update' | 'delete'
  data?: Record<string, unknown>
  payload?: Record<string, unknown>
  queuedAt: number
  attempts: number
}

export type OfflineOpHandler = (op: OfflineOperation) => Promise<void>

const handlers = new Map<string, OfflineOpHandler>()
const listeners = new Set<() => void>()

let queueCache: OfflineOperation[] | null = null
let flushing = false

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined'
}

/** Convierte Timestamps/Date a millis para que el espejo sea JSON estable y recargable. */
export function toSerializable<T>(value: T): T {
  if (value === null || value === undefined) return value
  if (value instanceof Date) return value.getTime() as unknown as T
  if (Array.isArray(value)) return value.map((item) => toSerializable(item)) as unknown as T
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    if (typeof obj.toMillis === 'function') {
      try {
        return (obj.toMillis as () => number)() as unknown as T
      } catch {
        /* sigue como objeto plano */
      }
    }
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)()
        if (d instanceof Date) return d.getTime() as unknown as T
      } catch {
        /* sigue como objeto plano */
      }
    }
    const proto = Object.getPrototypeOf(value)
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) out[k] = toSerializable(v)
      }
      return out as T
    }
  }
  return value
}

export function readCache<T>(key: string, fallback: T): T {
  if (!hasStorage()) return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeCache(key: string, data: unknown): void {
  if (!hasStorage()) return
  try {
    localStorage.setItem(key, JSON.stringify(toSerializable(data)))
  } catch {
    // localStorage lleno/bloqueado: Firestore IndexedDB sigue siendo la caché principal.
  }
}

export function removeCache(key: string): void {
  if (!hasStorage()) return
  try {
    localStorage.removeItem(key)
  } catch {
    /* noop */
  }
}

/* ------------------------- Sesión cacheada (arranque offline) ------------------------- */

export interface CachedSession {
  uid: string
  email: string
  displayName: string
  photoURL: string | null
  isDemo: boolean
}

export function readCachedSession(): CachedSession | null {
  // Apertura instantánea: lee oasis_last_user (y la clave anterior por compatibilidad).
  const raw =
    readCache<unknown>(OASIS_CACHE_KEYS.session, null) ??
    readCache<unknown>('oasis_cache_session', null)
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  if (typeof s.uid !== 'string' || !s.uid) return null
  return {
    uid: s.uid,
    email: typeof s.email === 'string' ? s.email : '',
    displayName: typeof s.displayName === 'string' && s.displayName ? s.displayName : 'Administrador',
    photoURL: typeof s.photoURL === 'string' ? s.photoURL : null,
    isDemo: Boolean(s.isDemo),
  }
}

export function cacheSession(session: CachedSession | null): void {
  if (!session) {
    removeCache(OASIS_CACHE_KEYS.session)
    removeCache('oasis_cache_session')
  } else writeCache(OASIS_CACHE_KEYS.session, session)
}

/* ------------------------- Cola offlineSyncQueue ------------------------- */

function loadQueue(): OfflineOperation[] {
  if (queueCache) return queueCache
  queueCache = readCache<OfflineOperation[]>(OFFLINE_QUEUE_KEY, [])
  if (!Array.isArray(queueCache)) queueCache = []
  return queueCache
}

function persistQueue(): void {
  writeCache(OFFLINE_QUEUE_KEY, queueCache ?? [])
  listeners.forEach((listener) => {
    try {
      listener()
    } catch {
      /* noop */
    }
  })
}

export function getOfflineQueue(): OfflineOperation[] {
  return [...loadQueue()]
}

export function getPendingSyncCount(): number {
  return loadQueue().length
}

function subscribePendingSync(callback: () => void): () => void {
  listeners.add(callback)
  return () => listeners.delete(callback)
}

/** Hook React: cantidad de operaciones pendientes de enviar a Firestore. */
export function usePendingSyncCount(): number {
  return useSyncExternalStore(subscribePendingSync, getPendingSyncCount, () => 0)
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Registra un ejecutor para operaciones sin ruta (p. ej. whatsapp_lookup desde services). */
export function registerOfflineOpHandler(kind: string, handler: OfflineOpHandler): void {
  handlers.set(kind, handler)
  // Si la cola ya intentó vaciarse al arrancar (antes de este registro), reintentar ahora.
  if (typeof navigator !== 'undefined' && navigator.onLine && loadQueue().length > 0) {
    window.setTimeout(() => void flushOfflineQueue(), 0)
  }
}

export function enqueueOfflineOperation(
  op: Omit<OfflineOperation, 'id' | 'queuedAt' | 'attempts'> & { id?: string },
): OfflineOperation {
  const full: OfflineOperation = {
    ...op,
    id: op.id ?? `off_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    data: op.data ? (toSerializable(cleanFirestoreData(op.data)) as Record<string, unknown>) : op.data,
    queuedAt: Date.now(),
    attempts: 0,
  }
  const queue = loadQueue()
  if (!queue.some((item) => item.id === full.id)) queue.push(full)
  persistQueue()
  return full
}

function removeOperation(id: string): void {
  queueCache = loadQueue().filter((item) => item.id !== id)
  persistQueue()
}

async function executeOperation(op: OfflineOperation): Promise<void> {
  if (op.path && op.path.length >= 2) {
    const ref = doc(db, ...(op.path as [string, ...string[]]))
    if (op.mode === 'delete') {
      await deleteDoc(ref)
      return
    }
    const data = cleanFirestoreData(op.data ?? {})
    if (op.mode === 'update') await updateDoc(ref, data)
    else if (op.mode === 'merge') await setDoc(ref, data, { merge: true })
    else await setDoc(ref, data)
    return
  }
  const handler = handlers.get(op.kind)
  if (handler) {
    await handler(op)
    return
  }
  // Sin handler aún (p. ej. flush al arrancar antes de que services se registre):
  // lanzar para conservar la operación en la cola hasta que el handler exista.
  throw new Error(`Sin ejecutor registrado para ${op.kind}`)
}

/** Vacía la cola contra Firestore. Se llama al volver `online` y al arrancar si hay conexión. */
export async function flushOfflineQueue(): Promise<void> {
  if (flushing) return
  if (typeof navigator !== 'undefined' && !navigator.onLine) return
  flushing = true
  try {
    // Snapshot: las ops nuevas durante el flush quedan para la siguiente pasada.
    const pending = [...loadQueue()]
    for (const op of pending) {
      try {
        await executeOperation(op)
        removeOperation(op.id)
      } catch (error) {
        const queue = loadQueue()
        const current = queue.find((item) => item.id === op.id)
        if (current) current.attempts += 1
        persistQueue()
        console.warn('[Oasis offline] Reintento pendiente:', op.label, error)
        // Seguir con el resto: una op fallida no bloquea las demás.
      }
    }
  } finally {
    flushing = false
  }
}

let onlineListenerRegistered = false

/** Registra (una sola vez) el listener `online` que dispara la sincronización automática. */
export function registerOnlineSyncListener(): void {
  if (onlineListenerRegistered || typeof window === 'undefined') return
  onlineListenerRegistered = true
  window.addEventListener('online', () => {
    void flushOfflineQueue()
  })
  // Al cargar la app con conexión y cola pendiente (p. ej. cierre en offline), reenviar.
  if (typeof navigator !== 'undefined' && navigator.onLine && loadQueue().length > 0) {
    void flushOfflineQueue()
  }
}

registerOnlineSyncListener()
