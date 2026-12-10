import { nameLowercaseOf, searchTokensOf, todayKey, weekStartKey } from './utils'
import { safeToISOString } from './dateUtils'
import { buildTerminationMessage } from './messages'
import { defaultTemplateDocs } from './templates'
import type {
  Area,
  AttendanceRecord,
  CodeRequest,
  Company,
  CompanySettings,
  Deduction,
  Member,
  WhatsAppTemplate,
} from './types'

export const DEMO_OWNER_UID = 'demo-owner-001'
export const DEMO_SESSION_KEY = 'oasis-demo-session'
const STORAGE_KEY = 'oasis-demo-db-v2'

type CollectionName =
  | 'companies'
  | 'areas'
  | 'members'
  | 'settings'
  | 'attendance'
  | 'deductions'
  | 'templates'
  | 'payments'
  | 'certificates'
  | 'code_requests'
  | 'users'

type DemoDoc = Record<string, unknown> & { id: string }
type DemoDb = Record<CollectionName, DemoDoc[]>

const EMPTY: DemoDb = {
  companies: [],
  areas: [],
  members: [],
  settings: [],
  attendance: [],
  deductions: [],
  templates: [],
  payments: [],
  certificates: [],
  code_requests: [],
  users: [],
}

const listeners = new Map<string, Set<() => void>>()
let cached: DemoDb | null = null
let seeded = false

function hasWindow(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined'
}

function loadDb(): DemoDb {
  if (cached) return cached
  if (!hasWindow()) {
    cached = structuredClone(EMPTY)
    return cached
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoDb>
      cached = {
        ...structuredClone(EMPTY),
        ...parsed,
      }
    } else {
      cached = structuredClone(EMPTY)
    }
  } catch {
    cached = structuredClone(EMPTY)
  }
  return cached
}

function persist(): void {
  if (!hasWindow() || !cached) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached))
  } catch {
    // El almacenamiento local puede estar lleno o bloqueado.
  }
}

function notify(collection: string): void {
  listeners.get(collection)?.forEach((listener) => {
    try {
      listener()
    } catch {
      // ignorar listeners caídos
    }
  })
}

export function isDemoSession(): boolean {
  if (!hasWindow()) return false
  return localStorage.getItem(DEMO_SESSION_KEY) === '1'
}

export function startDemoSession(): void {
  if (hasWindow()) localStorage.setItem(DEMO_SESSION_KEY, '1')
  ensureDemoSeed()
}

export function endDemoSession(): void {
  if (hasWindow()) localStorage.removeItem(DEMO_SESSION_KEY)
}

export function resetDemoDb(): void {
  cached = structuredClone(EMPTY)
  seeded = false
  if (hasWindow()) localStorage.removeItem(STORAGE_KEY)
  ensureDemoSeed()
  Object.keys(EMPTY).forEach(notify)
}

export function demoAll<T extends { id: string }>(collection: CollectionName): T[] {
  ensureDemoSeed()
  return [...(loadDb()[collection] ?? [])] as T[]
}

export function demoById<T extends { id: string }>(
  collection: CollectionName,
  id: string,
): T | undefined {
  return demoAll<T>(collection).find((doc) => doc.id === id)
}

export function demoInsert<T extends { id: string }>(collection: CollectionName, doc: T): T {
  ensureDemoSeed()
  const db = loadDb()
  const existing = db[collection].findIndex((item) => item.id === doc.id)
  if (existing >= 0) db[collection][existing] = doc as DemoDoc
  else db[collection].push(doc as DemoDoc)
  persist()
  notify(collection)
  return doc
}

export function demoPatch(
  collection: CollectionName,
  id: string,
  patch: object,
): void {
  const db = loadDb()
  const index = db[collection].findIndex((item) => item.id === id)
  if (index < 0) return
  db[collection][index] = { ...db[collection][index], ...(patch as Record<string, unknown>) }
  persist()
  notify(collection)
}

