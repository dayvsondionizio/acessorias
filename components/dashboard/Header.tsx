'use client'

import Image from 'next/image'
import { format } from 'date-fns'
import { RefreshCw, WifiOff } from 'lucide-react'
import clsx from 'clsx'
import { useDashboardData } from '@/components/dashboard/DashboardDataProvider'

export function DashboardHeader() {
  const { summary, remainingSeconds, online, isUpdating, refreshAll } = useDashboardData()

  const weekLabel   = summary?.weekRange.labelShort ?? ''
  const lastRefresh = summary?.lastSync ? new Date(summary.lastSync) : null

  const min = remainingSeconds !== null ? Math.floor(remainingSeconds / 60) : 0
  const sec = remainingSeconds !== null ? String(remainingSeconds % 60).padStart(2, '0') : '00'

  return (
    <header className="bg-black text-white shadow-lg">
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex-shrink-0">
              <Image
                src="/logo.png"
                alt="Contador de Padarias"
                width={1729}
                height={640}
                priority
                className="h-9 w-auto sm:h-11 lg:h-14 xl:h-16"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-xs text-blue-200">
                  {online ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
                      Ao vivo
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3 text-red-400" />
                      <span className="text-red-300">Offline</span>
                    </>
                  )}
                </span>
                {weekLabel && (
                  <span className="hidden sm:block text-xs text-blue-200">
                    · Semana: {weekLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {lastRefresh && !isUpdating && (
              <span className="hidden sm:block text-xs text-blue-200">
                {format(lastRefresh, "HH:mm'h'")}
              </span>
            )}
            {isUpdating ? (
              <span className="text-xs text-blue-300">Verificando atualizações…</span>
            ) : remainingSeconds !== null && (
              <span className="text-xs text-blue-300 tabular-nums">{min}:{sec}</span>
            )}
            <button
              onClick={refreshAll}
              disabled={isUpdating}
              className="flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={clsx('h-3.5 w-3.5', isUpdating && 'animate-spin')} />
              {isUpdating ? 'Sincronizando…' : 'Atualizar'}
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
