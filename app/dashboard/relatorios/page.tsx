'use client'

import Link from 'next/link'
import { ArrowLeft, FileSpreadsheet } from 'lucide-react'
import { HistoryTable } from '@/components/reports/HistoryTable'
import { ReportSection } from '@/components/reports/ReportSection'

export default function RelatoriosPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-[#1e3a8a] text-white shadow-lg">
        <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4 py-4">
            <Link
              href="/dashboard"
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar
            </Link>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5" />
              <div>
                <h1 className="text-base font-bold">Relatórios</h1>
                <p className="text-xs text-blue-200">Gerar, visualizar e reenviar relatórios</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Geração manual */}
        <div>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Geração Manual</h2>
          <ReportSection />
        </div>

        {/* Histórico */}
        <div>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Histórico de Relatórios
          </h2>
          <HistoryTable />
        </div>
      </main>
    </div>
  )
}
