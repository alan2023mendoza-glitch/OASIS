export type CompanyStatus = 'standby' | 'active' | 'suspended'
export type PlanTier = 'personal' | 'edu' | 'corporate'
export type MemberStatus = 'active' | 'standby' | 'terminated' | 'terminated_auto' | 'inactive'
export type PayrollStatus = 'pending' | 'paid'
export type MemberGender = 'masculino' | 'femenino' | 'neutro'
export type TerminationReason =
  | 'absence_limit'
  | 'manual'
  | 'renuncia'
  | 'fin_contrato'
  | 'bajo_desempeno'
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

export type GeofenceMode = 'radius' | 'polygon'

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
  /** Nombre en minúsculas sin espacios extra: clave de búsqueda case-insensitive en Mi Camello. */
  nameLowercase?: string
  /** Tokens normalizados (nombre, dirección, etc.) para búsqueda por array-contains. */
  searchTokens?: string[]
  contactEmail: string
  phone?: string
  planTier: PlanTier
  workerLimit: number
  status: CompanyStatus
  address: string
  lat: number
  lng: number
  timezone: string
  /** Modo de geocerca: radio clásico en metros o polígono exacto punto por punto. */
  geofenceMode?: GeofenceMode
  /** Vértices del polígono de la sede (mínimo 3 cuando el modo es polygon). */
  geofencePolygon?: GeoPoint[]
  /** Orientación del cuadro/polígono en grados (0–360) respecto al norte. */
  geofenceRotation?: number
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
  /** Modo de geocerca de la sub-zona: radio o polígono exacto. */
  geofenceMode?: GeofenceMode
  /** Vértices de la sub-zona de baño/descanso. */
  geofencePolygon?: GeoPoint[]
  /** Orientación del polígono de la sub-zona en grados (0–360). */
  geofenceRotation?: number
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
  /** Valor/hora general (USD) para el módulo de Pagos y Nómina. */
  hourlyRate?: number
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
  reason: TerminationReason
  createdAt: number
}

/** Registro histórico de certificados laborales emitidos desde Oasis. */
export interface LaborCertificate {
  id: string
  companyId: string
  memberId: string
  memberName: string
  areaName: string
  reason: TerminationReason | 'consulta'
  effectiveMinutes?: number
  issuedAt: number
  issuedBy: string
}

export interface MemberLocation extends GeoPoint {
  accuracy?: number
  updatedAt?: number
  /** Mi Camello puede reportar dentro/fuera ya calculado desde el trabajador. */
  insideGeofence?: boolean | null
}

export interface Member {
  id: string
  companyId: string
  areaId: string | null
  previousAreaId?: string | null
  name: string
  email: string
  phone?: string
  /** WhatsApp normalizado `+5939XXXXXXXX` (espejo de `phone` para Mi Camello). */
  whatsapp?: string
  /** Cédula / documento (extraído del CV si se subió). */
  cedula?: string
  /** Cargo / puesto (extraído del CV si se subió). */
  cargo?: string
  /** Valor/hora individual (USD); si falta, se usa el de la empresa. */
  hourlyRate?: number
  /** Nombre del archivo de CV con el que se creó/importó el expediente. */
  cvFileName?: string
  /** UID de Firebase del trabajador en Mi Camello, si su solicitud fue vinculada. */
  workerUid?: string | null
  /** Alias userId de Mi Camello (= workerUid): clave de cruce flexible de asistencias. */
  userId?: string | null
  /** Código de acceso de 6 caracteres entregado al trabajador (cruce con Mi Camello). */
  accessCode?: string | null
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
  /** Última ubicación conocida del trabajador (sincronizada desde Mi Camello). */
  lastLocation?: MemberLocation | null
  /** Foto del trabajador en Mi Camello (avatar del marcador del mapa en vivo). */
  photoURL?: string | null
  /** Turno en vivo reportado por Mi Camello: tiene jornada abierta ahora. */
  isWorking?: boolean
  activeShift?: boolean
  /** Inicio del turno abierto (epoch ms/Timestamp serializable), si Mi Camello lo reporta. */
  shiftStartedAt?: number | null
  notes?: string
}

