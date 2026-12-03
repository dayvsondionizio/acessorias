/**
 * Coleta de Solicitações finalizadas, agregadas por colaborador do escritório.
 *
 * O colaborador "dono" da finalização é identificado pelo comentário em
 * SolInteracoes que efetivamente mudou o status para "Finalizada"
 * (ex: "Mudou o Status: de 'Nova' para 'Finalizada'") — não pelo campo
 * SolUsuarioFinalizador, que frequentemente vem vazio ou pertence ao
 * cliente (usuário externo), não ao colaborador do escritório.
 */

import {
  fetchAllRequests,
  fetchRequestsPage,
  fetchRequestDetail,
  findPagesForDate,
  type AcessoriasRequestListItem,
  type AcessoriasRequestDetail,
} from '@/lib/acessorias/client'
import { getCurrentWeek, WEEK_DAYS } from '@/lib/date/week'
import { addDays, format } from 'date-fns'
import type { DbSolicitacaoBase } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

// Pausas fixas para as chamadas de detalhe (mesmo estilo do resto do projeto)
const DETAIL_BATCH_SIZE  = 3
const DETAIL_BATCH_DELAY = 1_200

// Pausa fixa entre leituras de página ao materializar o bloco de hoje
const BLOCK_PAGE_DELAY = 250

// Idade a partir da qual a base é considerada desatualizada apenas para fins
// de AVISO no dashboard — nunca dispara varredura completa automaticamente.
// A varredura completa é sempre um comando manual (`npm run varredura-completa`).
const FULL_SCAN_WARN_AGE_MS = 24 * 60 * 60 * 1000

// ---------------------------------------------------------------------------
// Lista fixa de colaboradores considerados nesta contagem
// ---------------------------------------------------------------------------

export const COLABORADORES_SOLICITACOES: { nome: string; departamento: string }[] = [
  { nome: 'Jailson Gomes',    departamento: 'Pessoal' },
  { nome: 'Mayara Bezerra',   departamento: 'Pessoal' },
  { nome: 'Adrielly Rafaela', departamento: 'Pessoal' },
  { nome: 'Rayane Rocha',     departamento: 'Pessoal' },
  { nome: 'Camila Nóbrega',   departamento: 'Fiscal' },
  { nome: 'Pedro Lucas',      departamento: 'Fiscal' },
  { nome: 'Alyne Larissa',    departamento: 'Fiscal' },
  { nome: 'Elaine Cristina',  departamento: 'Contábil' },
  { nome: 'Reynald Felipe',   departamento: 'Legalização' },
  { nome: 'Anna Beatriz',     departamento: 'Legalização' },
]

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

function matchCollaborator(rawName: string | null | undefined): string | null {
  if (!rawName) return null
  const n = normalize(rawName)
  if (!n) return null
  const found = COLABORADORES_SOLICITACOES.find(c => {
    const cn = normalize(c.nome)
    return cn.startsWith(n) || n.startsWith(cn)
  })
  return found ? found.nome : null
}

// ---------------------------------------------------------------------------
// Identifica quem finalizou, a partir do histórico de comentários
// ---------------------------------------------------------------------------

function findFinalizador(detail: AcessoriasRequestDetail | null, fallback: string): string | null {
  const interacoes = (detail?.SolInteracoes ?? []).flat()
  // Uma solicitação pode ser finalizada, reaberta e finalizada de novo por
  // outro colaborador — SolInteracoes vem em ordem cronológica ascendente,
  // então a mudança de status que vale é a ÚLTIMA "para 'Finalizada'".
  const changeComments = interacoes.filter(c => /para\s+[\[\]'"]?finalizada[\[\]'"]?/i.test(c.CmtText))
  const lastChange = changeComments[changeComments.length - 1]
  if (lastChange?.CmtUsuario) return lastChange.CmtUsuario
  return fallback || null
}

function parseBRDateToISO(dh: string | undefined): string | null {
  if (!dh) return null
  const m = dh.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

function isoToBRDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

// ---------------------------------------------------------------------------
// Base persistida (Supabase) — subconjunto de campos usado pelo panorama.
// Se o Supabase não estiver configurado, cai para varredura completa a cada
// ciclo (sem persistência) — funciona igual, só mais lento.
// ---------------------------------------------------------------------------

/** Campos de AcessoriasRequestListItem realmente usados pelo cálculo do panorama. */
interface RequestLike {
  SolID:         string
  SolStatus:     string
  SolDHAbertura: string
  SolDHUAt:      string
  SolOfficeResp: string[]
  DptoNome:      string
}

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  )
}

function toBaseRow(r: AcessoriasRequestListItem): DbSolicitacaoBase {
  return {
    sol_id:             r.SolID,
    sol_status:         r.SolStatus,
    sol_dh_abertura:    r.SolDHAbertura ?? null,
    sol_dh_uat:         r.SolDHUAt ?? null,
    sol_dh_finalizacao: r.SolDHFinalizacao ?? null,
    sol_office_resp:    r.SolOfficeResp ?? [],
    dpto_nome:          r.DptoNome ?? null,
    emp_nome:           r.EmpNome ?? null,
    sol_assunto:        r.SolAssunto ?? null,
    updated_at:         new Date().toISOString(),
  }
}

function fromBaseRow(row: DbSolicitacaoBase): RequestLike {
  return {
    SolID:         row.sol_id,
    SolStatus:     row.sol_status,
    SolDHAbertura: row.sol_dh_abertura ?? '',
    SolDHUAt:      row.sol_dh_uat ?? '',
    SolOfficeResp: row.sol_office_resp ?? [],
    DptoNome:      row.dpto_nome ?? '',
  }
}

/**
 * Grava/atualiza linhas na base (upsert por sol_id), em lotes para não
 * exceder o tamanho de payload.
 */
async function upsertBaseRows(
  supabase: SupabaseClient,
  rows: DbSolicitacaoBase[],
): Promise<void> {
  const CHUNK = 500
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from('solicitacoes_base').upsert(chunk, { onConflict: 'sol_id' })
    if (error) console.error('[solicitations] erro ao gravar base (upsert):', error.message)
  }
}

