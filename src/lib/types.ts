export type CompanyStatus = 'standby' | 'active' | 'suspended'
export type PlanTier = 'personal' | 'edu' | 'corporate'
export type MemberStatus = 'active' | 'standby' | 'terminated_auto' | 'inactive'
export type MemberGender = 'masculino' | 'femenino' | 'neutro'
export type DeductionMode = 'direct' | 'installments'
export type DeductionStatus =
  | 'direct'
  | 'pending_worker_choice'
  | 'installments_agreed'
  | 'paid'
export type CodeStatus =
  | 'pending_area_match'
  | 'ready'
  | 'delivered'
  | 'used'
  | 'expired'
  | 'held'
export type AttendanceSource = 'auto' | 'manual' | 'worker'
export type AttendanceKind = 'workday' | 'absence'

export interface GeoPoint {
  lat: number
  lng: number
}

export interface AppUser {
  uid: string
  email: string
  displayName: string
  photoURL?: string | null
  createdAt: number
  lastLoginAt?: number
  geolocation?: {
    lat: number
    lng: number
    accuracy: number
    updatedAt: number
  } | null
}

export interface CompanyVerification {
  status: 'pending' | 'verified' | 'rejected'
  note?: string
  checkedAt?: number | null
}

export interface Company {
  id: string
  ownerUid: string
  name: string
  contactEmail: string
  phone?: string
  planTier: PlanTier
  workerLimit: number
  status: CompanyStatus
  address: string
  lat: number
  lng: number
  timezone: string
  createdAt: number
  updatedAt?: number
  activatedAt?: number | null
  verification?: CompanyVerification
}

export interface BathroomZone {
  enabled: boolean
  lat: number
  lng: number
  radiusM: number
  paymentPercent: number
  maxMinutes: number
}

export interface CompanySettings {
  id: string
  companyId: string
  perimeterRadiusM: number
  centerLat: number
  centerLng: number
  bathroom: BathroomZone
  absenceLimit: number
  whatsappEnabled: boolean
  autoTermination: boolean
  updatedAt: number
}

export interface Area {
  id: string
  companyId: string
  name: string
  description?: string
  createdAt: number
  updatedAt?: number
}

export interface TerminationInfo {
  message: string
  gender: MemberGender
  variantId: string
  reason: 'absence_limit'
  createdAt: number
}

export interface Member {
  id: string
  companyId: string
  areaId: string | null
  previousAreaId?: string | null
  name: string
  email: string
  phone?: string
  gender: MemberGender
  status: MemberStatus
  code?: string | null
  codeStatus?: CodeStatus
  codeGeneratedAt?: number | null
  codeUsedAt?: number | null
  absenceCount: number
  joinedAt: number
  createdAt: number
  updatedAt?: number
  terminatedAt?: number | null
  termination?: TerminationInfo | null
  notes?: string
}

export interface AttendanceRecord {
  id: string
  companyId: string
  memberId: string
  areaId?: string | null
  date: string
  kind: AttendanceKind
  checkIn?: string | null
  checkOut?: string | null
  effectiveMinutes: number
  nonWorkedMinutes: number
  bathroomMinutes: number
  source: AttendanceSource
  note?: string
  createdAt: number
  updatedAt?: number
}

export interface DeductionInstallment {
  index: number
  amount: number
  dueAt: number
  paid: boolean
}

export interface DeductionWorkerChoice {
  type: 'direct' | 'weekly' | 'monthly'
  count: number
  amountPerInstallment: number
  chosenAt: number
}

export interface Deduction {
  id: string
  companyId: string
  memberId: string
  areaId?: string | null
  concept: string
  amount: number
  mode: DeductionMode
  status: DeductionStatus
  maxMonths?: number
  workerChoice?: DeductionWorkerChoice | null
  installments?: DeductionInstallment[]
  createdAt: number
  updatedAt?: number
  paidAt?: number | null
  createdBy: string
}

export interface CodeRequest {
  id: string
  workerEmail: string
  workerName?: string
  workerUid?: string | null
  workerPhone?: string | null
  status: CodeStatus
  companyId?: string | null
  areaId?: string | null
  memberId?: string | null
  areaHint?: string | null
  code?: string | null
  source?: 'worker_request' | 'oasis_preregistration'
  createdAt: number
  readyAt?: number | null
  usedAt?: number | null
}

export interface WhatsAppTemplate {
  id: string
  companyId: string
  key: string
  title: string
  body: string
  active: boolean
  system: boolean
  order: number
  createdAt: number
  updatedAt?: number
}

export interface CompanyBundle {
  areas: Area[]
  members: Member[]
  settings: CompanySettings | null
  attendance: AttendanceRecord[]
  deductions: Deduction[]
  templates: WhatsAppTemplate[]
}

export interface MemberMetrics {
  todayEffective: number
  todayNonWorked: number
  todayBathroom: number
  weekEffective: number
  weekNonWorked: number
  weekBathroom: number
}

export interface TerminationResult {
  terminated: boolean
  member: Member | null
  message: string | null
}
