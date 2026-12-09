import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'
import type { CompanyStatus, MemberStatus, PlanTier } from '../../lib/types'
import { PLAN_CONFIG } from '../../lib/plans'

type Tone = 'green' | 'amber' | 'red' | 'neutral' | 'violet' | 'blue'

const TONES: Record<Tone, string> = {
  green: 'border-accent-green/30 bg-accent-green/10 text-accent-green',
  amber: 'border-accent-amber/30 bg-accent-amber/10 text-accent-amber',
  red: 'border-accent-red/30 bg-accent-red/10 text-accent-red',
  neutral: 'border-line bg-surface2 text-muted',
  violet: 'border-purple-500/25 bg-purple-500/10 text-purple-400',
  blue: 'border-sky-500/25 bg-sky-500/10 text-sky-400',
}

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot,
}: {
  children: ReactNode
  tone?: Tone
  className?: string
  dot?: boolean
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

const COMPANY_TONES: Record<CompanyStatus, Tone> = {
  active: 'green',
  standby: 'amber',
  suspended: 'red',
}

const COMPANY_LABELS: Record<CompanyStatus, string> = {
  active: 'Activa',
  standby: 'En verificación',
  suspended: 'Suspendida',
}

export function CompanyStatusBadge({ status }: { status: CompanyStatus }) {
  return (
    <Badge tone={COMPANY_TONES[status]} dot>
      {COMPANY_LABELS[status]}
    </Badge>
  )
}

const MEMBER_TONES: Record<MemberStatus, Tone> = {
  active: 'green',
  standby: 'amber',
  terminated: 'red',
  terminated_auto: 'red',
  inactive: 'neutral',
}

const MEMBER_LABELS: Record<MemberStatus, string> = {
  active: 'Activo',
  standby: 'Stand-by',
  terminated: 'Despedido',
  terminated_auto: 'Baja automática',
  inactive: 'Inactivo',
}

export function MemberStatusBadge({ status }: { status: MemberStatus }) {
  return (
    <Badge tone={MEMBER_TONES[status]} dot>
      {MEMBER_LABELS[status]}
    </Badge>
  )
}

const PLAN_TONES: Record<PlanTier, Tone> = {
  personal: 'neutral',
  edu: 'blue',
  corporate: 'violet',
}

export function PlanBadge({ tier }: { tier: PlanTier }) {
  return <Badge tone={PLAN_TONES[tier]}>{PLAN_CONFIG[tier].shortLabel}</Badge>
}

export type { Tone }