/**
 * Reconcilia as solicitações abertas (Nova/Resolvendo) da base com o estado
 * real no Acessórias. Uma solicitação finalizada/alterada fora do bloco de
 * páginas relido no ciclo ficaria com status antigo na base ("fantasma") e
 * seria contada como aberta. Consulta falha (null/erro) NUNCA altera nem
 * remove a linha — resultado inconclusivo não é tratado como "fechada".
 */
async function reconcileOpenRequests(supabase: SupabaseClient): Promise<void> {
  const { data, error } = await supabase
    .from('solicitacoes_base')
    .select('sol_id, sol_status')
    .in('sol_status', ['Nova', 'Resolvendo'])

  if (error) {
    console.error('[solicitations] reconciliação: erro ao ler abertas da base:', error.message)
    return
  }

  const open = (data ?? []) as Pick<DbSolicitacaoBase, 'sol_id' | 'sol_status'>[]
  const changed: string[] = []
  const failed: string[] = []
  const toUpsert: DbSolicitacaoBase[] = []

  for (let i = 0; i < open.length; i += DETAIL_BATCH_SIZE) {
    const batch = open.slice(i, i + DETAIL_BATCH_SIZE)
    const results = await Promise.allSettled(batch.map(r => fetchRequestDetail(r.sol_id)))

    for (let j = 0; j < batch.length; j++) {
      const res = results[j]
      const detail = res.status === 'fulfilled' ? res.value : null
      if (!detail || !detail.SolStatus || String(detail.SolID) !== String(batch[j].sol_id)) {
        failed.push(batch[j].sol_id)
        continue
      }
      toUpsert.push(toBaseRow(detail))
      if (detail.SolStatus !== batch[j].sol_status) {
        changed.push(`${batch[j].sol_id} (${batch[j].sol_status} -> ${detail.SolStatus})`)
      }
    }

    if (i + DETAIL_BATCH_SIZE < open.length) await sleep(DETAIL_BATCH_DELAY)
  }

  if (toUpsert.length > 0) await upsertBaseRows(supabase, toUpsert)

  console.log(
    `[solicitations] reconciliação: ${open.length} aberta(s) conferida(s) | ` +
    `${changed.length} mudaram de status${changed.length ? `: ${changed.join(', ')}` : ''}` +
    (failed.length ? ` | ${failed.length} consulta(s) sem resposta, mantidas: ${failed.join(', ')}` : ''),
  )
}

export interface BaseRequestsResult {
  rows: RequestLike[]
  /** Cliente Supabase quando há persistência; null no modo sem Supabase. */
  supabase: SupabaseClient | null
  /** Aviso visível no dashboard quando a base persistida está desatualizada — nunca dispara varredura completa. */
  staleWarning: string | null
}

/**
 * Fonte de dados do panorama:
 *   - Supabase não configurado -> varredura completa a cada ciclo (sem persistência;
 *     modo degradado, não usado em produção).
 *   - Caso contrário -> SEMPRE o caminho incremental: busca só o bloco de
 *     páginas da data de hoje (findPagesForDate, busca binária) e faz upsert
 *     desses registros; o panorama é calculado a partir da base inteira, lida
 *     do Supabase. A varredura completa NUNCA é disparada por aqui, mesmo com
 *     a base muito desatualizada ou ausente — isso é sempre um comando manual
 *     (`npm run varredura-completa`, ver scripts/varredura-completa.ts). Se a
 *     base estiver defasada, apenas um aviso é anexado ao panorama.
 */
