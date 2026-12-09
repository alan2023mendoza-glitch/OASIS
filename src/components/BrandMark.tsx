import { cn } from '../lib/utils'

interface Props {
  size?: number
  className?: string
  withWordmark?: boolean
  subtitle?: boolean
}

export function BrandMark({ size = 44, className, withWordmark = false, subtitle = true }: Props) {
  const icon = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect width="512" height="512" rx="120" fill="#0D0F12" />
      <rect x="18" y="18" width="476" height="476" rx="102" stroke="#232830" strokeWidth="2" />
      <circle cx="256" cy="210" r="62" fill="#F4F4F0" />
      <circle cx="256" cy="210" r="96" stroke="#F4F4F0" strokeOpacity="0.2" strokeWidth="2" />
      <path
        d="M86 344C142 344 170 288 212 288C242 288 258 324 282 324C314 324 334 278 372 278C404 278 418 308 426 344"
        stroke="#F4F4F0"
        strokeWidth="20"
        strokeLinecap="round"
      />
      <path d="M86 388H426" stroke="#F4F4F0" strokeOpacity="0.3" strokeWidth="10" strokeLinecap="round" />
      <path d="M86 388H180" stroke="#F4F4F0" strokeWidth="10" strokeLinecap="round" />
    </svg>
  )

  if (!withWordmark) return icon

  return (
    <div className="flex items-center gap-3">
      {icon}
      <div className="min-w-0 leading-none">
        <p className="font-display text-[1.05rem] font-extrabold tracking-[0.16em] text-content">
          OASIS
        </p>
        {subtitle && (
          <p className="mt-1 text-[10px] font-semibold tracking-[0.34em] text-muted">
            DE MI CAMELLO
          </p>
        )}
      </div>
    </div>
  )
}
