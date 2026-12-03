/**
 * GET /api/acessorias/debug?date=YYYY-MM-DD
 *
 * Rota de diagnóstico — lista todos os documentos considerados para uma data
 * específica com classificação completa por documento.
 *
 * Útil para investigar divergências entre o portal e o dashboard.
 *
 * Parâmetros:
 *   date   = YYYY-MM-DD (obrigatório — data de EntDtEntrega a inspecionar)
 *   secret = valor de CRON_SECRET (obrigatório se CRON_SECRET estiver configurado)
 *
 * Retorna:
 *   - Resumo: enviados / pendentes / visualizados no dia
 *   - Detalhe por documento: empresa, CNPJ, EntId, EntNome, EntDtEntrega,
 *                             EntGuiaLida, EntLastDH, dpto, classificação
 *   - Empresas consultadas, com erro, ignoradas
 *   - Documentos brutos / válidos / ignorados (e motivo)
 */

import { NextResponse } from 'next/server'
import { fetchAllCompanies, fetchDeliveries, type AcessoriasDelivery } from '@/lib/acessorias/client'

export const dynamic     = 'force-dynamic'
export const maxDuration = 300

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function fmtYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

type DocClass = 'enviado_hoje' | 'pendente_hoje' | 'visualizado_hoje' | 'ignorado'

interface DocDetail {
  empresa:        string
  cnpj:           string
  entId:          string
  entNome:        string
  entDtEntrega:   string
  entGuiaLida:    string
  entLastDH:      string
  dpto:           string
  classificacao:  DocClass
  motivo_ignore?: string
}

interface CompanyResult {
  cnpj:       string
  razao:      string
  status:     'ok' | 'erro'
  rawDocs:    number
  validDocs:  number
  errorMsg?:  string
}

