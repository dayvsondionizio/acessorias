'use client'

import { Trophy } from 'lucide-react'
import type { FinalizadasColaboradorSemana, FinalizadasDia } from '@/lib/reports/solicitations'

interface Props {
  days: FinalizadasDia[]
  rows: FinalizadasColaboradorSemana[]
  naoMapeadas: number
}

export function SolicitationsCollaboratorWeeklyTable({ days, rows, naoMapeadas }: Props) {
  const currentDayIso = new Date().getDay() // 1 = Seg, ..., 5 = Sex
  const nDays = days.length || 5

  const columnTotals = Array.from({ length: nDays }, (_, i) =>
    rows.reduce((acc, r) => acc + (r.byDay[i] ?? 0), 0),
  )
  const grandTotal = rows.reduce((acc, r) => acc + r.total, 0)

  // Líder de cada dia (todos os empatados) — dias sem dados não têm líder
  const dayMax = Array.from({ length: nDays }, (_, i) =>
    rows.reduce((m, r) => Math.max(m, r.byDay[i] ?? 0), 0),
  )

  // Posição da semana com empate: mesmo Total = mesma posição; a seguinte pula
  // (ex.: dois em 1º -> próximo é 3º). rows já vem ordenado por Total desc.
  const position = (row: FinalizadasColaboradorSemana) => rows.findIndex(r => r.total === row.total) + 1
  const MEDAL: Record<number, { label: string; badge: string; total: string }> = {
    1: { label: "1º", badge: "bg-yellow-50 text-yellow-600", total: "text-yellow-600" },
    2: { label: "2º", badge: "bg-slate-100 text-slate-500", total: "text-slate-500" },
    3: { label: "3º", badge: "bg-orange-50 text-orange-700", total: "text-orange-700" },
  }

  return (
    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4">
        <h3 className="text-sm font-semibold text-slate-700">
          Visão Geral da Semana — Finalizadas por Colaborador
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="px-4 py-3 text-left font-medium text-slate-500 w-44">Colaborador</th>
              {days.map(d => (
                <th key={d.iso} className="px-4 py-3 text-center font-medium text-slate-500">
                  <div>{d.dayLabel}</div>
                  <div className="text-xs text-slate-400 font-normal mt-0.5">
                    {d.iso === currentDayIso ? 'hoje' : ''}
                  </div>
                </th>
              ))}
              <th className="px-4 py-3 text-center font-semibold text-slate-700">Total</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-50">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={nDays + 2} className="px-4 py-8 text-center text-sm text-slate-400">
                  Nenhuma solicitação finalizada por colaborador nesta semana.
                </td>
              </tr>
            ) : (
              rows.map(row => {
                const medal = MEDAL[position(row)]
                return (
                  <tr key={row.name} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {row.name}
                        {medal && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${medal.badge}`}
                            title={`${medal.label} lugar da semana`}
                          >
                            <Trophy className="h-3 w-3" />{medal.label}
                          </span>
                        )}
                      </span>
                    </td>
                    {Array.from({ length: nDays }, (_, i) => {
                      const count = row.byDay[i] ?? 0
                      const leadsDay = count > 0 && count === dayMax[i]
                      return (
                        <td key={i} className="px-4 py-3 text-center tabular-nums">
                          {count > 0 ? (
                            <span
                              className={
                                leadsDay
                                  ? 'inline-flex items-center justify-center rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-bold text-white'
                                  : 'inline-flex items-center justify-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700'
                              }
                              title={leadsDay ? 'Líder do dia' : undefined}
                            >
                              {count}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      )
                    })}
                    <td
                      className={`px-4 py-3 text-center font-semibold tabular-nums ${
                        medal ? medal.total : 'text-slate-800'
                      }`}
                    >
                      {row.total}
                    </td>
                  </tr>
                )
              })
            )}

            {/* Linha de total */}
            <tr className="bg-slate-50 border-t-2 border-slate-200">
              <td className="px-4 py-3 font-bold text-slate-800">Total</td>
              {columnTotals.map((t, i) => (
                <td key={i} className="px-4 py-3 text-center font-bold text-slate-800 tabular-nums">
                  {t > 0 ? t : '—'}
                </td>
              ))}
              <td className="px-4 py-3 text-center font-bold text-blue-700 text-base tabular-nums">
                {grandTotal}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="border-t border-slate-100 px-5 py-2.5 bg-slate-50/50">
        <p className="text-xs text-slate-400">
          Cada solicitação finalizada conta 1 para o colaborador que fez a última mudança de status para Finalizada. Solicitações finalizadas por usuários fora da equipe aparecem como não mapeadas.
        </p>
        {naoMapeadas > 0 && (
          <p className="text-xs text-slate-400 mt-1">Não mapeadas: {naoMapeadas}</p>
        )}
      </div>
    </div>
  )
}
