/**
 * GET /api/acessorias/summary
 *
 * Computa métricas do dashboard via API REST direta do Acessórias.
 * Token lido exclusivamente de process.env — nunca exposto ao frontend.
 *
 * ?refresh=1  → força nova varredura (ainda respeita a reserva — nunca duas em paralelo)
 * ?debug=1    → loga lista completa de documentos no terminal do servidor
 *
 * Camadas de cache, da mais rápida à mais lenta:
 *   1. Cache em memória da própria instância serverless (10 min).
 *   2. Snapshot persistido em `entregas_snapshot` (Supabase, 10 min) — evita
 *      que múltiplas instâncias Vercel sem memória compartilhada disparem
 *      varreduras completas em paralelo (o que estoura o rate-limit da API
 *      do Acessórias). A atualização é reservada com um UPDATE condicional
 *      por timestamp (`refreshing_at`), que expira sozinho em 5 min mesmo
 *      que a função que a criou tenha morrido — nunca um lock em memória.
 *   3. Varredura real: serial (uma empresa por vez, ver PAUSA_MS), nunca
 *      descarta uma empresa silenciosamente — quem falha entra numa lista
 *      de pendentes e ganha uma única nova chance ao final.
 */

import { NextResponse } from 'next/server'
import {
  fetchAllCompanies,
  fetchDeliveries,
  resetEntregasCounters,
  getEntregasCounters,
  type AcessoriasCompany,
  type AcessoriasDelivery,
} from '@/lib/acessorias/client'
import { getCurrentWeek, getToday, WEEK_DAYS } from '@/lib/date/week'
import type {
  DashboardSummary,
  DepartmentMetric,
  DayMetric,
  CompanyMetric,
  CompanyClassification,
} from '@/types/dashboard'

export const dynamic = 'force-dynamic'

// ---------------------------------------------------------------------------
// Parâmetros de sincronização
//
// Varredura SERIAL (uma empresa por vez) — o rate-limit da API do Acessórias
// é um saldo acumulado, não um limite de requisições/segundo: rajadas
// paralelas disparam cascatas de 429 muito mais caras do que uma pausa fixa
// entre requisições seriais.
//
// Na Vercel, cada requisição pode cair numa instância serverless diferente
// e o cache em memória (`_cache`) NÃO é compartilhado entre elas — por isso
// existe também o snapshot persistido em `entregas_snapshot` (Supabase),
// com uma reserva de atualização por TIMESTAMP (nunca lock em memória: tem
// que sobreviver à morte da função serverless que a criou).
// ---------------------------------------------------------------------------
const CACHE_TTL_MS       = 10 * 60 * 1000  // 10 min — igual ao intervalo do frontend
const RESERVATION_TTL_MS = 5 * 60 * 1000   // reserva de varredura expira sozinha em 5 min
const PAUSA_MS           = 250             // pausa entre empresas na passagem serial
const PAUSA_RETRY_MS     = 1_000           // pausa entre empresas na passagem única de reprocessamento

// ---------------------------------------------------------------------------
// Cache in-memory (por instância — ver snapshot persistido para o caso multi-instância)
// ---------------------------------------------------------------------------
let _cache: { data: DashboardSummary; ts: number } | null = null

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
}

// ---------------------------------------------------------------------------
// Timer universal — os mesmos 4 campos em toda resposta, com o mesmo
// significado do endpoint /api/acessorias/status (que lê só o computed_at
// gravado aqui). O frontend usa isso para ancorar o contador no servidor em
// vez do relógio local de cada navegador.
// ---------------------------------------------------------------------------
function withTimer<T extends object>(
  payload: T,
  computedAt: string | null,
  refreshing: boolean,
): T & { computedAt: string | null; nextRefreshAt: string | null; refreshing: boolean; serverNow: string } {
  const nextRefreshAt = computedAt
    ? new Date(new Date(computedAt).getTime() + CACHE_TTL_MS).toISOString()
    : null
  return { ...payload, computedAt, nextRefreshAt, refreshing, serverNow: new Date().toISOString() }
}

function isRefreshingActive(refreshingAt: string | null): boolean {
  return Boolean(refreshingAt && (Date.now() - new Date(refreshingAt).getTime()) < RESERVATION_TTL_MS)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function fmtYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d); r.setDate(r.getDate() + n); return r
}

