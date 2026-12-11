import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  type Query,
} from 'firebase/firestore'
import { db, cleanFirestoreData } from './firebase'
import {
  enqueueOfflineOperation,
  isOffline,
  OASIS_CACHE_KEYS,
  readCache,
  registerOfflineOpHandler,
} from './offline'
import {
  extractEcuadorPhone,
  isEmptyPhone,
  normalizeEcuadorPhone,
  phoneFromRecord,
} from './whatsapp'
import {
  demoAll,
  demoById,
  demoDelete,
  demoInsert,
  demoPatch,
  isDemoSession,
} from './demoStore'
import { resolvePlan } from './plans'
import { buildTerminationMessage } from './messages'
import { defaultTemplateDocs } from './templates'
import { clamp, foldText, initials, isTerminatedStatus, nameLowercaseOf, normalizeEmail, searchTokensOf, todayKey, uid } from './utils'
import type {
  Area,
  AttendanceRecord,
  AttendanceSource,
  CodeRequest,
  Company,
  CompanySettings,
  Deduction,
  LaborCertificate,
  Member,
  MemberGender,
  MemberStatus,
  PayrollRecord,
  PlanTier,
  TerminationReason,
  TerminationResult,
  WhatsAppTemplate,
} from './types'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/**
 * Escritura que nunca bloquea la UI sin conexión: encola en `offlineSyncQueue`,
 * refleja el cambio al instante vía la caché persistente de Firestore y reenvía
 * al volver `online` (el reenvío es idempotente). En línea espera el commit.
 */
async function persistSetDoc(
  path: string[],
  data: Record<string, unknown>,
  label: string,
  merge = false,
): Promise<void> {
  const cleaned = cleanFirestoreData(data) as Record<string, unknown>
  const offline = isOffline()
  if (offline) {
    enqueueOfflineOperation({ kind: merge ? 'merge' : 'set', label, path, mode: merge ? 'merge' : 'set', data: cleaned })
  }
  try {
    const ref = doc(db, ...(path as unknown as [string, string, ...string[]]))
    const promise = merge ? setDoc(ref, cleaned, { merge: true }) : setDoc(ref, cleaned)
    if (offline) {
      // No await: la promesa de red puede quedar pendiente hasta reconectar,
      // pero la caché local ya refleja el cambio en pantalla.
      void promise.catch(() => undefined)
      return
    }
    await promise
  } catch (error) {
    if (offline) return
    throw error
  }
}

/* ---------- Cruce automático de WhatsApp desde Mi Camello ---------- */

export interface WhatsAppLookupInput {
  companyId?: string | null
  email?: string | null
  name?: string | null
  workerUid?: string | null
}

function namesMatchForPhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const fa = foldText(a ?? '')
  const fb = foldText(b ?? '')
  if (!fa || !fb) return false
  if (fa === fb) return true
  if (initials(fa) !== initials(fb)) return false
  const tokensA = new Set(fa.split(/[^a-z0-9]+/).filter((token) => token.length >= 2))
  const tokensB = new Set(fb.split(/[^a-z0-9]+/).filter((token) => token.length >= 2))
  return [...tokensA].some((token) => tokensB.has(token))
}

const EMAIL_FIELD_NAMES = ['email', 'workerEmail', 'worker_email', 'correo'] as const
const NAME_FIELD_NAMES = ['displayName', 'name', 'workerName', 'fullName', 'nombre'] as const

function recordEmailMatches(record: Record<string, unknown>, email: string): boolean {
  if (!email) return false
  return EMAIL_FIELD_NAMES.some((field) => {
    const value = record[field]
    return typeof value === 'string' && normalizeEmail(value) === email
  })
}

function recordNameMatches(record: Record<string, unknown>, name: string): boolean {
  if (!name.trim()) return false
  return NAME_FIELD_NAMES.some((field) => {
    const value = record[field]
    return typeof value === 'string' && namesMatchForPhone(value, name)
  })
}

async function safeQueryData(q: Query): Promise<Array<Record<string, unknown>>> {
  try {
    const snapshot = await getDocs(q)
    return snapshot.docs.map((item) => item.data() as Record<string, unknown>)
  } catch {
    return []
  }
}

/**
 * Busca el WhatsApp de una persona en Mi Camello: primero por correo (o UID) en
 * `users`, `profiles` y `code_requests` (raíz + subcolección de la empresa) y,
 * si el campo está vacío/`"0"`, por coincidencia de nombre completo o iniciales
 * (exigiendo además un token del nombre compartido para evitar falsos positivos).
 * Devuelve normalizado `+5939XXXXXXXX` o `''` si no encuentra ninguno válido.
 */
export async function lookupWhatsAppByEmailOrName(input: WhatsAppLookupInput): Promise<string> {
  const email = normalizeEmail(input.email ?? '')
  const name = input.name?.trim() ?? ''
  const workerUid = input.workerUid?.trim() ?? ''

  if (isDemoSession()) {
    const pools: Array<Record<string, unknown>> = [
      ...(demoAll<CodeRequest>('users' as 'code_requests') as unknown as Array<Record<string, unknown>>),
      ...(demoAll<CodeRequest>('code_requests') as unknown as Array<Record<string, unknown>>),
    ]
    const byIdentity = pools.find(
      (record) =>
        (email && recordEmailMatches(record, email)) ||
        (workerUid && String(record.uid ?? record.workerUid ?? record.id ?? '') === workerUid) ||
        (name && recordNameMatches(record, name)),
    )
    return byIdentity ? phoneFromRecord(byIdentity) : ''
  }

  const byEmail: Array<Record<string, unknown>> = []
  if (workerUid) {
    try {
      const snapshot = await getDoc(doc(db, 'users', workerUid))
      if (snapshot.exists()) byEmail.push(snapshot.data() as Record<string, unknown>)
    } catch {
      /* sin caché local de ese usuario: seguir con las consultas por correo */
    }
  }
  if (email) {
    byEmail.push(...(await safeQueryData(query(collection(db, 'users'), where('email', '==', email), limit(5)))))
    byEmail.push(...(await safeQueryData(query(collection(db, 'profiles'), where('email', '==', email), limit(5)))))
    byEmail.push(
      ...(await safeQueryData(query(collection(db, 'code_requests'), where('workerEmail', '==', email), limit(5)))),
    )
    byEmail.push(
      ...(await safeQueryData(query(collection(db, 'code_requests'), where('email', '==', email), limit(5)))),
    )
    if (input.companyId) {
      byEmail.push(
        ...(await safeQueryData(
          query(collection(db, 'companies', input.companyId, 'code_requests'), where('workerEmail', '==', email), limit(5)),
        )),
      )
      byEmail.push(
        ...(await safeQueryData(
          query(collection(db, 'companies', input.companyId, 'code_requests'), where('email', '==', email), limit(5)),
        )),
      )
    }
  }
  if (workerUid) {
    byEmail.push(
      ...(await safeQueryData(query(collection(db, 'code_requests'), where('workerUid', '==', workerUid), limit(5)))),
    )
  }
  for (const record of byEmail) {
    const phone = phoneFromRecord(record)
    if (phone) return phone
  }

  // Respaldo por nombre completo / iniciales en users, profiles y code_requests.
  if (name) {
    const pools: Array<Array<Record<string, unknown>>> = [
      await safeQueryData(query(collection(db, 'users'), limit(200))),
      await safeQueryData(query(collection(db, 'profiles'), limit(200))),
      await safeQueryData(query(collection(db, 'code_requests'), limit(200))),
    ]
    if (input.companyId) {
      pools.push(
        await safeQueryData(query(collection(db, 'companies', input.companyId, 'code_requests'), limit(200))),
      )
    }
    for (const pool of pools) {
      const match = pool.find((record) => recordNameMatches(record, name))
      const phone = match ? phoneFromRecord(match) : ''
      if (phone) return phone
    }
  }
  return ''
}

