import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from './firebase'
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
import { clamp, isTerminatedStatus, nameLowercaseOf, normalizeEmail, searchTokensOf, todayKey, uid } from './utils'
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

  await setDoc(doc(db, 'users', user.uid), payload, { merge: true })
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
  await setDoc(doc(db, 'users', uidValue), payload, { merge: true })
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

  await setDoc(doc(db, 'companies', company.id), company)
  await setDoc(doc(db, 'companies', company.id, 'settings', 'main'), settings)
  await Promise.all(
    templates.map((template) =>
      setDoc(doc(db, 'companies', company.id, 'templates', template.key), template),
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
    await updateDoc(doc(db, 'companies', company.id), {
      nameLowercase: nameLowercaseOf(company.name),
      searchTokens: searchTokensOf(company.name, company.address, company.contactEmail),
      status: 'active',
      activatedAt: timestamp,
      updatedAt: timestamp,
      verification: active.verification,
    })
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
  await setDoc(doc(db, 'companies', companyId, 'settings', 'main'), payload)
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
  await updateDoc(doc(db, 'companies', companyId), { ...payload, updatedAt: nowValue() })
}

const COMPANY_SUBCOLLECTIONS = ['areas', 'members', 'attendance', 'deductions', 'templates', 'settings', 'payments', 'certificates', 'geo_events'] as const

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
      updateDoc(item.ref, { status: 'pending_area_match', companyId: null, areaId: null, memberId: null, code: null }),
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
  await setDoc(doc(db, 'companies', companyId, 'areas', area.id), area)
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
  await updateDoc(doc(db, 'companies', companyId, 'areas', areaId), {
    ...patch,
    updatedAt: nowValue(),
  })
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
  return (await listMembers(companyId)).length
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

  const timestamp = nowValue()
  const member: Member = {
    id: uid('member'),
    companyId: company.id,
    areaId: input.areaId,
    name: input.name.trim(),
    email: normalizeEmail(input.email),
    phone: input.phone?.trim(),
    cedula: input.cedula?.trim() || undefined,
    cargo: input.cargo?.trim() || undefined,
    hourlyRate: input.hourlyRate && input.hourlyRate > 0 ? input.hourlyRate : undefined,
    cvFileName: input.cvFileName || undefined,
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
    await setDoc(doc(db, 'companies', company.id, 'members', member.id), member)
  }

  if (company.status === 'active') {
    await issueCodeForMember(company, member)
    const updated = await getMember(company.id, member.id)
    return updated ?? member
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

async function findPendingRequestsByEmail(email: string): Promise<CodeRequest[]> {
  const normalized = normalizeEmail(email)
  if (isDemoSession()) {
    return demoAll<CodeRequest>('code_requests').filter(
      (request) =>
        normalizeEmail(request.workerEmail) === normalized &&
        (request.status === 'pending_area_match' || request.status === 'held'),
    )
  }
  const snapshot = await getDocs(
    query(collection(db, 'code_requests'), where('workerEmail', '==', normalized)),
  )
  return snapshot.docs
    .map((item) => ({ id: item.id, ...item.data() } as CodeRequest))
    .filter(
      (request) =>
        request.status === 'pending_area_match' || request.status === 'held',
    )
}

export async function issueCodeForMember(
  company: Company,
  member: Member,
): Promise<Member> {
  if (company.status !== 'active') {
    return member
  }

  const timestamp = nowValue()
  const code = generateOasisCode()
  const patch: Partial<Member> = {
    code,
    codeStatus: 'ready',
    codeGeneratedAt: timestamp,
    updatedAt: timestamp,
  }

  if (isDemoSession()) {
    demoPatch('members', member.id, patch)
  } else {
    await updateDoc(doc(db, 'companies', company.id, 'members', member.id), patch)
  }

  const requests = await findPendingRequestsByEmail(member.email)
  const requestPatch = {
    status: 'ready' as const,
    companyId: company.id,
    areaId: member.areaId,
    memberId: member.id,
    code,
    readyAt: timestamp,
  }

  if (isDemoSession()) {
    if (requests.length > 0) {
      requests.forEach((request) => demoPatch('code_requests', request.id, requestPatch))
    } else {
      const request: CodeRequest = {
        id: uid('req'),
        workerEmail: normalizeEmail(member.email),
        workerName: member.name,
        workerPhone: member.phone ?? null,
        status: 'ready',
        companyId: company.id,
        areaId: member.areaId,
        memberId: member.id,
        code,
        source: 'oasis_preregistration',
        createdAt: timestamp,
        readyAt: timestamp,
      }
      demoInsert('code_requests', request)
    }
  } else {
    if (requests.length > 0) {
      await Promise.all(
        requests.map((request) =>
          updateDoc(doc(db, 'code_requests', request.id), requestPatch),
        ),
      )
    } else {
      const requestId = uid('req')
      const request: CodeRequest = {
        id: requestId,
        workerEmail: normalizeEmail(member.email),
        workerName: member.name,
        workerPhone: member.phone ?? null,
        status: 'ready',
        companyId: company.id,
        areaId: member.areaId,
        memberId: member.id,
        code,
        source: 'oasis_preregistration',
        createdAt: timestamp,
        readyAt: timestamp,
      }
      await setDoc(doc(db, 'code_requests', requestId), request)
    }
  }

  return { ...member, ...patch, codeStatus: 'ready' }
}

export async function markCodeDelivered(request: CodeRequest): Promise<void> {
  const timestamp = nowValue()
  if (isDemoSession()) {
    demoPatch('code_requests', request.id, { status: 'delivered', deliveredAt: timestamp })
    return
  }
  await updateDoc(doc(db, 'code_requests', request.id), {
    status: 'delivered',
    deliveredAt: timestamp,
  })
}

export async function markCodeUsed(request: CodeRequest): Promise<void> {
  const timestamp = nowValue()
  if (isDemoSession()) {
    demoPatch('code_requests', request.id, { status: 'used', usedAt: timestamp })
    if (request.memberId) demoPatch('members', request.memberId, { codeStatus: 'used', codeUsedAt: timestamp })
    return
  }
  await updateDoc(doc(db, 'code_requests', request.id), { status: 'used', usedAt: timestamp })
  if (request.companyId && request.memberId) {
    await updateDoc(
      doc(db, 'companies', request.companyId, 'members', request.memberId),
      { codeStatus: 'used', codeUsedAt: timestamp },
    )
  }
}

export async function updateMember(
  companyId: string,
  memberId: string,
  patch: Partial<Member>,
): Promise<void> {
  const payload = { ...patch, updatedAt: nowValue() }
  if (isDemoSession()) {
    demoPatch('members', memberId, payload)
    return
  }
  await updateDoc(doc(db, 'companies', companyId, 'members', memberId), payload)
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
  await setDoc(doc(db, 'companies', input.companyId, 'deductions', deduction.id), deduction)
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
  await updateDoc(doc(db, 'companies', companyId, 'deductions', deductionId), payload)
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
  await updateDoc(deductionRef, {
    status: 'paid',
    paidAt: timestamp,
    updatedAt: timestamp,
    ...(installments.length > 0
      ? { installments: installments.map((installment) => ({ ...installment, paid: true })) }
      : {}),
  })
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
  await setDoc(doc(db, 'companies', input.companyId, 'attendance', record.id), record)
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
    await updateDoc(doc(db, 'companies', company.id, 'members', member.id), patch)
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
  await setDoc(
    doc(db, 'companies', input.companyId, 'certificates', certificate.id),
    certificate,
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
    await updateDoc(doc(db, 'companies', company.id, 'members', member.id), {
      absenceCount: newCount,
      updatedAt: timestamp,
    })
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
    await setDoc(doc(db, 'companies', company.id, 'attendance', attendanceId), attendance)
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
    payload,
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
  await setDoc(doc(db, 'companies', companyId, 'templates', template.key), template)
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
  await setDoc(doc(db, 'companies', record.companyId, 'payments', record.id), payload)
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
  await setDoc(doc(db, 'companies', companyId, 'payments', record.id), paid)
}