export function demoDelete(collection: CollectionName, id: string): void {
  const db = loadDb()
  db[collection] = db[collection].filter((item) => item.id !== id)
  persist()
  notify(collection)
}

export function subscribeDemo(collection: CollectionName, listener: () => void): () => void {
  ensureDemoSeed()
  if (!listeners.has(collection)) listeners.set(collection, new Set())
  listeners.get(collection)!.add(listener)
  return () => {
    listeners.get(collection)?.delete(listener)
  }
}

function minutesLabel(minutes: number): string {
  return String(minutes)
}

function attendanceFor(
  companyId: string,
  memberId: string,
  areaId: string,
  date: string,
  effective: number,
  nonWorked: number,
  bathroom: number,
  source: AttendanceRecord['source'] = 'auto',
): AttendanceRecord {
  return {
    id: `att_${companyId}_${memberId}_${date}`,
    companyId,
    memberId,
    areaId,
    date,
    kind: 'workday',
    checkIn: '08:00',
    checkOut: '16:30',
    effectiveMinutes: effective,
    nonWorkedMinutes: nonWorked,
    bathroomMinutes: bathroom,
    source,
    createdAt: Date.now() - 1000 * 60 * 60,
  }
}

function buildSeed(): void {
  const now = Date.now()
  const db = loadDb()
  if (db.companies.length > 0) {
    seeded = true
    return
  }

  const companyA: Company = {
    id: 'demo_company_cafe',
    ownerUid: DEMO_OWNER_UID,
    name: 'Café del Valle',
    nameLowercase: nameLowercaseOf('Café del Valle'),
    searchTokens: searchTokensOf('Café del Valle', 'Av. Amazonas N34-120, Quito, Ecuador'),
    contactEmail: 'gerencia@cafedelvalle.com',
    phone: '+593 99 812 3344',
    planTier: 'corporate',
    workerLimit: 500,
    status: 'active',
    address: 'Av. Amazonas N34-120, Quito, Ecuador',
    lat: -0.180653,
    lng: -78.467838,
    timezone: 'America/Guayaquil',
    createdAt: now - 1000 * 60 * 60 * 24 * 120,
    activatedAt: now - 1000 * 60 * 60 * 24 * 119,
    verification: { status: 'verified', checkedAt: now - 1000 * 60 * 60 * 24 * 119 },
  }

  const companyB: Company = {
    id: 'demo_company_andina',
    ownerUid: DEMO_OWNER_UID,
    name: 'Constructora Andina',
    nameLowercase: nameLowercaseOf('Constructora Andina'),
    searchTokens: searchTokensOf('Constructora Andina', 'Av. Interoceánica, Cumbayá, Quito, Ecuador'),
    contactEmail: 'proyectos.andina@gmail.com',
    phone: '+593 98 441 0099',
    planTier: 'personal',
    workerLimit: 50,
    status: 'standby',
    address: 'Av. Interoceánica, Cumbayá, Quito, Ecuador',
    lat: -0.20187,
    lng: -78.43137,
    timezone: 'America/Guayaquil',
    createdAt: now - 1000 * 60 * 60 * 24 * 2,
    activatedAt: null,
    verification: { status: 'pending', note: 'En verificación del sistema' },
  }

  const areasA: Area[] = [
    { id: 'area_bodega', companyId: companyA.id, name: 'Bodega', description: 'Insumos y materiales', createdAt: now },
    { id: 'area_ventas', companyId: companyA.id, name: 'Ventas', description: 'Atención al cliente', createdAt: now },
    { id: 'area_planta', companyId: companyA.id, name: 'Planta', description: 'Producción', createdAt: now },
    { id: 'area_caja', companyId: companyA.id, name: 'Caja', description: 'Cobros y arqueo', createdAt: now },
  ]

  const areasB: Area[] = [
    { id: 'area_obra', companyId: companyB.id, name: 'Obra', description: 'Frente de trabajo', createdAt: now },
    { id: 'area_archivo', companyId: companyB.id, name: 'Archivo', description: 'Documentación', createdAt: now },
  ]

  const termination = buildTerminationMessage({
    name: 'Diego Ramírez',
    company: companyA.name,
    area: 'Planta',
    gender: 'masculino',
    variantSeed: 1,
  })

  const membersA: Member[] = [
    {
      id: 'member_maria',
      companyId: companyA.id,
      areaId: 'area_ventas',
      name: 'María Fernanda López',
      email: 'maria.lopez@cafedelvalle.com',
      phone: '+593 98 330 1122',
      cedula: '1712345678',
      cargo: 'Vendedora senior',
      hourlyRate: 6,
      gender: 'femenino',
      status: 'active',
      code: 'OAS7K2M9',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 60,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 59,
      absenceCount: 1,
      joinedAt: now - 1000 * 60 * 60 * 24 * 60,
      createdAt: now - 1000 * 60 * 60 * 24 * 60,
    },
    {
      id: 'member_carlos',
      companyId: companyA.id,
      areaId: 'area_bodega',
      name: 'Carlos Andrés Pérez',
      email: 'carlos.perez@cafedelvalle.com',
      phone: '+593 99 771 8822',
      gender: 'masculino',
      status: 'active',
      code: 'OAS4T8Q1',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 50,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 49,
      absenceCount: 0,
      joinedAt: now - 1000 * 60 * 60 * 24 * 50,
      createdAt: now - 1000 * 60 * 60 * 24 * 50,
    },
    {
      id: 'member_andrea',
      companyId: companyA.id,
      areaId: 'area_caja',
      name: 'Andrea Salazar',
      email: 'andrea.salazar@cafedelvalle.com',
      phone: '+593 96 220 4455',
      gender: 'femenino',
      status: 'active',
      code: 'OAS9B3V6',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 40,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 39,
      absenceCount: 2,
      joinedAt: now - 1000 * 60 * 60 * 24 * 40,
      createdAt: now - 1000 * 60 * 60 * 24 * 40,
    },
    {
      id: 'member_luis',
      companyId: companyA.id,
      areaId: 'area_planta',
      name: 'Luis Alberto Mora',
      email: 'luis.mora@cafedelvalle.com',
      phone: '+593 98 010 7788',
      gender: 'masculino',
      status: 'active',
      code: 'OAS2H5R4',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 35,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 34,
      absenceCount: 2,
      joinedAt: now - 1000 * 60 * 60 * 24 * 35,
      createdAt: now - 1000 * 60 * 60 * 24 * 35,
    },
    {
      id: 'member_sofia',
      companyId: companyA.id,
      areaId: 'area_bodega',
      name: 'Sofía Cabrera',
      email: 'sofia.cabrera@cafedelvalle.com',
      phone: '+593 97 556 3311',
      gender: 'femenino',
      status: 'active',
      code: 'OAS6N1D8',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 20,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 19,
      absenceCount: 0,
      joinedAt: now - 1000 * 60 * 60 * 24 * 20,
      createdAt: now - 1000 * 60 * 60 * 24 * 20,
    },
    {
      id: 'member_diego',
      companyId: companyA.id,
      areaId: null,
      previousAreaId: 'area_planta',
      name: 'Diego Ramírez',
      email: 'diego.ramirez@cafedelvalle.com',
      phone: '+593 99 880 5544',
      gender: 'masculino',
      status: 'terminated',
      code: 'OAS0X7C3',
      codeStatus: 'used',
      codeGeneratedAt: now - 1000 * 60 * 60 * 24 * 80,
      codeUsedAt: now - 1000 * 60 * 60 * 24 * 79,
      absenceCount: 4,
      joinedAt: now - 1000 * 60 * 60 * 24 * 80,
      createdAt: now - 1000 * 60 * 60 * 24 * 80,
      terminatedAt: now - 1000 * 60 * 60 * 24 * 1,
      termination: {
        message: termination.message,
        gender: termination.gender,
        variantId: termination.variantId,
        reason: 'absence_limit',
        createdAt: now - 1000 * 60 * 60 * 24 * 1,
      },
    },
  ]

  const membersB: Member[] = [
    {
      id: 'member_juan',
      companyId: companyB.id,
      areaId: 'area_obra',
      name: 'Juan Pablo Torres',
      email: 'juan.torres@gmail.com',
      phone: '+593 98 123 4567',
      gender: 'masculino',
      status: 'standby',
      code: null,
      codeStatus: 'held',
      absenceCount: 0,
      joinedAt: now - 1000 * 60 * 60 * 24,
      createdAt: now - 1000 * 60 * 60 * 24,
    },
    {
      id: 'member_valeria',
      companyId: companyB.id,
      areaId: 'area_archivo',
      name: 'Valeria Cárdenas',
      email: 'valeria.cardenas@gmail.com',
      phone: '+593 96 778 2211',
      gender: 'femenino',
      status: 'standby',
      code: null,
      codeStatus: 'held',
      absenceCount: 0,
      joinedAt: now - 1000 * 60 * 60 * 12,
      createdAt: now - 1000 * 60 * 60 * 12,
    },
  ]

  const settingsA: CompanySettings = {
    id: companyA.id,
    companyId: companyA.id,
    perimeterRadiusM: 120,
    centerLat: companyA.lat,
    centerLng: companyA.lng,
    bathroom: {
      enabled: true,
      lat: companyA.lat + 0.0004,
      lng: companyA.lng + 0.0003,
      radiusM: 18,
      paymentPercent: 50,
      maxMinutes: 10,
    },
    absenceLimit: 3,
    whatsappEnabled: true,
    autoTermination: true,
    hourlyRate: 5,
    updatedAt: now,
  }

  const settingsB: CompanySettings = {
    id: companyB.id,
    companyId: companyB.id,
    perimeterRadiusM: 80,
    centerLat: companyB.lat,
    centerLng: companyB.lng,
    bathroom: {
      enabled: false,
      lat: companyB.lat,
      lng: companyB.lng,
      radiusM: 15,
      paymentPercent: 50,
      maxMinutes: 10,
    },
    absenceLimit: 3,
    whatsappEnabled: true,
    autoTermination: true,
    hourlyRate: 4.5,
    updatedAt: now,
  }

  const attendance: AttendanceRecord[] = []
  for (let offset = 0; offset < 6; offset += 1) {
    const date = safeToISOString(Date.now() - offset * 86400000).slice(0, 10)
    const seed = offset + 1
    attendance.push(
      attendanceFor(companyA.id, 'member_maria', 'area_ventas', date, 430 - seed * 6, 18 + seed * 3, 12 + seed * 2),
      attendanceFor(companyA.id, 'member_carlos', 'area_bodega', date, 452 - seed * 4, 10, 8 + seed),
      attendanceFor(companyA.id, 'member_andrea', 'area_caja', date, 405 - seed * 5, 22 + seed * 2, 16 + seed * 3),
      attendanceFor(companyA.id, 'member_luis', 'area_planta', date, 438 - seed * 7, 14 + seed, 9 + seed),
      attendanceFor(companyA.id, 'member_sofia', 'area_bodega', date, 465 - seed * 3, 8, 6 + seed),
    )
  }
  attendance.push(
    attendanceFor(companyA.id, 'member_luis', 'area_planta', todayKey(), 0, 480, 0, 'manual'),
  )

  const deductionsA: Deduction[] = [
    {
      id: 'ded_carlos_kit',
      companyId: companyA.id,
      memberId: 'member_carlos',
      areaId: 'area_bodega',
      concept: 'Kit de herramientas — reposición',
      amount: 10,
      mode: 'direct',
      status: 'direct',
      createdAt: now - 1000 * 60 * 60 * 24 * 3,
      createdBy: DEMO_OWNER_UID,
    },
    {
      id: 'ded_maria_insumos',
      companyId: companyA.id,
      memberId: 'member_maria',
      areaId: 'area_ventas',
      concept: 'Insumos de vitrina dañados',
      amount: 24,
      mode: 'installments',
      status: 'pending_worker_choice',
      maxMonths: 3,
      createdAt: now - 1000 * 60 * 60 * 24 * 2,
      createdBy: DEMO_OWNER_UID,
    },
    {
      id: 'ded_andrea_uniforme',
      companyId: companyA.id,
      memberId: 'member_andrea',
      areaId: 'area_caja',
      concept: 'Uniforme corporativo adicional',
      amount: 60,
      mode: 'installments',
      status: 'installments_agreed',
      maxMonths: 3,
      workerChoice: {
        type: 'monthly',
        count: 3,
        amountPerInstallment: 20,
        chosenAt: now - 1000 * 60 * 60 * 24,
      },
      installments: [
        { index: 1, amount: 20, dueAt: now + 1000 * 60 * 60 * 24 * 15, paid: false },
        { index: 2, amount: 20, dueAt: now + 1000 * 60 * 60 * 24 * 45, paid: false },
        { index: 3, amount: 20, dueAt: now + 1000 * 60 * 60 * 24 * 75, paid: false },
      ],
      createdAt: now - 1000 * 60 * 60 * 24 * 10,
      createdBy: DEMO_OWNER_UID,
    },
  ]

  const codeRequests: CodeRequest[] = [
    {
      id: 'req_pedro',
      workerEmail: 'pedro.jaramillo@gmail.com',
      workerName: 'Pedro Jaramillo',
      status: 'pending_area_match',
      areaHint: 'Bodega',
      source: 'worker_request',
      createdAt: now - 1000 * 60 * 60 * 5,
    },
    {
      id: 'req_gabriela',
      workerEmail: 'gabriela.rios@gmail.com',
      workerName: 'Gabriela Ríos',
      status: 'pending_area_match',
      areaHint: 'Caja',
      source: 'worker_request',
      createdAt: now - 1000 * 60 * 60 * 9,
    },
    {
      id: 'req_listo',
      workerEmail: 'nuevo.ingreso@cafedelvalle.com',
      workerName: 'Nuevo Ingreso',
      status: 'ready',
      companyId: companyA.id,
      areaId: 'area_ventas',
      memberId: 'member_maria',
      code: 'OAS5P2L7',
      source: 'oasis_preregistration',
      createdAt: now - 1000 * 60 * 60 * 30,
      readyAt: now - 1000 * 60 * 60 * 30,
    },
  ]

  db.companies = [companyA, companyB] as unknown as DemoDoc[]
  db.areas = [...areasA, ...areasB] as unknown as DemoDoc[]
  db.members = [...membersA, ...membersB] as unknown as DemoDoc[]
  db.settings = [settingsA, settingsB] as unknown as DemoDoc[]
  db.attendance = attendance as unknown as DemoDoc[]
  db.deductions = deductionsA as unknown as DemoDoc[]
  db.templates = [...defaultTemplateDocs(companyA.id, now), ...defaultTemplateDocs(companyB.id, now)] as unknown as DemoDoc[]
  db.code_requests = codeRequests as unknown as DemoDoc[]
  db.users = [
    {
      id: DEMO_OWNER_UID,
      uid: DEMO_OWNER_UID,
      email: 'gerencia@cafedelvalle.com',
      displayName: 'Administrador Demo',
      photoURL: null,
      createdAt: now - 1000 * 60 * 60 * 24 * 120,
      lastLoginAt: now,
    },
  ] as unknown as DemoDoc[]

  seeded = true
  persist()
}

export function ensureDemoSeed(): void {
  if (seeded) return
  loadDb()
  buildSeed()
}

export { minutesLabel, weekStartKey }
