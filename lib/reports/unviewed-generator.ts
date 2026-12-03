/**
 * Gerador do Relatório de Não Visualizados.
 *
 * Reutiliza collectData() do generator.ts — os mesmos dados que alimentam
 * o dashboard semanal — e filtra apenas os pendingDocs (não lidos).
 * Nenhuma chamada extra à API: mais rápido e sempre consistente com o painel.
 *
 * Server-side only.
 */

import { collectData, type RawDocEntry } from './generator'
import { generateUnviewedExcel } from './unviewed-excel'
import type { ReportResult } from '@/types/reports'

// ---------------------------------------------------------------------------
// Configuração de negócio — espelho do gerar_relatorio_v3.py
// ---------------------------------------------------------------------------

export const COLABORADORES_POR_SETOR: Record<string, string[]> = {
  fiscal:  ['Pedro Lucas', 'Camila Nóbrega'],
  pessoal: ['Mayara Bezerra', 'Adrielly Rafaela', 'Jailson Gomes', 'Rayane Rocha'],
}

// ---------------------------------------------------------------------------
// Tipos exportados
// ---------------------------------------------------------------------------

export interface UnviewedDoc {
  companyName:     string
  companyCNPJ:     string
  department:      string
  sectorCanon:     string
  documentName:    string
  deliveryDate:    string        // DD/MM/YYYY
  deliveryDateISO: string        // YYYY-MM-DD
  dueDate:         string        // DD/MM/YYYY
  dueDateISO:      string        // YYYY-MM-DD
  daysUntilDue:    number | null
  responsavel:     string        // RespEntrega da API
}

export interface ColaboradorGroup {
  name:            string
  sectorCanon:     string
  docs:            UnviewedDoc[]
  companies:       string[]
  minDaysUntilDue: number | null
}

export interface CompanyPriority {
  companyName:     string
  totalDocs:       number
  minDaysUntilDue: number | null
  ordem:           number
}

export interface UnviewedReportData {
  generatedAt:          string   // ISO
  weekStart:            string   // YYYY-MM-DD
  weekEnd:              string   // YYYY-MM-DD
  totalDocs:            number
  totalCompanies:       number
  colaboradores:        ColaboradorGroup[]
  companyPriority:      CompanyPriority[]
  executionTimeMs:      number
  totalCompaniesFailed: number
}

