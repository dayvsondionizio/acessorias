'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'

const INTERVAL_MS = 5 * 60 * 1000 // 5 minutos

interface Props {
  onSyncComplete?: () => void
}

export function AutoRefresh({ onSyncComplete }: Props) {
  const router = useRouter()
  const [syncing, setSyncing] = useState(false)
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null)
  const [countdown, setCountdown] = useState(INTERVAL_MS / 1000)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const triggerSync = useCallback(async () => {
    setSyncing(true)
    try {
      await fetch('/api/acessorias/summary?refresh=1')
      setLastRefresh(new Date())
      setCountdown(INTERVAL_MS / 1000)
      router.refresh()
      onSyncComplete?.()
    } catch (err) {
      console.error('Refresh failed:', err)
    } finally {
      setSyncing(false)
    }
  }, [router, onSyncComplete])

  useEffect(() => {
    // Auto-sync a cada 5 minutos
    timerRef.current = setInterval(triggerSync, INTERVAL_MS)

    // Countdown visual
    countdownRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) return INTERVAL_MS / 1000
        return prev - 1
      })
    }, 1000)

    // Sync inicial ao montar
    triggerSync()

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [triggerSync])

  const minutes = Math.floor(countdown / 60)
  const seconds = countdown % 60

  return (
    <div className="flex items-center gap-3">
      {lastRefresh && (
        <span className="hidden sm:block text-xs text-slate-400">
          Atualizado às {lastRefresh.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      )}
      <span className="text-xs text-slate-400">
        próx. em {minutes}:{String(seconds).padStart(2, '0')}
      </span>
      <button
        onClick={triggerSync}
        disabled={syncing}
        className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-60"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
        {syncing ? 'Sincronizando...' : 'Atualizar'}
      </button>
    </div>
  )
}