/**
 * Autocompleta el WhatsApp de un miembro ya creado y lo refleja en
 * `companies/{companyId}/members` y en el espejo `company_members` de Mi Camello.
 */
export async function enrichMemberWhatsApp(
  companyId: string,
  memberId: string,
  identity: { email?: string | null; name?: string | null; workerUid?: string | null },
  phoneHint?: string | null,
): Promise<string> {
  let phone = normalizeEcuadorPhone(phoneHint ?? '')
  if (!phone) {
    try {
      phone = await lookupWhatsAppByEmailOrName({
        companyId,
        email: identity.email ?? '',
        name: identity.name ?? '',
        workerUid: identity.workerUid ?? null,
      })
    } catch {
      phone = ''
    }
  }
  if (!phone) return ''
  const timestamp = nowValue()
  const patch: Record<string, unknown> = { phone, whatsapp: phone, updatedAt: timestamp }
  if (isDemoSession()) {
    demoPatch('members', memberId, patch as Partial<Member>)
    return phone
  }
  await persistSetDoc(
    ['companies', companyId, 'members', memberId],
    patch,
    'WhatsApp del trabajador actualizado sin conexión',
    true,
  )
  const workerUid = identity.workerUid?.trim() || memberId
  const linkId = `${companyId}_${workerUid}`
  await persistSetDoc(
    ['company_members', linkId],
    {
      id: linkId,
      companyId,
      memberId,
      workerUid,
      email: normalizeEmail(identity.email ?? ''),
      name: identity.name ?? '',
      phone,
      whatsapp: phone,
      workerPhone: phone,
      updatedAt: timestamp,
    },
    'WhatsApp en company_members actualizado sin conexión',
    true,
  )
  return phone
}

// Al volver la conexión, la cola reintenta los cruces de WhatsApp que no pudieron resolverse offline.
registerOfflineOpHandler('whatsapp_lookup', async (op) => {
  const payload = op.payload ?? {}
  await enrichMemberWhatsApp(
    String(payload.companyId ?? ''),
    String(payload.memberId ?? ''),
    {
      email: typeof payload.email === 'string' ? payload.email : null,
      name: typeof payload.name === 'string' ? payload.name : null,
      workerUid: typeof payload.workerUid === 'string' ? payload.workerUid : null,
    },
  )
})

export function generateOasisCode(): string {
  const length = 8
  let code = ''
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const values = new Uint32Array(length)
    crypto.getRandomValues(values)
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[values[i] % CODE_ALPHABET.length]
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
    }
  }
  return code
}

export function generateTemporaryPassword(): string {
  return `MC-${generateOasisCode()}`
}

/** Código de acceso de 6 caracteres que Mi Camello muestra al trabajador. */
export function generateAccessCode(): string {
  const length = 6
  let code = ''
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const values = new Uint32Array(length)
    crypto.getRandomValues(values)
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[values[i] % CODE_ALPHABET.length]
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
    }
  }
  return code
}

function requestEmail(request: CodeRequest): string {
  return normalizeEmail(request.workerEmail ?? request.email ?? '')
}

function isPendingCodeRequest(request: CodeRequest): boolean {
  return request.status === 'pending_area_match' || request.status === 'held'
}

function codeRequestRef(companyId: string, request: CodeRequest) {
  return request._requestPath === 'subcollection'
    ? doc(db, 'companies', companyId, 'code_requests', request.id)
    : doc(db, 'code_requests', request.id)
}

function requestPatchFromRequest(code: string, company: Company, member: Member, timestamp: number) {
  return {
    status: 'ready' as const,
    companyId: company.id,
    companyName: company.name,
    companyNameLower: nameLowercaseOf(company.name),
    areaId: member.areaId,
    memberId: member.id,
    workerUid: member.workerUid ?? null,
    workerEmail: normalizeEmail(member.email),
    code,
    accessCode: code,
    readyAt: timestamp,
  }
}

async function collectCompanyRequests(
  companyId: string,
  companyNameLower: string,
): Promise<CodeRequest[]> {
  if (isDemoSession()) {
    return demoAll<CodeRequest>('code_requests').filter(
      (request) =>
        request.companyId === companyId ||
        (request.companyNameLower ?? '') === companyNameLower,
    )
  }

  const merged = new Map<string, CodeRequest>()
  const add = (request: CodeRequest) => merged.set(request.id, request)

  const [byId, byName, sub] = await Promise.all([
    getDocs(query(collection(db, 'code_requests'), where('companyId', '==', companyId))),
    companyNameLower.trim()
      ? getDocs(
          query(
            collection(db, 'code_requests'),
            where('companyNameLower', '==', companyNameLower.trim().toLowerCase()),
          ),
        )
      : Promise.resolve(null),
    getDocs(collection(db, 'companies', companyId, 'code_requests')),
  ])

  byId.docs.forEach((item) =>
    add({ id: item.id, ...item.data(), _requestPath: 'root' } as CodeRequest),
  )
  byName?.docs.forEach((item) =>
    add({ id: item.id, ...item.data(), _requestPath: 'root' } as CodeRequest),
  )
  sub.docs.forEach((item) =>
    add({ id: item.id, ...item.data(), _requestPath: 'subcollection' } as CodeRequest),
  )

  return [...merged.values()]
}