export interface UnviewedReportOptions {
  weekStart:      string   // YYYY-MM-DD — segunda-feira da semana
  weekEnd:        string   // YYYY-MM-DD — hoje (não sexta)
  sendToDiscord?: boolean
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function norm(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

function calcDaysUntilDue(dueDateISO: string): number | null {
  if (!dueDateISO) return null
  try {
    const due   = new Date(dueDateISO + 'T00:00:00')
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return Math.round((due.getTime() - today.getTime()) / 86_400_000)
  } catch {
    return null
  }
}

function sectorCanon(dept: string): string {
  const d = norm(dept)
  if (d.includes('fiscal'))                return 'fiscal'
  if (d.includes('pessoal') || d === 'dp') return 'pessoal'
  if (d.includes('contab'))                return 'contabil'
  return d
}

// ---------------------------------------------------------------------------
// Atribuição de responsável (espelho de escolher_responsavel_por_grupo())
// ---------------------------------------------------------------------------

function escolherResponsavel(responsaveis: string[], setor: string): string {
  const colab     = COLABORADORES_POR_SETOR[setor] ?? []
  const colabNorm = colab.map(n => norm(n))
  const lista     = responsaveis.map(r => r.trim()).filter(Boolean)

  if (colab.length > 0) {
    const contagem: Record<string, number> = {}
    for (const r of lista) {
      const idx = colabNorm.indexOf(norm(r))
      if (idx !== -1) {
        const canonico = colab[idx]
        contagem[canonico] = (contagem[canonico] ?? 0) + 1
      }
    }
    if (Object.keys(contagem).length === 0) return 'A definir (cadastro)'
    const maxQtd    = Math.max(...Object.values(contagem))
    const empatados = Object.entries(contagem)
      .filter(([, q]) => q === maxQtd)
      .map(([n]) => n)
      .sort()
    return empatados[0]
  }

  if (lista.length === 0) return 'Não informado'
  const contagem: Record<string, number> = {}
  for (const r of lista) contagem[r] = (contagem[r] ?? 0) + 1
  const maxQtd = Math.max(...Object.values(contagem))
  return Object.entries(contagem)
    .filter(([, q]) => q === maxQtd)
    .map(([n]) => n)
    .sort()[0]
}

// ---------------------------------------------------------------------------
// Converte RawDocEntry → UnviewedDoc
// ---------------------------------------------------------------------------

function toUnviewedDoc(entry: RawDocEntry): UnviewedDoc {
  return {
    companyName:     entry.companyName,
    companyCNPJ:     entry.companyCNPJ,
    department:      entry.department,
    sectorCanon:     sectorCanon(entry.department),
    documentName:    entry.documentName,
    deliveryDate:    entry.deliveryDate,
    deliveryDateISO: entry.deliveryDateISO,
    dueDate:         entry.dueDate,
    dueDateISO:      entry.dueDateISO,
    daysUntilDue:    calcDaysUntilDue(entry.dueDateISO),
    responsavel:     entry.responsavel,
  }
}

// ---------------------------------------------------------------------------
// Agrupamento por colaborador e prioridade
// ---------------------------------------------------------------------------

function groupByColaborador(docs: UnviewedDoc[]): ColaboradorGroup[] {
  // Passo 1: responsável por (empresa × departamento)
  const groupMap = new Map<string, UnviewedDoc[]>()
  for (const doc of docs) {
    const key = `${doc.companyCNPJ}|||${doc.department}`
    if (!groupMap.has(key)) groupMap.set(key, [])
    groupMap.get(key)!.push(doc)
  }

  const docWithResp: Array<UnviewedDoc & { responsavelContato: string }> = []
  for (const [, gDocs] of groupMap) {
    const setor = gDocs[0].sectorCanon
    const resp  = escolherResponsavel(gDocs.map(d => d.responsavel), setor)
    for (const doc of gDocs) docWithResp.push({ ...doc, responsavelContato: resp })
  }

  // Passo 2: agrupa por responsável de contato
  const colabMap = new Map<string, typeof docWithResp>()
  for (const doc of docWithResp) {
    if (!colabMap.has(doc.responsavelContato)) colabMap.set(doc.responsavelContato, [])
    colabMap.get(doc.responsavelContato)!.push(doc)
  }

  // Passo 3: ordena colaboradores (cadastrados → indefinidos → outros)
  const cadastradosTodos = Object.values(COLABORADORES_POR_SETOR).flat()
  function ordemColab(name: string): [number, string] {
    if (cadastradosTodos.includes(name))        return [0, name]
    if (name.toLowerCase().includes('definir')) return [2, name]
    return [1, name]
  }

  return Array.from(colabMap.entries())
    .map(([name, cdocs]) => {
      const companies = [...new Set(cdocs.map(d => d.companyName))]
      const minDays   = cdocs.reduce<number | null>((acc, d) => {
        if (d.daysUntilDue === null) return acc
        return acc === null ? d.daysUntilDue : Math.min(acc, d.daysUntilDue)
      }, null)
      const sectorOfColab =
        Object.entries(COLABORADORES_POR_SETOR).find(([, names]) => names.includes(name))?.[0]
        ?? cdocs[0]?.sectorCanon
        ?? ''
      return { name, sectorCanon: sectorOfColab, docs: cdocs, companies, minDaysUntilDue: minDays }
    })
    .sort((a, b) => {
      const [oa, na] = ordemColab(a.name)
      const [ob, nb] = ordemColab(b.name)
      return oa !== ob ? oa - ob : na.localeCompare(nb)
    })
}

function buildCompanyPriority(docs: UnviewedDoc[]): CompanyPriority[] {
  const map = new Map<string, { name: string; days: number[]; total: number }>()
  for (const doc of docs) {
    if (!map.has(doc.companyCNPJ)) map.set(doc.companyCNPJ, { name: doc.companyName, days: [], total: 0 })
    const acc = map.get(doc.companyCNPJ)!
    acc.total++
    if (doc.daysUntilDue !== null) acc.days.push(doc.daysUntilDue)
  }

  return Array.from(map.values())
    .map(({ name, days, total }) => ({
      companyName:     name,
      totalDocs:       total,
      minDaysUntilDue: days.length > 0 ? Math.min(...days) : null,
      ordem:           0,
    }))
    .sort((a, b) => {
      const da = a.minDaysUntilDue ?? 9999
      const db = b.minDaysUntilDue ?? 9999
      return da !== db ? da - db : b.totalDocs - a.totalDocs
    })
    .map((c, i) => ({ ...c, ordem: i + 1 }))
}

// ---------------------------------------------------------------------------
// Função principal exportada
// ---------------------------------------------------------------------------

export async function generateUnviewedReport(
  opts: UnviewedReportOptions,
): Promise<ReportResult> {
  const startTime = Date.now()
  const { weekStart, weekEnd } = opts
  const todayStr = weekEnd  // "hoje" é o limite da semana passado pelo route

  console.log(`[unviewed] iniciando — semana ${weekStart} → ${weekEnd}`)
  console.log(`[unviewed] reutilizando collectData() do generator — sem chamadas extras à API`)

  try {
    // Reutiliza exatamente a mesma coleta de dados do dashboard semanal
    const data = await collectData(weekStart, weekEnd, todayStr)

    // pendingDocs já são os não-visualizados da semana — filtro aplicado pelo generator
    const rawPending = data.pendingDocs

    console.log(
      `[unviewed] pendingDocs da semana: ${rawPending.length} | empresas falhas: ${data.totalCompaniesFailed}`
    )

    if (rawPending.length === 0) {
      return {
        success: false, reportId: null, filename: '', excelBase64: '',
        discordSent: false, duplicateSkipped: false,
        stats: {
          totalCompanies: data.totalCompanies, totalViewed: data.totalViewed,
          totalPending: 0, totalSentToday: data.totalSentToday,
          totalSentWeek: data.totalSentWeek,
          executionTimeMs: Date.now() - startTime, companiesFailed: data.totalCompaniesFailed,
        },
        error: 'Nenhum documento não visualizado encontrado na semana atual.',
      }
    }

    // Converte para UnviewedDoc (adiciona sectorCanon e daysUntilDue)
    const docs = rawPending.map(toUnviewedDoc)

    const colaboradores   = groupByColaborador(docs)
    const companyPriority = buildCompanyPriority(docs)
    const companiesWithDocs = new Set(docs.map(d => d.companyCNPJ)).size

    const reportData: UnviewedReportData = {
      generatedAt: new Date().toISOString(),
      weekStart,
      weekEnd,
      totalDocs:            docs.length,
      totalCompanies:       companiesWithDocs,
      colaboradores,
      companyPriority,
      executionTimeMs:      Date.now() - startTime,
      totalCompaniesFailed: data.totalCompaniesFailed,
    }

    console.log('[unviewed] gerando Excel…')
    const excelBuffer = await generateUnviewedExcel(reportData)
    const excelBase64 = excelBuffer.toString('base64')

    const today    = new Date()
    const dateStr  = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`
    const filename = `Nao-Visualizados_${dateStr}.xlsx`

    reportData.executionTimeMs = Date.now() - startTime
    console.log(`[unviewed] concluído em ${(reportData.executionTimeMs / 1000).toFixed(1)}s — ${filename} (${Math.round(excelBuffer.length / 1024)}KB)`)

    return {
      success: true, reportId: null, filename, excelBase64,
      discordSent: false, duplicateSkipped: false,
      stats: {
        totalCompanies:  data.totalCompanies,
        totalViewed:     data.totalViewed,
        totalPending:    docs.length,
        totalSentToday:  data.totalSentToday,
        totalSentWeek:   data.totalSentWeek,
        executionTimeMs: reportData.executionTimeMs,
        companiesFailed: data.totalCompaniesFailed,
      },
    }

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[unviewed] erro fatal:', msg)
    return {
      success: false, reportId: null, filename: '', excelBase64: '',
      discordSent: false, duplicateSkipped: false,
      stats: {
        totalCompanies: 0, totalViewed: 0, totalPending: 0,
        totalSentToday: 0, totalSentWeek: 0,
        executionTimeMs: Date.now() - startTime, companiesFailed: 0,
      },
      error: msg,
    }
  }
}