export async function GET(req: Request): Promise<NextResponse> {
  // Verifica secret
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const paramSecret = new URL(req.url).searchParams.get('secret') ?? ''
    const headerAuth  = req.headers.get('Authorization') ?? ''
    if (paramSecret !== cronSecret && headerAuth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized — informe ?secret=CRON_SECRET' }, { status: 401 })
    }
  }

  const params     = new URL(req.url).searchParams
  const targetDate = params.get('date') ?? ''

  if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return NextResponse.json({
      error: 'Parâmetro ?date=YYYY-MM-DD obrigatório',
    }, { status: 400 })
  }

  const apiToken = process.env.ACESSORIAS_API_TOKEN
  if (!apiToken) {
    return NextResponse.json({ error: 'ACESSORIAS_API_TOKEN não configurado' }, { status: 503 })
  }

  // Janela de busca: targetDate -7 a +7 dias
  const [y, m, d] = targetDate.split('-').map(Number)
  const base       = new Date(y, m - 1, d)
  const dtInitial  = fmtYMD(new Date(base.getFullYear(), base.getMonth(), base.getDate() - 7))
  const dtFinal    = fmtYMD(new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7))

  const startMs = Date.now()

  try {
    const companies = await fetchAllCompanies()

    const docs:       DocDetail[]      = []
    const compResults: CompanyResult[] = []

    let totalRaw        = 0
    let totalValid      = 0
    let totalIgnored    = 0
    let enviadosHoje    = 0
    let pendentesHoje   = 0
    let visualizadosHoje = 0
    let companiesOk     = 0
    let companiesError  = 0

    const BATCH_SIZE  = 3
    const BATCH_DELAY = 1_500

    for (let i = 0; i < companies.length; i += BATCH_SIZE) {
      if (i > 0) await sleep(BATCH_DELAY)

      const batch = companies.slice(i, i + BATCH_SIZE)

      const results = await Promise.all(
        batch.map(async (company) => {
          try {
            const deliveries = await fetchDeliveries(company.Identificador, dtInitial, dtFinal)
            return { company, deliveries, error: null }
          } catch (err) {
            return { company, deliveries: [] as AcessoriasDelivery[], error: err instanceof Error ? err.message : String(err) }
          }
        }),
      )

      for (const { company, deliveries, error } of results) {
        const cnpj = company.Identificador

        if (error) {
          companiesError++
          compResults.push({ cnpj, razao: company.Razao, status: 'erro', rawDocs: 0, validDocs: 0, errorMsg: error })
          continue
        }

        companiesOk++
        totalRaw += deliveries.length
        let compValid = 0

        for (const doc of deliveries) {
          // ── Validação básica ────────────────────────────────────────────
          if (!doc.EntDtEntrega || doc.EntDtEntrega === '0000-00-00') {
            totalIgnored++
            docs.push({
              empresa:       company.Razao,
              cnpj,
              entId:         doc.Config?.EntID ?? '',
              entNome:       doc.Nome ?? doc.EntNome ?? '',
              entDtEntrega:  doc.EntDtEntrega ?? '',
              entGuiaLida:   doc.EntGuiaLida ?? '',
              entLastDH:     doc.EntLastDH ?? '',
              dpto:          doc.Config?.DptoNome ?? 'Outros',
              classificacao: 'ignorado',
              motivo_ignore: 'EntDtEntrega ausente ou 0000-00-00',
            })
            continue
          }

          if (doc.EntDtEntrega !== targetDate) {
            // Doc fora da data alvo — não entra no detalhamento
            continue
          }

          // ── Doc é do dia alvo ───────────────────────────────────────────
          totalValid++
          compValid++

          const isNotViewed = doc.EntGuiaLida?.toLowerCase().includes('ainda') ?? false
          const dept        = doc.Config?.DptoNome ?? 'Outros'

          let classificacao: DocClass
          if (isNotViewed) {
            classificacao = 'pendente_hoje'
            pendentesHoje++
          } else {
            classificacao = 'visualizado_hoje'
            visualizadosHoje++
          }
          enviadosHoje++

          docs.push({
            empresa:      company.Razao,
            cnpj,
            entId:        doc.Config?.EntID ?? '',
            entNome:      doc.Nome ?? doc.EntNome ?? '',
            entDtEntrega: doc.EntDtEntrega,
            entGuiaLida:  doc.EntGuiaLida ?? '(vazio)',
            entLastDH:    doc.EntLastDH ?? '(vazio)',
            dpto:         dept,
            classificacao,
          })
        }

        compResults.push({ cnpj, razao: company.Razao, status: 'ok', rawDocs: deliveries.length, validDocs: compValid })
      }
    }

    const elapsedMs = Date.now() - startMs

    // Filtra apenas empresas que tinham docs no dia (para não poluir o relatório)
    const companiesWithDocs    = compResults.filter(c => c.validDocs > 0).sort((a, b) => b.validDocs - a.validDocs)
    const companiesWithErrors  = compResults.filter(c => c.status === 'erro')
    const companiesWithNoMatch = compResults.filter(c => c.status === 'ok' && c.validDocs === 0)

    return NextResponse.json({
      // ── Resumo ──────────────────────────────────────────────────────────
      resumo: {
        targetDate,
        enviadosHoje,
        pendentesHoje,
        visualizadosHoje,
      },

      // ── Diagnóstico ─────────────────────────────────────────────────────
      diagnostico: {
        janelaConsulta:       `${dtInitial} → ${dtFinal}`,
        totalEmpresas:        companies.length,
        empresasConsultadas:  companiesOk,
        empresasComErro:      companiesError,
        empresasSemDocs:      companiesWithNoMatch.length,
        docsBrutos:           totalRaw,
        docsValidosNoDia:     totalValid,
        docsIgnorados:        totalIgnored,
        tempoExecucaoMs:      elapsedMs,
      },

      // ── Empresas com erro (para investigar) ─────────────────────────────
      empresasComErro: companiesWithErrors.map(c => ({
        cnpj: c.cnpj, razao: c.razao, erro: c.errorMsg,
      })),

      // ── Empresas com docs no dia ─────────────────────────────────────────
      empresasComDocs: companiesWithDocs.map(c => ({
        cnpj: c.cnpj, razao: c.razao, docsNoDia: c.validDocs, docsBrutos: c.rawDocs,
      })),

      // ── Documentos do dia com classificação completa ─────────────────────
      documentos: docs.filter(d => d.classificacao !== 'ignorado'),

      // ── Docs ignorados (EntDtEntrega inválido) ───────────────────────────
      documentosIgnorados: docs.filter(d => d.classificacao === 'ignorado'),
    }, {
      headers: { 'Cache-Control': 'no-store' },
    })

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: `Erro fatal: ${msg}` }, { status: 500 })
  }
}
