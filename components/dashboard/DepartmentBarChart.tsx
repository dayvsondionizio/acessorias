'use client'

import type { DepartmentMetric } from '@/types/dashboard'

interface Props {
  data: DepartmentMetric[]
  mode: 'pending' | 'total'
  title: string
}

const DEPT_COLORS: Record<string, string> = {
  Fiscal:       '#3b82f6',
  Pessoal:      '#22c55e',
  'Contábil':   '#f59e0b',
  'Legalização':'#8b5cf6',
  Financeiro:   '#f97316',
  'Tecnologia e Informação': '#06b6d4',
  Outros:       '#94a3b8',
}

function getColor(name: string, idx: number): string {
  return DEPT_COLORS[name] ?? `hsl(${(idx * 47) % 360}, 65%, 55%)`
}

export function DepartmentBarChart({ data, mode, title }: Props) {
  const chartData = data
    .map(d => ({ name: d.name, value: mode === 'pending' ? d.pending : d.total }))
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value)

  const max = chartData[0]?.value ?? 1

  if (chartData.length === 0) {
    return (
      <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
        <div className="flex h-40 items-center justify-center text-sm text-slate-400">
          Nenhum dado disponível
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
      <div className="space-y-3">
        {chartData.map((entry, idx) => {
          const pct = Math.max(4, Math.round((entry.value / max) * 100))
          const color = getColor(entry.name, idx)
          return (
            <div key={entry.name} className="flex items-center gap-3 min-w-0">
              <div
                className="w-28 flex-shrink-0 truncate text-right text-xs font-medium text-slate-600"
                title={entry.name}
              >
                {entry.name}
              </div>
              <div className="flex-1 h-5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-5 rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
              <div className="w-8 flex-shrink-0 text-right text-xs font-bold tabular-nums text-slate-700">
                {entry.value}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
