import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  enableIndexedDbPersistence,
  getFirestore,
  type Firestore,
} from 'firebase/firestore'

const env = import.meta.env

// Valores reales leÃ­dos de android/app/google-services.json (proyecto mi-camello-d30c0).
// Son la configuraciÃ³n por defecto: la app NUNCA cae en modo demo/bloqueado por falta
// de .env, ni en GitHub Actions ni en el APK. Las variables VITE_* solo sobrescriben.
export const GOOGLE_SERVICES_DEFAULTS = {
  projectId: 'mi-camello-d30c0',
  apiKey: 'AIzaSyDpSSXMVZdle3wowfe5_4EDYDHON16ZjCA',
  // mobilesdk_app_id de com.micamello.oasis en google-services.json
  appId: '1:611357947586:android:84a283089ab9cceeb4ed5b',
  storageBucket: 'mi-camello-d30c0.firebasestorage.app',
  messagingSenderId: '611357947586',
  // Web OAuth client (client_type 3) del mismo google-services.json
  webClientId: '611357947586-1nspc5fg8rgc97ndcpi3v0bro1hn9b95.apps.googleusercontent.com',
} as const

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || GOOGLE_SERVICES_DEFAULTS.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'mi-camello-d30c0.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || GOOGLE_SERVICES_DEFAULTS.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || GOOGLE_SERVICES_DEFAULTS.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || GOOGLE_SERVICES_DEFAULTS.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || GOOGLE_SERVICES_DEFAULTS.appId,
}

// Siempre configurado: los defaults reales de google-services.json estÃ¡n en cÃ³digo.
export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)
export const googleMapsApiKey = (env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? ''

export const firebaseProjectId = firebaseConfig.projectId

const app: FirebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)

export const auth: Auth = getAuth(app)

export const db: Firestore = (() => {
  try {
    // Modo offline real: caché persistente IndexedDB compartida entre pestañas.
    // Las lecturas (onSnapshot) y escrituras encoladas funcionan sin internet.
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch (error) {
    console.warn('persistentLocalCache no disponible; intentando enableIndexedDbPersistence.', error)
    const fallback = getFirestore(app)
    try {
      // Respaldo clásico (ej. WebView sin soporte multi-tab): misma caché IndexedDB.
      void enableIndexedDbPersistence(fallback).catch((persistError) => {
        console.warn('Persistencia IndexedDB no disponible, usando caché en memoria.', persistError)
      })
    } catch (persistError) {
      console.warn('enableIndexedDbPersistence no disponible.', persistError)
    }
    return fallback
  }
})()

export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * Limpia recursivamente los datos antes de escribir en Firestore.
 * Firestore rechaza `undefined` ("Unsupported field value: undefined"), asÃ­ que
 * cualquier `undefined` se convierte en `null` (o en `""` para strings declarados).
 * Respeta Timestamp, GeoPoint, FieldValue, Date y demÃ¡s instancias de clase.
 */
export function cleanFirestoreData<T>(value: T): T {
  if (value === undefined) return null as unknown as T
  if (value === null) return value
  if (typeof value === 'number' && !Number.isFinite(value)) return null as unknown as T
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : cleanFirestoreData(item))) as unknown as T
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      result[key] = entry === undefined ? null : cleanFirestoreData(entry)
    }
    return result as T
  }
  return value
}

export { app }
