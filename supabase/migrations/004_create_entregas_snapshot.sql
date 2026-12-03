-- Snapshot persistido de Entregas — dá ao caminho de Entregas a mesma
-- proteção que Solicitações já tem contra o problema de múltiplas instâncias
-- serverless (Vercel) disparando varreduras completas em paralelo: o cache
-- em memória (`let _cache`) não é compartilhado entre instâncias, então
-- várias requisições simultâneas batem na API do Acessórias ao mesmo tempo
-- e recebem 429 já na primeira chamada.
--
-- Linha única (id = 1). `refreshing_at` é uma RESERVA por timestamp, não um
-- lock em memória — expira sozinha depois de 5 minutos mesmo que a função
-- serverless que a criou tenha morrido no meio da varredura. Nunca depender
-- de o processo continuar vivo para liberar a reserva.
--
-- Fluxo em app/api/acessorias/summary/route.ts:
--   1. computed_at com menos de 10 minutos -> devolve o payload, sem chamar a API.
--   2. Vencido -> tenta reservar com UPDATE condicional atômico
--      (refreshing_at IS NULL OR refreshing_at < now() - 5min).
--      Não afetou nenhuma linha -> outra instância já está varrendo:
--      devolve o snapshot antigo (mesmo vencido), não varre.
--   3. Afetou -> esta instância varre, grava payload/computed_at, zera
--      refreshing_at (sempre, mesmo em erro).

CREATE TABLE IF NOT EXISTS entregas_snapshot (
  id            INT         PRIMARY KEY DEFAULT 1,
  payload       JSONB       NOT NULL,
  computed_at   TIMESTAMPTZ NOT NULL,
  refreshing_at TIMESTAMPTZ,
  CONSTRAINT entregas_snapshot_singleton CHECK (id = 1)
);

-- RLS habilitado sem policies, igual às outras tabelas: a chave anon não
-- acessa a tabela; a service_role (usada pela API route) ignora RLS.
ALTER TABLE entregas_snapshot ENABLE ROW LEVEL SECURITY;

-- Semeia a linha única — sem isso, o primeiro UPDATE condicional de reserva
-- (`WHERE id = 1 AND ...`) não encontraria linha nenhuma para afetar, e a
-- primeira requisição em produção ficaria presa achando que "outra
-- instância já está varrendo" para sempre. computed_at no passado remoto
-- garante que o snapshot já nasce vencido (dispara a primeira varredura real).
INSERT INTO entregas_snapshot (id, payload, computed_at, refreshing_at)
VALUES (
  1,
  '{"apiConfigured":true,"dataSource":"none","totalCompanies":0,"totalSentToday":0,"totalViewedToday":0,"totalPendingToday":0,"totalViewed":0,"totalPending":0,"avgViewMinutes":null,"weekRange":{"start":"","end":"","label":"","labelShort":""},"byDepartment":[],"todayByDepartment":[],"byDay":[],"topCompanies":[],"lastSync":"1970-01-01T00:00:00.000Z"}'::jsonb,
  '1970-01-01T00:00:00Z',
  NULL
)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE entregas_snapshot IS
  'Snapshot persistido do payload de Entregas (linha única, id=1), com reserva de atualização (refreshing_at) que expira sozinha após 5 minutos — nunca um lock em memória.';
COMMENT ON COLUMN entregas_snapshot.refreshing_at IS
  'Início da varredura em andamento. NULL = livre. Reserva expira sozinha 5 minutos após este valor, mesmo que a função serverless que a criou tenha morrido.';
