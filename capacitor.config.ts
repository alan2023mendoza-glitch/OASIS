import type { CapacitorConfig } from '@capacitor/cli'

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
    Geolocation: {
      // Se solicita permiso explícito al iniciar sesión administrativa.
    },
  },
}

export default config
