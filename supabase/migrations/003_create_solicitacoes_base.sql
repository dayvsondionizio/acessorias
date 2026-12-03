-- Base persistida de Solicitações do Acessórias — projeção reduzida usada
-- para calcular o panorama sem refazer a varredura completa (~195 páginas)
-- a cada ciclo. Uma linha por SolID.
--
-- Fluxo (ver lib/reports/solicitations.ts):
--   - Base vazia ou última varredura completa com mais de 24h -> varredura
--     completa (todas as páginas) e regravação total da base.
--   - Caso contrário -> busca só o bloco de páginas da data de hoje
--     (findPagesForDate) e faz upsert desses registros.
--   - O panorama é sempre calculado a partir da base, nunca do resultado
--     bruto da varredura.
--
-- Executar no Supabase SQL Editor antes de usar a otimização. Se o Supabase
-- não estiver configurado, o projeto cai para varredura completa a cada
-- ciclo — funciona igual, só mais lento.

CREATE TABLE IF NOT EXISTS solicitacoes_base (
  sol_id             TEXT        PRIMARY KEY,
  sol_status         TEXT        NOT NULL,
  sol_dh_abertura    TEXT,
  sol_dh_uat         TEXT,
  sol_dh_finalizacao TEXT,
  sol_office_resp    TEXT[]      NOT NULL DEFAULT '{}',
  dpto_nome          TEXT,
  emp_nome           TEXT,
  sol_assunto        TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS solicitacoes_base_status_idx ON solicitacoes_base (sol_status);
CREATE INDEX IF NOT EXISTS solicitacoes_base_uat_idx    ON solicitacoes_base (sol_dh_uat);

-- Linha única de controle: quando foi feita a última varredura completa
CREATE TABLE IF NOT EXISTS solicitacoes_scan_control (
  id                SMALLINT    PRIMARY KEY DEFAULT 1,
  last_full_scan_at TIMESTAMPTZ,
  CONSTRAINT solicitacoes_scan_control_singleton CHECK (id = 1)
);

INSERT INTO solicitacoes_scan_control (id, last_full_scan_at)
VALUES (1, NULL)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE solicitacoes_base IS
  'Projeção reduzida de Solicitações do Acessórias (uma linha por SolID), usada para calcular o panorama diário sem refazer a varredura completa a cada ciclo.';
COMMENT ON TABLE solicitacoes_scan_control IS
  'Linha única de controle com a data/hora da última varredura completa da base de Solicitações.';