async function findCompanyPendingRequestsByEmail(
  companyId: string,
  companyNameLower: string,
  email: string,
): Promise<CodeRequest[]> {
  const normalized = normalizeEmail(email)
  const requests = await collectCompanyRequests(companyId, companyNameLower)

  if (!isDemoSession()) {
    const pendingSnapshot = await getDocs(
      query(
        collection(db, 'code_requests'),
        where('status', 'in', ['pending_area_match', 'held']),
      ),
    )
    pendingSnapshot.docs.forEach((item) => {
      const request = { id: item.id, ...item.data(), _requestPath: 'root' } as CodeRequest
      const belongsToCompany =
        !request.companyId ||
        request.companyId === companyId ||
        (request.companyNameLower ?? '') === companyNameLower
      if (belongsToCompany && isPendingCodeRequest(request)) requests.push(request)
    })
  }

  const seen = new Set<string>()
  return requests.filter((request) => {
    if (seen.has(request.id)) return false
    seen.add(request.id)
    return isPendingCodeRequest(request) && requestEmail(request) === normalized
  })
}

/** Escribe/actualiza la membresía espejo que Mi Camello usa para validar al trabajador. */
async function upsertCompanyMemberLink(
  company: Company,
  member: Member,
  code: string,
  timestamp: number,
): Promise<void> {
  if (isDemoSession()) return
  const workerUid = member.workerUid ?? member.id
  if (!workerUid) return
  const linkId = `${company.id}_${workerUid}`
  const whatsapp = normalizeEcuadorPhone(member.whatsapp ?? member.phone ?? '')
  const payload = {
    id: linkId,
    companyId: company.id,
    companyName: company.name,
    companyNameLower: nameLowercaseOf(company.name),
    memberId: member.id,
    workerUid,
    userId: member.userId ?? workerUid,
    email: normalizeEmail(member.email),
    name: member.name,
    phone: whatsapp || member.phone || null,
    whatsapp: whatsapp || null,
    workerPhone: whatsapp || member.phone || null,
    areaId: member.areaId,
    role: 'worker',
    status: 'active',
    code,
    accessCode: code,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  await persistSetDoc(['company_members', linkId], payload, 'Membresía Mi Camello actualizada sin conexión', true)
}

/**
 * Cruza una membresía con las solicitudes de Mi Camello (raíz + subcolección):
 * genera un código de 6 caracteres, vincula `workerUid`, actualiza las solicitudes
 * a `ready` y crea la membresía espejo en `company_members`.
 */
export async function linkMemberWithCodeRequests(
  company: Company,
  member: Member,
  requests?: CodeRequest[],
): Promise<{ member: Member; code: string; linked: number }> {
  const timestamp = nowValue()
  const companyNameLower = nameLowercaseOf(company.name)
  let matches: CodeRequest[]
  try {
    matches =
      requests ??
      (await findCompanyPendingRequestsByEmail(company.id, companyNameLower, member.email))
  } catch {
    // Sin conexión y sin caché de solicitudes: emitir el código localmente y
    // la sincronización/cola lo cruzará al volver la red.
    matches = requests ?? []
  }

  const code =
    matches.find((request) => request.code)?.code ??
    member.accessCode ??
    member.code ??
    generateAccessCode()

  const requestedUid = matches.find((request) => request.workerUid)?.workerUid ?? null
  const linkedMember: Member = {
    ...member,
    workerUid: member.workerUid ?? requestedUid ?? null,
    code,
    accessCode: code,
    codeStatus: 'ready',
    codeGeneratedAt: member.codeGeneratedAt ?? timestamp,
    updatedAt: timestamp,
    email: normalizeEmail(member.email),
  }

  if (isDemoSession()) {
    demoPatch('members', member.id, linkedMember)
    matches.forEach((request) => {
      demoPatch('code_requests', request.id, requestPatchFromRequest(code, company, linkedMember, timestamp))
    })
    return { member: linkedMember, code, linked: matches.length }
  }

  const linkedWhatsapp = normalizeEcuadorPhone(linkedMember.whatsapp ?? linkedMember.phone ?? '')
  if (linkedWhatsapp) {
    linkedMember.phone = linkedWhatsapp
    linkedMember.whatsapp = linkedWhatsapp
  }
  await persistSetDoc(
    ['companies', company.id, 'members', member.id],
    {
      workerUid: linkedMember.workerUid ?? null,
      email: linkedMember.email,
      ...(linkedWhatsapp ? { phone: linkedWhatsapp, whatsapp: linkedWhatsapp, workerPhone: linkedWhatsapp } : {}),
      code,
      accessCode: code,
      codeStatus: 'ready',
      codeGeneratedAt: linkedMember.codeGeneratedAt ?? timestamp,
      updatedAt: timestamp,
    },
    'Código emitido sin conexión',
    true,
  )

  await Promise.all(
    matches.map((request) => {
      const path = request._requestPath === 'subcollection'
        ? ['companies', company.id, 'code_requests', request.id]
        : ['code_requests', request.id]
      return persistSetDoc(
        path,
        requestPatchFromRequest(code, company, linkedMember, timestamp) as Record<string, unknown>,
        'Solicitud de código vinculada sin conexión',
        true,
      )
    }),
  )

  await upsertCompanyMemberLink(company, linkedMember, code, timestamp)

  return { member: linkedMember, code, linked: matches.length }
}

/**
 * Entrega automáticamente la clave a solicitudes nuevas de Mi Camello cuyo correo
 * ya está pre-registrado por el administrador en Oasis (flujo inverso).
 * Devuelve cuántas solicitudes se resolvieron.
 */
export async function autoDeliverPreRegisteredCodes(
  company: Company,
  members: Member[],
  requests: CodeRequest[],
  inFlight?: Set<string>,
): Promise<number> {
  let delivered = 0
  for (const request of requests) {
    if (!isPendingCodeRequest(request)) continue
    const email = requestEmail(request)
    if (!email) continue
    const member = members.find(
      (item) =>
        normalizeEmail(item.email) === email &&
        !isTerminatedStatus(item.status) &&
        Boolean(item.code || item.accessCode),
    )
    if (!member) continue

    const key = `${company.id}:${request.id}`
    if (inFlight?.has(key)) continue
    inFlight?.add(key)

    try {
      const code = member.accessCode ?? member.code ?? generateAccessCode()
      const timestamp = nowValue()
      const linkedMember: Member = {
        ...member,
        workerUid: member.workerUid ?? request.workerUid ?? null,
        accessCode: code,
        code,
      }
      if (isDemoSession()) {
        demoPatch('code_requests', request.id, requestPatchFromRequest(code, company, linkedMember, timestamp))
      } else {
        const requestPath = request._requestPath === 'subcollection'
          ? ['companies', company.id, 'code_requests', request.id]
          : ['code_requests', request.id]
        await persistSetDoc(
          requestPath,
          requestPatchFromRequest(code, company, linkedMember, timestamp) as Record<string, unknown>,
          'Solicitud de código vinculada sin conexión',
          true,
        )
        await upsertCompanyMemberLink(company, linkedMember, code, timestamp)
        if (!member.workerUid && request.workerUid) {
          await persistSetDoc(
            ['companies', company.id, 'members', member.id],
            {
              workerUid: request.workerUid,
              accessCode: code,
              code,
              updatedAt: timestamp,
            },
            'Código emitido sin conexión',
            true,
          )
        }
      }
      delivered += 1
    } catch (error) {
      console.error('No se pudo entregar automáticamente la clave', error)
    } finally {
      inFlight?.delete(key)
    }
  }
  return delivered
}

function nowValue(): number {
  return Date.now()
}

export interface CreateCompanyInput {
  name: string
  contactEmail: string
  phone?: string
  address: string
  lat: number
  lng: number
  timezone: string
}

export interface CreateMemberInput {
  name: string
  email: string
  phone?: string
  cedula?: string
  cargo?: string
  hourlyRate?: number
  cvFileName?: string
  gender: MemberGender
  areaId: string
  notes?: string
  /** UID del trabajador en Mi Camello cuando se vincula una solicitud detectada. */
  workerUid?: string | null
}

export interface CreateDeductionInput {
  companyId: string
  memberId: string
  areaId?: string | null
  concept: string
  amount: number
  mode: 'direct' | 'installments'
  maxMonths?: number
  createdBy: string
}

export interface SaveAttendanceInput {
  id?: string
  companyId: string
  memberId: string
  areaId?: string | null
  date: string
  kind: AttendanceRecord['kind']
  checkIn?: string
  checkOut?: string
  effectiveMinutes: number
  nonWorkedMinutes: number
  bathroomMinutes: number
  source: AttendanceSource
  note?: string
}

export function defaultCompanySettings(company: Company): CompanySettings {
  return {
    id: company.id,
    companyId: company.id,
    perimeterRadiusM: 80,
    centerLat: company.lat,
    centerLng: company.lng,
    bathroom: {
      enabled: false,
      lat: company.lat,
      lng: company.lng,
      radiusM: 15,
      paymentPercent: 50,
      maxMinutes: 10,
      geofenceMode: 'radius',
      geofencePolygon: [],
      geofenceRotation: 0,
    },
    absenceLimit: 3,
    whatsappEnabled: true,
    autoTermination: true,
    hourlyRate: 5,
    updatedAt: nowValue(),
  }
}

export async function ensureUserDoc(
  user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null },
  geolocation?: { lat: number; lng: number; accuracy: number } | null,
): Promise<void> {
  const payload = {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName ?? 'Administrador',
    photoURL: user.photoURL ?? null,
    role: 'admin',
    createdAt: nowValue(),
    lastLoginAt: nowValue(),
    ...(geolocation
      ? {
          geolocation: {
            ...geolocation,
            updatedAt: nowValue(),
          },
        }
      : {}),
  }

  if (isDemoSession()) {
    const existing = demoById<{ id: string } & Record<string, unknown>>('users', user.uid)
    demoInsert('users', {
      ...(existing ?? {}),
      id: user.uid,
      ...payload,
      createdAt: (existing?.createdAt as number | undefined) ?? payload.createdAt,
    })
    return
  }

  await setDoc(doc(db, 'users', user.uid), cleanFirestoreData(payload), { merge: true })
}

