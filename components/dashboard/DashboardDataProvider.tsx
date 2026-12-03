'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { DashboardSummary, TimerFields } from '@/types/dashboard'
import type { SolicitationsPanorama } from '@/lib/reports/solicitations'

const STATUS_POLL_MS = 20_000  // polling do timer universal (/api/acessorias/status)
const TICK_MS         = 1_000  // só para redesenhar o countdown a cada segundo
const MAX_RANDOM_JITTER_MS = 5_000 // espera aleatória (0-5s) antes de buscar dados quando o contador zera
const FALLBACK_CYCLE_MS = 10 * 60 * 1000 // igual ao CACHE_TTL_MS do backend — usado só se o servidor não devolver um novo computedAt

type SummaryResponse       = DashboardSummary & Partial<TimerFields>
type SolicitationsResponse = SolicitationsPanorama & Partial<TimerFields> & { error?: string }

interface DashboardDataContextValue {
  summary: SummaryResponse | null
  summaryLoading: boolean   // primeira carga
  summarySyncing: boolean   // refresh manual em andamento (localmente, nesta aba)

  solData: SolicitationsResponse | null
  solLoading: boolean       // primeira carga
  solSyncing: boolean       // refresh manual em andamento (localmente, nesta aba)

  online: boolean
  /** Segundos restantes até a próxima atualização, ancorado no servidor. `null` = ainda não sabemos. */
  remainingSeconds: number | null
  /** true se o servidor reporta uma varredura em andamento (de QUALQUER instância/usuário) ou se esta aba disparou um refresh manual. */
  isUpdating: boolean
  refreshAll: () => void
}

