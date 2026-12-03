'use client'

import type { ResponsavelCarga, SolicitationsPanorama as PanoramaData } from '@/lib/reports/solicitations'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { SolicitationsBarChart } from '@/components/dashboard/SolicitationsBarChart'
import { SolicitationsCollaboratorWeeklyTable } from '@/components/dashboard/SolicitationsCollaboratorWeeklyTable'
import { SolicitationsWeeklyTable } from '@/components/dashboard/SolicitationsWeeklyTable'
import { ListChecks, Sparkles, Loader2, CheckCircle2, PlusCircle, Bell, CircleDotDashed } from 'lucide-react'

function formatSolicitationDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`
  }
  return isoDate
}

interface Props {
  data: (PanoramaData & { error?: string }) | null
  loading: boolean
  syncing: boolean
}

function CargaTable({
  title,
  rows,
  emptyLabel,
  footnote,
}: {
  title: string
  rows: ResponsavelCarga[]
  emptyLabel: string
  footnote?: string
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-400 text-center">{emptyLabel}</p>
      ) : (
        <div className="divide-y divide-slate-50">
          {rows.map(row => (
            <div key={row.name} className="flex items-center justify-between px-5 py-2.5 gap-2">
              <span className="text-sm text-slate-700 font-medium truncate flex-1" title={row.name}>
                {row.name}
              </span>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {row.novas > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-100 px-2 py-0.5 text-xs font-medium text-red-700 tabular-nums">
                    <Bell className="h-3 w-3 text-red-500" />
                    {row.novas} {row.novas === 1 ? 'Nova' : 'Novas'}
                  </span>
                )}
                {row.resolvendo > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 tabular-nums">
                    <CircleDotDashed className="h-3 w-3 text-violet-500" />
                    {row.resolvendo} Resolvendo
                  </span>
                )}
                <span className="inline-flex items-center justify-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums min-w-8">
                  ({row.total})
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {footnote && (
        <div className="border-t border-slate-50 px-5 py-2.5 bg-slate-50/50">
          <p className="text-xs text-slate-400">{footnote}</p>
        </div>
      )}
    </div>
  )
}

export function SolicitationsPanorama({ data, loading, syncing }: Props) {
  const isFirstLoad = loading && !data

  const formattedDate = data?.date ? formatSolicitationDate(data.date) : ''

  // Lista única de departamentos envolvidos para a tabela semanal
  const departments = Array.from(
    new Set([
      ...(data?.cargaByDepartment ?? []).map(d => d.name),
      ...(data?.finalizadasSemanaByDepartment ?? []).map(d => d.name),
    ]),
  ).filter(Boolean)

  const emAbertoDeptChartData = (data?.cargaByDepartment ?? []).map(d => ({
    name: d.name,
    value: d.total,
  }))

  const finalizadasSemanaDeptChartData = (data?.finalizadasSemanaByDepartment ?? []).map(d => ({
    name: d.name,
    value: d.count,
  }))

  if (isFirstLoad) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-20 rounded-xl bg-slate-200" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => <div key={i} className="h-28 rounded-xl bg-slate-200" />)}
        </div>
        <div className="h-64 rounded-xl bg-slate-200" />
      </div>
    )
  }

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-800">Panorama de Solicitações</h3>
          {formattedDate && (
            <p className="text-xs text-slate-400 mt-0.5">Situação diária em {formattedDate}</p>
          )}
        </div>
        {syncing && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-xs font-medium text-blue-700">
            <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
            Atualizando…
          </span>
        )}
      </div>

      {data?.error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {data.error}
        </div>
      )}

      {/* ── KPI Cards: situação atual ── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          title="Em Aberto"
          value={data?.totalEmAberto ?? 0}
          subtitle="novas + resolvendo agora"
          icon={<ListChecks className="h-5 w-5" />}
          color="blue"
        />
        <KpiCard
          title="Novas"
          value={data?.totalNovas ?? 0}
          subtitle="aguardando atendimento"
          icon={<Sparkles className="h-5 w-5" />}
          color={(data?.totalNovas ?? 0) > 0 ? 'orange' : 'green'}
        />
        <KpiCard
          title="Resolvendo"
          value={data?.totalResolvendo ?? 0}
          subtitle="em atendimento agora"
          icon={<Loader2 className="h-5 w-5" />}
          color="purple"
        />
        <KpiCard
          title="Finalizadas Hoje"
          value={data?.totalFinalizadas ?? 0}
          subtitle="última atualização hoje"
          icon={<CheckCircle2 className="h-5 w-5" />}
          color="green"
        />
      </div>

      {/* ── Novas adicionadas hoje (independente do status atual) ── */}
      <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 flex items-center gap-3">
        <div className="rounded-lg bg-blue-100 p-2 text-blue-600">
          <PlusCircle className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-blue-500">
            Novas Adicionadas Hoje
          </p>
          <p className="text-xl font-bold text-blue-800 tabular-nums">{data?.novasHoje ?? 0}</p>
        </div>
        <p className="ml-2 text-xs text-blue-400">
          solicitações abertas hoje, independente do status atual delas
        </p>
      </div>

      {/* ── Gráficos de barras lado a lado por departamento ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SolicitationsBarChart
          title="Em Aberto por Departamento"
          data={emAbertoDeptChartData}
          emptyLabel="Nenhuma solicitação em aberto por departamento."
        />
        <SolicitationsBarChart
          title="Finalizadas na Semana por Departamento"
          data={finalizadasSemanaDeptChartData}
          emptyLabel="Nenhuma solicitação finalizada na semana por departamento."
        />
      </div>

      {/* ── Detalhamento por Responsável e Departamento com Novas e Resolvendo separadas ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CargaTable
          title="Carga Atual por Responsável (Novas + Resolvendo)"
          rows={data?.cargaByResponsavel ?? []}
          emptyLabel="Nenhuma solicitação em aberto."
          footnote="Uma solicitação com mais de um responsável conta para cada um deles na carga individual, portanto a soma dos responsáveis pode ser superior ao total de solicitações em aberto."
        />
        <CargaTable
          title="Em Aberto por Departamento (Novas + Resolvendo)"
          rows={data?.cargaByDepartment ?? []}
          emptyLabel="Nenhuma solicitação em aberto por departamento."
        />
      </div>

      {/* ── Tabela semanal por dia e colaborador ── */}
      <SolicitationsCollaboratorWeeklyTable
        days={data?.finalizadasByDay ?? []}
        rows={data?.finalizadasSemanaByCollaboratorDay ?? []}
        naoMapeadas={data?.finalizadasSemanaNaoMapeadas ?? 0}
      />

      {/* ── Tabela semanal por dia e departamento (último bloco) ── */}
      <SolicitationsWeeklyTable
        data={data?.finalizadasByDay ?? []}
        departments={departments}
      />
    </section>
  )
}
