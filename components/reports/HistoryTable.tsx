'use client'

import { useState, useEffect, useCallback } from 'react'
import { Download, RefreshCw, Send, CheckCircle2, XCircle, Clock, Loader2, Eye } from 'lucide-react'
import clsx from 'clsx'
import type { ReportLogEntry } from '@/types/reports'

interface HistoryResponse {
  items:              ReportLogEntry[]
  total:              number
  page:               number
  limit:              number
  supabaseConfigured: boolean
  error?:             string
}

interface StatsPopoverProps {
  item: ReportLogEntry
  onClose: () => void
}

function StatsPopover({ item, onClose }: StatsPopoverProps) {
  const dept = item.department_summary as Record<string, number> | null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4" onClick={onClose}>
      <div className="w-80 rounded-xl bg-white shadow-xl p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <p className="font-semibold text-slate-800 text-sm">
            {item.type === 'daily' ? '📊 Relatório Diário' : '📈 Relatório Semanal'}
          </p>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xs">✕</button>
        </div>
        <div className="space-y-1.5 text-sm">
          <Row label="Empresas"    value={item.total_companies}       />
          <Row label="Visualizados" value={item.total_visualized} color="green" />
          <Row label="Pendentes"   value={item.total_pending}   color="red"   />
          <Row label="Hoje"        value={item.total_delivered_today} />
          <Row label="Na semana"   value={item.total_delivered_week}  />
          {item.execution_time_ms && (
            <Row label="Tempo" value={`${(item.execution_time_ms / 1000).toFixed(1)}s`} />
          )}
        </div>
        {dept && Object.keys(dept).length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-2">Por departamento</p>
            {Object.entries(dept).sort((a, b) => (b[1] as number) - (a[1] as number)).map(([k, v]) => (
              <div key={k} className="flex justify-between text-xs text-slate-600 py-0.5">
                <span>{k}</span><span className="font-medium">{String(v)}</span>
              </div>
            ))}
          </div>
        )}
        {item.type === 'daily' && item.solicitations_summary && (
          <div className="mt-3 pt-3 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-2">Solicitações</p>
            <div className="space-y-1 text-sm">
              <Row label="Abertas hoje"     value={item.solicitations_summary.abertas_hoje}     />
              <Row label="Finalizadas hoje" value={item.solicitations_summary.finalizadas_hoje} />
            </div>
            {(item.solicitations_summary.por_colaborador.length > 0 || item.solicitations_summary.nao_mapeadas > 0) && (
              <>
                <p className="text-xs font-medium text-slate-500 mt-3 mb-1">Finalizadas por colaborador</p>
                {item.solicitations_summary.por_colaborador.map(c => (
                  <div key={c.nome} className="flex justify-between text-xs text-slate-600 py-0.5">
                    <span>{c.nome}</span><span className="font-medium">{c.total}</span>
                  </div>
                ))}
                {item.solicitations_summary.nao_mapeadas > 0 && (
                  <div className="flex justify-between text-xs text-slate-600 py-0.5">
                    <span>Não mapeadas</span><span className="font-medium">{item.solicitations_summary.nao_mapeadas}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ label, value, color }: { label: string; value: string | number; color?: 'green' | 'red' }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-500">{label}</span>
      <span className={clsx('font-medium', color === 'green' && 'text-green-600', color === 'red' && 'text-red-600')}>
        {String(value)}
      </span>
    </div>
  )
}

export function HistoryTable() {
  const [data,       setData]       = useState<HistoryResponse | null>(null)
  const [loading,    setLoading]    = useState(true)
  const [page,       setPage]       = useState(1)
  const [typeFilter, setTypeFilter] = useState<'all' | 'daily' | 'weekly'>('all')
  const [resending,  setResending]  = useState<string | null>(null)
  const [popover,    setPopover]    = useState<ReportLogEntry | null>(null)

  const load = useCallback(async (p: number, t: string) => {
    setLoading(true)
    try {
      const type = t === 'all' ? '' : t
      const res  = await fetch(`/api/reports/history?page=${p}&limit=20&type=${type}`)
      const json = await res.json() as HistoryResponse
      setData(json)
    } catch {
      setData({ items: [], total: 0, page: 1, limit: 20, supabaseConfigured: false, error: 'Erro ao carregar' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(page, typeFilter) }, [load, page, typeFilter])

  const handleResend = useCallback(async (id: string) => {
    setResending(id)
    try {
      await fetch(`/api/reports/${id}/resend`, { method: 'POST' })
      load(page, typeFilter)
    } finally {
      setResending(null)
    }
  }, [load, page, typeFilter])

  if (!data?.supabaseConfigured && !loading) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
        <p className="font-medium text-amber-800">Supabase não configurado</p>
        <p className="mt-1 text-sm text-amber-600">
          Configure as variáveis <code className="bg-amber-100 px-1 rounded">NEXT_PUBLIC_SUPABASE_URL</code> e{' '}
          <code className="bg-amber-100 px-1 rounded">SUPABASE_SERVICE_ROLE_KEY</code> para ativar o histórico.
        </p>
      </div>
    )
  }

  const totalPages = data ? Math.ceil(data.total / data.limit) : 1

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex items-center gap-3">
        {(['all', 'daily', 'weekly'] as const).map(t => (
          <button
            key={t}
            onClick={() => { setTypeFilter(t); setPage(1) }}
            className={clsx(
              'rounded-full px-3 py-1 text-xs font-medium transition',
              typeFilter === t
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
            )}
          >
            {t === 'all' ? 'Todos' : t === 'daily' ? 'Diários' : 'Semanais'}
          </button>
        ))}
        <button
          onClick={() => load(page, typeFilter)}
          className="ml-auto text-slate-400 hover:text-slate-600"
        >
          <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
        </button>
      </div>

      {/* Tabela */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Data</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Tipo</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Período</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide">Empresas</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide">Viz.</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide">Pend.</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide">Discord</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase tracking-wide">Origem</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wide">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="py-12 text-center text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
              </td></tr>
            ) : data?.items.length === 0 ? (
              <tr><td colSpan={9} className="py-12 text-center text-slate-400">
                Nenhum relatório encontrado
              </td></tr>
            ) : data?.items.map((item, i) => {
              const date = new Date(item.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
              const period = `${item.week_start.split('-').reverse().join('/')} – ${item.week_end.split('-').reverse().join('/')}`
              return (
                <tr key={item.id} className={clsx('border-b border-slate-100 hover:bg-slate-50', i % 2 === 0 && 'bg-white')}>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{date}</td>
                  <td className="px-4 py-3">
                    <span className={clsx(
                      'rounded-full px-2 py-0.5 text-xs font-medium',
                      item.type === 'daily'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-green-100 text-green-700',
                    )}>
                      {item.type === 'daily' ? 'Diário' : 'Semanal'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{period}</td>
                  <td className="px-4 py-3 text-center font-medium text-slate-700">{item.total_companies}</td>
                  <td className="px-4 py-3 text-center font-medium text-green-600">{item.total_visualized}</td>
                  <td className="px-4 py-3 text-center font-medium text-red-500">{item.total_pending}</td>
                  <td className="px-4 py-3 text-center">
                    {item.discord_sent
                      ? <CheckCircle2 className="h-4 w-4 text-green-500 mx-auto" />
                      : <XCircle      className="h-4 w-4 text-slate-300 mx-auto" />
                    }
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={clsx(
                      'rounded-full px-2 py-0.5 text-xs',
                      item.generated_by === 'manual'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-slate-100 text-slate-500',
                    )}>
                      {item.generated_by === 'manual' ? 'Manual' : 'Auto'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        title="Ver resumo"
                        onClick={() => setPopover(item)}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {item.excel_filename && (
                        <a
                          href={`/api/reports/${item.id}/download`}
                          download
                          title="Baixar Excel"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        title="Reenviar para Discord"
                        onClick={() => handleResend(item.id)}
                        disabled={resending === item.id}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#5865F2] disabled:opacity-40"
                      >
                        {resending === item.id
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <Send    className="h-3.5 w-3.5" />
                        }
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{data?.total ?? 0} relatórios</span>
          <div className="flex gap-1">
            <button
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
              className="rounded px-3 py-1 hover:bg-slate-100 disabled:opacity-40"
            >← Anterior</button>
            <span className="px-2 py-1 text-xs">{page}/{totalPages}</span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}
              className="rounded px-3 py-1 hover:bg-slate-100 disabled:opacity-40"
            >Próximo →</button>
          </div>
        </div>
      )}

      {popover && <StatsPopover item={popover} onClose={() => setPopover(null)} />}
    </div>
  )
}
