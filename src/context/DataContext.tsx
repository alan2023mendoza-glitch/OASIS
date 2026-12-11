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
  watchLiveMovements,
  watchPendingCodeRequests,
  watchUnifiedMembers,
  type Unsubscribe,
} from '../lib/dataSource'
import { autoDeliverPreRegisteredCodes } from '../lib/services'
import { OASIS_CACHE_KEYS, readCache, writeCache } from '../lib/offline'
import { isDemoSession } from '../lib/demoStore'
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
  movements: [],
  deductions: [],
  templates: [],
  payments: [],
  codeRequests: [],
}

/** Espejo localStorage para abrir sin internet: siembra bundles desde la última sincronización. */
function seedBundlesFromCache(): Record<string, CompanyBundle> {
  if (isDemoSession()) return {}
  const areas = readCache<Area[]>(OASIS_CACHE_KEYS.areas, [])
  const members = readCache<Member[]>(OASIS_CACHE_KEYS.members, [])
  const attendance = readCache<AttendanceRecord[]>(OASIS_CACHE_KEYS.attendance, [])
  const bundles: Record<string, CompanyBundle> = {}
  const ensure = (companyId: string) => {
    if (!companyId) return null
    if (!bundles[companyId]) bundles[companyId] = { ...EMPTY_BUNDLE, areas: [], members: [], attendance: [], movements: [] }
    return bundles[companyId]
  }
  ;(Array.isArray(areas) ? areas : []).forEach((area) => ensure(area.companyId)?.areas.push(area))
  ;(Array.isArray(members) ? members : []).forEach((member) => ensure(member.companyId)?.members.push(member))
  ;(Array.isArray(attendance) ? attendance : []).forEach((record) =>
    ensure(record.companyId)?.attendance.push(record),
  )
  return bundles
}

function seedCompaniesFromCache(): Company[] {
  if (isDemoSession()) return []
  const cached = readCache<Company[]>(OASIS_CACHE_KEYS.companies, [])
  return Array.isArray(cached) ? cached : []
}

const DataContext = createContext<DataContextValue | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [companies, setCompanies] = useState<Company[]>(() => seedCompaniesFromCache())
  const [bundles, setBundles] = useState<Record<string, CompanyBundle>>(() => seedBundlesFromCache())
  const [pendingRequests, setPendingRequests] = useState<CodeRequest[]>([])
  // Apertura instantánea (0ms): loading = false desde el primer fotograma;
  // companies/bundles ya se sembraron desde oasis_cache_* en los useState de arriba.
  const [loading, setLoading] = useState<boolean>(false)

  // Espejo en localStorage (oasis_cache_*): al abrir sin internet, companies/areas/
  // members/attendance se cargan al instante desde aquí y Firestore los refresca al volver.
  useEffect(() => {
    if (!user || isDemoSession()) return
    writeCache(OASIS_CACHE_KEYS.areas, Object.values(bundles).flatMap((bundle) => bundle.areas))
    writeCache(OASIS_CACHE_KEYS.members, Object.values(bundles).flatMap((bundle) => bundle.members))
    writeCache(OASIS_CACHE_KEYS.attendance, Object.values(bundles).flatMap((bundle) => bundle.attendance))
  }, [bundles, user])

  useEffect(() => {
    if (!user) {
      setCompanies([])
      setBundles({})
      setPendingRequests([])
      setLoading(false)
      return
    }

    const unsubscribe = watchCompanies(user.uid, (items) => {
      if (!isDemoSession()) writeCache(OASIS_CACHE_KEYS.companies, items)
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
        // Unificado: companies/{id}/members + company_members (Mi Camello).
        watchUnifiedMembers(id, (items) => patchBundle(id, { members: items })),
        watchCompanySub<CompanySettings>(id, 'settings', (items) =>
          patchBundle(id, { settings: items[0] ?? null }),
        ),
        watchCompanySub<AttendanceRecord>(id, 'attendance', (items) =>
          patchBundle(id, {
            attendance: [...items].sort((a, b) => (a.date < b.date ? 1 : -1)),
          }),
        ),
        // Movimientos en vivo de hoy: attendance_logs + companies/{id}/attendance.
        watchLiveMovements(id, (items) => patchBundle(id, { movements: items })),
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