export async function updateUserGeolocation(
  uidValue: string,
  geo: { lat: number; lng: number; accuracy: number },
): Promise<void> {
  const payload = { geolocation: { ...geo, updatedAt: nowValue() } }
  if (isDemoSession()) {
    demoPatch('users', uidValue, payload)
    return
  }
  await setDoc(doc(db, 'users', uidValue), cleanFirestoreData(payload), { merge: true })
}

export async function createCompany(
  ownerUid: string,
  input: CreateCompanyInput,
): Promise<Company> {
  const plan = resolvePlan(input.contactEmail)
  const id = uid('company')
  const timestamp = nowValue()
  const companyName = input.name.trim()
  const company: Company = {
    id,
    ownerUid,
    name: companyName,
    nameLowercase: nameLowercaseOf(companyName),
    searchTokens: searchTokensOf(companyName, input.address, input.contactEmail),
    contactEmail: normalizeEmail(input.contactEmail),
    phone: input.phone?.trim(),
    planTier: plan.tier,
    workerLimit: plan.workerLimit,
    // Activa desde el registro: visible de inmediato en el buscador de Mi Camello.
    status: 'active',
    address: input.address.trim(),
    lat: input.lat,
    lng: input.lng,
    timezone: input.timezone,
    createdAt: timestamp,
    updatedAt: timestamp,
    activatedAt: timestamp,
    verification: {
      status: 'verified',
      note: `Empresa activa según ${plan.label}. Visible en el buscador de Mi Camello.`,
      checkedAt: timestamp,
    },
  }

  const settings = defaultCompanySettings(company)
  const templates = defaultTemplateDocs(company.id, timestamp)

  if (isDemoSession()) {
    demoInsert('companies', company)
    demoInsert('settings', settings)
    templates.forEach((template) => demoInsert('templates', template))
    return company
  }

  await setDoc(doc(db, 'companies', company.id), cleanFirestoreData(company))
  await setDoc(doc(db, 'companies', company.id, 'settings', 'main'), cleanFirestoreData(settings))
  await Promise.all(
    templates.map((template) =>
      setDoc(
        doc(db, 'companies', company.id, 'templates', template.key),
        cleanFirestoreData(template),
      ),
    ),
  )
  return company
}

export async function verifyCompany(company: Company): Promise<{ codesIssued: number }> {
  const timestamp = nowValue()
  const active: Company = {
    ...company,
    nameLowercase: nameLowercaseOf(company.name),
    searchTokens: searchTokensOf(company.name, company.address, company.contactEmail),
    status: 'active',
    activatedAt: timestamp,
    updatedAt: timestamp,
    verification: {
      status: 'verified',
      note: `Empresa verificada según ${resolvePlan(company.contactEmail).label}.`,
      checkedAt: timestamp,
    },
  }

  if (isDemoSession()) {
    demoPatch('companies', company.id, active)
  } else {
    await updateDoc(
      doc(db, 'companies', company.id),
      cleanFirestoreData({
        nameLowercase: nameLowercaseOf(company.name),
        searchTokens: searchTokensOf(company.name, company.address, company.contactEmail),
        status: 'active',
        activatedAt: timestamp,
        updatedAt: timestamp,
        verification: active.verification,
      }),
    )
  }

  const members = await listMembers(company.id)
  let codesIssued = 0
  for (const member of members) {
    if (isTerminatedStatus(member.status)) continue
    if (!member.code || member.codeStatus === 'held') {
      await issueCodeForMember(active, member)
      codesIssued += 1
    }
  }
  return { codesIssued }
}

