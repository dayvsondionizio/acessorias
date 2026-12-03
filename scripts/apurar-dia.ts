/**
 * Apura UM dia de finalizadas por colaborador e grava em sol_finalizadas_dia.
 * Manual, só pelo terminal. Não faz varredura completa: usa a base persistida.
 *
 * Uso:
 *   npm run apurar-dia -- 2026-11-09 [--esperado 34] [--forcar]
 *
 * Regra: 1 para o colaborador que fez a ÚLTIMA mudança de status para
 * Finalizada; finalizador fora da lista fixa -> __NAO_MAPEADAS__.
 * --forcar reapura o dia mesmo com __TOTAL__ igual (ex.: troca de regra).
 * Se já houver '__TOTAL__' para o dia e ele bater com a base, não faz nada.
 * Se divergir da base, recalcula o dia uma vez. Se --esperado for informado e
 * a contagem da base for diferente, PARA sem gravar nada.
 */

import { apurarDia } from '../lib/reports/solicitations'
import { createServiceClient } from '../lib/supabase/server'

async function main(): Promise<void> {
  const dia = process.argv[2]
  const iEsp = process.argv.indexOf('--esperado')
  const forcar = process.argv.includes('--forcar')
  const esperado = iEsp > 0 ? Number(process.argv[iEsp + 1]) : null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? '')) {
    console.error('Uso: npm run apurar-dia -- AAAA-MM-DD [--esperado N]')
    process.exit(1)
  }
  const dataBR = `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`
  const supabase = createServiceClient()

  // Finalizadas do dia na base (paginado)
  const doDia: { SolID: string; SolStatus: string; SolDHAbertura: string; SolDHUAt: string; SolOfficeResp: string[]; DptoNome: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('solicitacoes_base')
      .select('sol_id, sol_status, sol_dh_uat, dpto_nome')
      .eq('sol_status', 'Finalizada')
      .like('sol_dh_uat', `${dataBR}%`)
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const r of data ?? []) {
      doDia.push({ SolID: r.sol_id, SolStatus: r.sol_status, SolDHAbertura: '', SolDHUAt: r.sol_dh_uat ?? '', SolOfficeResp: [], DptoNome: r.dpto_nome ?? '' })
    }
    if (!data || data.length < 1000) break
  }
  console.log(`[apurar-dia] ${dataBR}: ${doDia.length} finalizada(s) na base`)

  if (esperado !== null && doDia.length !== esperado) {
    console.error(`[apurar-dia] DIVERGÊNCIA: base=${doDia.length} esperado=${esperado}. Nada foi gravado.`)
    process.exit(2)
  }

  const { data: ex, error: exErr } = await supabase
    .from('sol_finalizadas_dia').select('total').eq('dia', dia).eq('colaborador', '__TOTAL__').maybeSingle()
  if (exErr) throw new Error(`sol_finalizadas_dia inacessível (migration 005 rodou?): ${exErr.message}`)
  if (ex && ex.total === doDia.length && !forcar) {
    console.log(`[apurar-dia] __TOTAL__ já gravado (${ex.total}) e igual à base — dia congelado, nada a fazer`)
  } else {
    if (ex) console.log(`[apurar-dia] __TOTAL__ gravado=${ex.total} difere da base=${doDia.length} — recalculando uma vez`)
    const res = await apurarDia(supabase, dia, doDia)
    if (!res.counts) { console.error('[apurar-dia] apuração incompleta, nada congelado'); process.exit(3) }
    console.log(`[apurar-dia] detalhes buscados: ${res.detalhes}`)
  }

  const { data: rows } = await supabase.from('sol_finalizadas_dia').select('colaborador, total').eq('dia', dia).order('total', { ascending: false })
  const colabs = (rows ?? []).filter(r => !r.colaborador.startsWith('__'))
  console.log(`\n${dataBR} por colaborador:`)
  for (const r of colabs) console.log(`  ${r.colaborador.padEnd(20)} ${r.total}`)
  console.log(`  soma das colunas: ${colabs.reduce((a, r) => a + r.total, 0)}`)
  const nm = (rows ?? []).find(r => r.colaborador === '__NAO_MAPEADAS__')?.total ?? 0
  console.log(`  colaboradores + não mapeadas = ${colabs.reduce((a, r) => a + r.total, 0) + nm} (esperado ${doDia.length})`)
  for (const r of (rows ?? []).filter(r => ['__TOTAL__', '__NAO_MAPEADAS__'].includes(r.colaborador))) console.log(`  ${r.colaborador}: ${r.total}`)
}

main().catch(err => { console.error(err); process.exit(1) })