// JS weekday (0=Dom) → ISO (1=Seg…7=Dom)
function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const day = new Date(y, m - 1, d).getDay()
  return day === 0 ? 7 : day
}

/**
 * Calcula minutos entre o envio real (EntDtFinalizacao) e a visualização (EntLastDH).
 * EntDtEntrega só tem a data (sem hora) — nunca usar como instante de envio.
 */
function calcViewMinutes(sentDH: string | undefined, lastDH: string | undefined | null): number | null {
  if (!sentDH || !lastDH || sentDH.startsWith('0000-00-00')) return null
  try {
    const sent   = new Date(sentDH.trim().replace(' ', 'T'))
    const viewed = new Date(lastDH.trim().replace(' ', 'T'))
    if (isNaN(sent.getTime()) || isNaN(viewed.getTime())) return null
    const diffMs = viewed.getTime() - sent.getTime()
    return diffMs > 0 ? Math.round(diffMs / 60_000) : null
  } catch {
    return null
  }
}

/** Classifica empresa por tempo médio de visualização usando thresholds configuráveis */
function classifyCompany(avgMinutes: number | null): CompanyClassification {
  if (avgMinutes === null) return 'none'
  const greenMax  = (Number(process.env.VERDE_MAX_HOURS   ?? '12')) * 60
  const yellowMax = (Number(process.env.AMARELO_MAX_HOURS ?? '24')) * 60
  const orangeMax = (Number(process.env.LARANJA_MAX_HOURS ?? '48')) * 60
  if (avgMinutes <= greenMax)  return 'green'
  if (avgMinutes <= yellowMax) return 'yellow'
  if (avgMinutes <= orangeMax) return 'orange'
  return 'red'
}

