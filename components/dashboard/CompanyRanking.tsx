'use client'

import { useState, useMemo } from 'react'
import type { CompanyMetric, CompanyClassification } from '@/types/dashboard'
import { formatMinutes } from '@/lib/date/week'
import clsx from 'clsx'

interface Props {
  data: CompanyMetric[]
}

// ── Config visual por classificação ──────────────────────────────────────────

const CLASS_CONFIG: Record<CompanyClassification, {
  label:      string
  icon:       string
  rowBorder:  string
  badgeBg:    string
  badgeText:  string
  timeBg:     string
  timeText:   string
}> = {
  red: {
    label:     'Crítica',
    icon:      '🔴',
    rowBorder: 'border-l-4 border-l-red-400',
    badgeBg:   'bg-red-100',
    badgeText: 'text-red-700',
    timeBg:    'bg-red-100',
    timeText:  'text-red-700',
  },
  orange: {
    label:     'Alta',
    icon:      '🟠',
    rowBorder: 'border-l-4 border-l-orange-400',
    badgeBg:   'bg-orange-100',
    badgeText: 'text-orange-700',
    timeBg:    'bg-orange-100',
    timeText:  'text-orange-700',
  },
  yellow: {
    label:     'Média',
    icon:      '🟡',
    rowBorder: 'border-l-4 border-l-yellow-400',
    badgeBg:   'bg-yellow-100',
    badgeText: 'text-yellow-700',
    timeBg:    'bg-yellow-100',
    timeText:  'text-yellow-700',
  },
  green: {
    label:     'Normal',
    icon:      '🟢',
    rowBorder: 'border-l-4 border-l-green-400',
    badgeBg:   'bg-green-100',
    badgeText: 'text-green-700',
    timeBg:    'bg-green-100',
    timeText:  'text-green-700',
  },
  none: {
    label:     'Sem histórico',
    icon:      '⚪',
    rowBorder: 'border-l-4 border-l-slate-200',
    badgeBg:   'bg-slate-100',
    badgeText: 'text-slate-500',
    timeBg:    'bg-slate-100',
    timeText:  'text-slate-400',
  },
}

// Ordem de prioridade: Crítica > Alta > Média > Normal > Sem histórico
const CLASSIFICATION_RANK: Record<CompanyClassification, number> = {
  red: 0, orange: 1, yellow: 2, green: 3, none: 4,
}

/**
 * Ordenação do Ranking: prioridade é o critério principal — uma empresa com
 * tempo médio alto deve aparecer acima mesmo sem pendências. Pendência é
 * apenas um desempate secundário, nunca o primeiro critério.
 */
function compareCompanies(a: CompanyMetric, b: CompanyMetric): number {
  // 1. Prioridade
  const rankDiff = CLASSIFICATION_RANK[a.classification] - CLASSIFICATION_RANK[b.classification]
  if (rankDiff !== 0) return rankDiff
  // 2. Maior tempo médio dentro da mesma prioridade
  const aAvg = a.avgViewMinutes ?? -1
  const bAvg = b.avgViewMinutes ?? -1
  if (aAvg !== bAvg) return bAvg - aAvg
  // 3. Maior quantidade de pendentes
  if (a.totalPending !== b.totalPending) return b.totalPending - a.totalPending
  // 4. Maior total de documentos
  if (a.totalInPeriod !== b.totalInPeriod) return b.totalInPeriod - a.totalInPeriod
  // 5. Alfabético
  return a.companyName.localeCompare(b.companyName, 'pt-BR')
}

type FilterTab = CompanyClassification | 'all'

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'all',    label: 'Todas' },
  { key: 'red',    label: '🔴 Crítica' },
  { key: 'orange', label: '🟠 Alta' },
  { key: 'yellow', label: '🟡 Média' },
  { key: 'green',  label: '🟢 Normal' },
  { key: 'none',   label: '⚪ Sem histórico' },
]

// ── Sub-componentes ───────────────────────────────────────────────────────────

function ClassificationBadge({ cls }: { cls: CompanyClassification }) {
  const cfg = CLASS_CONFIG[cls]
  return (
    <span className={clsx(
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
      cfg.badgeBg, cfg.badgeText,
    )}>
      {cfg.icon} {cfg.label}
    </span>
  )
}

function TimeBadge({ minutes, cls }: { minutes: number | null; cls: CompanyClassification }) {
  if (minutes == null) return <span className="text-slate-400 text-xs">—</span>
  const cfg = CLASS_CONFIG[cls]
  return (
    <span className={clsx(
      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
      cfg.timeBg, cfg.timeText,
    )}>
      {formatMinutes(minutes)}
    </span>
  )
}