export async function saveCompanySettings(
  companyId: string,
  settings: CompanySettings,
): Promise<void> {
  const payload: CompanySettings = {
    ...settings,
    id: 'main',
    companyId,
    perimeterRadiusM: clamp(settings.perimeterRadiusM, 10, 500),
    bathroom: {
      ...settings.bathroom,
      radiusM: clamp(settings.bathroom.radiusM, 5, 200),
      paymentPercent: clamp(settings.bathroom.paymentPercent, 0, 100),
      maxMinutes: clamp(settings.bathroom.maxMinutes, 1, 180),
    },
    absenceLimit: clamp(settings.absenceLimit, 1, 30),
    updatedAt: nowValue(),
  }

  if (isDemoSession()) {
    const existing = demoAll<CompanySettings>('settings').find(
      (item) => item.companyId === companyId,
    )
    demoInsert('settings', existing ? { ...payload, id: existing.id } : payload)
    return
  }
  await persistSetDoc(
    ['companies', companyId, 'settings', 'main'],
    payload as unknown as Record<string, unknown>,
    'Geocerca actualizada sin conexión',
  )
}

export async function updateCompany(
  companyId: string,
  patch: Partial<Company>,
): Promise<void> {
  const payload: Partial<Company> = { ...patch }
  if (patch.name !== undefined) payload.nameLowercase = nameLowercaseOf(patch.name)
  if (patch.name !== undefined || patch.address !== undefined) {
    payload.searchTokens = searchTokensOf(patch.name, patch.address, patch.contactEmail)
  }
  if (isDemoSession()) {
    demoPatch('companies', companyId, payload)
    return
  }
  await persistSetDoc(
    ['companies', companyId],
    { ...payload, updatedAt: nowValue() } as Record<string, unknown>,
    'Empresa/geocerca actualizada sin conexión',
    true,
  )
}

const COMPANY_SUBCOLLECTIONS = ['areas', 'members', 'attendance', 'deductions', 'templates', 'settings', 'payments', 'certificates', 'geo_events', 'code_requests'] as const

/** Elimina la empresa, todas sus subcolecciones y desvincula a sus miembros de Mi Camello. */
export async function deleteCompany(companyId: string): Promise<void> {
  if (isDemoSession()) {
    const memberIds = demoAll<Member>('members').filter((member) => member.companyId === companyId).map((member) => member.id)
    COMPANY_SUBCOLLECTIONS.forEach((name) => {
      demoAll<{ id: string; companyId?: string }>(name as 'areas')
        .filter((item) => item.companyId === companyId)
        .forEach((item) => demoDelete(name as 'areas', item.id))
    })
    demoAll<CodeRequest>('code_requests')
      .filter((request) => request.companyId === companyId || (request.memberId && memberIds.includes(request.memberId)))
      .forEach((request) =>
        demoPatch('code_requests', request.id, { status: 'pending_area_match', companyId: null, areaId: null, memberId: null, code: null }),
      )
    demoDelete('companies', companyId)
    return
  }
  for (const name of COMPANY_SUBCOLLECTIONS) {
    const snapshot = await getDocs(collection(db, 'companies', companyId, name))
    await Promise.all(snapshot.docs.map((item) => deleteDoc(item.ref)))
  }
  const requests = await getDocs(query(collection(db, 'code_requests'), where('companyId', '==', companyId)))
  await Promise.all(
    requests.docs.map((item) =>
      updateDoc(
        item.ref,
        cleanFirestoreData({
          status: 'pending_area_match',
          companyId: null,
          areaId: null,
          memberId: null,
          code: null,
        }),
      ),
    ),
  )
  await deleteDoc(doc(db, 'companies', companyId))
}

export async function createArea(
  companyId: string,
  name: string,
  description?: string,
): Promise<Area> {
  const area: Area = {
    id: uid('area'),
    companyId,
    name: name.trim(),
    description: description?.trim() || '',
    createdAt: nowValue(),
  }
  if (isDemoSession()) {
    demoInsert('areas', area)
    return area
  }
  await persistSetDoc(
    ['companies', companyId, 'areas', area.id],
    area as unknown as Record<string, unknown>,
    'Área creada sin conexión',
  )
  return area
}

export async function updateArea(
  companyId: string,
  areaId: string,
  patch: Partial<Pick<Area, 'name' | 'description'>>,
): Promise<void> {
  if (isDemoSession()) {
    demoPatch('areas', areaId, { ...patch, updatedAt: nowValue() })
    return
  }
  await updateDoc(
    doc(db, 'companies', companyId, 'areas', areaId),
    cleanFirestoreData({
      ...patch,
      updatedAt: nowValue(),
    }),
  )
}

export async function deleteArea(companyId: string, areaId: string): Promise<void> {
  if (isDemoSession()) {
    demoDelete('areas', areaId)
    return
  }
  await deleteDoc(doc(db, 'companies', companyId, 'areas', areaId))
}

async function listMembers(companyId: string): Promise<Member[]> {
  if (isDemoSession()) {
    return demoAll<Member>('members').filter((member) => member.companyId === companyId)
  }
  const snapshot = await getDocs(collection(db, 'companies', companyId, 'members'))
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as Member))
}

export async function countMembers(companyId: string): Promise<number> {
  try {
    return (await listMembers(companyId)).length
  } catch {
    // Sin conexión y sin caché Firestore de miembros: contar desde el espejo local.
    const cached = readCache<Member[]>(OASIS_CACHE_KEYS.members, [])
    return (Array.isArray(cached) ? cached : []).filter((member) => member.companyId === companyId).length
  }
}

