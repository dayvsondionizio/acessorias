// Tipos públicos do sistema de relatórios — usados pelo frontend e API routes

export type ReportType = 'daily' | 'weekly'

export interface ReportOptions {
  type: ReportType
  /** YYYY-MM-DD — para diário: o dia; para semanal: qualquer dia da semana */
  targetDate: string
  weekStart: string  // YYYY-MM-DD
  weekEnd: string    // YYYY-MM-DD
  sendToDiscord: boolean
  force?: boolean    // ignora verificação de duplicidade
}

export interface ReportResult {
  success: boolean
  reportId: string | null
  filename: string
  excelBase64: string
  discordSent: boolean
  duplicateSkipped: boolean
  stats: {
    totalCompanies: number
    totalViewed: number
    totalPending: number
    totalSentToday: number
    totalSentWeek: number
    executionTimeMs: number
    companiesFailed: number
  }
  error?: string
  dbSaveError?: string
}

/** Bloco de Solicitações do relatório diário (coluna report_logs.solicitations_summary, JSONB nullable). */
export interface SolicitacoesResumo {
  abertas_hoje:     number
  finalizadas_hoje: number
  por_colaborador:  { nome: string; total: number }[]
  nao_mapeadas:     number
}

export interface ReportLogEntry {
  id: string
  type: ReportType
  report_date: string
  week_start: string
  week_end: string
  total_companies: number
  total_visualized: number
  total_pending: number
  total_delivered_today: number
  total_delivered_week: number
  department_summary: Record<string, number> | null
  solicitations_summary?: SolicitacoesResumo | null
  excel_filename: string | null
  discord_sent: boolean
  discord_sent_at: string | null
  generated_by: string
  execution_time_ms: number | null
  created_at: string
}
