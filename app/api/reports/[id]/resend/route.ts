/**
 * POST /api/reports/[id]/resend
 *
 * Reenvio de relatório existente para o Discord.
 */

import { NextResponse } from 'next/server'
import { sendReportToDiscord } from '@/lib/reports/discord'
import type { ReportData } from '@/lib/reports/generator'
import { parseSolicitacoesResumo } from '@/lib/reports/solicitations-block'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Supabase não configurado' }, { status: 503 })
  }

  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()

    const { data, error } = await supabase
      .from('report_logs')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) {
      return NextResponse.json({ error: 'Relatório não encontrado' }, { status: 404 })
    }

    if (!data.excel_data || !data.excel_filename) {
      return NextResponse.json({ error: 'Arquivo Excel não disponível para reenvio' }, { status: 422 })
    }

    const excelBuffer = Buffer.from(data.excel_data, 'base64')

    // Reconstrói ReportData mínimo para formatação da mensagem Discord
    const deptSummary = (data.department_summary as Record<string, unknown>) ?? {}
    const isDailyType = data.type === 'daily'

    // Para diário: department_summary tem { Fiscal: { viewed, pending, total }, ... }
    // Para semanal: mesmo formato
    const deptRecord = deptSummary as Record<string, { viewed: number; pending: number; total: number }>

    const reportData = {
      type:                data.type,
      targetDate:          data.report_date,
      targetDateFormatted: data.report_date.split('-').reverse().join('/'),
      weekStart:           data.week_start,
      weekEnd:             data.week_end,
      weekStartFormatted:  data.week_start.split('-').reverse().join('/'),
      weekEndFormatted:    data.week_end.split('-').reverse().join('/'),
      totalCompanies:      data.total_companies,
      totalViewedToday:    isDailyType  ? data.total_visualized : 0,
      totalPendingToday:   isDailyType  ? data.total_pending    : 0,
      totalViewed:         !isDailyType ? data.total_visualized : 0,
      totalPending:        !isDailyType ? data.total_pending    : 0,
      totalSentToday:      data.total_delivered_today,
      totalSentWeek:       data.total_delivered_week,
      dayByDept:           isDailyType  ? deptRecord : {},
      weekByDept:          !isDailyType ? deptRecord : {},
      dayByCompany: [], weekByCompany: [],
      dayViewedDocs: [], dayPendingDocs: [], todayDocs: [],
      viewedDocs: [], pendingDocs: [], weekDocs: [],
      executionTimeMs: 0, totalCompaniesConsulted: 0, totalCompaniesFailed: 0,
      solicitacoes: isDailyType ? parseSolicitacoesResumo(data.solicitations_summary) : null,
    } as ReportData

    const { sent, error: discordErr } = await sendReportToDiscord(reportData, excelBuffer, data.excel_filename)

    if (sent) {
      await supabase
        .from('report_logs')
        .update({ discord_sent: true, discord_sent_at: new Date().toISOString() })
        .eq('id', id)
    }

    return NextResponse.json({ success: sent, error: discordErr })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