const DashboardDataContext = createContext<DashboardDataContextValue | null>(null)

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary]               = useState<SummaryResponse | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [summarySyncing, setSummarySyncing] = useState(false)

  const [solData, setSolData]         = useState<SolicitationsResponse | null>(null)
  const [solLoading, setSolLoading]   = useState(true)
  const [solSyncing, setSolSyncing]   = useState(false)

  const [online, setOnline] = useState(true)

  // ── Timer universal — ancorado no servidor, nunca em Date.now() cru e
  //    nunca contando 10 minutos a partir do carregamento da página. A
  //    fonte canônica é a resposta de /api/acessorias/summary (mesmo
  //    snapshot que /api/acessorias/status lê), não Solicitações. ──────────
  const [nextRefreshAt, setNextRefreshAt]     = useState<string | null>(null)
  const [serverRefreshing, setServerRefreshing] = useState(false)
  const [, setTick] = useState(0) // força re-render a cada segundo para o countdown

  const offsetRef      = useRef(0)              // serverNow - Date.now() — corrige relógio local
  const computedAtRef  = useRef<string | null>(null)
  const zeroFiredRef   = useRef(false)           // evita disparar o refetch de expiração mais de uma vez por ciclo

  /**
   * Aplica os campos de timer de uma resposta (status, summary ou
   * solicitações). `canonical` = true só para respostas que devem pilotar o
   * contador compartilhado (status e summary/Entregas — a mesma fonte que
   * /api/acessorias/status lê). Solicitações corrige apenas o offset de
   * relógio, sem pilotar o contador. Devolve true se o computedAt canônico
   * mudou (sinal de que uma atualização aconteceu, de qualquer origem).
   */
  const applyServerTimer = useCallback((json: Partial<TimerFields> | null | undefined, canonical: boolean): boolean => {
    if (!json) return false
    if (json.serverNow) {
      offsetRef.current = new Date(json.serverNow).getTime() - Date.now()
    }
    if (!canonical) return false

    // computedAt/nextRefreshAt nulos significam "sem snapshot persistido
    // disponível" (ex.: Supabase não configurado, ou a migration ainda não
    // foi aplicada) — NUNCA apagar um valor real já conhecido com um null,
    // e nunca tratar null como "mudou": senão o polling de status ficaria
    // detectando uma "mudança" a cada 20s para sempre nesse cenário,
    // disparando refetch num loop infinito.
    let changed = false
    if (typeof json.computedAt !== 'undefined' && json.computedAt !== null) {
      changed = json.computedAt !== computedAtRef.current
      computedAtRef.current = json.computedAt
    }
    if (typeof json.nextRefreshAt !== 'undefined' && json.nextRefreshAt !== null) {
      setNextRefreshAt(json.nextRefreshAt)
    }
    if (typeof json.refreshing === 'boolean') setServerRefreshing(json.refreshing)
    return changed
  }, [])

  const fetchSummary = useCallback(async (manual: boolean) => {
    if (manual) setSummarySyncing(true)
    try {
      const url = manual ? '/api/acessorias/summary?refresh=1' : '/api/acessorias/summary'
      const res  = await fetch(url, { cache: 'no-store' })
      const json = (await res.json()) as SummaryResponse
      setSummary(json)
      applyServerTimer(json, true)
      setOnline(true)
    } catch {
      setOnline(false)
    } finally {
      setSummaryLoading(false)
      if (manual) setSummarySyncing(false)
    }
  }, [applyServerTimer])

  const fetchSolicitacoes = useCallback(async (manual: boolean) => {
    if (manual) setSolSyncing(true)
    try {
      const url = manual ? '/api/acessorias/solicitacoes?refresh=1' : '/api/acessorias/solicitacoes'
      const res  = await fetch(url, { cache: 'no-store' })
      const json = (await res.json()) as SolicitationsResponse
      setSolData(json)
      applyServerTimer(json, false) // só corrige o offset de relógio — não pilota o contador compartilhado
    } catch {
      setOnline(false)
    } finally {
      setSolLoading(false)
      if (manual) setSolSyncing(false)
    }
  }, [applyServerTimer])

  const refreshAll = useCallback(() => {
    // Pede a atualização forçada — a rota ainda respeita a reserva no banco:
    // se outra instância já estiver varrendo, a resposta volta com os dados
    // antigos e refreshing=true, e o polling de status (Parte 3) cuida de
    // reiniciar o contador em todas as telas quando o computedAt mudar.
    fetchSummary(true)
    fetchSolicitacoes(true)
  }, [fetchSummary, fetchSolicitacoes])

  // Polling do timer universal — nunca chama a API do Acessórias, só lê o
  // snapshot persistido. Detecta atualizações de QUALQUER origem (outro
  // usuário, outra instância) e rebusca os dados sem apagar os antigos.
  const pollStatus = useCallback(async () => {
    try {
      const res  = await fetch('/api/acessorias/status', { cache: 'no-store' })
      const json = (await res.json()) as TimerFields
      const changed = applyServerTimer(json, true)
      if (changed) {
        fetchSummary(false)
        fetchSolicitacoes(false)
      }
    } catch {
      // Silencioso — a próxima rodada de polling tenta de novo.
    }
  }, [applyServerTimer, fetchSummary, fetchSolicitacoes])

  // Novo ciclo começou (nextRefreshAt mudou) — libera o disparo de expiração de novo.
  useEffect(() => {
    zeroFiredRef.current = false
  }, [nextRefreshAt])

  // Configuração de montagem — carga inicial + polling do status. Roda uma
  // única vez (as funções são estáveis); NÃO depende de nextRefreshAt, para
  // não refazer a carga inicial a cada novo ciclo do contador.
  useEffect(() => {
    fetchSummary(false)
    fetchSolicitacoes(false)
    pollStatus()

    const statusInterval = setInterval(pollStatus, STATUS_POLL_MS)
    return () => clearInterval(statusInterval)
  }, [fetchSummary, fetchSolicitacoes, pollStatus])

  // Tick de 1s só para redesenhar o countdown e detectar quando ele zera.
  // Resubscreve a cada novo ciclo (nextRefreshAt muda), sem refazer a carga
  // inicial — só o efeito de zerar é que dispara um novo fetch.
  useEffect(() => {
    const tickInterval = setInterval(() => {
      setTick(t => t + 1)

      if (nextRefreshAt && !zeroFiredRef.current) {
        const remainingMs = new Date(nextRefreshAt).getTime() - (Date.now() + offsetRef.current)
        if (remainingMs <= 0) {
          zeroFiredRef.current = true
          // Espera aleatória (0-5s) antes de buscar — evita que todos os
          // navegadores abertos disparem no mesmo instante (causa do 429
          // que já tivemos). Os dados antigos continuam visíveis enquanto
          // isso; o contador só reinicia quando a atualização terminar.
          const jitter = Math.random() * MAX_RANDOM_JITTER_MS
          setTimeout(() => {
            Promise.allSettled([fetchSummary(false), fetchSolicitacoes(false)]).finally(() => {
              // O contador nunca pode ficar travado em 0:00: reinicia o
              // ciclo (sucesso ou falha) liberando um novo disparo. Se o
              // servidor não devolveu um computedAt novo (ex.: a varredura
              // falhou e a resposta trouxe de volta o snapshot antigo, cujo
              // nextRefreshAt já está no passado), avança o relógio local em
              // um ciclo cheio como fallback — o próximo polling de status
              // corrige assim que houver um computedAt real mais recente.
              zeroFiredRef.current = false
              setNextRefreshAt(prev => {
                if (!prev) return prev
                const stillExpired = new Date(prev).getTime() - (Date.now() + offsetRef.current) <= 0
                return stillExpired
                  ? new Date(Date.now() + offsetRef.current + FALLBACK_CYCLE_MS).toISOString()
                  : prev
              })
            })
          }, jitter)
        }
      }
    }, TICK_MS)

    return () => clearInterval(tickInterval)
  }, [nextRefreshAt, fetchSummary, fetchSolicitacoes])

  const remainingSeconds = nextRefreshAt
    ? Math.max(0, Math.round((new Date(nextRefreshAt).getTime() - (Date.now() + offsetRef.current)) / 1000))
    : null

  const isUpdating = serverRefreshing || summarySyncing || solSyncing

  return (
    <DashboardDataContext.Provider
      value={{
        summary, summaryLoading, summarySyncing,
        solData, solLoading, solSyncing,
        online, remainingSeconds, isUpdating, refreshAll,
      }}
    >
      {children}
    </DashboardDataContext.Provider>
  )
}

export function useDashboardData(): DashboardDataContextValue {
  const ctx = useContext(DashboardDataContext)
  if (!ctx) throw new Error('useDashboardData deve ser usado dentro de DashboardDataProvider')
  return ctx
}