async function getBaseRequests(dateStr: string): Promise<BaseRequestsResult> {
  if (!supabaseConfigured()) {
    console.log('[solicitations] Supabase não configurado — varredura completa a cada ciclo (sem persistência)')
    return { rows: await fetchAllRequests(), supabase: null, staleWarning: null }
  }

  let supabase: SupabaseClient
  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    supabase = createServiceClient()
  } catch (err) {
    console.error('[solicitations] erro ao inicializar cliente Supabase — varredura completa sem persistência:', err)
    return { rows: await fetchAllRequests(), supabase: null, staleWarning: null }
  }

  let lastFullScanAt: string | null = null
  try {
    const { data: control } = await supabase
      .from('solicitacoes_scan_control')
      .select('last_full_scan_at')
      .eq('id', 1)
      .maybeSingle()
    lastFullScanAt = control?.last_full_scan_at ?? null
  } catch (err) {
    console.error('[solicitations] erro ao ler controle de varredura:', err)
  }

  const staleWarning = ((): string | null => {
    if (!lastFullScanAt) {
      return 'Nenhuma varredura completa registrada ainda — a base pode estar incompleta. Rode "npm run varredura-completa" no terminal.'
    }
    const ageMs = Date.now() - new Date(lastFullScanAt).getTime()
    if (ageMs > FULL_SCAN_WARN_AGE_MS) {
      const dias = Math.floor(ageMs / (24 * 60 * 60 * 1000))
      const dataFmt = new Date(lastFullScanAt).toLocaleDateString('pt-BR', { timeZone: process.env.TIMEZONE ?? 'America/Recife' })
      return `Base desatualizada — última varredura completa há ${dias} dia(s) (${dataFmt}). Rode "npm run varredura-completa" no terminal.`
    }
    return null
  })()

  // ── Sempre incremental: só o bloco de páginas da data de hoje. Nunca cai
  //    para varredura completa, mesmo com base ausente ou muito antiga. ────
  const dataBR = isoToBRDate(dateStr)
  try {
    const pages = await findPagesForDate(dataBR)
    console.log(`[solicitations] varredura incremental — bloco de hoje (${dataBR}): ${pages.length} página(s)`)

    if (pages.length > 0) {
      const updated: AcessoriasRequestListItem[] = []
      for (const p of pages) {
        const data = await fetchRequestsPage(p)
        if (data) updated.push(...data)
        await sleep(BLOCK_PAGE_DELAY)
      }
      if (updated.length > 0) {
        await upsertBaseRows(supabase, updated.map(toBaseRow))
      }
      console.log(`[solicitations] base atualizada com ${updated.length} registro(s) do dia`)
    }
  } catch (err) {
    console.error('[solicitations] erro na varredura incremental (usando base como está):', err)
  }

  // ── Reconcilia abertas com o estado real (elimina "fantasmas") ────────────
  try {
    await reconcileOpenRequests(supabase)
  } catch (err) {
    console.error('[solicitations] erro na reconciliação (usando base como está):', err)
  }

  // ── Lê a base inteira do Supabase (paginado) ──────────────────────────────
  const allRows: RequestLike[] = []
  const PAGE = 1000
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from('solicitacoes_base')
      .select('sol_id, sol_status, sol_dh_abertura, sol_dh_uat, sol_office_resp, dpto_nome')
      .range(from, from + PAGE - 1)

    if (error) {
      console.error('[solicitations] erro ao ler base do Supabase:', error.message)
      break
    }
    if (!data || data.length === 0) break

    allRows.push(...(data as unknown as DbSolicitacaoBase[]).map(fromBaseRow))
    if (data.length < PAGE) break
    from += PAGE
  }

  console.log(`[solicitations] base lida do Supabase: ${allRows.length} solicitações`)
  return { rows: allRows, supabase, staleWarning }
}

// ---------------------------------------------------------------------------
// Tipos exportados
// ---------------------------------------------------------------------------

export interface FinalizedRequestEntry {
  solId:            string
  empresa:          string
  assunto:          string
  departamento:     string
  finalizadoEm:     string   // DD/MM/YYYY HH:MM
  finalizadoEmISO:  string   // YYYY-MM-DD
  colaboradorBruto: string | null
  colaborador:      string | null   // nome da lista fixa, ou null se não reconhecido
}

export interface SolicitationsReportData {
  totalFinalizadas:     number
  byCollaborator:       Record<string, number>
  naoMapeadas:          number
  entries:              FinalizedRequestEntry[]
  totalRequestsScanned: number
}

// ---------------------------------------------------------------------------
// Coleta principal
// ---------------------------------------------------------------------------

