-- Tabela de histórico de relatórios gerados
-- Executar no Supabase SQL Editor antes de usar o sistema de relatórios

CREATE TABLE IF NOT EXISTS report_logs (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type                  TEXT        NOT NULL CHECK (type IN ('daily', 'weekly')),
  report_date           DATE        NOT NULL,
  week_start            DATE        NOT NULL,
  week_end              DATE        NOT NULL,
  total_companies       INTEGER     NOT NULL DEFAULT 0,
  total_visualized      INTEGER     NOT NULL DEFAULT 0,
  total_pending         INTEGER     NOT NULL DEFAULT 0,
  total_delivered_today INTEGER     NOT NULL DEFAULT 0,
  total_delivered_week  INTEGER     NOT NULL DEFAULT 0,
  department_summary    JSONB,
  excel_filename        TEXT,
  excel_data            TEXT,         -- base64 do arquivo .xlsx
  discord_sent          BOOLEAN     NOT NULL DEFAULT false,
  discord_sent_at       TIMESTAMPTZ,
  generated_by          TEXT        NOT NULL DEFAULT 'auto',  -- 'auto' | 'manual'
  execution_time_ms     INTEGER,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para consultas frequentes
CREATE INDEX IF NOT EXISTS report_logs_type_date_idx  ON report_logs (type, report_date DESC);
CREATE INDEX IF NOT EXISTS report_logs_created_at_idx ON report_logs (created_at DESC);

-- Comentários de documentação
COMMENT ON TABLE  report_logs                       IS 'Histórico de todos os relatórios gerados pelo Dashboard Acessórias';
COMMENT ON COLUMN report_logs.type                  IS 'Tipo: daily (diário) ou weekly (semanal)';
COMMENT ON COLUMN report_logs.report_date           IS 'Data de referência do relatório';
COMMENT ON COLUMN report_logs.excel_data            IS 'Arquivo Excel em base64 para download posterior';
COMMENT ON COLUMN report_logs.department_summary    IS 'JSON: { "Fiscal": { total, viewed, pending }, ... }';
COMMENT ON COLUMN report_logs.generated_by          IS 'auto = cron job | manual = ação no dashboard';
