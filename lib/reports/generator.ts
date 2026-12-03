/**
 * Núcleo de geração de relatórios.
 *
 * Segurança:
 *  - Token da API lido de process.env — nunca logado, nunca exposto
 *  - URL do webhook lida de process.env — nunca logada
 *  - Logs registram apenas status e métricas
 */

import {
  fetchAllCompanies,
  fetchDeliveries,
  type AcessoriasDelivery,
} from '@/lib/acessorias/client'
import { generateExcel, formatDocDate, formatDocDateTime } from './excel'
import { sendReportToDiscord } from './discord'
import { collectSolicitacoesResumo } from './solicitations-block'
import type { ReportOptions, ReportResult, SolicitacoesResumo } from '@/types/reports'

// ---------------------------------------------------------------------------
// Tipos exportados
// ---------------------------------------------------------------------------

export interface CompanyDailyStats {
  companyName:    string
  companyCNPJ:    string
  totalViewed:    number
  totalPending:   number
  avgViewMinutes: number | null
  slowestDoc:     string | null
  maxViewMinutes: number | null
}

export interface CompanyWeeklyStats {
  companyName:    string
  companyCNPJ:    string
  totalViewed:    number
  totalPending:   number
  totalInWeek:    number
  avgViewMinutes: number | null
  slowestDoc:     string | null
  maxViewMinutes: number | null
}

export interface RawDocEntry {
  companyName:     string
  companyCNPJ:     string
  department:      string
  documentName:    string
  deliveryDate:    string       // DD/MM/YYYY
  deliveryDateISO: string       // YYYY-MM-DD
  viewedAt:        string       // DD/MM/YYYY HH:MM ou "—"
  dueDate:         string       // DD/MM/YYYY
  dueDateISO:      string       // YYYY-MM-DD — para cálculo de prazo no relatório de não visualizados
  viewMinutes:     number | null
  isViewed:        boolean
  isToday:         boolean
  inWeek:          boolean
  responsavel:     string       // Config.RespEntrega — para agrupamento por colaborador
}

export interface ReportData {
  type:                'daily' | 'weekly'
  targetDate:          string   // YYYY-MM-DD
  targetDateFormatted: string   // DD/MM/YYYY
  weekStart:           string   // YYYY-MM-DD
  weekEnd:             string   // YYYY-MM-DD
  weekStartFormatted:  string   // DD/MM/YYYY
  weekEndFormatted:    string   // DD/MM/YYYY
  totalCompanies:      number

  // ── Dados diários (EntDtEntrega === targetDate) ───────────────────────────
  totalSentToday:    number
  totalViewedToday:  number
  totalPendingToday: number
  dayByDept:         Record<string, { viewed: number; pending: number; total: number }>
  dayByCompany:      CompanyDailyStats[]
  dayViewedDocs:     RawDocEntry[]
  dayPendingDocs:    RawDocEntry[]
  todayDocs:         RawDocEntry[]  // todos do dia (visualizados + pendentes)

  // ── Dados semanais (weekStart ≤ EntDtEntrega ≤ weekEnd) ──────────────────
  totalSentWeek:  number
  totalViewed:    number
  totalPending:   number
  weekByDept:     Record<string, { viewed: number; pending: number; total: number }>
  weekByCompany:  CompanyWeeklyStats[]
  viewedDocs:     RawDocEntry[]
  pendingDocs:    RawDocEntry[]
  weekDocs:       RawDocEntry[]

  executionTimeMs:         number
  totalCompaniesConsulted: number
  totalCompaniesFailed:    number

  /** Bloco de Solicitações (só relatório diário). null/ausente = sem o bloco. */
  solicitacoes?: SolicitacoesResumo | null
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function fmtYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fmtBR(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d); r.setDate(r.getDate() + n); return r
}

/**
 * Calcula minutos entre o envio real (EntDtFinalizacao) e a visualização (EntLastDH).
 * EntDtEntrega só tem a data (sem hora) — nunca usar como instante de envio.
 */
