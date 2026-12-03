/**
 * Bloco de Solicitações do relatório diário — apenas ACRESCENTA ao relatório
 * de Lista de Entregas. Nenhuma regra de contagem mora aqui: tudo vem de
 * collectDailyPanorama() (lib/reports/solicitations.ts), que já roda o ciclo
 * incremental, atualiza a base e só então calcula os números.
 */

import { collectDailyPanorama, type SolicitationsPanorama } from './solicitations'
import type { SolicitacoesResumo } from '@/types/reports'

/** Converte o panorama (fonte única dos números) no resumo persistido/exibido. */
export function toSolicitacoesResumo(p: SolicitationsPanorama): SolicitacoesResumo {
  return {
    abertas_hoje:     p.novasHoje,
    finalizadas_hoje: p.totalFinalizadas,
    por_colaborador:  p.finalizadasByCollaborator
      .filter(c => c.count >= 1)
      .map(c => ({ nome: c.name, total: c.count })),   // já vem em ordem decrescente
    nao_mapeadas:     p.finalizadasNaoMapeadas,
  }
}

/**
 * Coleta o bloco do dia. Qualquer falha devolve null: o relatório de Lista de
 * Entregas deve sair normalmente, só sem o bloco novo.
 */
// Pausa antes da releitura quando há "não mapeadas" (ver collectSolicitacoesResumo).
const RETRY_NAO_MAPEADAS_DELAY_MS = 30_000

export async function collectSolicitacoesResumo(dateStr: string): Promise<SolicitacoesResumo | null> {
  try {
    let resumo = toSolicitacoesResumo(await collectDailyPanorama(dateStr))

    // collectDailyPanorama trata como "não mapeada" tanto a finalizada sem
    // colaborador da lista quanto a que teve o detalhe recusado por 429. Como
    // a regra não pode mudar, o bloco relê UMA vez após uma pausa quando
    // houver não mapeadas, e fica com a leitura de menos não mapeadas.
    if (resumo.nao_mapeadas > 0) {
      console.warn(`[solicitations-block] ${resumo.nao_mapeadas} não mapeada(s) — releitura única em ${RETRY_NAO_MAPEADAS_DELAY_MS / 1000}s (possível 429 nos detalhes)`)
      await new Promise<void>(r => setTimeout(r, RETRY_NAO_MAPEADAS_DELAY_MS))
      const segunda = toSolicitacoesResumo(await collectDailyPanorama(dateStr))
      if (segunda.nao_mapeadas < resumo.nao_mapeadas) resumo = segunda
    }
    return resumo
  } catch (err) {
    console.error('[solicitations-block] falha ao coletar Solicitações (relatório segue sem o bloco):', err instanceof Error ? err.message : err)
    return null
  }
}

/** Valida o JSON vindo do banco (coluna nullable, escrita por nós). */
export function parseSolicitacoesResumo(raw: unknown): SolicitacoesResumo | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<SolicitacoesResumo>
  if (typeof r.abertas_hoje !== 'number' || typeof r.finalizadas_hoje !== 'number') return null
  return {
    abertas_hoje:     r.abertas_hoje,
    finalizadas_hoje: r.finalizadas_hoje,
    por_colaborador:  Array.isArray(r.por_colaborador) ? r.por_colaborador : [],
    nao_mapeadas:     typeof r.nao_mapeadas === 'number' ? r.nao_mapeadas : 0,
  }
}
