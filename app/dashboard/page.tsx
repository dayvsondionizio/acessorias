'use client'

import Link from 'next/link'
import { useDashboardData } from '@/components/dashboard/DashboardDataProvider'
import { KpiCard } from '@/components/dashboard/KpiCard'
import {
  FileText,
  ListChecks,
  ArrowRight,
  Send,
  Clock3,
  CheckCircle2,
  Sparkles,
  PlusCircle,
  Loader2,
  Calendar,
  Building2,
} from 'lucide-react'

export default function OverviewPage() {
  const {
    summary,
    solData,
    isUpdating,
  } = useDashboardData()

  const totalViewed  = summary?.totalViewed ?? 0
  const totalPending = summary?.totalPending ?? 0
  const totalWeekly  = totalViewed + totalPending
  const viewPct      = totalWeekly > 0 ? Math.round((totalViewed / totalWeekly) * 100) : 0

  return (
    <main className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Grade com dois blocos principais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── BLOCO 1: LISTA DE ENTREGAS ── */}
        <Link
          href="/dashboard/entregas"
          className="group block rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all duration-200 hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          <div className="space-y-5">
            {/* Cabeçalho do Bloco */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-800 group-hover:text-blue-700 transition-colors">
                    Lista de Entregas
                  </h2>
                  <p className="text-xs text-slate-400">Obrigações e documentos semanais</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isUpdating && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/80 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                    <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
                    Atualizando…
                  </span>
                )}
                <span className="flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:translate-x-0.5 transition-transform">
                  Ver detalhes
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>

            {/* Faixa com Empresas Monitoradas e Semana Corrente */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-medium">
                <Building2 className="h-4 w-4 text-slate-400" />
                <span>
                  <strong>{summary?.totalCompanies ?? 0}</strong> empresas monitoradas
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-500">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>Semana: <strong>{summary?.weekRange.label ?? '—'}</strong></span>
              </div>
            </div>

            {/* 3 Números do Dia em Destaque */}
            <div className="grid grid-cols-3 gap-3">
              <KpiCard
                title="Enviados Hoje"
                value={summary?.totalSentToday ?? 0}
                subtitle="obrigações do dia"
                icon={<Send className="h-4 w-4" />}
                color="purple"
              />
              <KpiCard
                title="Aguardando Hoje"
                value={summary?.totalPendingToday ?? 0}
                subtitle="pendentes de leitura"
                icon={<Clock3 className="h-4 w-4" />}
                color={(summary?.totalPendingToday ?? 0) > 0 ? 'red' : 'green'}
              />
              <KpiCard
                title="Visualizados Hoje"
                value={summary?.totalViewedToday ?? 0}
                subtitle="acessados no dia"
                icon={<CheckCircle2 className="h-4 w-4" />}
                color={(summary?.totalViewedToday ?? 0) > 0 ? 'green' : 'blue'}
              />
            </div>

            {/* Barra de Taxa de Visualização Semanal */}
            <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-slate-500">
                  Taxa de Visualização Semanal
                </span>
                <span className="text-sm font-bold text-slate-800 tabular-nums">{viewPct}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-2.5 rounded-full bg-green-500 transition-all duration-500"
                  style={{ width: `${viewPct}%` }}
                />
              </div>
              <p className="mt-2 text-right text-xs text-slate-400">
                {totalViewed} visualizados de {totalWeekly} enviados na semana
              </p>
            </div>
          </div>
        </Link>

        {/* ── BLOCO 2: SOLICITAÇÕES ── */}
        <Link
          href="/dashboard/solicitacoes"
          className="group block rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all duration-200 hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          <div className="space-y-5">
            {/* Cabeçalho do Bloco */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600 group-hover:bg-violet-600 group-hover:text-white transition-colors">
                  <ListChecks className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-800 group-hover:text-violet-700 transition-colors">
                    Solicitações
                  </h2>
                  <p className="text-xs text-slate-400">Panorama diário e acompanhamento</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isUpdating && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 border border-violet-200/80 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                    <Loader2 className="h-3 w-3 animate-spin text-violet-600" />
                    Atualizando…
                  </span>
                )}
                <span className="flex items-center gap-1 text-xs font-semibold text-violet-600 group-hover:translate-x-0.5 transition-transform">
                  Ver detalhes
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>

            {/* Subtítulo / Referência */}
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
              <span className="font-medium text-slate-700">Fluxo Diário de Atendimento</span>
              <span className="text-slate-400">Situação em tempo real</span>
            </div>

            {/* 4 Números de Solicitações */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KpiCard
                title="Em Aberto"
                value={solData?.totalEmAberto ?? 0}
                subtitle="total pendente"
                icon={<ListChecks className="h-4 w-4" />}
                color="blue"
              />
              <KpiCard
                title="Novas"
                value={solData?.totalNovas ?? 0}
                subtitle="a iniciar"
                icon={<Sparkles className="h-4 w-4" />}
                color={(solData?.totalNovas ?? 0) > 0 ? 'orange' : 'green'}
              />
              <KpiCard
                title="Resolvendo"
                value={solData?.totalResolvendo ?? 0}
                subtitle="em andamento"
                icon={<Loader2 className="h-4 w-4" />}
                color="purple"
              />
              <KpiCard
                title="Finalizadas"
                value={solData?.totalFinalizadas ?? 0}
                subtitle="concluídas hoje"
                icon={<CheckCircle2 className="h-4 w-4" />}
                color="green"
              />
            </div>

            {/* Faixa com Novas Adicionadas Hoje */}
            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-blue-100 p-2 text-blue-600">
                  <PlusCircle className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                    Novas Adicionadas Hoje
                  </p>
                  <p className="text-xs text-blue-400">
                    abertas hoje, independente do status atual
                  </p>
                </div>
              </div>
              <span className="text-2xl font-bold text-blue-800 tabular-nums">
                {solData?.novasHoje ?? 0}
              </span>
            </div>
          </div>
        </Link>
      </div>

      <footer className="pt-2 text-center text-xs text-slate-400">
        Dashboard Acessórias · atualização automática a cada 10 minutos
      </footer>
    </main>
  )
}