function calcViewMinutes(sentDH: string | undefined, viewedAtRaw: string | undefined): number | null {
  if (!sentDH || !viewedAtRaw || sentDH.startsWith('0000-00-00')) return null
  try {
    // Aceita "YYYY-MM-DD HH:MM:SS" ou "YYYY-MM-DDTHH:MM:SS"
    const sent   = new Date(sentDH.trim().replace(' ', 'T'))
    const viewed = new Date(viewedAtRaw.trim().replace(' ', 'T'))
    if (isNaN(sent.getTime()) || isNaN(viewed.getTime())) return null
    const diffMs = viewed.getTime() - sent.getTime()
    return diffMs > 0 ? Math.round(diffMs / 60_000) : null
  } catch {
    return null
  }
}

function isSupabaseConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

// ---------------------------------------------------------------------------
// Batch fetch (mesmo padrão do summary route — lotes de 3 + 1500ms)
// ---------------------------------------------------------------------------

const BATCH_SIZE  = 3
const BATCH_DELAY = 1_500
const MAX_RETRIES = 2

async function fetchWithRetry(
  cnpj: string,
  dtInitial: string,
  dtFinal: string,
): Promise<{ deliveries: AcessoriasDelivery[]; failed: boolean }> {
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    try {
      const deliveries = await fetchDeliveries(cnpj, dtInitial, dtFinal)
      return { deliveries, failed: false }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (attempt <= MAX_RETRIES) {
        await sleep(1_000)
        console.warn(`[generator] ${cnpj} tentativa ${attempt} falhou (${msg}), reprocessando…`)
      } else {
        console.error(`[generator] ${cnpj} descartada após ${MAX_RETRIES + 1} tentativas: ${msg}`)
        return { deliveries: [], failed: true }
      }
    }
  }
  return { deliveries: [], failed: true }
}

// ---------------------------------------------------------------------------
// Coleta de dados — busca tudo em um único passe, separa daily/weekly
// ---------------------------------------------------------------------------

// Acumulador interno por empresa (daily)
interface CompanyDailyAcc {
  companyName: string
  companyCNPJ: string
  totalViewed:  number
  totalPending: number
  viewedMins:   number[]
  slowestDoc:   string | null
  maxViewMins:  number | null
}

// Acumulador interno por empresa (weekly)
interface CompanyWeeklyAcc {
  companyName:  string
  companyCNPJ:  string
  totalViewed:  number
  totalPending: number
  totalInWeek:  number
  viewedMins:   number[]
  slowestDoc:   string | null
  maxViewMins:  number | null
}