export interface AttendanceRecord {
  id: string
  companyId: string
  memberId: string
  /** Cruce flexible Mi Camello: userId de la cuenta del trabajador. */
  userId?: string | null
  userEmail?: string | null
  email?: string | null
  areaId?: string | null
  date: string
  kind: AttendanceKind
  checkIn?: string | null
  checkOut?: string | null
  effectiveMinutes: number
  nonWorkedMinutes: number
  bathroomMinutes: number
  /** Segundos exactos reportados por Mi Camello (si existen, mandan sobre minutos*60). */
  effectiveSeconds?: number
  nonWorkedSeconds?: number
  bathroomSeconds?: number
  /** Estado en vivo del registro: 'working' mientras la jornada sigue abierta. */
  status?: string | null
  isWorking?: boolean
  insideGeofence?: boolean | null
  /** Último heartbeat del trabajador en turno (epoch ms): base del conteo en vivo. */
  lastHeartbeat?: number | null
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
  /** Correo alternativo usado por algunas versiones de Mi Camello. */
  email?: string | null
  workerName?: string
  workerUid?: string | null
  workerPhone?: string | null
  status: CodeStatus
  companyId?: string | null
  /** Nombre de la empresa en minúsculas: segunda clave de cruce desde Mi Camello. */
  companyNameLower?: string | null
  companyName?: string | null
  areaId?: string | null
  memberId?: string | null
  areaHint?: string | null
  code?: string | null
  /** Código de acceso de 6 caracteres (alias de `code` para Mi Camello). */
  accessCode?: string | null
  source?: 'worker_request' | 'oasis_preregistration'
  createdAt: number
  readyAt?: number | null
  usedAt?: number | null
  /** Ruta interna desde la que se leyó la solicitud. No se persiste en Firestore. */
  _requestPath?: 'root' | 'subcollection'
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

export interface PayrollRecord {
  id: string
  companyId: string
  memberId: string
  areaId?: string | null
  /** Clave del periodo: 'todo', 'semana' o 'yyyy-MM'. */
  periodKey: string
  effectiveMinutes: number
  hourlyRate: number
  gross: number
  deductionsTotal: number
  net: number
  status: PayrollStatus
  paidAt?: number | null
  createdAt: number
  updatedAt?: number
}

/** Movimiento unificado en vivo (attendance_logs de Mi Camello + companies/{id}/attendance). */
export interface LiveMovement {
  id: string
  source: 'attendance_logs' | 'companies_attendance'
  companyId: string
  memberId: string
  workerUid?: string | null
  /** userId crudo del log (clave de cruce flexible). */
  userId?: string | null
  userEmail?: string | null
  status?: string | null
  isWorking?: boolean
  effectiveSeconds?: number
  nonWorkedSeconds?: number
  bathroomSeconds?: number
  nonWorkedMinutes?: number
  bathroomMinutes?: number
  lastHeartbeat?: number | null
  memberName?: string
  email?: string
  areaId?: string | null
  /** Tipo crudo reportado: entry/exit/pause/check_in/check_out/inside/outside/workday… */
  type: string
  /** yyyy-MM-dd en America/Guayaquil (derivado con safeDate). */
  dateKey: string
  /** Hora exacta HH:mm:ss en Ecuador. */
  timeLabel: string
  at: number | null
  checkIn?: string | null
  checkOut?: string | null
  effectiveMinutes?: number
  note?: string
  lat?: number | null
  lng?: number | null
  insideGeofence?: boolean | null
}

export interface CompanyBundle {
  areas: Area[]
  members: Member[]
  settings: CompanySettings | null
  attendance: AttendanceRecord[]
  /** Movimientos de hoy (Ecuador) desde Mi Camello, unificados y ordenados desc. */
  movements: LiveMovement[]
  deductions: Deduction[]
  templates: WhatsAppTemplate[]
  payments: PayrollRecord[]
  /** Solicitudes de clave de Mi Camello para esta empresa (raíz + subcolección). */
  codeRequests: CodeRequest[]
}

export interface MemberMetrics {
  todayEffective: number
  todayNonWorked: number
  todayBathroom: number
  weekEffective: number
  weekNonWorked: number
  weekBathroom: number
  /** Precisión en segundos (incluye el tramo en vivo desde lastHeartbeat). */
  todayEffectiveSeconds?: number
  todayNonWorkedSeconds?: number
  todayBathroomSeconds?: number
  weekEffectiveSeconds?: number
  weekNonWorkedSeconds?: number
  weekBathroomSeconds?: number
  /** True mientras hay un tramo en vivo contando segundo a segundo. */
  isLive?: boolean
  liveBuckets?: Array<'effective' | 'nonWorked' | 'bathroom'>
  lastHeartbeat?: number | null
}

export interface TerminationResult {
  terminated: boolean
  member: Member | null
  message: string | null
}
