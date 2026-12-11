import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useAuth } from './context/AuthContext'
import { AppShell } from './components/layout/AppShell'
import { SplashScreen } from './components/layout/SplashScreen'
import { LoginPage } from './pages/auth/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { RegisterCompanyPage } from './pages/RegisterCompanyPage'
import { CompanyLayout } from './pages/CompanyLayout'
import { CompanyOverviewPage } from './pages/CompanyOverviewPage'
import { CompanySettingsPage } from './pages/CompanySettingsPage'
import { AttendancePage } from './pages/AttendancePage'
import { AreaPage } from './pages/AreaPage'
import { DeductionsPage } from './pages/DeductionsPage'
import { PayrollPage } from './pages/PayrollPage'
import { TemplatesPage } from './pages/TemplatesPage'
import { RequestsPage } from './pages/RequestsPage'

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary capturó un error en Oasis de Mi Camello:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            background: '#0D0F12',
            color: '#FFFFFF',
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
            fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          }}
        >
          <h1 style={{ fontSize: '20px', margin: '0 0 12px' }}>Algo salió mal en Oasis de Mi Camello</h1>
          <p style={{ color: '#A7ADB8', fontSize: '14px', margin: '0 0 16px', maxWidth: '480px' }}>
            {this.state.error.message || 'Error inesperado al iniciar la aplicación.'}
          </p>
          {this.state.error.stack ? (
            <pre
              style={{
                background: '#171A1F',
                color: '#FF9A9A',
                padding: '12px',
                borderRadius: '8px',
                fontSize: '11px',
                textAlign: 'left',
                maxWidth: '100%',
                maxHeight: '35vh',
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {this.state.error.stack}
            </pre>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: '20px',
              background: '#2ECC71',
              color: '#0D0F12',
              border: 'none',
              borderRadius: '999px',
              padding: '10px 22px',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reintentar
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    // Splash bancario oscuro persistente mientras Auth resuelve (nunca pantalla blanca).
    // Con sesión cacheada, Auth/RequireAuth se resuelven antes de que termine la animación.
    return <SplashScreen persist />
  }

  if (!user) return <Navigate to="/login" replace />

  return <>{children}</>
}

function AndroidBackHandler() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let removeListener: (() => void) | undefined
    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack || window.history.length > 1) {
        navigate(-1)
      } else {
        void CapacitorApp.exitApp()
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
        return
      }
      removeListener = () => {
        void handle.remove()
      }
    })
    return () => {
      disposed = true
      removeListener?.()
    }
  }, [navigate])

  return null
}

export function App() {
  // El splash se monta siempre sobre todo y se cierra solo a los 1.1s, sin esperar red
  // ni Auth: con sesión cacheada la interfaz ya está montada detrás (modo avión incluido).
  const [splashDone, setSplashDone] = useState(false)

  return (
    <AppErrorBoundary>
      {!splashDone && <SplashScreen durationMs={1100} onFinish={() => setSplashDone(true)} />}
      <AndroidBackHandler />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="companies/new" element={<RegisterCompanyPage />} />
          <Route path="requests" element={<RequestsPage />} />
          <Route path="companies/:companyId" element={<CompanyLayout />}>
            <Route index element={<CompanyOverviewPage />} />
            <Route path="settings" element={<CompanySettingsPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="areas/:areaId" element={<AreaPage />} />
            <Route path="deductions" element={<DeductionsPage />} />
            <Route path="payroll" element={<PayrollPage />} />
            <Route path="payments" element={<PayrollPage />} />
            <Route path="templates" element={<TemplatesPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppErrorBoundary>
  )
}
