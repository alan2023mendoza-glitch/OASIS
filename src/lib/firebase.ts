import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  type Firestore,
} from 'firebase/firestore'

const env = import.meta.env

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyOASIS-DEMO-REPLACE-WITH-YOUR-KEY',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'mi-camello-d30c0.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'mi-camello-d30c0',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'mi-camello-d30c0.appspot.com',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId: env.VITE_FIREBASE_APP_ID || '1:000000000000:web:oasis-de-mi-camello',
}

export const firebaseConfigured = Boolean(env.VITE_FIREBASE_API_KEY)
export const googleMapsApiKey = (env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? ''

export const firebaseProjectId = firebaseConfig.projectId

const app: FirebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)

export const auth: Auth = getAuth(app)

export const db: Firestore = (() => {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch (error) {
    console.warn('Persistencia offline no disponible, usando caché en memoria.', error)
    return getFirestore(app)
  }
})()

export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

export { app }
