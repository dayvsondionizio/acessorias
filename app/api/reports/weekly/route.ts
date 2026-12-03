/**
 * POST /api/reports/weekly
 *
 * Gera relatório semanal manualmente.
 * Body JSON:
 *   { weekStart?: string, weekEnd?: string, sendToDiscord?: boolean, force?: boolean }
 *
 * Se weekStart/weekEnd omitidos, usa semana atual.
 */

import { NextResponse } from 'next/server'
import { generateReport } from '@/lib/reports/generator'
import { getCurrentWeek } from '@/lib/date/week'
import type { ReportOptions } from '@/types/reports'

export const dynamic = 'force-dynamic'

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = await req.json().catch(() => ({})) as {
      weekStart?:      string
      weekEnd?:        string
      sendToDiscord?:  boolean
      force?:          boolean
    }

    const currentWeek = getCurrentWeek()
    const weekStart   = body.weekStart ?? currentWeek.start
    const weekEnd     = body.weekEnd   ?? currentWeek.end

    const opts: ReportOptions = {
      type:          'weekly',
      targetDate:    weekEnd,  // sexta como referência do período semanal
      weekStart,
      weekEnd,
      sendToDiscord: body.sendToDiscord ?? false,
      force:         body.force ?? false,
    }

    const result = await generateReport(opts)

    return NextResponse.json(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