export async function collectData(
  weekStart: string,
  weekEnd:   string,
  todayStr:  string,
): Promise<Omit<ReportData, 'type' | 'targetDate' | 'targetDateFormatted' | 'weekStartFormatted' | 'weekEndFormatted' | 'executionTimeMs'>> {
  const [sy, sm, sd] = weekStart.split('-').map(Number)
  const [ey, em, ed] = weekEnd.split('-').map(Number)
  const dtInitial = fmtYMD(addDays(new Date(sy, sm - 1, sd), -30))
  const dtFinal   = fmtYMD(addDays(new Date(ey, em - 1, ed), 180))

  console.log(`[generator] janela: ${dtInitial}→${dtFinal} | semana: ${weekStart}→${weekEnd} | hoje: ${todayStr}`)

  const companies = await fetchAllCompanies()
  console.log(`[generator] ${companies.length} empresas ativas`)

  // Contadores semanais
  let totalViewed    = 0
  let totalPending   = 0
  let totalSentWeek  = 0

  // Contadores diários
  let totalSentToday    = 0
  let totalViewedToday  = 0
  let totalPendingToday = 0

  let consultedCount = 0
  let failedCount    = 0

  // Agrupamentos semanais
  const weekByDept: Record<string, { viewed: number; pending: number; total: number }> = {}
  const weekAccMap = new Map<string, CompanyWeeklyAcc>()

  // Agrupamentos diários
  const dayByDept: Record<string, { viewed: number; pending: number; total: number }> = {}
  const dayAccMap = new Map<string, CompanyDailyAcc>()

  // Listas de documentos
  const viewedDocs:    RawDocEntry[] = []
  const pendingDocs:   RawDocEntry[] = []
  const weekDocs:      RawDocEntry[] = []
  const dayViewedDocs: RawDocEntry[] = []
  const dayPendingDocs:RawDocEntry[] = []
  const todayDocs:     RawDocEntry[] = []

  const totalBatches = Math.ceil(companies.length / BATCH_SIZE)

  for (let i = 0; i < companies.length; i += BATCH_SIZE) {
    if (i > 0) await sleep(BATCH_DELAY)

    const batchIndex = Math.floor(i / BATCH_SIZE) + 1
    const batch = companies.slice(i, i + BATCH_SIZE)
    console.log(`[generator] lote ${batchIndex}/${totalBatches}: ${batch.map(c => c.Identificador).join(', ')}`)

    const results = await Promise.all(
      batch.map(c => fetchWithRetry(c.Identificador, dtInitial, dtFinal)),
    )

    for (let j = 0; j < batch.length; j++) {
      const company = batch[j]
      const { deliveries, failed } = results[j]
      consultedCount++
      if (failed) { failedCount++; continue }

      for (const doc of deliveries) {
        if (!doc.EntDtEntrega || doc.EntDtEntrega === '0000-00-00') continue

        const dept        = doc.Config?.DptoNome || 'Outros'
        const isNotViewed = doc.EntGuiaLida?.toLowerCase().includes('ainda') ?? false
        const isViewed    = !isNotViewed
        const inWeek      = doc.EntDtEntrega >= weekStart && doc.EntDtEntrega <= weekEnd
        const isToday     = doc.EntDtEntrega === todayStr
        const docName     = doc.Nome || doc.EntNome || ''
        const viewMins    = isViewed ? calcViewMinutes(doc.EntDtFinalizacao, doc.EntLastDH) : null

        const dueDateISO = (doc.EntDtPrazo ?? '').slice(0, 10).replace(/^0000-00-00$/, '')

        const entry: RawDocEntry = {
          companyName:     company.Razao,
          companyCNPJ:     company.Identificador,
          department:      dept,
          documentName:    docName,
          deliveryDate:    formatDocDate(doc.EntDtEntrega),
          deliveryDateISO: doc.EntDtEntrega,
          viewedAt:        isViewed ? formatDocDateTime(doc.EntLastDH) : '—',
          dueDate:         formatDocDate(doc.EntDtPrazo),
          dueDateISO,
          viewMinutes:     viewMins,
          isViewed,
          isToday,
          inWeek,
          responsavel:     doc.Config?.RespEntrega || doc.RespEntrega || '',
        }

        // ── Semanal ────────────────────────────────────────────────────────
        if (inWeek) {
          totalSentWeek++
          if (!weekByDept[dept]) weekByDept[dept] = { viewed: 0, pending: 0, total: 0 }
          weekByDept[dept].total++

          if (isViewed) {
            totalViewed++
            weekByDept[dept].viewed++
            viewedDocs.push(entry)
          } else {
            totalPending++
            weekByDept[dept].pending++
            pendingDocs.push(entry)
          }
          weekDocs.push(entry)

          // Acumula stats por empresa (semana)
          const cnpjKey = company.Identificador
          if (!weekAccMap.has(cnpjKey)) {
            weekAccMap.set(cnpjKey, {
              companyName: company.Razao, companyCNPJ: cnpjKey,
              totalViewed: 0, totalPending: 0, totalInWeek: 0,
              viewedMins: [], slowestDoc: null, maxViewMins: null,
            })
          }
          const wa = weekAccMap.get(cnpjKey)!
          wa.totalInWeek++
          if (isViewed) {
            wa.totalViewed++
            if (viewMins !== null) {
              wa.viewedMins.push(viewMins)
              if (wa.maxViewMins === null || viewMins > wa.maxViewMins) {
                wa.maxViewMins = viewMins
                wa.slowestDoc  = docName
              }
            }
          } else {
            wa.totalPending++
          }
        }

        // ── Diário ─────────────────────────────────────────────────────────
        if (isToday) {
          totalSentToday++
          if (!dayByDept[dept]) dayByDept[dept] = { viewed: 0, pending: 0, total: 0 }
          dayByDept[dept].total++

          if (isViewed) {
            totalViewedToday++
            dayByDept[dept].viewed++
            dayViewedDocs.push(entry)
          } else {
            totalPendingToday++
            dayByDept[dept].pending++
            dayPendingDocs.push(entry)
          }
          todayDocs.push(entry)

          // Acumula stats por empresa (dia)
          const cnpjKey = company.Identificador
          if (!dayAccMap.has(cnpjKey)) {
            dayAccMap.set(cnpjKey, {
              companyName: company.Razao, companyCNPJ: cnpjKey,
              totalViewed: 0, totalPending: 0,
              viewedMins: [], slowestDoc: null, maxViewMins: null,
            })
          }
          const da = dayAccMap.get(cnpjKey)!
          if (isViewed) {
            da.totalViewed++
            if (viewMins !== null) {
              da.viewedMins.push(viewMins)
              if (da.maxViewMins === null || viewMins > da.maxViewMins) {
                da.maxViewMins = viewMins
                da.slowestDoc  = docName
              }
            }
          } else {
            da.totalPending++
          }
        }
      }
    }
  }

  // Ordena pendentes por prazo
  pendingDocs.sort((a, b) => a.deliveryDateISO.localeCompare(b.deliveryDateISO))

  // Monta ranking por empresa (dia)
  const dayByCompany: CompanyDailyStats[] = Array.from(dayAccMap.values())
    .filter(a => a.totalViewed + a.totalPending > 0)
    .map(a => ({
      companyName:    a.companyName,
      companyCNPJ:    a.companyCNPJ,
      totalViewed:    a.totalViewed,
      totalPending:   a.totalPending,
      avgViewMinutes: a.viewedMins.length > 0
        ? Math.round(a.viewedMins.reduce((s, v) => s + v, 0) / a.viewedMins.length)
        : null,
      slowestDoc:     a.slowestDoc,
      maxViewMinutes: a.maxViewMins,
    }))
    .sort((a, b) => {
      const ta = a.avgViewMinutes ?? -1
      const tb = b.avgViewMinutes ?? -1
      return ta !== tb ? tb - ta : a.companyName.localeCompare(b.companyName)
    })

  // Monta ranking por empresa (semana)
  const weekByCompany: CompanyWeeklyStats[] = Array.from(weekAccMap.values())
    .filter(a => a.totalInWeek > 0)
    .map(a => ({
      companyName:    a.companyName,
      companyCNPJ:    a.companyCNPJ,
      totalViewed:    a.totalViewed,
      totalPending:   a.totalPending,
      totalInWeek:    a.totalInWeek,
      avgViewMinutes: a.viewedMins.length > 0
        ? Math.round(a.viewedMins.reduce((s, v) => s + v, 0) / a.viewedMins.length)
        : null,
      slowestDoc:     a.slowestDoc,
      maxViewMinutes: a.maxViewMins,
    }))
    .sort((a, b) => {
      const ta = a.avgViewMinutes ?? -1
      const tb = b.avgViewMinutes ?? -1
      return ta !== tb ? tb - ta : a.companyName.localeCompare(b.companyName)
    })

  console.log(
    `[generator] diário: visualizados=${totalViewedToday} | pendentes=${totalPendingToday} | total=${totalSentToday}` +
    ` | semanal: visualizados=${totalViewed} | pendentes=${totalPending} | total=${totalSentWeek}` +
    ` | empresas_falha=${failedCount}`
  )

  return {
    weekStart, weekEnd,
    totalCompanies:    companies.length,
    // diário
    totalSentToday, totalViewedToday, totalPendingToday,
    dayByDept, dayByCompany, dayViewedDocs, dayPendingDocs, todayDocs,
    // semanal
    totalSentWeek, totalViewed, totalPending,
    weekByDept, weekByCompany, viewedDocs, pendingDocs, weekDocs,
    totalCompaniesConsulted: consultedCount,
    totalCompaniesFailed:    failedCount,
  }
}