export async function createMember(
  company: Company,
  input: CreateMemberInput,
): Promise<Member> {
  const currentCount = await countMembers(company.id)
  if (currentCount >= company.workerLimit) {
    throw new Error(
      `Límite del ${resolvePlan(company.contactEmail).label} alcanzado (${company.workerLimit} trabajadores).`,
    )
  }

  // WhatsApp: normalizar el móvil EC del CV/formulario; si viene vacío o en "0",
  // cruzarlo por correo/nombre con users, profiles y code_requests de Mi Camello.
  let resolvedWhatsapp = normalizeEcuadorPhone(input.phone ?? '')
  if (!resolvedWhatsapp) {
    try {
      resolvedWhatsapp = await lookupWhatsAppByEmailOrName({
        companyId: company.id,
        email: input.email,
        name: input.name,
        workerUid: input.workerUid ?? null,
      })
    } catch {
      resolvedWhatsapp = ''
    }
  }

  const timestamp = nowValue()
  const member: Member = {
    id: uid('member'),
    companyId: company.id,
    areaId: input.areaId,
    name: input.name.trim(),
    email: normalizeEmail(input.email),
    phone: resolvedWhatsapp || (isEmptyPhone(input.phone) ? undefined : input.phone?.trim()),
    whatsapp: resolvedWhatsapp || undefined,
    cedula: input.cedula?.trim() || undefined,
    cargo: input.cargo?.trim() || undefined,
    hourlyRate: input.hourlyRate && input.hourlyRate > 0 ? input.hourlyRate : undefined,
    cvFileName: input.cvFileName || undefined,
    workerUid: input.workerUid ?? null,
    userId: input.workerUid ?? null,
    accessCode: null,
    gender: input.gender,
    status: company.status === 'active' ? 'active' : 'standby',
    code: null,
    codeStatus: company.status === 'active' ? 'ready' : 'held',
    codeGeneratedAt: null,
    codeUsedAt: null,
    absenceCount: 0,
    joinedAt: timestamp,
    createdAt: timestamp,
    notes: input.notes?.trim() || '',
  }

  if (isDemoSession()) {
    demoInsert('members', member)
  } else {
    await persistSetDoc(
      ['companies', company.id, 'members', member.id],
      member as unknown as Record<string, unknown>,
      'Trabajador agregado sin conexión',
    )
  }

  if (!resolvedWhatsapp && isOffline() && !isDemoSession()) {
    // Sin red no se pudo cruzar el WhatsApp: reintentarlo al volver `online`.
    enqueueOfflineOperation({
      kind: 'whatsapp_lookup',
      label: 'Completar WhatsApp desde Mi Camello',
      payload: {
        companyId: company.id,
        memberId: member.id,
        email: member.email,
        name: member.name,
        workerUid: member.workerUid ?? null,
      },
    })
  }

  if (company.status === 'active') {
    try {
      return await issueCodeForMember(company, member)
    } catch (error) {
      if (!isOffline()) throw error
      const code = member.accessCode ?? member.code ?? generateAccessCode()
      return { ...member, code, accessCode: code, codeStatus: 'ready' as const, codeGeneratedAt: timestamp }
    }
  }

  return member
}

export async function getMember(companyId: string, memberId: string): Promise<Member | null> {
  if (isDemoSession()) {
    return demoAll<Member>('members').find((member) => member.id === memberId) ?? null
  }
  const snapshot = await getDocs(collection(db, 'companies', companyId, 'members'))
  const found = snapshot.docs.find((item) => item.id === memberId)
  return found ? ({ id: found.id, ...found.data() } as Member) : null
}

export async function issueCodeForMember(
  company: Company,
  member: Member,
): Promise<Member> {
  if (company.status !== 'active') {
    return member
  }

  const timestamp = nowValue()
  const code = member.accessCode ?? member.code ?? generateAccessCode()
  const companyNameLower = nameLowercaseOf(company.name)
  let requests: CodeRequest[] = []
  try {
    requests = await findCompanyPendingRequestsByEmail(
      company.id,
      companyNameLower,
      member.email,
    )
  } catch {
    requests = []
  }
  const requestedUid = requests.find((request) => request.workerUid)?.workerUid ?? null

  const patch: Partial<Member> = {
    code,
    accessCode: code,
    codeStatus: 'ready',
    codeGeneratedAt: timestamp,
    updatedAt: timestamp,
    ...(member.workerUid || !requestedUid ? {} : { workerUid: requestedUid }),
  }
  const linkedMember: Member = { ...member, ...patch }

  if (isDemoSession()) {
    demoPatch('members', member.id, patch)
  } else {
    await persistSetDoc(
      ['companies', company.id, 'members', member.id],
      patch as Record<string, unknown>,
      'Código emitido sin conexión',
      true,
    )
  }

  if (requests.length > 0) {
    const requestPatch = requestPatchFromRequest(code, company, linkedMember, timestamp)
    if (isDemoSession()) {
      requests.forEach((request) => demoPatch('code_requests', request.id, requestPatch))
    } else {
      await Promise.all(
        requests.map((request) => {
          const path = request._requestPath === 'subcollection'
            ? ['companies', company.id, 'code_requests', request.id]
            : ['code_requests', request.id]
          return persistSetDoc(path, requestPatch as Record<string, unknown>, 'Solicitud de código vinculada sin conexión', true)
        }),
      )
    }
  } else {
    const requestId = uid('req')
    const request: CodeRequest = {
      id: requestId,
      workerEmail: normalizeEmail(member.email),
      workerName: member.name,
      workerPhone: normalizeEcuadorPhone(member.whatsapp ?? member.phone ?? '') || member.phone || null,
      workerUid: linkedMember.workerUid ?? null,
      status: 'ready',
      companyId: company.id,
      companyName: company.name,
      companyNameLower,
      areaId: member.areaId,
      memberId: member.id,
      code,
      accessCode: code,
      source: 'oasis_preregistration',
      createdAt: timestamp,
      readyAt: timestamp,
    }
    if (isDemoSession()) {
      demoInsert('code_requests', request)
    } else {
      await persistSetDoc(
        ['code_requests', requestId],
        request as unknown as Record<string, unknown>,
        'Código emitido sin conexión',
      )
    }
  }

  await upsertCompanyMemberLink(company, linkedMember, code, timestamp)

  return { ...linkedMember, code, accessCode: code, codeStatus: 'ready' }
}

export async function markCodeDelivered(request: CodeRequest): Promise<void> {
  const timestamp = nowValue()
  if (isDemoSession()) {
    demoPatch('code_requests', request.id, { status: 'delivered', deliveredAt: timestamp })
    return
  }
  await updateDoc(
    doc(db, 'code_requests', request.id),
    cleanFirestoreData({ status: 'delivered', deliveredAt: timestamp }),
  )
}

export async function markCodeUsed(request: CodeRequest): Promise<void> {
  const timestamp = nowValue()
  if (isDemoSession()) {
    demoPatch('code_requests', request.id, { status: 'used', usedAt: timestamp })
    if (request.memberId) demoPatch('members', request.memberId, { codeStatus: 'used', codeUsedAt: timestamp })
    return
  }
  await updateDoc(
    doc(db, 'code_requests', request.id),
    cleanFirestoreData({ status: 'used', usedAt: timestamp }),
  )
  if (request.companyId && request.memberId) {
    await updateDoc(
      doc(db, 'companies', request.companyId, 'members', request.memberId),
      cleanFirestoreData({ codeStatus: 'used', codeUsedAt: timestamp }),
    )
  }
}

