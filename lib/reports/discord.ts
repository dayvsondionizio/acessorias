/**
 * Envio de relatórios para Discord via Webhook.
 * Server-side only — URL do webhook lida exclusivamente de variável de ambiente.
 *
 * DISCORD_WEBHOOK_DAILY  → relatórios diários
 * DISCORD_WEBHOOK_WEEKLY → relatórios semanais
 *
 * Nunca logar a URL do webhook ou qualquer secret.
 */

import type { ReportData } from './generator'

export function getDailyWebhookUrl(): string | null {
  return process.env.DISCORD_WEBHOOK_DAILY ?? null
}

export function getWeeklyWebhookUrl(): string | null {
  return process.env.DISCORD_WEBHOOK_WEEKLY ?? null
}

export function buildDailyMessage(data: ReportData): string {
  const lines: string[] = [
    `📊 **Relatório Diário — ${data.targetDateFormatted}**`,
    ``,
    `🏢 Empresas analisadas: **${data.totalCompanies}**`,
    `✅ Documentos visualizados: **${data.totalViewedToday}**`,
    `⏳ Documentos aguardando: **${data.totalPendingToday}**`,
    ``,
    `📤 **Documentos Entregues Hoje (${data.totalSentToday})**`,
  ]

  const todayDepts = Object.entries(data.dayByDept)
    .sort((a, b) => b[1].total - a[1].total)

  if (todayDepts.length > 0) {
    for (const [dept, v] of todayDepts) {
      lines.push(`📌 ${dept}: **${v.total}**`)
    }
  } else {
    lines.push(`_Nenhum documento entregue hoje_`)
  }

  // Bloco de Solicitações (acrescentado ao final; ausente se a coleta falhou)
  const s = data.solicitacoes
  if (s) {
    lines.push(
      ``,
      `📋 **Solicitações**`,
      `Abertas hoje: **${s.abertas_hoje}**`,
      `Finalizadas hoje: **${s.finalizadas_hoje}**`,
    )
    if (s.por_colaborador.length > 0 || s.nao_mapeadas > 0) {
      lines.push(``, `👥 **Finalizadas por colaborador**`)
      for (const c of s.por_colaborador) lines.push(`- ${c.nome} - ${c.total}`)
      if (s.nao_mapeadas > 0) lines.push(`- Não mapeadas - ${s.nao_mapeadas}`)
    }
  }

  return lines.join('\n')
}

function buildWeeklyMessage(data: ReportData): string {
  const lines: string[] = [
    `📈 **Relatório Semanal**`,
    ``,
    `📅 Período: **${data.weekStartFormatted}** até **${data.weekEndFormatted}**`,
    ``,
    `🏢 Empresas analisadas: **${data.totalCompanies}**`,
    `✅ Visualizados na semana: **${data.totalViewed}**`,
    `⏳ Aguardando visualização: **${data.totalPending}**`,
    `📦 Documentos enviados na semana: **${data.totalSentWeek}**`,
    ``,
    `📤 **Por Departamento (semana)**`,
  ]

  const weekDepts = Object.entries(data.weekByDept)
    .sort((a, b) => b[1].total - a[1].total)

  if (weekDepts.length > 0) {
    for (const [dept, v] of weekDepts) {
      lines.push(`📌 ${dept}: **${v.total}**`)
    }
  } else {
    lines.push(`_Nenhum documento na semana_`)
  }

  return lines.join('\n')
}

export async function sendReportToDiscord(
  data: ReportData,
  excelBuffer: Buffer,
  filename: string,
): Promise<{ sent: boolean; error?: string }> {
  const webhookUrl = data.type === 'daily'
    ? getDailyWebhookUrl()
    : getWeeklyWebhookUrl()

  if (!webhookUrl) {
    const varName = data.type === 'daily' ? 'DISCORD_WEBHOOK_DAILY' : 'DISCORD_WEBHOOK_WEEKLY'
    console.warn(`[Discord] ${varName} não configurado — envio ignorado`)
    return { sent: false, error: `${varName} não configurado` }
  }

  const message = data.type === 'daily'
    ? buildDailyMessage(data)
    : buildWeeklyMessage(data)

  try {
    const form = new FormData()
    form.append('payload_json', JSON.stringify({ content: message }))

    // Copia para ArrayBuffer limpo (evita SharedArrayBuffer do Node.js)
    const ab   = new ArrayBuffer(excelBuffer.byteLength)
    const view = new Uint8Array(ab)
    view.set(excelBuffer)
    const blob = new Blob([ab], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    form.append('files[0]', blob, filename)

    const res = await fetch(webhookUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30_000),
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      const msg = `Discord retornou HTTP ${res.status}: ${body.slice(0, 200)}`
      console.error(`[Discord] ${msg}`)
      return { sent: false, error: msg }
    }

    console.log(`[Discord] relatório ${data.type} enviado com sucesso`)
    return { sent: true }

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[Discord] erro ao enviar: ${msg}`)
    return { sent: false, error: msg }
  }
}
