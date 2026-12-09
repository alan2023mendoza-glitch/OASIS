import type { PlanTier } from './types'

export interface PlanConfig {
  tier: PlanTier
  label: string
  shortLabel: string
  workerLimit: number
  description: string
  badge: string
}

export const FREE_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.es',
  'outlook.com',
  'outlook.es',
  'live.com',
  'live.com.ec',
  'yahoo.com',
  'yahoo.es',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
  'zoho.com',
]

export const PLAN_CONFIG: Record<PlanTier, PlanConfig> = {
  personal: {
    tier: 'personal',
    label: 'Plan Personal',
    shortLabel: 'Personal',
    workerLimit: 50,
    description:
      'Correo personal o común. Hasta 50 trabajadores, una sede y verificación estándar del sistema.',
    badge: '@gmail · @hotmail · común',
  },
  edu: {
    tier: 'edu',
    label: 'Plan Universitario / Institucional',
    shortLabel: 'Institucional',
    workerLimit: 150,
    description:
      'Correo universitario o institucional (@*.edu.ec). Límite estándar ampliado de 150 trabajadores.',
    badge: '@*.edu.ec · institucional',
  },
  corporate: {
    tier: 'corporate',
    label: 'Plan Corporativo Multi-sucursal',
    shortLabel: 'Corporativo',
    workerLimit: 500,
    description:
      'Dominio corporativo propio. Límite alto, multi-sucursal y verificación prioritaria del sistema.',
    badge: 'dominio corporativo',
  },
}

export function emailDomain(email: string): string {
  const clean = email.trim().toLowerCase()
  const at = clean.lastIndexOf('@')
  return at >= 0 ? clean.slice(at + 1) : ''
}

export function isFreeEmailDomain(domain: string): boolean {
  return FREE_EMAIL_DOMAINS.includes(domain)
}

export function isEduDomain(domain: string): boolean {
  if (!domain) return false
  return (
    domain.endsWith('.edu') ||
    domain.endsWith('.edu.ec') ||
    domain.includes('.edu.') ||
    domain.includes('universidad') ||
    domain.includes('university') ||
    domain.includes('instituto') ||
    domain.includes('colegio')
  )
}

export function resolvePlan(email: string): PlanConfig {
  const domain = emailDomain(email)
  if (isEduDomain(domain)) return PLAN_CONFIG.edu
  if (!domain || isFreeEmailDomain(domain)) return PLAN_CONFIG.personal
  return PLAN_CONFIG.corporate
}

export function planForTier(tier: PlanTier): PlanConfig {
  return PLAN_CONFIG[tier]
}
