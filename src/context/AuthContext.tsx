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
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth'
import { auth, firebaseConfigured, googleProvider } from '../lib/firebase'
import {
  initializeNativeGoogleAuth,
  isNativeGoogleAuth,
  signInWithNativeGoogle,
  signOutNativeGoogle,
} from '../lib/googleAuth'
import {
  DEMO_OWNER_UID,
  demoPatch,
  endDemoSession,
  isDemoSession,
  startDemoSession,
} from '../lib/demoStore'
import { ensureUserDoc, updateUserGeolocation } from '../lib/services'
import { cacheSession, readCachedSession } from '../lib/offline'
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
  const [user, setUser] = useState<SessionUser | null>(() => {
    if (isDemoSession()) return DEMO_USER
    // Sesión cacheada: la interfaz monta al instante incluso en modo avión.
    const cached = readCachedSession()
    return cached ? { ...cached } : null
  })
  const [loading, setLoading] = useState<boolean>(
    () => !isDemoSession() && !readCachedSession(),
  )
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

  const startAdminSession = useCallback(
    async (firebaseUser: FirebaseUser) => {
      const session = fromFirebaseUser(firebaseUser)
      // Primero la sesión local (cacheada): nunca esperar a la red para montar la UI.
      cacheSession(session)
      userRef.current = session
      setUser(session)
      setLoading(false)
      try {
        void ensureUserDoc(firebaseUser).catch((error) => {
          console.error('No se pudo sincronizar el perfil administrativo', error)
        })
      } catch (error) {
        console.error('No se pudo sincronizar el perfil administrativo', error)
      }
      if (!autoGeoRequested.current) {
        autoGeoRequested.current = true
        window.setTimeout(() => {
          if (userRef.current) void captureLocation(userRef.current)
        }, 800)
      }
    },
    [captureLocation],
  )

  useEffect(() => {
    if (!isNativeGoogleAuth) return
    void initializeNativeGoogleAuth().catch((error) => {
      console.warn('Google Auth nativo pendiente de configuración', error)
    })
  }, [])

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

    // Red de seguridad offline: si Firebase Auth tarda más de 2.5s en responder
    // (sin red y sin caché de sesión), se libera el loading hacia el login en
    // lugar de quedar bloqueado. Con sesión cacheada el loading ya inició en false.
    const safetyTimer = window.setTimeout(() => {
      if (active) setLoading(false)
    }, 2500)

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (!active) return
        if (!firebaseUser) {
          cacheSession(null)
          setUser(null)
          setLoading(false)
          return
        }
        void startAdminSession(firebaseUser)
      },
      (error) => {
        console.error('Error de autenticación', error)
        if (active) setLoading(false)
      },
    )

    return () => {
      active = false
      window.clearTimeout(safetyTimer)
      unsubscribe()
    }
  }, [startAdminSession])

  const signInWithGoogle = useCallback(async () => {
    if (!firebaseConfigured) {
      throw new Error(
        'Firebase no está configurado. Agrega tus claves en .env o entra al modo demostración.',
      )
    }
    try {
      if (isNativeGoogleAuth) {
        const googleUser = await signInWithNativeGoogle()
        const idToken = googleUser.authentication?.idToken
        if (!idToken) {
          throw new Error('Google no devolvió un token de identidad válido.')
        }
        const credential = GoogleAuthProvider.credential(idToken)
        const result = await signInWithCredential(auth, credential)
        await startAdminSession(result.user)
        return
      }
      const result = await signInWithPopup(auth, googleProvider)
      await startAdminSession(result.user)
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : ''
      if (
        !isNativeGoogleAuth &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/cancelled-popup-request')
      ) {
        await signInWithRedirect(auth, googleProvider)
        return
      }
      throw error
    }
  }, [startAdminSession])

  const enterDemo = useCallback(async () => {
    startDemoSession()
    userRef.current = DEMO_USER
    setUser(DEMO_USER)
    setLoading(false)
    if (!autoGeoRequested.current) {
      autoGeoRequested.current = true
      window.setTimeout(() => {
        if (userRef.current) void captureLocation(userRef.current)
      }, 800)
    }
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
      cacheSession(null)
      setUser(null)
      setCoordinates(null)
      setGeoStatus('prompt')
      setGeoError(null)
      autoGeoRequested.current = false
      return
    }
    if (isNativeGoogleAuth) {
      try {
        await signOutNativeGoogle()
      } catch (error) {
        console.warn('No se pudo cerrar la sesión nativa de Google', error)
      }
    }
    await firebaseSignOut(auth)
    cacheSession(null)
    setUser(null)
    setCoordinates(null)
    setGeoStatus('prompt')
    setGeoError(null)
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
