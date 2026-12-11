import { collection, doc, onSnapshot, query, where, type Unsubscribe as FsUnsubscribe } from 'firebase/firestore'
import { db } from './firebase'
import { isDemoSession, demoAll, subscribeDemo } from './demoStore'
import type {
  Area,
  AttendanceRecord,
  CodeRequest,
  Company,
  CompanySettings,
  Deduction,
  LiveMovement,
  Member,
  MemberLocation,
  PayrollRecord,
  WhatsAppTemplate,
} from './types'
import { foldText, nameLowercaseOf, normalizeEmail } from './utils'
import { ecuadorDateKey, ecuadorTimeLabel, ecuadorTodayKey, recordEcuadorDateKey, safeDate, safeMillis } from './dateUtils'
import { isEmptyPhone, normalizeEcuadorPhone, phoneFromRecord } from './whatsapp'

export type Unsubscribe = () => void
export type CompanySubName =
  | 'areas'
  | 'members'
  | 'attendance'
  | 'deductions'
  | 'templates'
  | 'payments'
  | 'settings'

function mapDocs<T>(docs: Array<{ id: string; data: () => Record<string, unknown> }>): T[] {
  return docs.map((item) => ({ id: item.id, ...item.data() }) as T)
}

export function watchCompanies(uid: string, callback: (companies: Company[]) => void): Unsubscribe {
  if (isDemoSession()) {
    const emit = () => {
      const companies = demoAll<Company>('companies')
        .filter((company) => company.ownerUid === uid)
        .sort((a, b) => a.createdAt - b.createdAt)
      callback(companies)
    }
    emit()
    return subscribeDemo('companies', emit)
  }

  const q = query(collection(db, 'companies'), where('ownerUid', '==', uid))
  return onSnapshot(
    q,
    (snapshot) => {
      const companies = mapDocs<Company>(snapshot.docs)
        .map((company) => ({ ...company, nameLowercase: company.nameLowercase ?? nameLowercaseOf(company.name) }))
        .sort((a, b) => a.createdAt - b.createdAt)
      callback(companies)
    },
    (error) => {
      console.error('No se pudieron escuchar las empresas', error)
      callback([])
    },
  )
}

