/**
 * GET /api/acessorias/solicitacoes
 *
 * Computa o panorama diário de Solicitações via API REST direta do
 * Acessórias. Token lido exclusivamente de process.env — nunca exposto ao
 * frontend.
 *
 * ?refresh=1  → força bypass do cache in-memory (TTL 10min)
 *
 * Mesmo modelo de sincronização de app/api/acessorias/summary/route.ts:
 * cálculo síncrono dentro da requisição, cache em memória de 10 minutos,
 * sem cron, sem cálculo em segundo plano, sem snapshot em banco.
 */

import { NextResponse } from 'next/server'
import { collectDailyPanorama, type SolicitationsPanorama } from '@/lib/reports/solicitations'

export const dynamic = 'force-dynamic'

const CACHE_TTL_MS = 10 * 60 * 1000 // 10 min — igual ao intervalo do frontend

let _cache: { data: SolicitationsPanorama; ts: number } | null = null

function todayStr(): string {
  return new Intl.DateTimeFormat('sv', {
    timeZone: process.env.TIMEZONE ?? 'America/Recife',
  }).format(new Date())
}

// Mesmos 4 campos de timer universal de /api/acessorias/summary e
// /api/acessorias/status, com o mesmo significado — mas aqui `computedAt`
// vem do cache em memória desta instância (Solicitações não tem snapshot
// persistido com reserva entre instâncias como Entregas), então `refreshing`
// é sempre false: esta rota é síncrona por requisição, nunca há um estado de
// "varredura em andamento" observável de fora dela.
function withTimer<T extends object>(
  payload: T,
  computedAt: string | null,
): T & { computedAt: string | null; nextRefreshAt: string | null; refreshing: boolean; serverNow: string } {
  const nextRefreshAt = computedAt
    ? new Date(new Date(computedAt).getTime() + CACHE_TTL_MS).toISOString()
    : null
  return { ...payload, computedAt, nextRefreshAt, refreshing: false, serverNow: new Date().toISOString() }
}

export async function GET(req: Request): Promise<NextResponse> {
  const params       = new URL(req.url).searchParams
  const forceRefresh = params.get('refresh') === '1'

  const apiToken = process.env.ACESSORIAS_API_TOKEN
  const dateStr  = todayStr()

  if (!apiToken) {
    return NextResponse.json(withTimer({
      date: dateStr,
      totalEmAberto: 0, totalNovas: 0, totalResolvendo: 0, novasHoje: 0,
      cargaByDepartment: [], cargaByResponsavel: [],
      totalFinalizadas: 0, finalizadasByCollaborator: [], finalizadasNaoMapeadas: 0,
      weekStart: '', weekEnd: '',
      finalizadasByDay: [], finalizadasSemanaByDepartment: [], totalFinalizadasSemana: 0,
      finalizadasSemanaByCollaboratorDay: [], finalizadasSemanaNaoMapeadas: 0,
      staleWarning: null,
      error: 'ACESSORIAS_API_TOKEN não configurado no ambiente do servidor.',
    }, null))
  }

  if (!forceRefresh && _cache && (Date.now() - _cache.ts) < CACHE_TTL_MS) {
    return NextResponse.json(withTimer(_cache.data, new Date(_cache.ts).toISOString()), {
      headers: { 'Cache-Control': 'no-store', 'X-Cache': 'HIT' },
    })
  }

  const syncStart = Date.now()

  try {
    console.log(`[solicitacoes] ─── INÍCIO ─── dia: ${dateStr}`)

    const panorama = await collectDailyPanorama(dateStr)

    const totalMs = Date.now() - syncStart
    console.log(`[solicitacoes] ─── CONFERÊNCIA FINAL ─── tempo total: ${(totalMs / 1000).toFixed(1)}s`)
    console.log(`  em aberto: ${panorama.totalEmAberto} (novas: ${panorama.totalNovas} | resolvendo: ${panorama.totalResolvendo})`)
    console.log(`  novas hoje: ${panorama.novasHoje}`)
    console.log(`  finalizadas hoje: ${panorama.totalFinalizadas} (semana: ${panorama.totalFinalizadasSemana})`)
    console.log(`────────────────────────────────────────────────────────────────────`)

    const computedAt = new Date().toISOString()
    _cache = { data: panorama, ts: Date.now() }
    return NextResponse.json(withTimer(panorama, computedAt), {
      headers: {
        'Cache-Control': 'no-store',
        'X-Cache': 'MISS',
        'X-Sync-Ms': String(totalMs),
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[solicitacoes] erro fatal:', msg)

    // Resultado zerado sobrescreveria dados bons — se já existe um panorama
    // bom em cache, ele é devolvido de novo (com o erro sinalizado).
    if (_cache) {
      return NextResponse.json(
        withTimer({ ..._cache.data, error: msg }, new Date(_cache.ts).toISOString()),
        { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'STALE-ON-ERROR' } },
      )
    }

    return NextResponse.json(withTimer({
      date: dateStr,
      totalEmAberto: 0, totalNovas: 0, totalResolvendo: 0, novasHoje: 0,
      cargaByDepartment: [], cargaByResponsavel: [],
      totalFinalizadas: 0, finalizadasByCollaborator: [], finalizadasNaoMapeadas: 0,
      weekStart: '', weekEnd: '',
      finalizadasByDay: [], finalizadasSemanaByDepartment: [], totalFinalizadasSemana: 0,
      finalizadasSemanaByCollaboratorDay: [], finalizadasSemanaNaoMapeadas: 0,
      staleWarning: null,
      error: `Erro ao consultar API: ${msg}`,
    }, null))
  }
}
