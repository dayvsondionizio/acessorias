/**
 * POST /api/reports/daily
 *
 * Gera relatório diário manualmente.
 * Body JSON:
 *   { date?: string, sendToDiscord?: boolean, force?: boolean }
 *
 * Se `date` omitido, usa hoje.
 */

import { NextResponse } from 'next/server'
import { generateReport } from '@/lib/reports/generator'
import { getCurrentWeek, getToday } from '@/lib/date/week'
import { format, startOfWeek, addDays } from 'date-fns'
import type { ReportOptions } from '@/types/reports'

export const dynamic = 'force-dynamic'

function weekForDate(dateStr: string): { weekStart: string; weekEnd: string } {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const monday = startOfWeek(date, { weekStartsOn: 1 })
  const friday = addDays(monday, 4)
  return {
    weekStart: format(monday, 'yyyy-MM-dd'),
    weekEnd:   format(friday, 'yyyy-MM-dd'),
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = await req.json().catch(() => ({})) as {
      date?: string
      sendToDiscord?: boolean
      force?: boolean
    }

    const targetDate = body.date ?? getToday()
    const { weekStart, weekEnd } = weekForDate(targetDate)

    const opts: ReportOptions = {
      type:          'daily',
      targetDate,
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