export function watchCompanySub<T>(
  companyId: string,
  name: CompanySubName,
  callback: (items: T[]) => void,
): Unsubscribe {
  if (isDemoSession()) {
    const emit = () => {
      const all = demoAll<{ id: string; companyId: string }>(name)
      const items = all.filter((item) => item.companyId === companyId)
      if (name === 'templates') {
        items.sort((a, b) => ((a as unknown as WhatsAppTemplate).order ?? 0) - ((b as unknown as WhatsAppTemplate).order ?? 0))
      }
      callback(items as unknown as T[])
    }
    emit()
    return subscribeDemo(name, emit)
  }

  if (name === 'settings') {
    const ref = doc(db, 'companies', companyId, 'settings', 'main')
    return onSnapshot(
      ref,
      (snapshot) => {
        if (!snapshot.exists()) {
          callback([])
          return
        }
        callback([{ id: snapshot.id, ...snapshot.data() } as unknown as T])
      },
      (error) => {
        console.error('No se pudo escuchar la configuración', error)
        callback([])
      },
    )
  }

  const ref = collection(db, 'companies', companyId, name)
  // Sin filtro de fecha en Firestore: los registros recién creados (timestamp
  // pendiente) o sin campo `date` string también deben llegar. El filtro por
  // día Ecuador (America/Guayaquil) se hace en el cliente con safeDate.
  const q = ref

  return onSnapshot(
    q,
    (snapshot) => {
      let items = mapDocs<unknown>(snapshot.docs) as T[]
      if (name === 'attendance') {
        const cutoff = ecuadorDateKey(Date.now() - 21 * 86400000)
        items = (items as AttendanceRecord[])
          .map((record) => {
            const raw = record as unknown as RawRecord
            const derived = recordEcuadorDateKey(raw)
            const normalized: AttendanceRecord = {
              ...record,
              date: derived ?? record.date,
              userId: strField(raw, 'userId', 'uid', 'workerUid') ?? record.userId ?? null,
              userEmail:
                strField(raw, 'userEmail', 'email', 'workerEmail')?.toLowerCase() ??
                record.userEmail ??
                record.email ??
                null,
              email: strField(raw, 'email', 'userEmail', 'workerEmail')?.toLowerCase() ?? record.email ?? null,
              status: strField(raw, 'status') ?? record.status ?? null,
              isWorking: boolField(raw, 'isWorking', 'working', 'onShift') ?? record.isWorking,
              insideGeofence:
                boolField(raw, 'insideGeofence', 'inside_geofence') ??
                locationFromRecord(raw)?.insideGeofence ??
                record.insideGeofence ??
                null,
              effectiveSeconds:
                numField(raw, 'effectiveSeconds', 'effective_seconds') ?? record.effectiveSeconds,
              nonWorkedSeconds:
                numField(raw, 'nonWorkedSeconds', 'non_worked_seconds', 'nonWorked_seconds') ??
                record.nonWorkedSeconds,
              bathroomSeconds:
                numField(raw, 'bathroomSeconds', 'bathroom_seconds', 'bathroomRestSeconds') ??
                record.bathroomSeconds,
              lastHeartbeat:
                safeMillis(raw.lastHeartbeat ?? raw.heartbeatAt ?? raw.lastPingAt) ??
                record.lastHeartbeat ??
                null,
            }
            return normalized
          })
          .filter((record) => !record.date || record.date >= cutoff) as unknown as T[]
      }
      if (name === 'templates') {
        items = ([...items] as WhatsAppTemplate[]).sort((a, b) => a.order - b.order) as unknown as T[]
      }
      callback(items)
    },
    (error) => {
      console.error(`No se pudo escuchar ${name}`, error)
      callback([])
    },
  ) as unknown as FsUnsubscribe
}

export function watchPendingCodeRequests(callback: (requests: CodeRequest[]) => void): Unsubscribe {
  if (isDemoSession()) {
    const emit = () => {
      const requests = demoAll<CodeRequest>('code_requests')
        .filter((request) => request.status === 'pending_area_match' || request.status === 'ready')
        .sort((a, b) => b.createdAt - a.createdAt)
      callback(requests)
    }
    emit()
    return subscribeDemo('code_requests', emit)
  }

  const q = query(
    collection(db, 'code_requests'),
    where('status', 'in', ['pending_area_match', 'held']),
  )
  return onSnapshot(
    q,
    (snapshot) =>
      callback(
        mapDocs<CodeRequest>(snapshot.docs).map((request) => ({
          ...request,
          _requestPath: 'root',
        })),
      ),
    (error) => {
      console.error('No se pudieron escuchar las solicitudes de código', error)
      callback([])
    },
  )
}

function isPendingRequestStatus(status: CodeRequest['status']): boolean {
  return status === 'pending_area_match' || status === 'held'
}

/**
 * Escucha en tiempo real las solicitudes de clave de Mi Camello para una empresa en
 * las dos rutas posibles: la colección raíz `code_requests` (por `companyId` y por
 * `companyNameLower`) y la subcolección `companies/{companyId}/code_requests`.
 */
