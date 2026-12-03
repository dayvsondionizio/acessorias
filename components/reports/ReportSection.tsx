'use client'

import { useState, useCallback } from 'react'
import { BarChart3, TrendingUp, Eye, X, Download, CheckCircle2, AlertTriangle, Loader2, Send } from 'lucide-react'
import { format, startOfWeek, addDays } from 'date-fns'
import clsx from 'clsx'
import type { ReportResult } from '@/types/reports'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayISO(): string { return format(new Date(), 'yyyy-MM-dd') }
function currentWeekStart(): string { return format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd') }
function currentWeekEnd():   string { return format(addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), 4), 'yyyy-MM-dd') }

function downloadBase64(base64: string, filename: string) {
  const byteChars  = atob(base64)
  const byteArrays: number[] = []
  for (let i = 0; i < byteChars.length; i++) byteArrays.push(byteChars.charCodeAt(i))
  const blob = new Blob([new Uint8Array(byteArrays)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

// ---------------------------------------------------------------------------
// Modal para Relatório Diário
// ---------------------------------------------------------------------------

interface DailyModalProps { onClose: () => void }

function DailyModal({ onClose }: DailyModalProps) {
  const [date,          setDate]          = useState(todayISO())
  const [sendDiscord,   setSendDiscord]   = useState(false)
  const [loading,       setLoading]       = useState(false)
  const [result,        setResult]        = useState<ReportResult | null>(null)
  const [errorMsg,      setErrorMsg]      = useState('')

  const handleGenerate = useCallback(async () => {
    setLoading(true); setResult(null); setErrorMsg('')
    try {
      const res = await fetch('/api/reports/daily', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ date, sendToDiscord: sendDiscord, force: true }),
      })
      const json = (await res.json()) as ReportResult
      if (!json.success) throw new Error(json.error ?? 'Erro desconhecido')
      setResult(json)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [date, sendDiscord])

  return (
    <ModalShell title="Relatório Diário" icon={<BarChart3 className="h-5 w-5 text-blue-600" />} onClose={onClose}>
      {!result ? (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Data do relatório</label>
              <input
                type="date"
                value={date}
                max={todayISO()}
                onChange={e => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">Ações</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendDiscord}
                  onChange={e => setSendDiscord(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-sm text-slate-600 flex items-center gap-1">
                  <Send className="h-3.5 w-3.5 text-[#5865F2]" /> Enviar para o Discord
                </span>
              </label>
              {!sendDiscord && (
                <p className="text-xs text-slate-400 ml-6">Apenas gerar o arquivo Excel para download</p>
              )}
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-red-700">{errorMsg}</p>
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button>
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Gerando…</> : 'Gerar Relatório'}
            </button>
          </div>
        </>
      ) : (
        <ReportSuccess result={result} onClose={onClose} onNew={() => setResult(null)} />
      )}
    </ModalShell>
  )
}

// ---------------------------------------------------------------------------
// Modal para Relatório Semanal
// ---------------------------------------------------------------------------

interface WeeklyModalProps { onClose: () => void }

function WeeklyModal({ onClose }: WeeklyModalProps) {
  const [weekStart,   setWeekStart]   = useState(currentWeekStart())
  const [weekEnd,     setWeekEnd]     = useState(currentWeekEnd())
  const [sendDiscord, setSendDiscord] = useState(false)
  const [loading,     setLoading]     = useState(false)
  const [result,      setResult]      = useState<ReportResult | null>(null)
  const [errorMsg,    setErrorMsg]    = useState('')

  const handleGenerate = useCallback(async () => {
    setLoading(true); setResult(null); setErrorMsg('')
    try {
      const res = await fetch('/api/reports/weekly', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ weekStart, weekEnd, sendToDiscord: sendDiscord, force: true }),
      })
      const json = (await res.json()) as ReportResult
      if (!json.success) throw new Error(json.error ?? 'Erro desconhecido')
      setResult(json)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [weekStart, weekEnd, sendDiscord])

  return (
    <ModalShell title="Relatório Semanal" icon={<TrendingUp className="h-5 w-5 text-green-600" />} onClose={onClose}>
      {!result ? (
        <>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Data inicial (segunda)</label>
                <input
                  type="date"
                  value={weekStart}
                  onChange={e => setWeekStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Data final (sexta)</label>
                <input
                  type="date"
                  value={weekEnd}
                  onChange={e => setWeekEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-700">Ações</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendDiscord}
                  onChange={e => setSendDiscord(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-sm text-slate-600 flex items-center gap-1">
                  <Send className="h-3.5 w-3.5 text-[#5865F2]" /> Enviar para o Discord
                </span>
              </label>
              {!sendDiscord && (
                <p className="text-xs text-slate-400 ml-6">Apenas gerar o arquivo Excel para download</p>
              )}
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-red-700">{errorMsg}</p>
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button>
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60"
            >
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Gerando…</> : 'Gerar Relatório'}
            </button>
          </div>
        </>
      ) : (
        <ReportSuccess result={result} onClose={onClose} onNew={() => setResult(null)} />
      )}
    </ModalShell>
  )
}

// ---------------------------------------------------------------------------
// Modal para Relatório de Não Visualizados  ← NOVO
// ---------------------------------------------------------------------------

interface UnviewedModalProps { onClose: () => void }

function UnviewedModal({ onClose }: UnviewedModalProps) {
  const [loading,  setLoading]  = useState(false)
  const [result,   setResult]   = useState<ReportResult | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  // weekEnd = hoje (não sexta), igual à lógica do servidor
  const weekStart = currentWeekStart()
  const weekEnd   = todayISO()
  const weekLabel = `${format(new Date(weekStart + 'T00:00:00'), 'dd/MM')} – ${format(new Date(weekEnd + 'T00:00:00'), 'dd/MM/yyyy')}`

  const handleGenerate = useCallback(async () => {
    setLoading(true); setResult(null); setErrorMsg('')
    try {
      const res = await fetch('/api/reports/unviewed', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    '{}',
      })
      const json = (await res.json()) as ReportResult
      if (!json.success) throw new Error(json.error ?? 'Erro desconhecido')
      setResult(json)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  return (
    <ModalShell
      title="Não Visualizados — Cobrança"
      icon={<Eye className="h-5 w-5 text-amber-600" />}
      onClose={onClose}
    >
      {!result ? (
        <>
          <div className="space-y-4">
            {/* Explicação */}
            <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Gera uma planilha com <strong>um arquivo por colaborador</strong>, listando os documentos
              enviados mas ainda não visualizados pelos clientes — com a mensagem de cobrança pronta
              para copiar.
            </div>

            {/* Semana atual */}
            <div className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500 mb-0.5">Período</p>
              <p className="text-sm font-semibold text-slate-800">{weekLabel}</p>
              <p className="mt-0.5 text-xs text-slate-400">
                Mesma semana exibida no dashboard — documentos entregues e ainda não visualizados.
              </p>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-red-700">{errorMsg}</p>
              </div>
            )}

            {loading && (
              <p className="text-xs text-slate-400 text-center">
                Consultando todas as empresas… pode levar alguns minutos.
              </p>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
              Cancelar
            </button>
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-60"
            >
              {loading
                ? <><Loader2 className="h-4 w-4 animate-spin" />Consultando…</>
                : 'Gerar Planilha'
              }
            </button>
          </div>
        </>
      ) : (
        <ReportSuccess result={result} onClose={onClose} onNew={() => setResult(null)} />
      )}
    </ModalShell>
  )
}

// ---------------------------------------------------------------------------
// Resultado de sucesso
// ---------------------------------------------------------------------------

interface ReportSuccessProps {
  result: ReportResult
  onClose: () => void
  onNew: () => void
}

function ReportSuccess({ result, onClose, onNew }: ReportSuccessProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-50">
          <CheckCircle2 className="h-8 w-8 text-green-600" />
        </div>
        <div>
          <p className="font-semibold text-slate-800">Relatório gerado com sucesso!</p>
          {result.discordSent
            ? <p className="mt-0.5 text-sm text-green-600">✓ Enviado para o Discord</p>
            : <p className="mt-0.5 text-sm text-slate-500">Não foi enviado para o Discord</p>
          }
        </div>
      </div>

      {result.dbSaveError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm font-medium text-amber-800">Histórico não salvo no Supabase</p>
            <p className="mt-0.5 text-xs text-amber-700 break-all">{result.dbSaveError}</p>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-100 bg-slate-50 p-4 text-sm space-y-1">
        <div className="flex justify-between"><span className="text-slate-500">Empresas</span><span className="font-medium">{result.stats.totalCompanies}</span></div>
        <div className="flex justify-between"><span className="text-slate-500">Visualizados</span><span className="font-medium text-green-600">{result.stats.totalViewed}</span></div>
        <div className="flex justify-between"><span className="text-slate-500">Aguardando</span><span className="font-medium text-red-600">{result.stats.totalPending}</span></div>
        <div className="flex justify-between"><span className="text-slate-500">Enviados hoje</span><span className="font-medium">{result.stats.totalSentToday}</span></div>
        <div className="flex justify-between"><span className="text-slate-500">Tempo</span><span className="font-medium text-slate-400">{(result.stats.executionTimeMs / 1000).toFixed(1)}s</span></div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          onClick={() => downloadBase64(result.excelBase64, result.filename)}
          className="flex items-center justify-center gap-2 w-full rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-700 hover:bg-blue-100"
        >
          <Download className="h-4 w-4" />
          Baixar {result.filename}
        </button>
        <div className="flex gap-2">
          <button onClick={onNew} className="flex-1 rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Novo relatório</button>
          <button onClick={onClose} className="flex-1 rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200">Fechar</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shell do modal
// ---------------------------------------------------------------------------

interface ModalShellProps {
  title:    string
  icon:     React.ReactNode
  onClose:  () => void
  children: React.ReactNode
}

function ModalShell({ title, icon, onClose, children }: ModalShellProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            {icon}
            <h2 className="text-base font-semibold text-slate-800">{title}</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Seção principal — exportada para o dashboard
// ---------------------------------------------------------------------------

export function ReportSection() {
  const [modal, setModal] = useState<'daily' | 'weekly' | 'unviewed' | null>(null)

  return (
    <>
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-6 py-4">
          <BarChart3 className="h-5 w-5 text-slate-500" />
          <h2 className="font-semibold text-slate-800">Relatórios</h2>
          <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Manual</span>
        </div>

        <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-3">
          {/* Diário */}
          <button
            onClick={() => setModal('daily')}
            className={clsx(
              'group flex flex-col items-start gap-3 rounded-xl border-2 p-5 text-left transition',
              'border-blue-100 bg-blue-50 hover:border-blue-300 hover:bg-blue-100',
            )}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white group-hover:bg-blue-700">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">Gerar Relatório Diário</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Documentos do dia · Excel + Discord opcional
              </p>
            </div>
          </button>

          {/* Semanal */}
          <button
            onClick={() => setModal('weekly')}
            className={clsx(
              'group flex flex-col items-start gap-3 rounded-xl border-2 p-5 text-left transition',
              'border-green-100 bg-green-50 hover:border-green-300 hover:bg-green-100',
            )}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-600 text-white group-hover:bg-green-700">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">Gerar Relatório Semanal</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Resumo da semana · Excel + Discord opcional
              </p>
            </div>
          </button>

          {/* Não Visualizados ← NOVO */}
          <button
            onClick={() => setModal('unviewed')}
            className={clsx(
              'group flex flex-col items-start gap-3 rounded-xl border-2 p-5 text-left transition',
              'border-amber-100 bg-amber-50 hover:border-amber-300 hover:bg-amber-100',
            )}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-white group-hover:bg-amber-600">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">Não Visualizados — Cobrança</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Pendentes de leitura · Planilha por colaborador + mensagem pronta
              </p>
            </div>
          </button>
        </div>

        <div className="border-t border-slate-100 px-6 py-3">
          <p className="text-xs text-slate-400">
            Relatórios automáticos: <strong>Seg–Qui às 18:00</strong> (diário) · <strong>Sex às 17:00</strong> (semanal) via Cron Job
          </p>
        </div>
      </section>

      {modal === 'daily'    && <DailyModal    onClose={() => setModal(null)} />}
      {modal === 'weekly'   && <WeeklyModal   onClose={() => setModal(null)} />}
      {modal === 'unviewed' && <UnviewedModal onClose={() => setModal(null)} />}
    </>
  )
}