export async function updateMember(
  companyId: string,
  memberId: string,
  patch: Partial<Member>,
): Promise<void> {
  const payload: Partial<Member> = { ...patch, updatedAt: nowValue() }
  // Si el WhatsApp queda vacío/en "0", cruzarlo por correo/nombre con Mi Camello.
  if (('phone' in patch && isEmptyPhone(patch.phone)) || ('whatsapp' in patch && isEmptyPhone(patch.whatsapp))) {
    let identity: { email?: string | null; name?: string | null; workerUid?: string | null } = {
      email: patch.email ?? null,
      name: patch.name ?? null,
      workerUid: patch.workerUid ?? null,
    }
    if (!identity.email && !identity.name) {
      try {
        const current = await getMember(companyId, memberId)
        if (current) identity = { email: current.email, name: current.name, workerUid: current.workerUid }
      } catch {
        /* offline: se encola el cruce más abajo si aplica */
      }
    }
    const found = normalizeEcuadorPhone(patch.whatsapp ?? '') || (await lookupWhatsAppByEmailOrName({ companyId, ...identity }).catch(() => ''))
    if (found) {
      payload.phone = found
      payload.whatsapp = found
    } else if (isOffline() && !isDemoSession()) {
      enqueueOfflineOperation({
        kind: 'whatsapp_lookup',
        label: 'Completar WhatsApp desde Mi Camello',
        payload: { companyId, memberId, email: identity.email ?? null, name: identity.name ?? null, workerUid: identity.workerUid ?? null },
      })
    }
  } else if (patch.whatsapp || patch.phone) {
    const normalized = normalizeEcuadorPhone(patch.whatsapp ?? patch.phone ?? '')
    if (normalized) {
      payload.phone = normalized
      payload.whatsapp = normalized
    }
  }
  if (isDemoSession()) {
    demoPatch('members', memberId, payload)
    return
  }
  await persistSetDoc(
    ['companies', companyId, 'members', memberId],
    payload as Record<string, unknown>,
    'Trabajador actualizado sin conexión',
    true,
  )
}

export async function moveMember(
  companyId: string,
  member: Member,
  areaId: string,
): Promise<void> {
  await updateMember(companyId, member.id, { areaId, status: 'active' })
}

export async function deleteMember(companyId: string, memberId: string): Promise<void> {
  if (isDemoSession()) {
    demoDelete('members', memberId)
    return
  }
  await deleteDoc(doc(db, 'companies', companyId, 'members', memberId))
}

export async function createDeduction(input: CreateDeductionInput): Promise<Deduction> {
  const timestamp = nowValue()
  const deduction: Deduction = {
    id: uid('ded'),
    companyId: input.companyId,
    memberId: input.memberId,
    areaId: input.areaId ?? null,
    concept: input.concept.trim(),
    amount: Number(input.amount.toFixed(2)),
    mode: input.mode,
    status: input.mode === 'direct' ? 'direct' : 'pending_worker_choice',
    maxMonths: input.mode === 'installments' ? clamp(input.maxMonths ?? 3, 1, 12) : undefined,
    workerChoice: null,
    installments: [],
    createdAt: timestamp,
    createdBy: input.createdBy,
  }

  if (isDemoSession()) {
    demoInsert('deductions', deduction)
    return deduction
  }
  await persistSetDoc(
    ['companies', input.companyId, 'deductions', deduction.id],
    deduction as unknown as Record<string, unknown>,
    'Descuento creado sin conexión',
  )
  return deduction
}

export async function updateDeduction(
  companyId: string,
  deductionId: string,
  patch: Partial<Deduction>,
): Promise<void> {
  const payload = { ...patch, updatedAt: nowValue() }
  if (isDemoSession()) {
    demoPatch('deductions', deductionId, payload)
    return
  }
  await updateDoc(
    doc(db, 'companies', companyId, 'deductions', deductionId),
    cleanFirestoreData(payload),
  )
}

export async function settleDeduction(companyId: string, deductionId: string): Promise<void> {
  const timestamp = nowValue()
  if (isDemoSession()) {
    demoPatch('deductions', deductionId, {
      status: 'paid',
      paidAt: timestamp,
      updatedAt: timestamp,
      installments: (demoById<Deduction>('deductions', deductionId)?.installments ?? []).map(
        (installment) => ({ ...installment, paid: true }),
      ),
    })
    return
  }
  const deductionRef = doc(db, 'companies', companyId, 'deductions', deductionId)
  const snapshot = await getDoc(deductionRef)
  const installments = (snapshot.data()?.installments as Deduction['installments']) ?? []
  await updateDoc(
    deductionRef,
    cleanFirestoreData({
      status: 'paid',
      paidAt: timestamp,
      updatedAt: timestamp,
      ...(installments.length > 0
        ? { installments: installments.map((installment) => ({ ...installment, paid: true })) }
        : {}),
    }),
  )
}

export async function deleteDeduction(companyId: string, deductionId: string): Promise<void> {
  if (isDemoSession()) {
    demoDelete('deductions', deductionId)
    return
  }
  await deleteDoc(doc(db, 'companies', companyId, 'deductions', deductionId))
}

