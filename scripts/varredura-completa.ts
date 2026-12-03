/**
 * Varredura completa MANUAL da base de Solicitações — roda só pelo terminal,
 * nunca pelo ciclo automático nem por uma requisição web (ver
 * lib/reports/solicitations.ts). Sem limite de tempo.
 *
 * Uso:
 *   npm run varredura-completa
 *
 * Lê todas as páginas de /api/requests/ListAll, regrava solicitacoes_base
 * inteira (upsert por sol_id) e atualiza last_full_scan_at em
 * solicitacoes_scan_control.
 */

import { fetchAllRequests, type AcessoriasRequestListItem } from '../lib/acessorias/client'
import { createServiceClient, type DbSolicitacaoBase } from '../lib/supabase/server'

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

async function main(): Promise<void> {
  if (!process.env.ACESSORIAS_API_TOKEN) {
    console.error('ACESSORIAS_API_TOKEN não configurado — abortando.')
    process.exit(1)
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Supabase não configurado (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — abortando.')
    process.exit(1)
  }

  console.log('[varredura-completa] início — sem limite de tempo, pode levar vários minutos…')
  const start = Date.now()

  const all = await fetchAllRequests()
  const rows = all.map(toBaseRow)

  const supabase = createServiceClient()

  const CHUNK = 500
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from('solicitacoes_base').upsert(chunk, { onConflict: 'sol_id' })
    if (error) {
      console.error(`[varredura-completa] erro ao gravar lote ${i}-${i + chunk.length}:`, error.message)
      process.exit(1)
    }
  }

  const { error: controlError } = await supabase
    .from('solicitacoes_scan_control')
    .upsert({ id: 1, last_full_scan_at: new Date().toISOString() }, { onConflict: 'id' })
  if (controlError) {
    console.error('[varredura-completa] erro ao atualizar last_full_scan_at:', controlError.message)
    process.exit(1)
  }

  const totalMs = Date.now() - start
  console.log(
    `[varredura-completa] concluída em ${(totalMs / 1000).toFixed(1)}s — ` +
    `${rows.length} solicitações gravadas na base.`,
  )
}

main().catch(err => {
  console.error('[varredura-completa] erro fatal:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
