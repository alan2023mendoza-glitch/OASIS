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
  Member,
  PayrollRecord,
  WhatsAppTemplate,
} from './types'
import { nameLowercaseOf } from './utils'
import { format, subDays } from 'date-fns'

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
  const q =
    name === 'attendance'
      ? query(ref, where('date', '>=', format(subDays(new Date(), 21), 'yyyy-MM-dd')))
      : ref

  return onSnapshot(
    q,
    (snapshot) => {
      let items = mapDocs<unknown>(snapshot.docs) as T[]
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

  const q = query(collection(db, 'code_requests'), where('status', '==', 'pending_area_match'))
  return onSnapshot(
    q,
    (snapshot) => callback(mapDocs<CodeRequest>(snapshot.docs)),
    (error) => {
      console.error('No se pudieron escuchar las solicitudes de código', error)
      callback([])
    },
  )
}

export type { Area, AttendanceRecord, CodeRequest, Company, CompanySettings, Deduction, Member, PayrollRecord, WhatsAppTemplate }
