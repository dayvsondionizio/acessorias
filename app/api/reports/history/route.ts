/**
 * GET /api/reports/history
 *
 * Lista histórico de relatórios gerados.
 * Requer Supabase configurado — retorna lista vazia caso contrário.
 *
 * Query params:
 *   page  = 1 (base 1)
 *   limit = 20
 *   type  = 'daily' | 'weekly' | '' (todos)
 */

import { NextResponse } from 'next/server'
import type { ReportLogEntry } from '@/types/reports'

export const dynamic = 'force-dynamic'

export async function GET(req: Request): Promise<NextResponse> {
  const params = new URL(req.url).searchParams
  const page   = Math.max(1, Number(params.get('page')  ?? '1'))
  const limit  = Math.min(50, Math.max(1, Number(params.get('limit') ?? '20')))
  const type   = params.get('type') ?? ''

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({
      items:             [] as ReportLogEntry[],
      total:             0,
      page,
      limit,
      supabaseConfigured: false,
    })
  }

  try {
    const { createServiceClient } = await import('@/lib/supabase/server')
    const supabase = createServiceClient()

    const BASE_COLS =
      'id, type, report_date, week_start, week_end, total_companies, total_visualized, ' +
      'total_pending, total_delivered_today, total_delivered_week, department_summary, ' +
      'excel_filename, discord_sent, discord_sent_at, generated_by, execution_time_ms, created_at'

    const run = (cols: string) => {
      let q = supabase
        .from('report_logs')
        .select(cols, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range((page - 1) * limit, page * limit - 1)
      if (type === 'daily' || type === 'weekly') q = q.eq('type', type)
      return q
    }

    // Tenta com a coluna nova; se ela ainda não existir no banco, cai para a
    // consulta original (o histórico nunca pode quebrar por causa do bloco).
    let { data, count, error } = await run(BASE_COLS + ', solicitations_summary')
    if (error) ({ data, count, error } = await run(BASE_COLS))

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({
      items:              (data ?? []) as unknown as ReportLogEntry[],
      total:              count ?? 0,
      page,
      limit,
      supabaseConfigured: true,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
