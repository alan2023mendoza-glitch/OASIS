import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type Lang = 'es' | 'en'

const STORAGE_KEY = 'oasis-lang'

const DICT: Record<string, { es: string; en: string }> = {
  panel: { es: 'Panel general', en: 'General panel' },
  registerCompany: { es: 'Registrar mi empresa', en: 'Register my company' },
  codeRequests: { es: 'Solicitudes de código', en: 'Code requests' },
  myCompanies: { es: 'Mis empresas', en: 'My companies' },
  summary: { es: 'Resumen', en: 'Summary' },
  settings: { es: 'Configuración', en: 'Settings' },
  attendance: { es: 'Asistencia', en: 'Attendance' },
  deductions: { es: 'Descuentos', en: 'Deductions' },
  payroll: { es: 'Pagos y Nómina', en: 'Payments & Payroll' },
  templates: { es: 'Plantillas', en: 'Templates' },
  menu: { es: 'Menú', en: 'Menu' },
  areas: { es: 'Áreas', en: 'Areas' },
  activeWorkers: { es: 'Trabajadores activos', en: 'Active workers' },
  recordsToday: { es: 'Registros hoy', en: 'Records today' },
  effectiveToday: { es: 'Efectivo hoy', en: 'Effective today' },
  notWorked: { es: 'No trabajado', en: 'Not worked' },
  absences: { es: 'Inasistencias', en: 'Absences' },
  all: { es: 'Todos', en: 'All' },
  workdays: { es: 'Jornadas', en: 'Workdays' },
  faults: { es: 'Faltas', en: 'Absences' },
  worker: { es: 'Trabajador', en: 'Worker' },
  area: { es: 'Área', en: 'Area' },
  entryExit: { es: 'Entrada / salida', en: 'In / out' },
  effective: { es: 'Efectivo', en: 'Effective' },
  bathroom: { es: 'Baño', en: 'Bathroom' },
  status: { es: 'Estado', en: 'Status' },
  searchByName: { es: 'Buscar por nombre…', en: 'Search by name…' },
  hire: { es: '+ Contratar / Agregar personal', en: '+ Hire / Add staff' },
  laborCertificate: { es: 'Certificado Laboral', en: 'Work Certificate' },
  terminate: { es: 'Despedir / Finalizar contrato', en: 'Terminate / End contract' },
  deleteCompany: { es: 'Eliminar empresa', en: 'Delete company' },
  saveChanges: { es: 'Guardar cambios', en: 'Save changes' },
  connectedEncrypted: { es: 'Conexión Cifrada con App Mi Camello (Activa)', en: 'Encrypted connection with Mi Camello app (Active)' },
  realtimeSync: { es: 'Sincronización en tiempo real', en: 'Real-time sync' },
  live: { es: 'En vivo', en: 'Live' },
  activateLocation: { es: 'Activar ubicación', en: 'Enable location' },
  locationActive: { es: 'Ubicación activa', en: 'Location active' },
  logout: { es: 'Cerrar sesión', en: 'Sign out' },
  totalToPay: { es: 'Total a pagar (nómina)', en: 'Total to pay (payroll)' },
  gross: { es: 'Bruto', en: 'Gross' },
  netToPay: { es: 'Neto a pagar', en: 'Net to pay' },
  paid: { es: 'Pagado', en: 'Paid' },
  pending: { es: 'Pendiente', en: 'Pending' },
  hourlyRate: { es: 'Valor / hora (USD)', en: 'Hourly rate (USD)' },
  whatsappAutomation: { es: 'Automatización de WhatsApp', en: 'WhatsApp automation' },
  sendTest: { es: 'Enviar prueba por WhatsApp', en: 'Send WhatsApp test' },
  openArea: { es: 'Abrir área', en: 'Open area' },
  backToPanel: { es: 'Volver al panel', en: 'Back to panel' },
  companyNotFound: { es: 'Empresa no encontrada', en: 'Company not found' },
  loading: { es: 'Oasis de Mi Camello', en: 'Oasis de Mi Camello' },
  signInGoogle: { es: 'Continuar con Google', en: 'Continue with Google' },
}

interface LanguageContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  toggleLang: () => void
  t: (key: string) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

function readLang(): Lang {
  if (typeof window === 'undefined') return 'es'
  return window.localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'es'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang)

  useEffect(() => {
    document.documentElement.lang = lang
    window.localStorage.setItem(STORAGE_KEY, lang)
  }, [lang])

  const setLang = useCallback((next: Lang) => setLangState(next), [])
  const toggleLang = useCallback(() => setLangState((current) => (current === 'es' ? 'en' : 'es')), [])
  const t = useCallback((key: string) => DICT[key]?.[lang] ?? key, [lang])

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useLanguage debe usarse dentro de LanguageProvider')
  return context
}
