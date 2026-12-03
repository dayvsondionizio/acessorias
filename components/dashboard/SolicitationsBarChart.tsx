'use client'

import { getDeptColor } from '@/lib/dashboard/colors'

interface ChartEntry {
  name: string
  value: number
}

interface Props {
  data: ChartEntry[]
  title: string
  emptyLabel?: string
}

export function SolicitationsBarChart({ data, title, emptyLabel = 'Nenhum dado disponível' }: Props) {
  const chartData = data
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR'))

  const max = chartData[0]?.value ?? 1

  if (chartData.length === 0) {
    return (
      <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
        <div className="flex h-40 items-center justify-center text-sm text-slate-400">
          {emptyLabel}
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
          const color = getDeptColor(entry.name, idx)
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