// ---------------------------------------------------------------------------
// Supabase — salva histórico
// ---------------------------------------------------------------------------

interface SaveResult { id: string | null; dbError: string | null }

async function saveToSupabase(
  data: ReportData,
  excelBase64: string,
  filename: string,
): Promise<SaveResult> {
  if (!isSupabaseConfigured()) {
    const msg = 'Supabase não configurado: NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente'
    console.error('[generator:db]', msg)
    return { id: null, dbError: msg }
  }

  console.log('[generator:db] Iniciando salvamento em report_logs')

  const payload = {
    type:                  data.type,
    report_date:           data.targetDate,
    week_start:            data.weekStart,
    week_end:              data.weekEnd,
    total_companies:       data.totalCompanies,
    total_visualized:      data.type === 'daily' ? data.totalViewedToday  : data.totalViewed,
    total_pending:         data.type === 'daily' ? data.totalPendingToday : data.totalPending,
    total_delivered_today: data.totalSentToday,
    total_delivered_week:  data.totalSentWeek,
    generated_by:          'manual',
    execution_time_ms:     data.executionTimeMs,
    excel_filename:        filename,
    discord_sent:          false,
  }

  console.log('[generator:db] Payload (sem excel_data):', JSON.stringify(payload))

  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()

    const row = {
      ...payload,
      department_summary: data.type === 'daily' ? data.dayByDept : data.weekByDept,
      excel_data:         excelBase64,
    }

    const { data: inserted, error } = await supabase
      .from('report_logs')
      .insert(row)
      .select('id')
      .single()

    if (error) {
      const detail = `code=${error.code} | message=${error.message} | details=${error.details} | hint=${error.hint}`
      console.error('[generator:db] Erro no insert:', detail)
      return { id: null, dbError: `Insert falhou: ${detail}` }
    }

    console.log('[generator:db] Insert realizado com sucesso. id:', inserted?.id)

    // Bloco de Solicitações: UPDATE separado e best-effort, depois do insert
    // original (que permanece idêntico). Se a coluna ainda não existir ou o
    // update falhar, o relatório já está salvo — só o bloco fica sem histórico.
    if (inserted?.id && data.solicitacoes) {
      const { error: solErr } = await supabase
        .from('report_logs')
        .update({ solicitations_summary: data.solicitacoes })
        .eq('id', inserted.id)
      if (solErr) console.warn('[generator:db] solicitations_summary não gravado:', solErr.message)
    }

    return { id: inserted?.id ?? null, dbError: null }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[generator:db] Exceção ao chamar Supabase:', msg)
    return { id: null, dbError: `Exceção Supabase: ${msg}` }
  }
}

