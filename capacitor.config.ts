/// <reference types="@codetrix-studio/capacitor-google-auth" />
import type { CapacitorConfig } from '@capacitor/cli'

declare const process: { env: Record<string, string | undefined> }

const googleWebClientId =
  process.env.GOOGLE_WEB_CLIENT_ID ?? process.env.VITE_GOOGLE_WEB_CLIENT_ID ?? ''

const config: CapacitorConfig = {
  appId: 'com.micamello.oasis',
  appName: 'Oasis de Mi Camello',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0D0F12',
  },
  plugins: {
    GoogleAuth: {
      clientId: googleWebClientId,
      serverClientId: googleWebClientId,
      scopes: ['profile', 'email'],
      forceCodeForRefreshToken: false,
    },
    Geolocation: {
      // El permiso se solicita después del inicio de sesión, sin bloquear el panel.
    },
  },
}

export default config
