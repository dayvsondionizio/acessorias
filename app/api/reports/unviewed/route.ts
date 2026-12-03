import { NextResponse } from 'next/server'
import { generateUnviewedReport } from '@/lib/reports/unviewed-generator'

export const maxDuration = 300  // 5 min — mesma tolerância dos outros relatórios

/** Calcula segunda-feira da semana corrente (YYYY-MM-DD) */
function currentWeekStart(): string {
  const d   = new Date()
  const day = d.getDay()                 // 0=Dom … 6=Sáb
  const diff = day === 0 ? -6 : 1 - day // ajusta para segunda-feira
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Retorna a data de hoje (YYYY-MM-DD) */
function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function POST(_req: Request) {
  try {
    const weekStart = currentWeekStart()
    // weekEnd = hoje, nunca no futuro — só existem docs até agora
    const weekEnd   = todayISO()

    const result = await generateUnviewedReport({ weekStart, weekEnd })

    return NextResponse.json(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[api/reports/unviewed]', msg)
    return NextResponse.json(
      {
        success: false, reportId: null, filename: '', excelBase64: '',
        discordSent: false, duplicateSkipped: false,
        stats: { totalCompanies: 0, totalViewed: 0, totalPending: 0, totalSentToday: 0, totalSentWeek: 0, executionTimeMs: 0, companiesFailed: 0 },
        error: msg,
      },
      { status: 500 },
    )
  }
}
