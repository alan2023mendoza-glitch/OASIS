import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { ThemeProvider } from './context/ThemeContext'
import { LanguageProvider } from './context/LanguageContext'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <DataProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </DataProvider>
        </AuthProvider>
      </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  </StrictMode>,
)

// Desactivar Service Worker dentro del APK nativo (Capacitor):
// en Android WebView un SW provoca bucles de recarga, pantalla negra y parpadeo al iniciar.
const isNative =
  window.location.protocol === 'capacitor:' || (window as any).Capacitor?.isNativePlatform?.()

if (isNative) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => r.unregister()))
      .catch((error) => {
        console.warn('No se pudieron desregistrar los Service Workers en modo nativo:', error)
      })
  }
} else if ('serviceWorker' in navigator && (import.meta.env.PROD || window.location.protocol === 'https:')) {
  // Registro del Service Worker para PWA y funcionamiento offline (solo web)
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing
          if (installingWorker) {
            installingWorker.addEventListener('statechange', () => {
              if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                // Nuevo contenido disponible, activar de inmediato
                installingWorker.postMessage('SKIP_WAITING')
              }
            })
          }
        })
      })
      .catch((error) => {
        console.warn('No se pudo registrar el Service Worker de la PWA:', error)
      })
  })
}