const CLASSIFICATION_ORDER: Record<CompanyClassification, number> = {
  red: 0, orange: 1, yellow: 2, green: 3, none: 4,
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function GET(req: Request): Promise<NextResponse> {
  const params       = new URL(req.url).searchParams
  const forceRefresh = params.get('refresh') === '1'
  const debugMode    = params.get('debug') === '1'

  const apiToken = process.env.ACESSORIAS_API_TOKEN

  const week     = getCurrentWeek()
  // Usa timezone configurável — essencial em produção (Vercel roda em UTC)
  const todayStr = new Intl.DateTimeFormat('sv', {
    timeZone: process.env.TIMEZONE ?? 'America/Recife',
  }).format(new Date())
  const weekStart = week.start
  const weekEnd   = week.end

  // Janela ampla: segunda-30d até sexta+180d
  const [sy, sm, sd] = weekStart.split('-').map(Number)
  const [ey, em, ed] = weekEnd.split('-').map(Number)
  const dtInitial = fmtYMD(addDays(new Date(sy, sm - 1, sd), -30))
  const dtFinal   = fmtYMD(addDays(new Date(ey, em - 1, ed), 180))

  const emptyBase = {
    weekRange: { start: week.start, end: week.end, label: week.label, labelShort: week.labelShort },
    byDepartment:      [] as DepartmentMetric[],
    todayByDepartment: [] as DepartmentMetric[],
    byDay: WEEK_DAYS.map(wd => ({
      dayLabel: wd.label, dayShort: wd.shortLabel, iso: wd.iso,
      total: 0, viewed: 0, pending: 0, byDepartment: {} as Record<string, number>,
    })) as DayMetric[],
    topCompanies: [] as CompanyMetric[],
    lastSync: new Date().toISOString(),
  }

  if (!apiToken) {
    return NextResponse.json(withTimer({
      ...emptyBase,
      apiConfigured: false,
      dataSource: 'none' as const,
      totalCompanies: 0,
      totalSentToday: 0, totalViewedToday: 0, totalPendingToday: 0,
      totalViewed: 0, totalPending: 0,
      avgViewMinutes: null,
      error: 'ACESSORIAS_API_TOKEN não configurado no ambiente do servidor.',
    } satisfies DashboardSummary, null, false))
  }

  if (!forceRefresh && _cache && (Date.now() - _cache.ts) < CACHE_TTL_MS) {
    const computedAt = new Date(_cache.ts).toISOString()
    return NextResponse.json(
      withTimer({ ..._cache.data, lastSync: computedAt }, computedAt, false),
      { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'HIT' } },
    )
  }

  // ── Varredura completa + agregação — lógica de negócio intacta, só extraída
  //    para uma função para poder ser chamada tanto no caminho sem Supabase
  //    quanto no caminho com snapshot persistido (abaixo). ───────────────────
  async function runScan(): Promise<{ summary: DashboardSummary; totalMs: number }> {
    const syncStart = Date.now()

    console.log(
      `[summary] ─── INÍCIO ─── ` +
      `semana: ${weekStart}→${weekEnd} | janela: ${dtInitial}→${dtFinal} | hoje: ${todayStr} | ` +
      `varredura serial: ${PAUSA_MS}ms entre empresas`
    )

    resetEntregasCounters()

    // ── 1. Empresas ────────────────────────────────────────────────────────
    const companies = await fetchAllCompanies()
    console.log(`[summary] empresas retornadas pela API: ${companies.length}`)

    // ── 2. Acumuladores ────────────────────────────────────────────────────
    let totalViewed       = 0
    let totalPending      = 0
    let totalSentToday    = 0
    let totalViewedToday  = 0
    let totalPendingToday = 0
    let totalRaw          = 0
    let totalSkipped   = 0
    let totalInWeek    = 0

    const deptPending  = new Map<string, number>()
    const deptViewed   = new Map<string, number>()
    const todayByDept  = new Map<string, number>()

    const dayTotals  = new Map<number, number>()
    const dayViewed  = new Map<number, number>()
    const dayPending = new Map<number, number>()
    const dayDepts   = new Map<number, Map<string, number>>()
    for (const wd of WEEK_DAYS) {
      dayTotals.set(wd.iso, 0)
      dayViewed.set(wd.iso, 0)
      dayPending.set(wd.iso, 0)
      dayDepts.set(wd.iso, new Map())
    }

    const compStats = new Map<string, {
      name:       string
      pending:    number
      viewed:     number
      total:      number
      viewMins:   number[]
      maxViewMins: number | null
      slowestDoc: string | null
    }>()

    type DebugDoc = {
      empresa: string; cnpj: string; entId: string
      nome: string; dtEntrega: string; guiaLida: string; dpto: string
      inWeek: boolean; isToday: boolean; isNotViewed: boolean
    }
    const debugDocs: DebugDoc[] = []

    // Processa as entregas já obtidas de UMA empresa, acumulando nas
    // estatísticas globais. Mesma lógica de negócio de sempre — só a forma
    // de obter `deliveries` (serial, com retry no nível de empresa) mudou.
    function processCompanyDeliveries(company: AcessoriasCompany, deliveries: AcessoriasDelivery[]): void {
      const cnpj = company.Identificador

      let skipped      = 0
      let viewed       = 0
      let pending      = 0
      let today        = 0
      let todayViewed  = 0
      let todayPending = 0
      let inWeekCount  = 0
      const localViewMins: number[] = []
      let localMaxViewMins: number | null = null
      let localSlowestDoc: string | null = null

      for (const doc of deliveries) {
        totalRaw++

        if (!doc.EntDtEntrega || doc.EntDtEntrega === '0000-00-00') {
          skipped++; totalSkipped++; continue
        }

        const dept        = doc.Config?.DptoNome || 'Outros'
        const isNotViewed = doc.EntGuiaLida?.toLowerCase().includes('ainda') ?? false
        const inWeek      = doc.EntDtEntrega >= weekStart && doc.EntDtEntrega <= weekEnd
        const isToday     = doc.EntDtEntrega === todayStr

        if (debugMode) {
          debugDocs.push({
            empresa: company.Razao, cnpj,
            entId: doc.Config?.EntID ?? '',
            nome: doc.Nome ?? '',
            dtEntrega: doc.EntDtEntrega,
            guiaLida: doc.EntGuiaLida?.slice(0, 60) ?? '',
            dpto: dept,
            inWeek, isToday, isNotViewed,
          })
        }

        if (inWeek) {
          inWeekCount++; totalInWeek++
          if (isNotViewed) {
            pending++
            deptPending.set(dept, (deptPending.get(dept) ?? 0) + 1)
          } else {
            viewed++
            deptViewed.set(dept, (deptViewed.get(dept) ?? 0) + 1)
            // Acumula tempo de visualização para classificação de empresa
            const vm = calcViewMinutes(doc.EntDtFinalizacao, doc.EntLastDH)
            if (vm !== null) {
              localViewMins.push(vm)
              if (localMaxViewMins === null || vm > localMaxViewMins) {
                localMaxViewMins = vm
                localSlowestDoc  = doc.Nome ?? null
              }
            }
          }
          const iso = isoWeekday(doc.EntDtEntrega)
          if (dayTotals.has(iso)) {
            dayTotals.set(iso, (dayTotals.get(iso) ?? 0) + 1)
            if (isNotViewed) {
              dayPending.set(iso, (dayPending.get(iso) ?? 0) + 1)
            } else {
              dayViewed.set(iso, (dayViewed.get(iso) ?? 0) + 1)
            }
            const dm = dayDepts.get(iso)!
            dm.set(dept, (dm.get(dept) ?? 0) + 1)
          }
        }

        if (isToday) {
          today++
          todayByDept.set(dept, (todayByDept.get(dept) ?? 0) + 1)
          // Métricas diárias: visualizado vs pendente SOMENTE pelo dia
          if (isNotViewed) {
            todayPending++
          } else {
            todayViewed++
          }
        }
      }

      totalViewed       += viewed
      totalPending      += pending
      totalSentToday    += today
      totalViewedToday  += todayViewed
      totalPendingToday += todayPending

      console.log(
        `[summary]   ${cnpj} | raw: ${deliveries.length} | ignorados: ${skipped} | ` +
        `semana: ${inWeekCount} (viz: ${viewed} | aguard: ${pending}) | hoje: ${today}`,
      )

      const existing = compStats.get(cnpj) ?? {
        name: company.Razao, pending: 0, viewed: 0, total: 0,
        viewMins: [] as number[], maxViewMins: null as number | null, slowestDoc: null as string | null,
      }
      existing.pending += pending
      existing.viewed  += viewed
      existing.total   += inWeekCount
      existing.viewMins.push(...localViewMins)
      if (localMaxViewMins !== null && (existing.maxViewMins === null || localMaxViewMins > existing.maxViewMins)) {
        existing.maxViewMins = localMaxViewMins
        existing.slowestDoc  = localSlowestDoc
      }
      compStats.set(cnpj, existing)
    }

    // ── 3. Passagem principal — SERIAL, uma empresa por vez ─────────────────
    // O rate-limit é um saldo acumulado: requisições seriais espaçadas por
    // PAUSA_MS passam limpas; rajadas paralelas disparam cascatas de 429.
    const pendentes: AcessoriasCompany[] = []

    for (let i = 0; i < companies.length; i++) {
      const company = companies[i]
      if (i > 0) await sleep(PAUSA_MS)

      try {
        const deliveries = await fetchDeliveries(company.Identificador, dtInitial, dtFinal)
        processCompanyDeliveries(company, deliveries)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.warn(`[summary] ${company.Identificador} falhou na passagem principal (${msg}) — adicionada à lista de pendentes`)
        pendentes.push(company)
      }
    }

    // ── 3b. Reprocessamento único das pendentes ──────────────────────────────
    // Nunca descarta uma empresa: quem falhou na passagem principal ganha
    // exatamente uma nova chance, serial, com pausa maior entre tentativas.
    const stillFailed: AcessoriasCompany[] = []

    if (pendentes.length > 0) {
      console.warn(`[summary] reprocessando ${pendentes.length} empresa(s) pendente(s)…`)
      for (let i = 0; i < pendentes.length; i++) {
        const company = pendentes[i]
        if (i > 0) await sleep(PAUSA_RETRY_MS)

        try {
          const deliveries = await fetchDeliveries(company.Identificador, dtInitial, dtFinal)
          processCompanyDeliveries(company, deliveries)
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          console.error(`[summary] ${company.Identificador} falhou definitivamente no reprocessamento: ${msg}`)
          stillFailed.push(company)
        }
      }
    }

    // Resultado parcial sobrescreveria dados bons por números errados — nunca.
    if (stillFailed.length > 0) {
      throw new Error(`varredura de entregas incompleta: ${stillFailed.length} empresa(s) sem resposta`)
    }

    // ── 4. Agrupamentos ────────────────────────────────────────────────────

    const allDepts = new Set([...deptPending.keys(), ...deptViewed.keys()])
    const byDepartment: DepartmentMetric[] = Array.from(allDepts)
      .map(name => {
        const p = deptPending.get(name) ?? 0
        const v = deptViewed.get(name) ?? 0
        return { name, pending: p, viewed: v, total: p + v }
      })
      .sort((a, b) => b.pending - a.pending)

    const todayByDepartment: DepartmentMetric[] = Array.from(todayByDept.entries())
      .map(([name, count]) => ({ name, total: count, pending: 0, viewed: 0 }))
      .sort((a, b) => b.total - a.total)

    const byDay: DayMetric[] = WEEK_DAYS.map(wd => {
      const total   = dayTotals.get(wd.iso) ?? 0
      const viewed  = dayViewed.get(wd.iso) ?? 0
      const pending = dayPending.get(wd.iso) ?? 0
      const deptMap = dayDepts.get(wd.iso) ?? new Map<string, number>()
      const byDept: Record<string, number> = {}
      deptMap.forEach((count, dept) => { byDept[dept] = count })
      return { dayLabel: wd.label, dayShort: wd.shortLabel, iso: wd.iso, total, viewed, pending, byDepartment: byDept }
    })

    const topCompanies: CompanyMetric[] = Array.from(compStats.entries())
      .map(([id, v]) => {
        const totalInPeriod = v.total
        const viewRate      = totalInPeriod > 0 ? Math.round((v.viewed / totalInPeriod) * 100) : 0
        const avgViewMinutes = v.viewMins.length > 0
          ? Math.round(v.viewMins.reduce((s, m) => s + m, 0) / v.viewMins.length)
          : null
        const classification = classifyCompany(avgViewMinutes)
        return {
          companyId:      id,
          companyName:    v.name,
          totalViewed:    v.viewed,
          totalPending:   v.pending,
          totalInPeriod,
          viewRate,
          avgViewMinutes,
          maxViewMinutes: v.maxViewMins,
          slowestDoc:     v.slowestDoc,
          classification,
        } satisfies CompanyMetric
      })
      .sort((a, b) => {
        const orderDiff = CLASSIFICATION_ORDER[a.classification] - CLASSIFICATION_ORDER[b.classification]
        if (orderDiff !== 0) return orderDiff
        // Dentro do mesmo grupo: maior tempo médio primeiro
        const aAvg = a.avgViewMinutes ?? -1
        const bAvg = b.avgViewMinutes ?? -1
        return bAvg - aAvg
      })

    const totalMs = Date.now() - syncStart

    // ── Instrumentação — único log de conferência da varredura ──────────────
    const { requests: totalRequests, rateLimited: total429 } = getEntregasCounters()
    const documentosUsados = totalRaw - totalSkipped
    console.log(
      `varredura de entregas concluida em ${totalMs}ms | empresas=${companies.length} | ` +
      `requisicoes=${totalRequests} | erros 429=${total429} | reprocessadas=${pendentes.length} | ` +
      `documentos brutos=${totalRaw} | documentos usados=${documentosUsados}`
    )

    if (debugMode) {
      console.log(`[summary] ─── DOCS HOJE (${totalSentToday}) ───`)
      debugDocs.filter(d => d.isToday).forEach(d =>
        console.log(`  ${d.cnpj} | ${d.dpto} | ${d.dtEntrega} | ${d.guiaLida || '(sem leitura)'} | ${d.nome}`)
      )
      console.log(`[summary] ─── AGUARDANDO SEMANA (${totalPending}) ───`)
      debugDocs.filter(d => d.inWeek && d.isNotViewed).forEach(d =>
        console.log(`  ${d.cnpj} | ${d.dpto} | ${d.dtEntrega} | ${d.guiaLida} | ${d.nome}`)
      )
    }

    const summary: DashboardSummary = {
      apiConfigured: true,
      dataSource: 'entregas',
      totalCompanies: companies.length,
      totalSentToday,
      totalViewedToday,
      totalPendingToday,
      totalViewed,
      totalPending,
      avgViewMinutes: null,
      weekRange: { start: week.start, end: week.end, label: week.label, labelShort: week.labelShort },
      byDepartment,
      todayByDepartment,
      byDay,
      topCompanies,
      lastSync: new Date().toISOString(),
    }

    return { summary, totalMs }
  }

  function zerosResponse(msg?: string): NextResponse {
    return NextResponse.json(withTimer({
      ...emptyBase,
      apiConfigured: true,
      dataSource: 'none' as const,
      totalCompanies: 0,
      totalSentToday: 0, totalViewedToday: 0, totalPendingToday: 0,
      totalViewed: 0, totalPending: 0,
      avgViewMinutes: null,
      ...(msg ? { error: `Erro ao consultar API: ${msg}` } : {}),
    } satisfies DashboardSummary, null, false))
  }

  // ── Varre direto e responde, só com cache em memória (por instância) —
  //    comportamento de sempre, sem proteção multi-instância. Usado quando
  //    Supabase não está configurado, e também como fallback defensivo se a
  //    tabela entregas_snapshot não puder ser lida (ex.: migration ainda não
  //    aplicada). ──────────────────────────────────────────────────────────
  async function runScanDirect(): Promise<NextResponse> {
    try {
      const { summary, totalMs } = await runScan()
      _cache = { data: summary, ts: Date.now() }
      return NextResponse.json(withTimer(summary, summary.lastSync, false), {
        headers: {
          'Cache-Control': 'no-store',
          'X-Cache': 'MISS',
          'X-Sync-Ms': String(totalMs),
          'X-Companies': String(summary.totalCompanies),
        },
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[summary] erro fatal:', msg)

      // Resultado parcial (ou zerado) sobrescreveria dados bons por números
      // errados no dashboard — se já existe um snapshot bom em cache, ele é
      // devolvido de novo (com o erro sinalizado), nunca zeros.
      if (_cache) {
        const computedAt = new Date(_cache.ts).toISOString()
        return NextResponse.json(
          withTimer({ ..._cache.data, lastSync: computedAt, error: msg }, computedAt, false),
          { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'STALE-ON-ERROR' } },
        )
      }
      return zerosResponse(msg)
    }
  }

  if (!supabaseConfigured()) {
    return await runScanDirect()
  }

  // ── Com Supabase: snapshot persistido + reserva por timestamp ───────────
  // Protege contra o problema real de produção: múltiplas instâncias
  // serverless (Vercel) sem cache em memória compartilhado disparando
  // varreduras completas em paralelo, o que estoura o saldo de rate-limit
  // da API do Acessórias já na primeira chamada.
  const { createServiceClient } = await import('@/lib/supabase/server')
  const supabase = createServiceClient()

  type SnapshotRow = { payload: DashboardSummary; computed_at: string; refreshing_at: string | null }

  // `error` presente = tabela/consulta genuinamente indisponível (ex.:
  // migration não aplicada) — nesse caso o snapshot não é utilizável e cai
  // para a varredura direta. `data: null` sem erro não deveria acontecer
  // (a migration semeia a linha única), mas também é tratado como
  // "snapshot indisponível" por segurança.
  let snapshotTableUsable = true
  async function readSnapshotRow(): Promise<SnapshotRow | null> {
    const { data, error } = await supabase
      .from('entregas_snapshot')
      .select('payload, computed_at, refreshing_at')
      .eq('id', 1)
      .maybeSingle()
    if (error) {
      console.error('[summary] erro ao ler entregas_snapshot:', error.message)
      snapshotTableUsable = false
      return null
    }
    return (data as SnapshotRow | null) ?? null
  }

  let snapshotRow: SnapshotRow | null
  try {
    snapshotRow = await readSnapshotRow()
  } catch (err) {
    console.error('[summary] erro inesperado ao ler entregas_snapshot:', err instanceof Error ? err.message : String(err))
    snapshotTableUsable = false
    snapshotRow = null
  }

  if (!snapshotTableUsable) {
    return await runScanDirect()
  }

  const snapshotAgeMs = snapshotRow ? Date.now() - new Date(snapshotRow.computed_at).getTime() : Infinity
  const snapshotFresh = snapshotRow !== null && snapshotAgeMs < CACHE_TTL_MS

  // 2. Snapshot fresco -> devolve imediatamente, NENHUMA chamada à API.
  if (!forceRefresh && snapshotFresh && snapshotRow) {
    _cache = { data: snapshotRow.payload, ts: new Date(snapshotRow.computed_at).getTime() }
    return NextResponse.json(
      withTimer(snapshotRow.payload, snapshotRow.computed_at, isRefreshingActive(snapshotRow.refreshing_at)),
      { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'SUPABASE-HIT' } },
    )
  }

  // 3. Vencido (ou refresh forçado) -> tenta reservar a atualização com um
  //    UPDATE condicional atômico. refreshing_at é um TIMESTAMP, não um lock
  //    em memória — expira sozinho 5 minutos depois, mesmo que a função
  //    serverless que o criou tenha morrido no meio da varredura.
  const reservationCutoffIso = new Date(Date.now() - RESERVATION_TTL_MS).toISOString()
  const nowIso = new Date().toISOString()

  let gotReservation = false
  try {
    const { data: reserved, error: reserveError } = await supabase
      .from('entregas_snapshot')
      .update({ refreshing_at: nowIso })
      .eq('id', 1)
      .or(`refreshing_at.is.null,refreshing_at.lt.${reservationCutoffIso}`)
      .select('id')

    if (reserveError) {
      console.error('[summary] erro ao reservar varredura:', reserveError.message)
    } else {
      gotReservation = Array.isArray(reserved) && reserved.length > 0
    }
  } catch (err) {
    console.error('[summary] erro inesperado ao reservar varredura:', err instanceof Error ? err.message : String(err))
  }

  if (!gotReservation) {
    // Outra instância já está varrendo — devolve o snapshot antigo (mesmo
    // vencido), sem varrer. Nunca duas instâncias varrendo em paralelo.
    if (snapshotRow) {
      console.log('[summary] reserva não obtida — outra instância já está varrendo; devolvendo snapshot vencido')
      return NextResponse.json(
        withTimer(snapshotRow.payload, snapshotRow.computed_at, true),
        { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'SUPABASE-STALE-LOCKED' } },
      )
    }
    // Não deveria acontecer (a migration semeia a linha única), mas por segurança:
    return zerosResponse('Varredura em andamento em outra instância e nenhum snapshot anterior disponível.')
  }

  // 4. Esta instância é a responsável pela varredura.
  let summary: DashboardSummary | null = null
  let totalMs = 0
  let scanErrorMsg: string | null = null
  let newComputedAtIso: string | null = null

  try {
    const result = await runScan()
    summary = result.summary
    totalMs = result.totalMs
  } catch (err) {
    scanErrorMsg = err instanceof Error ? err.message : String(err)
    console.error('[summary] erro fatal:', scanErrorMsg)
  } finally {
    // Libera a reserva SEMPRE — sucesso ou erro — e já grava o novo
    // snapshot quando a varredura deu certo.
    const update: Record<string, unknown> = { refreshing_at: null }
    if (summary) {
      newComputedAtIso = new Date().toISOString()
      update.payload = summary
      update.computed_at = newComputedAtIso
    }
    const { error: releaseError } = await supabase.from('entregas_snapshot').update(update).eq('id', 1)
    if (releaseError) {
      console.error('[summary] erro ao liberar reserva/gravar snapshot:', releaseError.message)
    }
  }

  if (summary) {
    _cache = { data: summary, ts: Date.now() }
    return NextResponse.json(withTimer(summary, newComputedAtIso, false), {
      headers: {
        'Cache-Control': 'no-store',
        'X-Cache': 'MISS',
        'X-Sync-Ms': String(totalMs),
        'X-Companies': String(summary.totalCompanies),
      },
    })
  }

  // Resultado parcial (ou zerado) sobrescreveria dados bons por números
  // errados — devolve o snapshot anterior se existir; zeros só se nunca
  // houve snapshot algum.
  if (snapshotRow) {
    return NextResponse.json(
      withTimer({ ...snapshotRow.payload, error: scanErrorMsg ?? undefined }, snapshotRow.computed_at, false),
      { headers: { 'Cache-Control': 'no-store', 'X-Cache': 'SUPABASE-STALE-ON-ERROR' } },
    )
  }
  return zerosResponse(scanErrorMsg ?? 'erro desconhecido')
}
