'use client'

import type { FinalizadasDia } from '@/lib/reports/solicitations'

interface Props {
  data: FinalizadasDia[]
  departments: string[]
}

export function SolicitationsWeeklyTable({ data, departments }: Props) {
  const currentDayIso = new Date().getDay() // 1 = Seg, ..., 5 = Sex
  const totalByDay = (data ?? []).map(d => d.total ?? 0)
  const grandTotal = totalByDay.reduce((a, b) => a + b, 0)

  // Filtra apenas departamentos que têm ao menos 1 solicitação finalizada na semana
  const activeDepts = departments.filter(dept => {
    return (data ?? []).some(d => (d.byDepartment?.[dept] ?? 0) > 0)
  })

  return (
    <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4">
        <h3 className="text-sm font-semibold text-slate-700">
          Visão Geral da Semana — Solicitações Finalizadas por Dia
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="px-4 py-3 text-left font-medium text-slate-500 w-36">Departamento</th>
              {(data ?? []).map(d => (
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
            {activeDepts.length === 0 ? (
              <tr>
                <td colSpan={(data?.length ?? 5) + 2} className="px-4 py-8 text-center text-sm text-slate-400">
                  Nenhuma solicitação finalizada nesta semana.
                </td>
              </tr>
            ) : (
              activeDepts.map(dept => {
                const deptTotals = (data ?? []).map(d => d.byDepartment?.[dept] ?? 0)
                const deptTotal = deptTotals.reduce((a, b) => a + b, 0)

                return (
                  <tr key={dept} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                      {dept}
                    </td>
                    {deptTotals.map((count, i) => (
                      <td key={i} className="px-4 py-3 text-center tabular-nums">
                        {count > 0 ? (
                          <span className="inline-flex items-center justify-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                            {count}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-center font-semibold text-slate-800 tabular-nums">
                      {deptTotal}
                    </td>
                  </tr>
                )
              })
            )}

            {/* Linha de total */}
            <tr className="bg-slate-50 border-t-2 border-slate-200">
              <td className="px-4 py-3 font-bold text-slate-800">Total</td>
              {(data ?? []).map(d => (
                <td key={d.iso} className="px-4 py-3 text-center font-bold text-slate-800 tabular-nums">
                  {d.total > 0 ? d.total : '—'}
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
          * Os totais diários são recalculados a cada ciclo com base na data da última atualização no Acessórias. Caso uma solicitação receba interação posterior, ela passa a ser contabilizada no dia mais recente — o que pode divergir da soma congelada do histórico por colaborador.
        </p>
      </div>
    </div>
  )
}
