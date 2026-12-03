import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

// Cliente público — leitura no dashboard
export function createPublicClient() {
  return createClient(supabaseUrl, supabaseAnonKey)
}

// Cliente service_role — escrita via API routes (server-side only)
export function createServiceClient() {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

// Tipos das tabelas
export interface DbCompany {
  id: string
  identificador: string
  razao: string
  fantasia: string | null
  status: string
  telefone: string | null
  uf: string | null
  synced_at: string
  created_at: string
  updated_at: string
}

export interface DbDepartment {
  id: string
  nome: string
  synced_at: string
}

export interface DbDocument {
  id: string
  external_id: string | null
  company_id: string | null
  company_name: string | null
  document_name: string
  department_id: string | null
  department_name: string
  status: string
  viewed: boolean
  sent_at: string | null
  viewed_at: string | null
  view_duration_minutes: number | null
  week_start: string | null
  week_end: string | null
  day_of_week: number | null
  source: string
  raw_data: Record<string, unknown> | null
  synced_at: string
  created_at: string
  updated_at: string
}

export interface DbSolicitacaoBase {
  sol_id:             string
  sol_status:         string
  sol_dh_abertura:    string | null
  sol_dh_uat:         string | null
  sol_dh_finalizacao: string | null
  sol_office_resp:    string[]
  dpto_nome:          string | null
  emp_nome:           string | null
  sol_assunto:        string | null
  updated_at:         string
}

export interface DbSolicitacaoScanControl {
  id:                 number
  last_full_scan_at:  string | null
}

export interface DbEntregasSnapshot {
  id:            number
  payload:       Record<string, unknown>
  computed_at:   string
  refreshing_at: string | null
}

export interface DbSnapshot {
  id: string
  snapshot_date: string
  week_start: string
  week_end: string
  total_companies: number
  total_viewed: number
  total_pending: number
  total_sent_today: number
  by_department: Record<string, number>
  by_day: Record<string, number>
  avg_view_time_minutes: number | null
  raw_summary: Record<string, unknown> | null
  created_at: string
}
