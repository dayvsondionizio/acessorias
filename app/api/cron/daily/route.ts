/**
 * GET /api/cron/daily
 *
 * Executado automaticamente pelo Vercel Cron toda segunda a quinta às 18:00 BRT.
 * vercel.json: { "path": "/api/cron/daily", "schedule": "0 21 * * 1-4" }
 *             (21:00 UTC = 18:00 BRT, UTC-3)
 *
 * Verifica Authorization: Bearer {CRON_SECRET} antes de executar.
 */

import { NextResponse } from 'next/server'
import { generateReport } from '@/lib/reports/generator'
import { getToday, getCurrentWeek } from '@/lib/date/week'
import type { ReportOptions } from '@/types/reports'

export const dynamic  = 'force-dynamic'
export const maxDuration = 300  // 5 min — processo longo

export async function GET(req: Request): Promise<NextResponse> {
  // Verifica secret do cron (Vercel injeta automaticamente, mas validamos aqui também)
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET não configurado no servidor' }, { status: 503 })
  }
  const auth = req.headers.get('Authorization') ?? ''
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const todayStr  = getToday()
  const week      = getCurrentWeek()

  const opts: ReportOptions = {
    type:          'daily',
    targetDate:    todayStr,
    weekStart:     week.start,
    weekEnd:       week.end,
    sendToDiscord: true,  // cron sempre envia para Discord
    force:         false,
  }

  console.log(`[cron/daily] iniciando — ${todayStr}`)

  const result = await generateReport(opts)

  if (result.duplicateSkipped) {
    console.log('[cron/daily] já enviado hoje — pulando')
    return NextResponse.json({ skipped: true, reason: 'duplicate' })
  }

  if (!result.success) {
    console.error('[cron/daily] falhou:', result.error)
    return NextResponse.json({ success: false, error: result.error }, { status: 500 })
  }

  console.log(`[cron/daily] concluído — discord: ${result.discordSent}`)
  return NextResponse.json({
    success:      result.success,
    discordSent:  result.discordSent,
    stats:        result.stats,
  })
}