export async function saveAttendance(input: SaveAttendanceInput): Promise<AttendanceRecord> {
  const timestamp = nowValue()
  const record: AttendanceRecord = {
    id: input.id ?? uid('att'),
    companyId: input.companyId,
    memberId: input.memberId,
    areaId: input.areaId ?? null,
    date: input.date,
    kind: input.kind,
    checkIn: input.checkIn || null,
    checkOut: input.checkOut || null,
    effectiveMinutes: Math.max(0, Math.round(input.effectiveMinutes)),
    nonWorkedMinutes: Math.max(0, Math.round(input.nonWorkedMinutes)),
    bathroomMinutes: Math.max(0, Math.round(input.bathroomMinutes)),
    source: input.source,
    note: input.note?.trim() || '',
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  if (isDemoSession()) {
    demoInsert('attendance', record)
    return record
  }
  await persistSetDoc(
    ['companies', input.companyId, 'attendance', record.id],
    record as unknown as Record<string, unknown>,
    'Asistencia registrada sin conexión',
  )
  return record
}

export async function deleteAttendance(companyId: string, recordId: string): Promise<void> {
  if (isDemoSession()) {
    demoDelete('attendance', recordId)
    return
  }
  await deleteDoc(doc(db, 'companies', companyId, 'attendance', recordId))
}

export async function terminateMember(
  company: Company,
  member: Member,
  areaName: string,
  reason: TerminationReason = 'manual',
): Promise<TerminationResult> {
  const timestamp = nowValue()
  const generated = buildTerminationMessage({
    name: member.name,
    company: company.name,
    area: areaName || 'tu área',
    gender: member.gender,
  })

  const patch: Partial<Member> = {
    status: 'terminated' as MemberStatus,
    areaId: null,
    previousAreaId: member.areaId,
    terminatedAt: timestamp,
    updatedAt: timestamp,
    termination: {
      message: generated.message,
      gender: generated.gender,
      variantId: generated.variantId,
      reason,
      createdAt: timestamp,
    },
  }

  if (isDemoSession()) {
    demoPatch('members', member.id, patch)
  } else {
    await updateDoc(
      doc(db, 'companies', company.id, 'members', member.id),
      cleanFirestoreData(patch),
    )
  }

  return {
    terminated: true,
    member: { ...member, ...patch } as Member,
    message: generated.message,
  }
}

export interface RecordCertificateInput {
  companyId: string
  memberId: string
  memberName: string
  areaName: string
  reason: LaborCertificate['reason']
  effectiveMinutes?: number
  issuedBy: string
}

/** Guarda en `companies/{id}/certificates` cada certificado laboral emitido o consultado. */
export async function recordCertificate(input: RecordCertificateInput): Promise<LaborCertificate> {
  const certificate: LaborCertificate = {
    id: uid('cert'),
    companyId: input.companyId,
    memberId: input.memberId,
    memberName: input.memberName,
    areaName: input.areaName,
    reason: input.reason,
    effectiveMinutes: input.effectiveMinutes,
    issuedAt: nowValue(),
    issuedBy: input.issuedBy,
  }
  if (isDemoSession()) {
    demoInsert('certificates', certificate)
    return certificate
  }
  await persistSetDoc(
    ['companies', input.companyId, 'certificates', certificate.id],
    certificate as unknown as Record<string, unknown>,
    'Certificado registrado sin conexión',
  )
  return certificate
}

export async function recordAbsence(
  company: Company,
  member: Member,
  areaName: string,
  settings: CompanySettings | null,
): Promise<TerminationResult & { absenceCount: number }> {
  const timestamp = nowValue()
  const newCount = member.absenceCount + 1
  const limit = settings?.absenceLimit ?? 3

  if (isDemoSession()) {
    demoPatch('members', member.id, {
      absenceCount: newCount,
      updatedAt: timestamp,
      status: member.status,
    })
    const attendance: AttendanceRecord = {
      id: uid('att'),
      companyId: company.id,
      memberId: member.id,
      areaId: member.areaId,
      date: todayKey(),
      kind: 'absence',
      effectiveMinutes: 0,
      nonWorkedMinutes: 480,
      bathroomMinutes: 0,
      source: 'manual',
      note: `Inasistencia registrada (${newCount}/${limit})`,
      createdAt: timestamp,
    }
    demoInsert('attendance', attendance)
  } else {
    await updateDoc(
      doc(db, 'companies', company.id, 'members', member.id),
      cleanFirestoreData({
        absenceCount: newCount,
        updatedAt: timestamp,
      }),
    )
    const attendanceId = uid('att')
    const attendance: AttendanceRecord = {
      id: attendanceId,
      companyId: company.id,
      memberId: member.id,
      areaId: member.areaId,
      date: todayKey(),
      kind: 'absence',
      effectiveMinutes: 0,
      nonWorkedMinutes: 480,
      bathroomMinutes: 0,
      source: 'manual',
      note: `Inasistencia registrada (${newCount}/${limit})`,
      createdAt: timestamp,
    }
    await setDoc(
      doc(db, 'companies', company.id, 'attendance', attendanceId),
      cleanFirestoreData(attendance),
    )
  }

  const updatedMember: Member = { ...member, absenceCount: newCount }
  const shouldTerminate =
    (settings?.autoTermination ?? true) && newCount > limit && !isTerminatedStatus(member.status)

  if (shouldTerminate) {
    const result = await terminateMember(company, updatedMember, areaName, 'absence_limit')
    return { ...result, absenceCount: newCount }
  }

  return { terminated: false, member: updatedMember, message: null, absenceCount: newCount }
}

export async function saveTemplate(template: WhatsAppTemplate): Promise<void> {
  const payload = { ...template, updatedAt: nowValue() }
  if (isDemoSession()) {
    demoInsert('templates', payload)
    return
  }
  await setDoc(
    doc(db, 'companies', template.companyId, 'templates', template.key),
    cleanFirestoreData(payload),
  )
}

export async function createCustomTemplate(
  companyId: string,
  title: string,
  body: string,
): Promise<WhatsAppTemplate> {
  const timestamp = nowValue()
  const existing = isDemoSession()
    ? demoAll<WhatsAppTemplate>('templates').filter((item) => item.companyId === companyId)
    : []
  const template: WhatsAppTemplate = {
    id: uid('tpl'),
    companyId,
    key: `custom_${uid('k')}`,
    title: title.trim(),
    body: body.trim(),
    active: true,
    system: false,
    order: 100 + existing.length * 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  if (isDemoSession()) {
    demoInsert('templates', template)
    return template
  }
  await setDoc(
    doc(db, 'companies', companyId, 'templates', template.key),
    cleanFirestoreData(template),
  )
  return template
}

export async function deleteTemplate(companyId: string, template: WhatsAppTemplate): Promise<void> {
  if (isDemoSession()) {
    demoDelete('templates', template.id)
    return
  }
  await deleteDoc(doc(db, 'companies', companyId, 'templates', template.key))
}

export function planLimitFor(tier: PlanTier, email: string): number {
  return resolvePlan(email).workerLimit || ({ personal: 50, edu: 150, corporate: 500 }[tier])
}


export async function savePayrollRecord(record: PayrollRecord): Promise<PayrollRecord> {
  const payload: PayrollRecord = { ...record, updatedAt: nowValue() }
  if (isDemoSession()) {
    demoInsert('payments' as 'members', payload as unknown as Member)
    return payload
  }
  await setDoc(
    doc(db, 'companies', record.companyId, 'payments', record.id),
    cleanFirestoreData(payload),
  )
  return payload
}

export async function markPayrollPaid(
  companyId: string,
  record: PayrollRecord,
): Promise<void> {
  const paid: PayrollRecord = { ...record, status: 'paid', paidAt: nowValue(), updatedAt: nowValue() }
  if (isDemoSession()) {
    demoInsert('payments' as 'members', paid as unknown as Member)
    return
  }
  await setDoc(
    doc(db, 'companies', companyId, 'payments', record.id),
    cleanFirestoreData(paid),
  )
}
