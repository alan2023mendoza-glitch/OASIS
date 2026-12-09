import { Capacitor } from '@capacitor/core'
import { GoogleAuth, type User } from '@codetrix-studio/capacitor-google-auth'

const envClientId = (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim()

export const googleWebClientId = envClientId ?? ''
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
