'use client'

import { useDashboardData } from '@/components/dashboard/DashboardDataProvider'
import { SolicitationsPanorama } from '@/components/dashboard/SolicitationsPanorama'

export default function SolicitacoesPage() {
  const { solData, solLoading, solSyncing } = useDashboardData()

  return (
    <main className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <SolicitationsPanorama
        data={solData}
        loading={solLoading}
        syncing={solSyncing}
      />

      <footer className="pb-4 text-center text-xs text-slate-400">
        Dashboard Acessórias · Panorama Diário de Solicitações
      </footer>
    </main>
  )
}
