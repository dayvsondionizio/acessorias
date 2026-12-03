/**
 * GET /api/cron/weekly
 *
 * Executado automaticamente pelo Vercel Cron toda sexta-feira às 17:00 BRT.
 * vercel.json: { "path": "/api/cron/weekly", "schedule": "0 20 * * 5" }
 *             (20:00 UTC = 17:00 BRT, UTC-3)
 *
 * Verifica Authorization: Bearer {CRON_SECRET} antes de executar.
 */

import { NextResponse } from 'next/server'
import { generateReport } from '@/lib/reports/generator'
import { getCurrentWeek } from '@/lib/date/week'
import type { ReportOptions } from '@/types/reports'

export const dynamic     = 'force-dynamic'
export const maxDuration = 300  // 5 min

export async function GET(req: Request): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET não configurado no servidor' }, { status: 503 })
  }
  const auth = req.headers.get('Authorization') ?? ''
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const week = getCurrentWeek()

  const opts: ReportOptions = {
    type:          'weekly',
    targetDate:    week.end,    // sexta-feira como referência
    weekStart:     week.start,
    weekEnd:       week.end,
    sendToDiscord: true,
    force:         false,
  }

  console.log(`[cron/weekly] iniciando — ${week.start} → ${week.end}`)

  const result = await generateReport(opts)

  if (result.duplicateSkipped) {
    console.log('[cron/weekly] semana já enviada — pulando')
    return NextResponse.json({ skipped: true, reason: 'duplicate' })
  }

  if (!result.success) {
    console.error('[cron/weekly] falhou:', result.error)
    return NextResponse.json({ success: false, error: result.error }, { status: 500 })
  }

  console.log(`[cron/weekly] concluído — discord: ${result.discordSent}`)
  return NextResponse.json({
    success:     result.success,
    discordSent: result.discordSent,
    stats:       result.stats,
  })
}