export function watchCompanyCodeRequests(
  companyId: string,
  companyNameLower: string,
  callback: (requests: CodeRequest[]) => void,
): Unsubscribe {
  if (isDemoSession()) {
    const emit = () => {
      const items = demoAll<CodeRequest>('code_requests')
        .filter(
          (request) =>
            request.companyId === companyId ||
            (request.companyNameLower ?? '') === companyNameLower,
        )
        .filter((request) => isPendingRequestStatus(request.status))
        .map((request) => ({ ...request, _requestPath: 'root' as const }))
        .sort((a, b) => b.createdAt - a.createdAt)
      callback(items)
    }
    emit()
    return subscribeDemo('code_requests', emit)
  }

  const sources: Record<'root' | 'name' | 'sub', CodeRequest[]> = {
    root: [],
    name: [],
    sub: [],
  }

  const emit = () => {
    const merged = new Map<string, CodeRequest>()
    ;[...sources.root, ...sources.name, ...sources.sub].forEach((request) => {
      merged.set(request.id, request)
    })
    callback(
      [...merged.values()]
        .filter((request) => isPendingRequestStatus(request.status))
        .sort((a, b) => b.createdAt - a.createdAt),
    )
  }

  const unsubscribes: FsUnsubscribe[] = []

  unsubscribes.push(
    onSnapshot(
      query(collection(db, 'code_requests'), where('companyId', '==', companyId)),
      (snapshot) => {
        sources.root = mapDocs<CodeRequest>(snapshot.docs).map((request) => ({
          ...request,
          _requestPath: 'root',
        }))
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar las solicitudes por companyId', error)
        sources.root = []
        emit()
      },
    ),
  )

  const normalizedName = companyNameLower.trim().toLowerCase()
  if (normalizedName) {
    unsubscribes.push(
      onSnapshot(
        query(collection(db, 'code_requests'), where('companyNameLower', '==', normalizedName)),
        (snapshot) => {
          sources.name = mapDocs<CodeRequest>(snapshot.docs).map((request) => ({
            ...request,
            _requestPath: 'root',
          }))
          emit()
        },
        (error) => {
          console.error('No se pudieron escuchar las solicitudes por companyNameLower', error)
          sources.name = []
          emit()
        },
      ),
    )
  }

  unsubscribes.push(
    onSnapshot(
      collection(db, 'companies', companyId, 'code_requests'),
      (snapshot) => {
        sources.sub = mapDocs<CodeRequest>(snapshot.docs).map((request) => ({
          ...request,
          _requestPath: 'subcollection',
        }))
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar las solicitudes de la subcolección', error)
        sources.sub = []
        emit()
      },
    ),
  )

  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

/* ---------- Lectura unificada en tiempo real desde Mi Camello ---------- */

type RawRecord = Record<string, unknown>

function strField(record: RawRecord, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  return undefined
}

function numField(record: RawRecord, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  }
  return null
}

function boolField(record: RawRecord | null | undefined, ...keys: string[]): boolean | null {
  if (!record) return null
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'boolean') return value
    if (value === 'true' || value === 'inside') return true
    if (value === 'false' || value === 'outside') return false
  }
  return null
}