async function markDiscordSent(reportId: string | null): Promise<void> {
  if (!reportId || !isSupabaseConfigured()) return
  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()
    const { error } = await supabase
      .from('report_logs')
      .update({ discord_sent: true, discord_sent_at: new Date().toISOString() })
      .eq('id', reportId)
    if (error) console.error('[generator:db] Erro ao marcar discord_sent:', error.message)
  } catch (err) {
    console.error('[generator:db] Exceção em markDiscordSent:', err instanceof Error ? err.message : err)
  }
}

async function checkDuplicate(type: string, targetDate: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()
    const { count } = await supabase
      .from('report_logs')
      .select('id', { count: 'exact', head: true })
      .eq('type', type)
      .eq('report_date', targetDate)
    return (count ?? 0) > 0
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Função principal exportada
// ---------------------------------------------------------------------------

export async function generateReport(opts: ReportOptions): Promise<ReportResult> {
  const startTime = Date.now()

  if (!opts.force && opts.sendToDiscord) {
    const isDuplicate = await checkDuplicate(opts.type, opts.targetDate)
    if (isDuplicate) {
      console.log(`[generator] relatório ${opts.type} de ${opts.targetDate} já existe — use force=true para forçar`)
      return {
        success:          false,
        reportId:         null,
        filename:         '',
        excelBase64:      '',
        discordSent:      false,
        duplicateSkipped: true,
        stats: { totalCompanies: 0, totalViewed: 0, totalPending: 0, totalSentToday: 0, totalSentWeek: 0, executionTimeMs: 0, companiesFailed: 0 },
        error: `Relatório ${opts.type} de ${opts.targetDate} já foi enviado. Use force=true para reenviar.`,
      }
    }
  }

  console.log(`[generator] iniciando relatório ${opts.type} — ${opts.targetDate}`)

  try {
    const collected = await collectData(opts.weekStart, opts.weekEnd, opts.targetDate)

    const data: ReportData = {
      ...collected,
      type:                opts.type,
      targetDate:          opts.targetDate,
      targetDateFormatted: fmtBR(opts.targetDate),
      weekStartFormatted:  fmtBR(opts.weekStart),
      weekEndFormatted:    fmtBR(opts.weekEnd),
      executionTimeMs:     Date.now() - startTime,
    }

    // Bloco de Solicitações — só diário, só acrescenta; falha não afeta o resto.
    if (opts.type === 'daily') {
      data.solicitacoes = await collectSolicitacoesResumo(opts.targetDate)
    }

    console.log('[generator] gerando planilha Excel…')
    const excelBuffer = await generateExcel(data)
    const excelBase64 = excelBuffer.toString('base64')

    const filename = opts.type === 'daily'
      ? `Relatorio_Diario_${opts.targetDate.split('-').reverse().join('-')}.xlsx`
      : `Relatorio_Semanal_${opts.weekStart.split('-').reverse().join('-')}_a_${opts.weekEnd.split('-').reverse().join('-')}.xlsx`

    console.log(`[generator] Excel gerado: ${filename} (${Math.round(excelBuffer.length / 1024)}KB)`)

    const { id: reportId, dbError } = await saveToSupabase(data, excelBase64, filename)

    if (dbError) {
      console.error('[generator] Falha ao salvar em report_logs:', dbError)
    }

    let discordSent = false
    if (opts.sendToDiscord) {
      const { sent, error: discordErr } = await sendReportToDiscord(data, excelBuffer, filename)
      discordSent = sent
      if (sent && reportId) await markDiscordSent(reportId)
      if (discordErr) console.warn(`[generator] Discord: ${discordErr}`)
    }

    data.executionTimeMs = Date.now() - startTime
    console.log(`[generator] concluído em ${(data.executionTimeMs / 1000).toFixed(1)}s — discord: ${discordSent} — db: ${dbError ? 'ERRO' : 'ok'}`)

    return {
      success:          true,
      reportId,
      filename,
      excelBase64,
      discordSent,
      duplicateSkipped: false,
      dbSaveError:      dbError ?? undefined,
      stats: {
        totalCompanies:  data.totalCompanies,
        totalViewed:     data.type === 'daily' ? data.totalViewedToday  : data.totalViewed,
        totalPending:    data.type === 'daily' ? data.totalPendingToday : data.totalPending,
        totalSentToday:  data.totalSentToday,
        totalSentWeek:   data.totalSentWeek,
        executionTimeMs: data.executionTimeMs,
        companiesFailed: data.totalCompaniesFailed,
      },
    }

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[generator] erro fatal:', msg)
    return {
      success:          false,
      reportId:         null,
      filename:         '',
      excelBase64:      '',
      discordSent:      false,
      duplicateSkipped: false,
      stats: { totalCompanies: 0, totalViewed: 0, totalPending: 0, totalSentToday: 0, totalSentWeek: 0, executionTimeMs: Date.now() - startTime, companiesFailed: 0 },
      error: msg,
    }
  }
}