export async function collectFinalizedRequests(
  dateStart: string,
  dateEnd:   string,
): Promise<SolicitationsReportData> {
  console.log(`[solicitations] coletando solicitações finalizadas entre ${dateStart} e ${dateEnd}…`)

  const all: AcessoriasRequestListItem[] = await fetchAllRequests()

  const candidatas = all.filter(r => {
    if (r.SolStatus !== 'Finalizada') return false
    const iso = parseBRDateToISO(r.SolDHUAt)
    if (!iso) return false
    return iso >= dateStart && iso <= dateEnd
  })

  console.log(`[solicitations] ${candidatas.length} finalizadas no período (de ${all.length} no histórico total) — buscando detalhes…`)

  const entries: FinalizedRequestEntry[] = []
  const byCollaborator: Record<string, number> = {}
  let naoMapeadas = 0

  let i = 0
  while (i < candidatas.length) {
    const batch = candidatas.slice(i, i + DETAIL_BATCH_SIZE)
    const details = await Promise.all(batch.map(r => fetchRequestDetail(r.SolID)))

    for (let j = 0; j < batch.length; j++) {
      const req    = batch[j]
      const detail = details[j]
      const rawFinalizador = findFinalizador(detail, req.SolUsuarioFinalizador)
      const colaborador    = matchCollaborator(rawFinalizador)

      if (colaborador) {
        byCollaborator[colaborador] = (byCollaborator[colaborador] ?? 0) + 1
      } else {
        naoMapeadas++
      }

      const iso = parseBRDateToISO(req.SolDHUAt) ?? ''
      entries.push({
        solId:            req.SolID,
        empresa:          req.EmpNome,
        assunto:          req.SolAssunto,
        departamento:     req.DptoNome,
        finalizadoEm:     req.SolDHUAt,
        finalizadoEmISO:  iso,
        colaboradorBruto: rawFinalizador,
        colaborador,
      })
    }

    i += batch.length
    if (i < candidatas.length) await sleep(DETAIL_BATCH_DELAY)
  }

  entries.sort((a, b) =>
    (a.colaborador ?? 'zzz').localeCompare(b.colaborador ?? 'zzz') ||
    a.finalizadoEmISO.localeCompare(b.finalizadoEmISO),
  )

  console.log(`[solicitations] concluído: ${entries.length} finalizadas | ${naoMapeadas} sem colaborador da lista mapeado`)

  return {
    totalFinalizadas: entries.length,
    byCollaborator,
    naoMapeadas,
    entries,
    totalRequestsScanned: all.length,
  }
}

// ---------------------------------------------------------------------------
// Panorama diário (dashboard) — Novas / Resolvendo / Finalizadas do dia
//
// Diferente de collectFinalizedRequests (usado nos relatórios semanais, que
// credita a finalização a UM único colaborador — quem mudou o status), aqui
// uma finalizada é creditada a TODOS os colaboradores da lista fixa que
// interagiram (comentaram) na solicitação, cada um contando 1 finalizada.
// ---------------------------------------------------------------------------

export interface NameCount {
  name: string
  count: number
}

export interface ResponsavelCarga {
  name:       string
  novas:      number
  resolvendo: number
  total:      number
}

export interface FinalizadasDia {
  dayLabel: string                      // "Segunda"
  dayShort: string                      // "Seg"
  iso:      number                      // 1..5
  total:    number
  byDepartment: Record<string, number>
}

export interface FinalizadasColaboradorSemana {
  name:  string
  byDay: number[]   // 5 posições: segunda a sexta
  total: number
}

export interface SolicitationsPanorama {
  date:                          string  // YYYY-MM-DD
  totalEmAberto:                 number  // Novas + Resolvendo — situação atual, sem corte de data
  totalNovas:                    number  // status Nova agora (situação atual)
  totalResolvendo:               number  // status Resolvendo agora (situação atual)
  novasHoje:                     number  // abertas hoje (SolDHAbertura = hoje), qualquer status atual
  cargaByDepartment:             ResponsavelCarga[]  // Novas e Resolvendo por departamento
  cargaByResponsavel:            ResponsavelCarga[]  // Novas e Resolvendo por responsável
  totalFinalizadas:              number  // finalizada hoje, pela regra unificada finalizacaoISO(r) === dateStr
  finalizadasByCollaborator:     NameCount[]
  finalizadasNaoMapeadas:        number
  weekStart:                     string
  weekEnd:                       string
  finalizadasByDay:              FinalizadasDia[]
  finalizadasSemanaByDepartment: NameCount[]
  totalFinalizadasSemana:        number
  finalizadasSemanaByCollaboratorDay: FinalizadasColaboradorSemana[]  // semana corrente, só quem tem >= 1
  finalizadasSemanaNaoMapeadas:  number  // finalizadas da semana cujo finalizador não é da lista fixa
  /** Aviso visível quando a base persistida está desatualizada — null se estiver em dia. */
  staleWarning:                  string | null
}

