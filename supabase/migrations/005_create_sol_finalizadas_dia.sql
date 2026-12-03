-- Finalizadas por dia e por colaborador (Solicitações). Alimenta a tabela
-- "Visão Geral da Semana — Finalizadas por Colaborador".
--
-- Regra: uma solicitação finalizada no dia conta 1 para cada colaborador da
-- lista fixa que interagiu nela (ver lib/reports/solicitations.ts).
--
-- Linhas auxiliares (NÃO são colaboradores):
--   '__TOTAL__'         total de finalizadas do dia; marca o dia como apurado
--   '__NAO_MAPEADAS__'  finalizadas sem nenhum colaborador da lista
--   '__DEPTO:<nome>'    finalizadas do dia por departamento
--
-- Hoje é recalculado a cada ciclo (upsert). Dias anteriores são preenchidos
-- uma única vez e ficam congelados.
--
-- Executar no Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS sol_finalizadas_dia (
  dia          DATE        NOT NULL,
  colaborador  TEXT        NOT NULL,
  departamento TEXT,
  total        INTEGER     NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dia, colaborador)
);

COMMENT ON TABLE sol_finalizadas_dia IS
  'Finalizadas por dia e por colaborador (linhas __TOTAL__, __NAO_MAPEADAS__ e __DEPTO:* são auxiliares).';
