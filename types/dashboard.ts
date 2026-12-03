export interface DepartmentMetric {
  name: string
  pending: number
  viewed: number
  total: number
}

export interface DayMetric {
  dayLabel: string
  dayShort: string
  iso: number
  total: number
  viewed: number
  pending: number
  byDepartment: Record<string, number>
}

export type CompanyClassification = 'green' | 'yellow' | 'orange' | 'red' | 'none'

export interface CompanyMetric {
  companyId:       string
  companyName:     string
  totalViewed:     number
  totalPending:    number
  totalInPeriod:   number         // visualizados + pendentes na semana
  viewRate:        number         // 0-100 — percentual de visualização
  avgViewMinutes:  number | null  // tempo médio entre entrega e visualização
  maxViewMinutes:  number | null  // maior tempo registrado
  slowestDoc:      string | null  // documento com maior tempo
  classification:  CompanyClassification
}

/**
 * Campos de timer universal — anexados às respostas de /api/acessorias/summary,
 * /api/acessorias/solicitacoes e /api/acessorias/status, sempre com o mesmo
 * significado: computedAt é quando o snapshot foi computado (ISO, ou null se
 * nunca houve), nextRefreshAt = computedAt + 10min, refreshing indica uma
 * varredura em andamento (de qualquer instância), serverNow é a hora atual do
 * servidor — usada pelo frontend para corrigir diferença de relógio local.
 */
export interface TimerFields {
  computedAt: string | null
  nextRefreshAt: string | null
  refreshing: boolean
  serverNow: string
}

export interface DashboardSummary {
  apiConfigured: boolean
  dataSource: 'entregas' | 'processos' | 'none'
  totalCompanies: number
  // ── Métricas diárias (EntDtEntrega === hoje) ──────────────────────────────
  totalSentToday:    number
  totalViewedToday:  number
  totalPendingToday: number
  // ── Métricas semanais (weekStart ≤ EntDtEntrega ≤ weekEnd) ───────────────
  totalViewed: number
  totalPending: number
  avgViewMinutes: number | null
  weekRange: {
    start: string
    end: string
    label: string
    labelShort: string
  }
  byDepartment: DepartmentMetric[]
  todayByDepartment: DepartmentMetric[]
  byDay: DayMetric[]
  topCompanies: CompanyMetric[]
  lastSync: string
  error?: string
}
