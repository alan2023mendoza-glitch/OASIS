import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from './AuthContext'
import {
  watchCompanies,
  watchCompanyCodeRequests,
  watchCompanySub,
  watchPendingCodeRequests,
  type Unsubscribe,
} from '../lib/dataSource'
import { autoDeliverPreRegisteredCodes } from '../lib/services'
import {
  sortByCreatedDesc,
  sortByName,
} from '../lib/utils'
import type {
  Area,
  AttendanceRecord,
  CodeRequest,
  Company,
  CompanyBundle,
  CompanySettings,
  Deduction,
  Member,
  PayrollRecord,
  WhatsAppTemplate,
} from '../lib/types'

interface DataContextValue {
  companies: Company[]
  bundles: Record<string, CompanyBundle>
  pendingRequests: CodeRequest[]
  loading: boolean
  getBundle: (companyId: string) => CompanyBundle
  pendingForEmail: (email: string) => CodeRequest[]
}

const EMPTY_BUNDLE: CompanyBundle = {
  areas: [],
  members: [],
  settings: null,
  attendance: [],
  deductions: [],
  templates: [],
  payments: [],
  codeRequests: [],
}

const DataContext = createContext<DataContextValue | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [bundles, setBundles] = useState<Record<string, CompanyBundle>>({})
  const [pendingRequests, setPendingRequests] = useState<CodeRequest[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) {
      setCompanies([])
      setBundles({})
      setPendingRequests([])
      setLoading(false)
      return
    }

    setLoading(true)
    const unsubscribe = watchCompanies(user.uid, (items) => {
      setCompanies(items)
      setBundles((current) => {
        const next: Record<string, CompanyBundle> = {}
        items.forEach((company) => {
          next[company.id] = current[company.id] ?? { ...EMPTY_BUNDLE }
        })
        return next
      })
      setLoading(false)
    })
    return unsubscribe
  }, [user])

  useEffect(() => {
    if (!user) return
    return watchPendingCodeRequests((items) => setPendingRequests(items))
  }, [user])

  const patchBundle = useCallback(
    (companyId: string, patch: Partial<CompanyBundle>) => {
      setBundles((current) => ({
        ...current,
        [companyId]: {
          ...EMPTY_BUNDLE,
          ...(current[companyId] ?? {}),
          ...patch,
        },
      }))
    },
    [],
  )

  const companyKey = companies
    .map((company) => `${company.id}:${company.nameLowercase ?? company.name.toLowerCase()}`)
    .join('|')

  useEffect(() => {
    if (!user || companies.length === 0) return
    const unsubscribes: Unsubscribe[] = []

    companies.forEach((company) => {
      const id = company.id
      unsubscribes.push(
        watchCompanySub<Area>(id, 'areas', (items) =>
          patchBundle(id, { areas: sortByName(items) }),
        ),
        watchCompanySub<Member>(id, 'members', (items) =>
          patchBundle(id, {
            members: [...items].sort((a, b) => a.name.localeCompare(b.name, 'es')),
          }),
        ),
        watchCompanySub<CompanySettings>(id, 'settings', (items) =>
          patchBundle(id, { settings: items[0] ?? null }),
        ),
        watchCompanySub<AttendanceRecord>(id, 'attendance', (items) =>
          patchBundle(id, {
            attendance: [...items].sort((a, b) => (a.date < b.date ? 1 : -1)),
          }),
        ),
        watchCompanySub<Deduction>(id, 'deductions', (items) =>
          patchBundle(id, { deductions: sortByCreatedDesc(items) }),
        ),
        watchCompanySub<WhatsAppTemplate>(id, 'templates', (items) =>
          patchBundle(id, { templates: [...items].sort((a, b) => a.order - b.order) }),
        ),
        watchCompanySub<PayrollRecord>(id, 'payments', (items) =>
          patchBundle(id, { payments: items }),
        ),
        watchCompanyCodeRequests(
          id,
          company.nameLowercase ?? company.name.toLowerCase(),
          (items) => patchBundle(id, { codeRequests: items }),
        ),
      )
    })

    return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey, user, patchBundle])

  const autoDeliveringRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!user || companies.length === 0) return
    companies.forEach((company) => {
      const bundle = bundles[company.id]
      if (!bundle) return
      const merged = new Map<string, CodeRequest>()
      bundle.codeRequests.forEach((request) => merged.set(request.id, request))
      pendingRequests.forEach((request) => {
        if (request.companyId && request.companyId !== company.id) return
        merged.set(request.id, request)
      })
      if (merged.size === 0) return
      void autoDeliverPreRegisteredCodes(
        company,
        bundle.members,
        [...merged.values()],
        autoDeliveringRef.current,
      )
    })
  }, [companies, bundles, pendingRequests, user])

  const getBundle = useCallback(
    (companyId: string): CompanyBundle => bundles[companyId] ?? EMPTY_BUNDLE,
    [bundles],
  )

  const pendingForEmail = useCallback(
    (email: string) =>
      pendingRequests.filter(
        (request) =>
          request.workerEmail.trim().toLowerCase() === email.trim().toLowerCase(),
      ),
    [pendingRequests],
  )

  const value = useMemo<DataContextValue>(
    () => ({
      companies,
      bundles,
      pendingRequests,
      loading,
      getBundle,
      pendingForEmail,
    }),
    [companies, bundles, pendingRequests, loading, getBundle, pendingForEmail],
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData(): DataContextValue {
  const context = useContext(DataContext)
  if (!context) throw new Error('useData debe usarse dentro de DataProvider')
  return context
}
