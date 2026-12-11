import { CloudOff, RefreshCw } from 'lucide-react'
import { usePendingSyncCount, PENDING_SYNC_LABEL, flushOfflineQueue } from '../../lib/offline'
import { cn } from '../../lib/utils'

/** Badge visible cuando hay escrituras en la cola offlineSyncQueue esperando conexión. */
export function PendingSyncBadge({ className }: { className?: string }) {
  const pending = usePendingSyncCount()
  if (pending === 0) return null
  return (
    <button
      type="button"
      onClick={() => void flushOfflineQueue()}
      title="Toca para reintentar la sincronización ahora"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-accent-amber/40 bg-accent-amber/10 px-3 py-1.5 text-[11px] font-semibold text-accent-amber transition hover:bg-accent-amber/20',
        className,
      )}
    >
      <CloudOff className="h-3.5 w-3.5" />
      {PENDING_SYNC_LABEL} · {pending}
      <RefreshCw className="h-3 w-3 opacity-70" />
    </button>
  )
}
