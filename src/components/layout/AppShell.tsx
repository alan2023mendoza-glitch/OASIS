import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { GeoGate } from './GeoGate'
import { PendingSyncBadge } from '../offline/PendingSyncBadge'
import { cn } from '../../lib/utils'

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024)
  const location = useLocation()
  const previousPathRef = useRef(location.pathname)
  const goingBackRef = useRef(false)

  useEffect(() => {
    // El menú móvil se cierra al navegar; en escritorio se conserva el estado del ☰.
    if (window.innerWidth < 1024) setMenuOpen(false)
    const previous = previousPathRef.current
    goingBackRef.current = previous.length > location.pathname.length
    previousPathRef.current = location.pathname
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [location.pathname])

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className={cn('transition-[padding] duration-300', menuOpen ? 'lg:pl-[260px]' : 'lg:pl-0')}>
        <Topbar onOpenMenu={() => setMenuOpen((value) => !value)} />
        <main className="mx-auto w-full max-w-7xl px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className={goingBackRef.current ? 'page-enter-back' : 'page-enter'}>
            <Outlet />
          </div>
        </main>
      </div>
      <GeoGate />
      {/* En móvil el badge de sincronización va fijo (en sm+ vive en el Topbar). */}
      <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 z-40 sm:hidden">
        <PendingSyncBadge />
      </div>
    </div>
  )
}
