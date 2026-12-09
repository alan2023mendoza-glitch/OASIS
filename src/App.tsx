import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useAuth } from './context/AuthContext'
import { AppShell } from './components/layout/AppShell'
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

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-accent-green" />
          Cargando Oasis…
        </div>
      </div>
    )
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
  return (
    <>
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
    </>
  )
}