function CompanyTable({ rows }: { rows: CompanyMetric[] }) {
  if (rows.length === 0) {
    return (
      <p className="px-5 py-8 text-sm text-slate-400 text-center">
        Nenhuma empresa nesta classificação.
      </p>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="bg-slate-50 text-left">
            <th className="px-4 py-3 font-medium text-slate-500">Empresa</th>
            <th className="px-4 py-3 font-medium text-slate-500">Prioridade</th>
            <th className="px-4 py-3 font-medium text-slate-500 text-center">Viz.</th>
            <th className="px-4 py-3 font-medium text-slate-500 text-center">Pend.</th>
            <th className="px-4 py-3 font-medium text-slate-500 text-center">Total</th>
            <th className="px-4 py-3 font-medium text-slate-500 text-center">Tempo Médio</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {rows.map(company => {
            const cfg = CLASS_CONFIG[company.classification]
            return (
              <tr
                key={company.companyId}
                className={clsx('hover:bg-slate-50/80 transition-colors', cfg.rowBorder)}
              >
                <td className="px-4 py-3">
                  <span className="font-medium text-slate-800 line-clamp-1">{company.companyName}</span>
                </td>
                <td className="px-4 py-3">
                  <ClassificationBadge cls={company.classification} />
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center justify-center rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                    {company.totalViewed}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  {company.totalPending > 0 ? (
                    <span className="inline-flex items-center justify-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                      {company.totalPending}
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-400">
                      0
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-center tabular-nums text-slate-600 text-xs font-medium">
                  {company.totalInPeriod}
                </td>
                <td className="px-4 py-3 text-center">
                  <TimeBadge minutes={company.avgViewMinutes} cls={company.classification} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Componente principal ──────────────────────────────────────────────────────

export function CompanyRanking({ data }: Props) {
  const [showAll, setShowAll] = useState(false)
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all')

  // Vista padrão: empresas com pendência + top 10 por tempo médio (sem "none").
  // Seleção e ordenação são etapas independentes: a pendência só decide QUEM entra
  // na lista abaixo do top 10 por tempo médio, nunca a POSIÇÃO — todas as empresas
  // selecionadas caem em uma única lista ordenada por compareCompanies.
  const priorityCompanies = useMemo(() => {
    const top10Ids = new Set(
      data
        .filter(c => c.avgViewMinutes !== null)
        .sort((a, b) => (b.avgViewMinutes ?? 0) - (a.avgViewMinutes ?? 0))
        .slice(0, 10)
        .map(c => c.companyId),
    )

    return data
      .filter(c => c.totalPending > 0 || top10Ids.has(c.companyId))
      .sort(compareCompanies)
  }, [data])

  // Vista completa com filtro por classificação
  const allFiltered = useMemo(() => {
    const base = activeFilter === 'all' ? data : data.filter(c => c.classification === activeFilter)
    return [...base].sort(compareCompanies)
  }, [data, activeFilter])

  const counts = useMemo(() =>
    data.reduce<Record<FilterTab, number>>((acc, c) => {
      acc[c.classification] = (acc[c.classification] ?? 0) + 1
      return acc
    }, { all: data.length, red: 0, orange: 0, yellow: 0, green: 0, none: 0 }),
  [data])

  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-slate-700">Ranking de Empresas</h3>
        <p className="text-sm text-slate-400">Nenhum dado disponível para a semana atual.</p>
      </div>
    )
  }

  const pendingCount = data.filter(c => c.totalPending > 0).length

  return (
    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
      {/* Cabeçalho */}
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-700">
            {showAll ? 'Todas as Empresas' : 'Ranking de Empresas Prioritárias'}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {showAll
              ? `${data.length} empresas · ordenadas por pendências e tempo médio`
              : `${priorityCompanies.length} empresas · ${pendingCount} com pendências · top 10 por tempo médio`}
          </p>
        </div>
        <button
          onClick={() => { setShowAll(v => !v); setActiveFilter('all') }}
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
        >
          {showAll ? '← Fila prioritária' : 'Ver todas as empresas'}
        </button>
      </div>

      {/* Filtros (somente na vista completa) */}
      {showAll && (
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
          {FILTER_TABS.map(tab => {
            const count = counts[tab.key] ?? 0
            if (tab.key !== 'all' && count === 0) return null
            return (
              <button
                key={tab.key}
                onClick={() => setActiveFilter(tab.key)}
                className={clsx(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  activeFilter === tab.key
                    ? 'bg-slate-800 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200',
                )}
              >
                {tab.label}
                <span className={clsx(
                  'ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                  activeFilter === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500',
                )}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {/* Tabela */}
      <CompanyTable rows={showAll ? allFiltered : priorityCompanies} />

      {/* Rodapé */}
      {showAll && activeFilter !== 'all' && (
        <div className="border-t border-slate-100 px-5 py-2 text-xs text-slate-400">
          Exibindo {allFiltered.length} de {data.length} empresas
        </div>
      )}
    </div>
  )
}
