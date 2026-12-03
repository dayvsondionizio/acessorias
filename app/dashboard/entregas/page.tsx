'use client'

import { useDashboardData } from '@/components/dashboard/DashboardDataProvider'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { DepartmentBarChart } from '@/components/dashboard/DepartmentBarChart'
import { WeeklyTable } from '@/components/dashboard/WeeklyTable'
import { CompanyRanking } from '@/components/dashboard/CompanyRanking'
import { ReportSection } from '@/components/reports/ReportSection'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  Building2, CheckCircle2, Clock3, Send,
  AlertTriangle, Info, FileSpreadsheet,
} from 'lucide-react'
import Link from 'next/link'

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6 p-6">
      <div className="h-16 rounded-xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => <div key={i} className="h-28 rounded-xl bg-slate-200" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-64 rounded-xl bg-slate-200" />
        <div className="h-64 rounded-xl bg-slate-200" />
      </div>
      <div className="h-56 rounded-xl bg-slate-200" />
      <div className="h-96 rounded-xl bg-slate-200" />
    </div>
  )
}

export default function EntregasPage() {
  const { summary: data, summaryLoading } = useDashboardData()

  if (summaryLoading && !data) return <Skeleton />

  const weekLabel   = data?.weekRange.labelShort ?? ''
  const departments = Array.from(new Set((data?.byDepartment ?? []).map(d => d.name)))
  const todayLabel  = format(new Date(), "EEEE, dd 'de' MMMM", { locale: ptBR })

  return (
    <main className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">

      {/* ── Banners de erro/aviso ── */}

      {!data?.apiConfigured && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
          <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-red-800">Token da API não configurado</p>
            <p className="text-xs text-red-600 mt-0.5">
              Defina <code className="bg-red-100 px-1 rounded">ACESSORIAS_API_TOKEN</code> no{' '}
              <code className="bg-red-100 px-1 rounded">.env.local</code> do servidor.
            </p>
          </div>
        </div>
      )}

      {data?.apiConfigured && data?.error && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-amber-800">{data.error}</p>
        </div>
      )}

      {/* ── Período ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Info className="h-4 w-4" />
          <span>Semana: <strong className="text-slate-700">{data?.weekRange.label}</strong></span>
        </div>
        <span className="text-xs text-slate-400 capitalize">{todayLabel}</span>
      </div>

      {/* ── KPI Cards ── */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          title="Empresas Monitoradas"
          value={data?.totalCompanies ?? 0}
          subtitle="clientes ativos"
          icon={<Building2 className="h-5 w-5" />}
          color="blue"
        />
        <KpiCard
          title="Enviados Hoje"
          value={data?.totalSentToday ?? 0}
          subtitle="obrigações do dia"
          icon={<Send className="h-5 w-5" />}
          color="purple"
        />
        <KpiCard
          title="Aguardando Hoje"
          value={data?.totalPendingToday ?? 0}
          subtitle="pendentes de visualização"
          icon={<Clock3 className="h-5 w-5" />}
          color={(data?.totalPendingToday ?? 0) > 0 ? 'red' : 'green'}
        />
        <KpiCard
          title="Visualizados Hoje"
          value={data?.totalViewedToday ?? 0}
          subtitle="acessados no dia"
          icon={<CheckCircle2 className="h-5 w-5" />}
          color={(data?.totalViewedToday ?? 0) > 0 ? 'green' : 'blue'}
        />
      </section>

      {/* ── Taxa de visualização ── */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-blue-500">Semana Atual</p>
          <p className="mt-1 text-xl font-bold text-blue-800">{weekLabel}</p>
          <p className="mt-1 text-xs text-blue-400">Segunda a Sexta-feira</p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm sm:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Taxa de Visualização Semanal</p>
          {(data?.totalViewed ?? 0) + (data?.totalPending ?? 0) > 0 ? (() => {
            const total = (data?.totalViewed ?? 0) + (data?.totalPending ?? 0)
            const pct   = Math.round(((data?.totalViewed ?? 0) / total) * 100)
            return (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div className="h-3 rounded-full bg-green-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-12 text-right text-lg font-bold text-slate-800 tabular-nums">{pct}%</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {data?.totalViewed} visualizados de {total} enviados
                </p>
              </>
            )
          })() : (
            <p className="mt-2 text-sm text-slate-400">Sem documentos na semana</p>
          )}
        </div>
      </section>

      {/* ── Dois gráficos lado a lado — largura total ── */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DepartmentBarChart
          data={data?.byDepartment ?? []}
          mode="pending"
          title="Aguardando por Departamento"
        />
        <DepartmentBarChart
          data={data?.todayByDepartment ?? []}
          mode="total"
          title="Documentos entregues por departamento hoje"
        />
      </section>

      {/* ── Tabela semanal ── */}
      <section>
        <WeeklyTable data={data?.byDay ?? []} departments={departments} />
      </section>

      {/* ── Ranking de empresas ── */}
      <CompanyRanking data={data?.topCompanies ?? []} />

      {/* ── Relatórios ── */}
      <ReportSection />

      {/* ── Link histórico ── */}
      <div className="text-center">
        <Link
          href="/dashboard/relatorios"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-800"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Ver Histórico de Relatórios
        </Link>
      </div>

      <footer className="pb-4 text-center text-xs text-slate-400">
        Dashboard Acessórias · atualização automática a cada 10 minutos
        {data?.weekRange.label && ` · ${data.weekRange.label}`}
      </footer>
    </main>
  )
}