/** Normaliza lastLocation/lat/lng/insideGeofence venga en el formato que venga de Mi Camello. */
export function locationFromRecord(record: RawRecord): MemberLocation | null {
  const locRaw = record.lastLocation ?? record.location ?? record.geolocation ?? record.currentLocation
  const base: RawRecord =
    locRaw && typeof locRaw === 'object' ? (locRaw as RawRecord) : record
  const lat = numField(base, 'lat', 'latitude') ?? numField(record, 'lat', 'latitude')
  const lng = numField(base, 'lng', 'lon', 'longitude') ?? numField(record, 'lng', 'lon', 'longitude')
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const inside =
    boolField(base, 'insideGeofence', 'inside_geofence') ??
    boolField(record, 'insideGeofence', 'inside_geofence')
  const accuracy = numField(base, 'accuracy') ?? undefined
  const updatedAt =
    safeMillis(base.updatedAt ?? base.timestamp) ?? safeMillis(record.lastLocationAt) ?? undefined
  return {
    lat,
    lng,
    ...(accuracy !== undefined ? { accuracy } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    insideGeofence: inside,
  }
}

/** Turno abierto en vivo tal como lo reporta Mi Camello en members/company_members. */
function shiftFieldsFromRecord(record: RawRecord): Pick<Member, 'isWorking' | 'activeShift' | 'shiftStartedAt' | 'photoURL'> {
  const nestedShift =
    record.currentShift && typeof record.currentShift === 'object'
      ? (record.currentShift as RawRecord)
      : null
  const started =
    safeMillis(record.shiftStartedAt) ??
    safeMillis(record.currentShiftStartedAt) ??
    safeMillis(record.lastCheckInAt) ??
    safeMillis(nestedShift?.startedAt) ??
    safeMillis(nestedShift?.checkInAt) ??
    safeMillis(nestedShift?.startTime)
  return {
    isWorking:
      boolField(record, 'isWorking', 'working', 'onShift', 'inShift') ??
      boolField(nestedShift, 'active', 'isWorking') ??
      undefined,
    activeShift:
      boolField(record, 'activeShift', 'active_shift', 'shiftActive') ??
      boolField(nestedShift, 'active', 'isWorking') ??
      undefined,
    shiftStartedAt: started,
    photoURL: strField(record, 'photoURL', 'photoUrl', 'avatarUrl', 'imageUrl', 'avatar') ?? null,
  }
}

function normalizeSubMember(raw: Member): Member {
  const record = raw as unknown as RawRecord
  const location = locationFromRecord(record) ?? raw.lastLocation ?? null
  const whatsapp = phoneFromRecord(record) || (raw.whatsapp ? normalizeEcuadorPhone(raw.whatsapp) : '')
  const shift = shiftFieldsFromRecord(record)
  return {
    ...raw,
    name: raw.name ?? strField(record, 'displayName', 'workerName') ?? 'Trabajador',
    email: normalizeEmail(raw.email ?? strField(record, 'workerEmail') ?? ''),
    phone: isEmptyPhone(raw.phone) && whatsapp ? whatsapp : raw.phone,
    whatsapp: whatsapp || undefined,
    lastLocation: location,
    userId: strField(record, 'userId', 'uid', 'workerUid') ?? raw.userId ?? raw.workerUid ?? null,
    workerUid: strField(record, 'workerUid', 'userId', 'uid') ?? raw.workerUid ?? raw.userId ?? null,
    isWorking: shift.isWorking ?? raw.isWorking,
    activeShift: shift.activeShift ?? raw.activeShift,
    shiftStartedAt: shift.shiftStartedAt ?? raw.shiftStartedAt ?? null,
    photoURL: shift.photoURL ?? raw.photoURL ?? null,
  }
}

function normalizeCompanyMember(docId: string, data: RawRecord, companyId: string): Member {
  let memberId = strField(data, 'memberId', 'member_id') ?? strField(data, 'id')
  const workerUid = strField(data, 'workerUid', 'uid', 'userId') ?? null
  if (!memberId || memberId === docId) {
    memberId = workerUid && docId.startsWith(`${companyId}_`) ? docId.slice(companyId.length + 1) : docId
  }
  const statusRaw = strField(data, 'status')
  const status = (['active', 'standby', 'terminated', 'terminated_auto', 'inactive'].includes(statusRaw ?? '')
    ? statusRaw
    : 'active') as Member['status']
  const whatsapp = phoneFromRecord(data)
  const createdAt = safeMillis(data.createdAt) ?? safeMillis(data.joinedAt) ?? 0
  const genderRaw = strField(data, 'gender')
  return {
    id: memberId,
    companyId,
    areaId: strField(data, 'areaId') ?? null,
    name: strField(data, 'name', 'displayName', 'workerName') ?? 'Trabajador',
    email: normalizeEmail(strField(data, 'email', 'workerEmail') ?? ''),
    phone: strField(data, 'phone', 'workerPhone') ?? (whatsapp || undefined),
    whatsapp: whatsapp || undefined,
    workerUid,
    userId: strField(data, 'userId', 'uid', 'workerUid') ?? workerUid,
    accessCode: strField(data, 'accessCode', 'code') ?? null,
    code: strField(data, 'code', 'accessCode') ?? null,
    gender: (['masculino', 'femenino', 'neutro'].includes(genderRaw ?? '') ? genderRaw : 'neutro') as Member['gender'],
    status,
    absenceCount: numField(data, 'absenceCount') ?? 0,
    joinedAt: safeMillis(data.joinedAt) ?? createdAt,
    createdAt,
    lastLocation: locationFromRecord(data),
    ...shiftFieldsFromRecord(data),
    notes: strField(data, 'notes') ?? '',
  }
}

/**
 * Miembros unificados: `companies/{companyId}/members` (canónico Oasis) enriquecido
 * con `company_members` (espejo Mi Camello: lastLocation con insideGeofence, WhatsApp,
 * workerUid). Los que solo existan en el espejo se agregan como miembros.
 */
export function watchUnifiedMembers(
  companyId: string,
  callback: (members: Member[]) => void,
): Unsubscribe {
  if (isDemoSession()) {
    const emit = () => {
      const items = demoAll<Member>('members').filter((item) => item.companyId === companyId)
      callback(items.map(normalizeSubMember).sort((a, b) => a.name.localeCompare(b.name, 'es')))
    }
    emit()
    return subscribeDemo('members', emit)
  }

  let subMembers: Member[] = []
  let linkMembers: Member[] = []

  const emit = () => {
    const merged = new Map<string, Member>()
    subMembers.forEach((member) => merged.set(member.id, { ...member }))
    for (const link of linkMembers) {
      const existing =
        merged.get(link.id) ??
        [...merged.values()].find(
          (member) =>
            (link.workerUid && member.workerUid === link.workerUid) ||
            (link.email && normalizeEmail(member.email) === link.email),
        )
      if (existing) {
        existing.lastLocation = link.lastLocation ?? existing.lastLocation
        if (isEmptyPhone(existing.phone) && link.phone) existing.phone = link.phone
        if (!existing.whatsapp && link.whatsapp) existing.whatsapp = link.whatsapp
        if (!existing.workerUid && link.workerUid) existing.workerUid = link.workerUid
        if (!existing.userId && (link.userId || link.workerUid)) existing.userId = link.userId ?? link.workerUid
        if (!existing.areaId && link.areaId) existing.areaId = link.areaId
        if (link.isWorking || link.activeShift) {
          existing.isWorking = link.isWorking ?? existing.isWorking
          existing.activeShift = link.activeShift ?? existing.activeShift
        }
        if (!existing.shiftStartedAt && link.shiftStartedAt) existing.shiftStartedAt = link.shiftStartedAt
        if (!existing.photoURL && link.photoURL) existing.photoURL = link.photoURL
      } else if (link.status !== 'terminated' && link.status !== 'terminated_auto') {
        merged.set(link.id, { ...link })
      }
    }
    callback([...merged.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')))
  }

  const unsubscribes: FsUnsubscribe[] = []
  unsubscribes.push(
    onSnapshot(
      collection(db, 'companies', companyId, 'members'),
      (snapshot) => {
        subMembers = mapDocs<Member>(snapshot.docs).map(normalizeSubMember)
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar los miembros de la empresa', error)
        subMembers = []
        emit()
      },
    ),
    onSnapshot(
      query(collection(db, 'company_members'), where('companyId', '==', companyId)),
      (snapshot) => {
        linkMembers = snapshot.docs.map((item) => normalizeCompanyMember(item.id, item.data() as RawRecord, companyId))
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar company_members', error)
        linkMembers = []
        emit()
      },
    ),
  )
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

export type MovementCategory =
  | 'entry'
  | 'exit'
  | 'pause'
  | 'inside'
  | 'outside'
  | 'absence'
  | 'workday'
  | 'other'

export function movementCategory(type: string | null | undefined): MovementCategory {
  const t = foldText(type ?? '')
  if (!t) return 'other'
  if (/salida|exit|check.?out|checkout|egreso/.test(t)) return 'exit'
  if (/pausa|break|rest|descanso|bathroom|bano/.test(t)) return 'pause'
  if (/entrada|entry|check.?in|checkin|ingreso/.test(t)) return 'entry'
  if (/fuera|outside|fuera.*geocerca|geofence.?exit/.test(t)) return 'outside'
  if (/dentro|inside|geofence.?enter/.test(t)) return 'inside'
  if (/falta|absence|inasistencia|ausencia/.test(t)) return 'absence'
  if (/jornada|workday|trabajo/.test(t)) return 'workday'
  return 'other'
}

function firstMillis(record: RawRecord): number | null {
  const candidates = [
    record.timestamp,
    record.eventAt,
    record.checkedAt,
    record.checkInAt,
    record.createdAt,
    record.time,
    record.updatedAt,
    record.date,
  ]
  for (const candidate of candidates) {
    const ms = safeMillis(candidate)
    if (ms !== null) return ms
  }
  return null
}

function ecuadorMillisFromDateTime(dateKey: string, time: string): number | null {
  const m = time.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return null
  const hh = m[1].padStart(2, '0')
  const mm = m[2]
  const ss = m[3] ?? '00'
  const parsed = safeDate(`${dateKey}T${hh}:${mm}:${ss}-05:00`)
  return parsed ? parsed.getTime() : null
}

function normalizeLogMovement(
  id: string,
  data: RawRecord,
  companyId: string,
  memberByRef: Map<string, Member>,
): LiveMovement | null {
  // Filtro de día en el cliente (Ecuador, safeDate). Un registro recién creado
  // con timestamp pendiente (serverTimestamp aún null en caché local) no trae
  // fecha derivable: se asume de hoy para que nunca quede fuera de "Ver asistencias".
  const derivedKey = recordEcuadorDateKey(data)
  const dateKey = derivedKey ?? ecuadorTodayKey()
  if (dateKey !== ecuadorTodayKey()) return null
  const memberId =
    strField(data, 'memberId', 'member_id', 'workerUid', 'uid', 'userId') ?? ''
  const member =
    memberByRef.get(memberId) ??
    [...memberByRef.values()].find(
      (item) =>
        item.workerUid === memberId ||
        (strField(data, 'userEmail', 'email', 'workerEmail') &&
          normalizeEmail(item.email) ===
            normalizeEmail(strField(data, 'userEmail', 'email', 'workerEmail'))) ||
        item.userId === memberId ||
        (item.userId && item.userId === strField(data, 'userId', 'uid', 'workerUid')) ||
        (strField(data, 'memberName', 'workerName', 'displayName', 'name') &&
          foldText(item.name) === foldText(strField(data, 'memberName', 'workerName', 'displayName', 'name'))),
    )
  const type =
    strField(data, 'type', 'action', 'event', 'eventType', 'kind', 'status', 'movement') ?? 'movimiento'
  const at = firstMillis(data)
  const loc = locationFromRecord(data)
  return {
    id: `log:${id}`,
    source: 'attendance_logs',
    companyId,
    memberId: member?.id ?? memberId,
    workerUid: strField(data, 'workerUid', 'uid', 'userId') ?? member?.workerUid ?? null,
    userId: strField(data, 'userId', 'uid', 'workerUid') ?? member?.userId ?? member?.workerUid ?? null,
    userEmail: strField(data, 'userEmail', 'email', 'workerEmail')?.toLowerCase() ?? member?.email,
    status: strField(data, 'status') ?? null,
    isWorking:
      boolField(data, 'isWorking', 'working', 'onShift') ??
      (strField(data, 'status') === 'working' ? true : undefined),
    effectiveSeconds: numField(data, 'effectiveSeconds', 'effective_seconds') ?? undefined,
    nonWorkedSeconds:
      numField(data, 'nonWorkedSeconds', 'non_worked_seconds') ?? undefined,
    bathroomSeconds:
      numField(data, 'bathroomSeconds', 'bathroom_seconds', 'bathroomRestSeconds') ?? undefined,
    nonWorkedMinutes: numField(data, 'nonWorkedMinutes') ?? undefined,
    bathroomMinutes: numField(data, 'bathroomMinutes') ?? undefined,
    lastHeartbeat:
      safeMillis(data.lastHeartbeat ?? data.heartbeatAt ?? data.lastPingAt) ?? at,
    memberName:
      strField(data, 'memberName', 'workerName', 'displayName', 'name') ?? member?.name,
    email: strField(data, 'userEmail', 'email', 'workerEmail') ?? member?.email,
    areaId: strField(data, 'areaId') ?? member?.areaId ?? null,
    type,
    dateKey,
    timeLabel: at !== null ? ecuadorTimeLabel(at) : (strField(data, 'time', 'checkIn', 'checkOut') ?? 'Ahora'),
    at,
    checkIn: strField(data, 'checkIn') ?? null,
    checkOut: strField(data, 'checkOut') ?? null,
    effectiveMinutes: numField(data, 'effectiveMinutes') ?? undefined,
    note: strField(data, 'note', 'notes', 'reason'),
    lat: loc?.lat ?? numField(data, 'lat', 'latitude'),
    lng: loc?.lng ?? numField(data, 'lng', 'lon', 'longitude'),
    insideGeofence: loc?.insideGeofence ?? boolField(data, 'insideGeofence', 'inside_geofence'),
  }
}

function movementsFromRecord(
  record: AttendanceRecord,
  memberById: Map<string, Member>,
): LiveMovement[] {
  const dateKey =
    typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(record.date)
      ? record.date.slice(0, 10)
      : ecuadorDateKey(record.date)
  if (dateKey !== ecuadorTodayKey()) return []
  const member =
    memberById.get(record.memberId) ??
    [...memberById.values()].find(
      (item) =>
        (record.userId && (item.userId === record.userId || item.workerUid === record.userId)) ||
        (record.userEmail &&
          normalizeEmail(item.email) === normalizeEmail(record.userEmail)) ||
        (record.email && normalizeEmail(item.email) === normalizeEmail(record.email)),
    )
  const base: Omit<LiveMovement, 'id' | 'type' | 'timeLabel' | 'at' | 'checkIn' | 'checkOut'> = {
    source: 'companies_attendance',
    companyId: record.companyId,
    memberId: member?.id ?? record.memberId,
    workerUid: member?.workerUid ?? null,
    userId: record.userId ?? member?.userId ?? member?.workerUid ?? null,
    userEmail: record.userEmail ?? record.email ?? member?.email,
    status: record.status ?? null,
    isWorking: record.isWorking ?? (record.status === 'working' ? true : undefined),
    effectiveSeconds: record.effectiveSeconds,
    nonWorkedSeconds: record.nonWorkedSeconds,
    bathroomSeconds: record.bathroomSeconds,
    nonWorkedMinutes: record.nonWorkedMinutes,
    bathroomMinutes: record.bathroomMinutes,
    lastHeartbeat: record.lastHeartbeat ?? null,
    memberName: member?.name,
    email: record.userEmail ?? record.email ?? member?.email,
    areaId: record.areaId ?? member?.areaId ?? null,
    dateKey,
    effectiveMinutes: record.effectiveMinutes,
    note: record.note,
    lat: member?.lastLocation?.lat ?? null,
    lng: member?.lastLocation?.lng ?? null,
    insideGeofence: record.insideGeofence ?? member?.lastLocation?.insideGeofence ?? null,
  }
  if (record.kind === 'absence') {
    const at = safeMillis(record.createdAt)
    return [
      {
        ...base,
        id: `rec:${record.id}`,
        type: 'absence',
        timeLabel: at !== null ? ecuadorTimeLabel(at) : record.date,
        at,
        checkIn: null,
        checkOut: null,
      },
    ]
  }
  const out: LiveMovement[] = []
  if (record.checkIn) {
    const at = ecuadorMillisFromDateTime(dateKey, record.checkIn) ?? safeMillis(record.createdAt)
    out.push({
      ...base,
      id: `rec:${record.id}-in`,
      type: 'entry',
      timeLabel: at !== null ? ecuadorTimeLabel(at) : record.checkIn,
      at,
      checkIn: record.checkIn,
      checkOut: record.checkOut ?? null,
    })
  }
  if (record.checkOut) {
    const at = ecuadorMillisFromDateTime(dateKey, record.checkOut)
    out.push({
      ...base,
      id: `rec:${record.id}-out`,
      type: 'exit',
      timeLabel: at !== null ? ecuadorTimeLabel(at) : record.checkOut,
      at,
      checkIn: record.checkIn ?? null,
      checkOut: record.checkOut,
    })
  }
  if (out.length === 0) {
    const at = safeMillis(record.createdAt)
    out.push({
      ...base,
      id: `rec:${record.id}`,
      type: 'workday',
      timeLabel: at !== null ? ecuadorTimeLabel(at) : record.date,
      at,
      checkIn: null,
      checkOut: null,
    })
  }
  return out
}

/**
 * Movimientos de hoy (Ecuador) escuchados simultáneamente desde
 * `attendance_logs` y `companies/{companyId}/attendance`, con nombres/áreas
 * resueltos desde los miembros unificados. Deduplica el mismo evento ±2 min
 * prefiriendo el log de Mi Camello (trae hora exacta y GPS).
 */
export function watchLiveMovements(
  companyId: string,
  callback: (movements: LiveMovement[]) => void,
): Unsubscribe {
  if (isDemoSession()) {
    const emitDemo = () => {
      const members = demoAll<Member>('members').filter((item) => item.companyId === companyId)
      const byId = new Map(members.map((member) => [member.id, member]))
      const records = demoAll<AttendanceRecord>('attendance').filter(
        (record) => record.companyId === companyId,
      )
      const movements = records
        .flatMap((record) => movementsFromRecord(record, byId))
        .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
      callback(movements)
    }
    emitDemo()
    return subscribeDemo('attendance', emitDemo)
  }

  let logDocs: Array<{ id: string; data: RawRecord }> = []
  let records: AttendanceRecord[] = []
  let members: Member[] = []

  const emit = () => {
    const memberByRef = new Map<string, Member>()
    members.forEach((member) => {
      memberByRef.set(member.id, member)
      if (member.workerUid) memberByRef.set(member.workerUid, member)
      if (member.email) memberByRef.set(normalizeEmail(member.email), member)
    })
    const memberById = new Map(members.map((member) => [member.id, member]))
    const logs = logDocs
      .map((docItem) => normalizeLogMovement(docItem.id, docItem.data, companyId, memberByRef))
      .filter((item): item is LiveMovement => item !== null)
    const fromRecords = records.flatMap((record) => movementsFromRecord(record, memberById))

    const kept: LiveMovement[] = []
    const isDuplicateOfKept = (candidate: LiveMovement): boolean =>
      kept.some(
        (item) =>
          item.memberId === candidate.memberId &&
          item.memberId !== '' &&
          movementCategory(item.type) === movementCategory(candidate.type) &&
          item.at !== null &&
          candidate.at !== null &&
          Math.abs(item.at - candidate.at) <= 120000,
      )
    // Primero los logs (hora exacta/GPS de Mi Camello), luego los registros Oasis.
    ;[...logs].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).forEach((item) => {
      if (!isDuplicateOfKept(item)) kept.push(item)
    })
    fromRecords.forEach((item) => {
      if (!isDuplicateOfKept(item)) kept.push(item)
    })
    callback(kept.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)))
  }

  const unsubscribes: FsUnsubscribe[] = []
  unsubscribes.push(
    watchUnifiedMembers(companyId, (items) => {
      members = items
      emit()
    }),
    onSnapshot(
      query(collection(db, 'attendance_logs'), where('companyId', '==', companyId)),
      (snapshot) => {
        logDocs = snapshot.docs.map((item) => ({ id: item.id, data: item.data() as RawRecord }))
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar attendance_logs', error)
        logDocs = []
        emit()
      },
    ),
    // Sin where por fecha: el día Ecuador se filtra en el cliente (safeDate),
    // así los turnos recién abiertos también aparecen al instante.
    onSnapshot(
      collection(db, 'companies', companyId, 'attendance'),
      (snapshot) => {
        records = mapDocs<AttendanceRecord>(snapshot.docs)
        emit()
      },
      (error) => {
        console.error('No se pudieron escuchar los movimientos de la empresa', error)
        records = []
        emit()
      },
    ),
  )
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

export type { Area, AttendanceRecord, CodeRequest, Company, CompanySettings, Deduction, Member, PayrollRecord, WhatsAppTemplate }