function toNameCountList(counts: Record<string, number>): NameCount[] {
  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'))
}

function addCargaToBuckets(
  reqs: RequestLike[],
  bucket: 'novas' | 'resolvendo',
  deptCounts: Record<string, { novas: number; resolvendo: number }>,
  respCounts: Record<string, { novas: number; resolvendo: number }>,
) {
  for (const r of reqs) {
    const dept = r.DptoNome || 'Sem departamento'
    if (!deptCounts[dept]) deptCounts[dept] = { novas: 0, resolvendo: 0 }
    deptCounts[dept][bucket]++

    const resps = (r.SolOfficeResp ?? []).filter(Boolean)
    if (resps.length === 0) {
      const k = 'Sem responsável'
      if (!respCounts[k]) respCounts[k] = { novas: 0, resolvendo: 0 }
      respCounts[k][bucket]++
    } else {
      for (const raw of resps) {
        const nome = matchCollaborator(raw) ?? raw
        if (!respCounts[nome]) respCounts[nome] = { novas: 0, resolvendo: 0 }
        respCounts[nome][bucket]++
      }
    }
  }
}

function toResponsavelCargaList(counts: Record<string, { novas: number; resolvendo: number }>): ResponsavelCarga[] {
  return Object.entries(counts)
    .map(([name, { novas, resolvendo }]) => ({
      name,
      novas,
      resolvendo,
      total: novas + resolvendo,
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'))
}

/**
 * Colaborador da lista fixa que fez a ÚLTIMA mudança de status para
 * Finalizada (mesma lógica dos relatórios semanais: findFinalizador). Se o
 * autor não é da lista fixa, devolve null — a solicitação fica "não mapeada".
 */
function colaboradorFinalizador(detail: AcessoriasRequestDetail | null): string | null {
  return matchCollaborator(findFinalizador(detail, detail?.SolUsuarioFinalizador ?? ''))
}

// Limite de detalhes buscados por ciclo no preenchimento (único) de dias
// anteriores da semana. Um dia nunca é gravado pela metade: só entra no ciclo
// se couber no que resta do limite — ou se for o primeiro do ciclo, para
// garantir progresso mesmo em dias grandes.
const BACKFILL_DETAILS_PER_CYCLE = 60

/**
 * Apura UM dia: busca o detalhe de cada finalizada do dia (lotes de 3, pausa
 * de 1.200 ms), aplica a regra de contagem e grava em sol_finalizadas_dia. A
 * linha '__TOTAL__' é gravada por último e marca o dia como apurado/congelado.
 * Qualquer detalhe sem resposta aborta sem gravar (counts = null).
 */
export async function apurarDia(
  supabase: SupabaseClient,
  dia:      string,
  doDia:    RequestLike[],
): Promise<{ counts: Record<string, number> | null; naoMapeadas: number; detalhes: number }> {
  const counts: Record<string, number> = {}
  const deptCounts: Record<string, number> = {}
  let naoMapeadas = 0
  let detalhes = 0
  let completo = true
  for (const r of doDia) {
    const dept = r.DptoNome || 'Sem departamento'
    deptCounts[dept] = (deptCounts[dept] ?? 0) + 1
  }

  for (let i = 0; i < doDia.length && completo; i += DETAIL_BATCH_SIZE) {
    const batch = doDia.slice(i, i + DETAIL_BATCH_SIZE)
    const results = await Promise.allSettled(batch.map(r => fetchRequestDetail(r.SolID)))
    detalhes += batch.length
    for (const res of results) {
      const detail = res.status === 'fulfilled' ? res.value : null
      if (!detail) { completo = false; break }   // inconclusivo: não congela o dia
      const nome = colaboradorFinalizador(detail)
      if (nome) counts[nome] = (counts[nome] ?? 0) + 1
      else naoMapeadas++
    }
    if (completo && i + DETAIL_BATCH_SIZE < doDia.length) await sleep(DETAIL_BATCH_DELAY)
  }

  if (!completo) {
    console.warn(`[solicitations] preenchimento de ${dia} incompleto (detalhe sem resposta) — tenta de novo no próximo ciclo`)
    return { counts: null, naoMapeadas, detalhes }
  }

  const nowIso = new Date().toISOString()
  const rows = [
    ...Object.entries(counts).map(([colab, total]) => ({
      dia, colaborador: colab,
      departamento: COLABORADORES_SOLICITACOES.find(c => c.nome === colab)?.departamento ?? null,
      total, updated_at: nowIso,
    })),
    ...Object.entries(deptCounts).map(([dept, total]) => ({
      dia, colaborador: `__DEPTO:${dept}`, departamento: dept, total, updated_at: nowIso,
    })),
    { dia, colaborador: '__NAO_MAPEADAS__', departamento: null, total: naoMapeadas, updated_at: nowIso },
    { dia, colaborador: '__TOTAL__', departamento: null, total: doDia.length, updated_at: nowIso },
  ]
  const { error } = await supabase.from('sol_finalizadas_dia').upsert(rows, { onConflict: 'dia,colaborador' })
  if (error) {
    console.error(`[solicitations] erro ao gravar ${dia} em sol_finalizadas_dia:`, error.message)
    return { counts: null, naoMapeadas, detalhes }
  }
  // Reapuração: remove linhas de colaborador de contagens anteriores (regra antiga)
  const obsoletos = COLABORADORES_SOLICITACOES.map(c => c.nome).filter(n => !(n in counts))
  if (obsoletos.length > 0) {
    const { error: delErr } = await supabase.from('sol_finalizadas_dia').delete().eq('dia', dia).in('colaborador', obsoletos)
    if (delErr) console.error(`[solicitations] erro ao limpar linhas antigas de ${dia}:`, delErr.message)
  }
  console.log(`[solicitations] dia ${dia} preenchido e congelado: ${doDia.length} finalizada(s)`)
  return { counts, naoMapeadas, detalhes }
}

/**
 * Finalizadas por colaborador x dia da semana corrente.
 *   - hoje: vem do cálculo do ciclo;
 *   - dias anteriores: lidos de sol_finalizadas_dia (sem API); dia sem a linha
 *     '__TOTAL__' é preenchido uma vez, a partir da base, e então congelado;
 *   - dias futuros: 0.
 */
async function buildSemanaPorColaborador(
  supabase:   SupabaseClient | null,
  all:        RequestLike[],
  dateStr:    string,
  hojeCounts: Record<string, number>,
  hojeNaoMapeadas: number,
): Promise<{ rows: FinalizadasColaboradorSemana[]; naoMapeadas: number }> {
  const week = getCurrentWeek()
  const dias = WEEK_DAYS.map((_, idx) => format(addDays(week.startDate, idx), 'yyyy-MM-dd'))
  const byDay: Record<string, number[]> = {}
  const add = (nome: string, idx: number, n: number) => {
    if (idx < 0) return
    if (!byDay[nome]) byDay[nome] = [0, 0, 0, 0, 0]
    byDay[nome][idx] += n
  }

  let naoMapeadasSemana = dias.includes(dateStr) ? hojeNaoMapeadas : 0
  for (const [nome, n] of Object.entries(hojeCounts)) add(nome, dias.indexOf(dateStr), n)

  const anteriores = dias.filter(d => d < dateStr)
  if (supabase && anteriores.length > 0) {
    try {
      const { data, error } = await supabase
        .from('sol_finalizadas_dia')
        .select('dia, colaborador, total')
        .in('dia', anteriores)
      if (error) throw new Error(error.message)

      const apurados = new Set<string>()
      for (const row of (data ?? []) as { dia: string; colaborador: string; total: number }[]) {
        if (row.colaborador === '__TOTAL__') apurados.add(row.dia)
        if (row.colaborador === '__NAO_MAPEADAS__') naoMapeadasSemana += row.total
        if (!COLABORADORES_SOLICITACOES.some(c => c.nome === row.colaborador)) continue
        add(row.colaborador, dias.indexOf(row.dia), row.total)
      }

      let orcamento = BACKFILL_DETAILS_PER_CYCLE
      let detalhesBuscados = 0
      for (const dia of anteriores.filter(d => !apurados.has(d))) {
        const doDia = all.filter(r => r.SolStatus === 'Finalizada' && parseBRDateToISO(r.SolDHUAt) === dia)
        if (doDia.length > orcamento && detalhesBuscados > 0) continue

        const res = await apurarDia(supabase, dia, doDia)
        detalhesBuscados += res.detalhes
        orcamento -= doDia.length
        if (!res.counts) continue
        naoMapeadasSemana += res.naoMapeadas
        for (const [nome, n] of Object.entries(res.counts)) add(nome, dias.indexOf(dia), n)
      }
      if (detalhesBuscados > 0) {
        console.log(`[solicitations] preenchimento de dias anteriores: ${detalhesBuscados} detalhe(s) extra(s) neste ciclo`)
      }
    } catch (err) {
      console.error('[solicitations] erro ao montar finalizadas por colaborador (dias anteriores omitidos):', err)
    }
  }

  const rows = Object.entries(byDay)
    .map(([name, days]) => ({ name, byDay: days, total: days.reduce((a, b) => a + b, 0) }))
    .filter(r => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'))
  return { rows, naoMapeadas: naoMapeadasSemana }
}

/** Grava o dia de HOJE (recalculado a cada ciclo). Colaboradores que saíram da contagem vão a 0. */
async function persistHoje(
  supabase: SupabaseClient,
  dateStr: string,
  counts: Record<string, number>,
  naoMapeadas: number,
  totalHoje: number,
  deptCounts: Record<string, number>,
): Promise<void> {
  const nowIso = new Date().toISOString()
  try {
    const { data } = await supabase.from('sol_finalizadas_dia').select('colaborador').eq('dia', dateStr)
    const existentes = ((data ?? []) as { colaborador: string }[]).map(r => r.colaborador)
    const nomes = new Set([
      ...Object.keys(counts),
      ...existentes.filter(n => COLABORADORES_SOLICITACOES.some(c => c.nome === n)),
    ])
    const deptos = new Set([
      ...Object.keys(deptCounts),
      ...existentes.filter(n => n.startsWith('__DEPTO:')).map(n => n.slice('__DEPTO:'.length)),
    ])
    const rows = [
      { dia: dateStr, colaborador: '__TOTAL__', departamento: null, total: totalHoje, updated_at: nowIso },
      { dia: dateStr, colaborador: '__NAO_MAPEADAS__', departamento: null, total: naoMapeadas, updated_at: nowIso },
      ...[...nomes].map(colab => ({
        dia: dateStr, colaborador: colab,
        departamento: COLABORADORES_SOLICITACOES.find(c => c.nome === colab)?.departamento ?? null,
        total: counts[colab] ?? 0, updated_at: nowIso,
      })),
      ...[...deptos].map(dept => ({
        dia: dateStr, colaborador: `__DEPTO:${dept}`, departamento: dept, total: deptCounts[dept] ?? 0, updated_at: nowIso,
      })),
    ]
    const { error } = await supabase.from('sol_finalizadas_dia').upsert(rows, { onConflict: 'dia,colaborador' })
    if (error) console.error('[solicitations] erro ao persistir hoje em sol_finalizadas_dia:', error.message)
  } catch (err) {
    console.error('[solicitations] erro ao persistir hoje em sol_finalizadas_dia:', err)
  }
}

export async function collectDailyPanorama(dateStr: string): Promise<SolicitationsPanorama> {
  console.log(`[solicitations] coletando panorama do dia ${dateStr}…`)

  const { rows: all, supabase, staleWarning } = await getBaseRequests(dateStr)

  // ── Situação atual: Novas e Resolvendo agora, sem corte de data ───────────
  const novasAtual      = all.filter(r => r.SolStatus === 'Nova')
  const resolvendoAtual = all.filter(r => r.SolStatus === 'Resolvendo')

  // ── Carga atual por depto/responsável com Novas e Resolvendo separadas ────
  const deptCargaCounts: Record<string, { novas: number; resolvendo: number }> = {}
  const respCargaCounts: Record<string, { novas: number; resolvendo: number }> = {}
  addCargaToBuckets(novasAtual,      'novas',      deptCargaCounts, respCargaCounts)
  addCargaToBuckets(resolvendoAtual, 'resolvendo', deptCargaCounts, respCargaCounts)

  // ── Novas hoje: abertas no dia (independente do status atual) ────────────
  const novasHoje = all.filter(r => parseBRDateToISO(r.SolDHAbertura) === dateStr)

  // ── Semana corrente para agregações semanais ─────────────────────────────
  const week = getCurrentWeek()
  const weekStart = week.start
  const weekEnd   = week.end

  // ── Finalizadas hoje: status Finalizada e SolDHUAt no dia de hoje ────────
  const finalizadasHoje = all.filter(r =>
    r.SolStatus === 'Finalizada' && parseBRDateToISO(r.SolDHUAt) === dateStr
  )

  const finalizadasHojeDeptMap: Record<string, number> = {}
  for (const r of finalizadasHoje) {
    const dept = r.DptoNome || 'Sem departamento'
    finalizadasHojeDeptMap[dept] = (finalizadasHojeDeptMap[dept] ?? 0) + 1
  }

  // ── Chamadas de detalhe para colaboradores APENAS para hoje ──────────────
  const finalizadasByCollaboratorCounts: Record<string, number> = {}
  let finalizadasNaoMapeadas = 0

  const semDetalhe: RequestLike[] = []
  let i = 0
  while (i < finalizadasHoje.length) {
    const batch = finalizadasHoje.slice(i, i + DETAIL_BATCH_SIZE)
    const results = await Promise.allSettled(batch.map(r => fetchRequestDetail(r.SolID)))

    for (let j = 0; j < batch.length; j++) {
      const res = results[j]
      const detail = res.status === 'fulfilled' ? res.value : null

      // Detalhe sem resposta não é "não mapeada": será reconsultado abaixo
      if (!detail) { semDetalhe.push(batch[j]); continue }

      const nome = colaboradorFinalizador(detail)

      if (nome) {
        finalizadasByCollaboratorCounts[nome] = (finalizadasByCollaboratorCounts[nome] ?? 0) + 1
      } else {
        finalizadasNaoMapeadas++
      }
    }

    i += batch.length
    if (i < finalizadasHoje.length) await sleep(DETAIL_BATCH_DELAY)
  }

  // Nova tentativa, uma a uma, para os detalhes que falharam (ex.: limite de taxa)
  for (const r of semDetalhe) {
    await sleep(DETAIL_BATCH_DELAY)
    const detail = await fetchRequestDetail(r.SolID).catch(() => null)
    const nome = detail ? colaboradorFinalizador(detail) : null
    if (nome) finalizadasByCollaboratorCounts[nome] = (finalizadasByCollaboratorCounts[nome] ?? 0) + 1
    else {
      finalizadasNaoMapeadas++
      if (!detail) console.warn(`[solicitations] detalhe da solicitação ${r.SolID} sem resposta — contada como não mapeada neste ciclo`)
    }
  }

  // ── Persistência de hoje e tabela semanal por colaborador ────────────────
  if (supabase) {
    await persistHoje(supabase, dateStr, finalizadasByCollaboratorCounts, finalizadasNaoMapeadas, finalizadasHoje.length, finalizadasHojeDeptMap)
  }
  const { rows: finalizadasSemanaByCollaboratorDay, naoMapeadas: finalizadasSemanaNaoMapeadas } =
    await buildSemanaPorColaborador(supabase, all, dateStr, finalizadasByCollaboratorCounts, finalizadasNaoMapeadas)

  // ── Agrupamento por dia (Segunda a Sexta), calculado em memória a partir
  //    da mesma listagem já baixada — custo zero de API, sem banco ─────────
  const finalizadasByDay: FinalizadasDia[] = WEEK_DAYS.map((wd, idx) => {
    const dayDate = addDays(week.startDate, idx)
    const dayIsoStr = format(dayDate, 'yyyy-MM-dd')

    // Se for o dia de HOJE: idêntico por construção
    if (dayIsoStr === dateStr) {
      return {
        dayLabel: wd.label,
        dayShort: wd.shortLabel,
        iso: wd.iso,
        total: finalizadasHoje.length,
        byDepartment: finalizadasHojeDeptMap,
      }
    }

    // Dias anteriores ou posteriores na semana: recalculados da listagem sem chamadas extras
    const reqsDia = all.filter(r =>
      r.SolStatus === 'Finalizada' && parseBRDateToISO(r.SolDHUAt) === dayIsoStr
    )
    const byDeptFallback: Record<string, number> = {}
    for (const r of reqsDia) {
      const dept = r.DptoNome || 'Sem departamento'
      byDeptFallback[dept] = (byDeptFallback[dept] ?? 0) + 1
    }

    return {
      dayLabel: wd.label,
      dayShort: wd.shortLabel,
      iso: wd.iso,
      total: reqsDia.length,
      byDepartment: byDeptFallback,
    }
  })

  // Agrupamento por departamento na semana (somando os dias apurados)
  const finalizadasSemanaDeptMap: Record<string, number> = {}
  let totalSemanaCalculado = 0
  for (const fd of finalizadasByDay) {
    totalSemanaCalculado += fd.total
    for (const [dept, cnt] of Object.entries(fd.byDepartment)) {
      finalizadasSemanaDeptMap[dept] = (finalizadasSemanaDeptMap[dept] ?? 0) + cnt
    }
  }

  const panorama: SolicitationsPanorama = {
    date:                          dateStr,
    totalEmAberto:                 novasAtual.length + resolvendoAtual.length,
    totalNovas:                    novasAtual.length,
    totalResolvendo:               resolvendoAtual.length,
    novasHoje:                     novasHoje.length,
    cargaByDepartment:             toResponsavelCargaList(deptCargaCounts),
    cargaByResponsavel:            toResponsavelCargaList(respCargaCounts),
    totalFinalizadas:              finalizadasHoje.length,
    finalizadasByCollaborator:     toNameCountList(finalizadasByCollaboratorCounts),
    finalizadasNaoMapeadas,
    weekStart,
    weekEnd,
    finalizadasByDay,
    finalizadasSemanaByDepartment: toNameCountList(finalizadasSemanaDeptMap),
    totalFinalizadasSemana:        totalSemanaCalculado,
    finalizadasSemanaByCollaboratorDay,
    finalizadasSemanaNaoMapeadas,
    staleWarning,
  }

  console.log(
    `[solicitations] panorama ${dateStr}: em aberto=${panorama.totalEmAberto} ` +
    `(novas=${panorama.totalNovas} | resolvendo=${panorama.totalResolvendo}) | ` +
    `novas hoje=${panorama.novasHoje} | finalizadas hoje=${panorama.totalFinalizadas} ` +
    `(semana=${panorama.totalFinalizadasSemana}) | ` +
    `(${finalizadasNaoMapeadas} sem colaborador mapeado)`,
  )

  return panorama
}
