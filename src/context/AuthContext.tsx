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
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth'
import { auth, firebaseConfigured, googleProvider } from '../lib/firebase'
import {
  DEMO_OWNER_UID,
  demoPatch,
  endDemoSession,
  isDemoSession,
  startDemoSession,
} from '../lib/demoStore'
import { ensureUserDoc, updateUserGeolocation } from '../lib/services'
import {
  geolocationPermission,
  requestGeolocation,
  type Coordinates,
  type GeoPermission,
} from '../lib/geo'

export interface SessionUser {
  uid: string
  email: string
  displayName: string
  photoURL: string | null
  isDemo: boolean
}

interface AuthContextValue {
  user: SessionUser | null
  loading: boolean
  firebaseConfigured: boolean
  geoStatus: GeoPermission
  geoError: string | null
  coordinates: Coordinates | null
  signInWithGoogle: () => Promise<void>
  enterDemo: () => Promise<void>
  signOut: () => Promise<void>
  requestGeo: () => Promise<Coordinates | null>
  useDemoLocation: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const DEMO_USER: SessionUser = {
  uid: DEMO_OWNER_UID,
  email: 'gerencia@cafedelvalle.com',
  displayName: 'Administrador Demo',
  photoURL: null,
  isDemo: true,
}

function fromFirebaseUser(user: FirebaseUser): SessionUser {
  return {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName ?? 'Administrador',
    photoURL: user.photoURL ?? null,
    isDemo: false,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() =>
    isDemoSession() ? DEMO_USER : null,
  )
  const [loading, setLoading] = useState(true)
  const [geoStatus, setGeoStatus] = useState<GeoPermission>('prompt')
  const [geoError, setGeoError] = useState<string | null>(null)
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null)
  const userRef = useRef<SessionUser | null>(user)
  const autoGeoRequested = useRef(false)

  userRef.current = user

  const captureLocation = useCallback(async (target: SessionUser) => {
    setGeoError(null)
    try {
      const coords = await requestGeolocation()
      setCoordinates(coords)
      setGeoStatus('granted')
      if (target.isDemo) {
        demoPatch('users', target.uid, {
          geolocation: { ...coords, updatedAt: Date.now() },
        })
      } else {
        await updateUserGeolocation(target.uid, coords)
      }
      return coords
    } catch (error) {
      setGeoStatus('denied')
      setGeoError(
        error instanceof Error
          ? error.message
          : 'No se pudo obtener la ubicación administrativa.',
      )
      return null
    }
  }, [])

  const requestGeo = useCallback(async () => {
    const current = userRef.current
    if (!current) return null
    return captureLocation(current)
  }, [captureLocation])

  useEffect(() => {
    let active = true

    void geolocationPermission().then((permission) => {
      if (active) setGeoStatus(permission)
    })

    if (isDemoSession()) {
      setLoading(false)
      return () => {
        active = false
      }
    }

    if (!firebaseConfigured) {
      setLoading(false)
      return () => {
        active = false
      }
    }

    void getRedirectResult(auth).catch((error) => {
      console.warn('No se pudo completar el redirect de autenticación', error)
    })

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (!active) return
        if (!firebaseUser) {
          setUser(null)
          setLoading(false)
          return
        }
        const session = fromFirebaseUser(firebaseUser)
        void (async () => {
          try {
            await ensureUserDoc(firebaseUser)
          } catch (error) {
            console.error('No se pudo sincronizar el perfil administrativo', error)
          }
          if (!active) return
          setUser(session)
          setLoading(false)
          if (!autoGeoRequested.current) {
            autoGeoRequested.current = true
            window.setTimeout(() => {
              if (userRef.current) void captureLocation(userRef.current)
            }, 400)
          }
        })()
      },
      (error) => {
        console.error('Error de autenticación', error)
        if (active) setLoading(false)
      },
    )

    return () => {
      active = false
      unsubscribe()
    }
  }, [captureLocation])

  const signInWithGoogle = useCallback(async () => {
    if (!firebaseConfigured) {
      throw new Error(
        'Firebase no está configurado. Agrega tus claves en .env o entra al modo demostración.',
      )
    }
    try {
      const result = await signInWithPopup(auth, googleProvider)
      const session = fromFirebaseUser(result.user)
      userRef.current = session
      setUser(session)
      await ensureUserDoc(result.user)
      autoGeoRequested.current = true
      void captureLocation(session)
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : ''
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        await signInWithRedirect(auth, googleProvider)
        return
      }
      throw error
    }
  }, [captureLocation])

  const enterDemo = useCallback(async () => {
    startDemoSession()
    userRef.current = DEMO_USER
    setUser(DEMO_USER)
    setLoading(false)
    await captureLocation(DEMO_USER)
  }, [captureLocation])

  const useDemoLocation = useCallback(async () => {
    const target = userRef.current
    const coords: Coordinates = { lat: -0.180653, lng: -78.467838, accuracy: 40 }
    setCoordinates(coords)
    setGeoStatus('granted')
    setGeoError(null)
    if (target?.isDemo) {
      demoPatch('users', target.uid, {
        geolocation: { ...coords, updatedAt: Date.now() },
      })
    }
  }, [])

  const signOut = useCallback(async () => {
    if (isDemoSession()) {
      endDemoSession()
      setUser(null)
      setCoordinates(null)
      setGeoStatus('prompt')
      return
    }
    await firebaseSignOut(auth)
    setUser(null)
    setCoordinates(null)
    autoGeoRequested.current = false
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      firebaseConfigured,
      geoStatus,
      geoError,
      coordinates,
      signInWithGoogle,
      enterDemo,
      signOut,
      requestGeo,
      useDemoLocation,
    }),
    [
      user,
      loading,
      geoStatus,
      geoError,
      coordinates,
      signInWithGoogle,
      enterDemo,
      signOut,
      requestGeo,
      useDemoLocation,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return context
}
