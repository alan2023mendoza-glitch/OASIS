/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg)',
        surface: 'var(--surface)',
        surface2: 'var(--surface-2)',
        line: 'var(--border)',
        content: 'var(--text)',
        muted: 'var(--muted)',
        invert: 'var(--text-invert)',
        accent: {
          green: '#10B981',
          amber: '#D97706',
          red: '#DC2626',
        },
        ink: {
          950: '#0D0F12',
          900: '#14171C',
          850: '#171B21',
          800: '#1B1F26',
          700: '#232830',
        },
        bone: {
          50: '#F4F4F0',
          100: '#EAEAE5',
          200: '#DDDDD5',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Sora', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        panel: '0 24px 60px -28px rgba(0, 0, 0, 0.75)',
        soft: '0 12px 30px -18px rgba(0, 0, 0, 0.55)',
        glow: '0 0 0 1px rgba(16, 185, 129, 0.18), 0 18px 40px -22px rgba(16, 185, 129, 0.35)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
        'fade-in': 'fade-in 0.25s ease-out both',
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
}
