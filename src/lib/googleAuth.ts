import { Capacitor } from '@capacitor/core'
import { GoogleAuth, type User } from '@codetrix-studio/capacitor-google-auth'
import { GOOGLE_SERVICES_DEFAULTS } from './firebase'

const envClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim()

// Web Client ID real de google-services.json (client_type 3) como valor por defecto.
export const googleWebClientId = envClientId || GOOGLE_SERVICES_DEFAULTS.webClientId
export const isNativeGoogleAuth = Capacitor.isNativePlatform()

let initialized = false

function requireClientId(): string {
  if (!googleWebClientId) {
    throw new Error(
      'Falta configurar VITE_GOOGLE_WEB_CLIENT_ID con el Web Client ID de Firebase mi-camello-d30c0.',
    )
  }
  return googleWebClientId
}

export async function initializeNativeGoogleAuth(): Promise<void> {
  if (!isNativeGoogleAuth || initialized) return
  const clientId = requireClientId()
  await GoogleAuth.initialize({
    clientId,
    scopes: ['profile', 'email'],
    grantOfflineAccess: false,
  })
  initialized = true
}

export async function signInWithNativeGoogle(): Promise<User> {
  if (!isNativeGoogleAuth) {
    throw new Error('El inicio de sesión nativo de Google solo está disponible en Android.')
  }
  await initializeNativeGoogleAuth()
  return GoogleAuth.signIn()
}

export async function signOutNativeGoogle(): Promise<void> {
  if (!isNativeGoogleAuth || !initialized) return
  await GoogleAuth.signOut()
}
