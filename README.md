# Dashboard Acessórias — Obrigações Semanais

Painel operacional para monitoramento de documentos enviados aos clientes via sistema Acessórias, com geração automática de relatórios diários e semanais enviados ao Discord.

---

## Tecnologias

| Camada | Tecnologia |
|--------|-----------|
| Framework | Next.js 15 (App Router, TypeScript) |
| Estilização | Tailwind CSS |
| Planilhas | ExcelJS |
| Banco de dados | Supabase (PostgreSQL) — opcional |
| Deploy | Vercel (Serverless + Cron Jobs) |
| Notificações | Discord Webhooks |

---

## Funcionalidades

- **Dashboard semanal** — KPIs, gráfico por departamento, ranking de empresas por tempo de visualização
- **Classificação inteligente** — empresas categorizadas em Crítica / Alta / Média / Normal conforme tempo médio de resposta
- **Ranking prioritário** — fila de prioridades mostrando apenas empresas que precisam de atenção
- **Relatórios em Excel** — relatório diário e semanal com 5 abas cada, enviados automaticamente ao Discord
- **Geração manual** — geração de relatórios sob demanda direto pelo dashboard
- **Histórico de relatórios** — armazenamento no Supabase com opção de reenvio ao Discord
- **Auto-refresh** — dashboard atualiza dados automaticamente a cada 5 minutos

---

## Estrutura do Projeto

```
dashboard-acessorias/
├── app/
│   ├── dashboard/
│   │   ├── page.tsx                    # Página principal do dashboard
│   │   └── relatorios/page.tsx         # Histórico de relatórios
│   ├── api/
│   │   ├── acessorias/summary/         # Dados do dashboard (cache 10min)
│   │   ├── cron/daily/                 # Endpoint do Cron diário
│   │   ├── cron/weekly/                # Endpoint do Cron semanal
│   │   └── reports/
│   │       ├── daily/                  # Geração manual — relatório diário
│   │       ├── weekly/                 # Geração manual — relatório semanal
│   │       ├── history/                # Listagem de relatórios anteriores
│   │       ├── [id]/download/          # Download de relatório existente
│   │       └── [id]/resend/            # Reenvio ao Discord
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                        # Redireciona para /dashboard
│
├── components/
│   ├── dashboard/
│   │   ├── AutoRefresh.tsx             # Botão de atualização + countdown
│   │   ├── CompanyRanking.tsx          # Ranking de empresas prioritárias
│   │   ├── DepartmentBarChart.tsx      # Gráfico de barras por departamento
│   │   ├── Header.tsx                  # Cabeçalho e semana atual
│   │   ├── KpiCard.tsx                 # Cards de KPI
│   │   └── WeeklyTable.tsx             # Tabela por dia da semana
│   └── reports/
│       ├── HistoryTable.tsx            # Tabela de histórico de relatórios
│       └── ReportSection.tsx           # Botões e modais de geração
│
├── lib/
│   ├── acessorias/client.ts            # Cliente HTTP da API Acessórias
│   ├── date/week.ts                    # Utilitários de data e semana
│   ├── reports/
│   │   ├── discord.ts                  # Envio de relatórios ao Discord
│   │   ├── excel.ts                    # Geração de planilhas Excel
│   │   └── generator.ts               # Orquestrador dos relatórios
│   └── supabase/server.ts              # Clientes Supabase (anon + service)
│
├── types/
│   ├── dashboard.ts                    # Tipos do dashboard e ranking
│   └── reports.ts                      # Tipos do sistema de relatórios
│
├── supabase/migrations/
│   └── 002_create_report_logs.sql      # Schema da tabela de histórico
│
├── .env.example                        # Variáveis necessárias (sem valores)
├── vercel.json                         # Configuração dos Cron Jobs
└── next.config.ts
```

---

## Como Executar Localmente

### Pré-requisitos

- Node.js 18+
- Token de acesso à API do Acessórias
- (Opcional) Projeto no Supabase para histórico de relatórios
- (Opcional) Webhook do Discord para receber relatórios

### Instalação

```bash
# 1. Instalar dependências
npm install

# 2. Copiar variáveis de ambiente
cp .env.example .env.local

# 3. Preencher .env.local com os valores reais

# 4. Iniciar servidor de desenvolvimento
npm run dev
```

Acesse: [http://localhost:3000/dashboard](http://localhost:3000/dashboard)

---

## Variáveis de Ambiente

Copie `.env.example` para `.env.local` e preencha os valores:

| Variável | Obrigatória | Descrição |
|----------|-------------|-----------|
| `ACESSORIAS_API_TOKEN` | ✅ Sim | Token de autenticação da API Acessórias |
| `DISCORD_WEBHOOK_DAILY` | Recomendada | URL do webhook para relatórios diários |
| `DISCORD_WEBHOOK_WEEKLY` | Recomendada | URL do webhook para relatórios semanais |
| `CRON_SECRET` | ✅ Sim (produção) | Segredo para autenticar os endpoints de Cron |
| `VERDE_MAX_HOURS` | Não (padrão: 12) | Limite superior da faixa Verde (horas) |
| `AMARELO_MAX_HOURS` | Não (padrão: 24) | Limite superior da faixa Amarela (horas) |
| `LARANJA_MAX_HOURS` | Não (padrão: 48) | Limite superior da faixa Laranja (horas) |
| `TIMEZONE` | Não (padrão: America/Recife) | Fuso horário do servidor |
| `NEXT_PUBLIC_APP_URL` | Não | URL pública da aplicação |
| `NEXT_PUBLIC_SUPABASE_URL` | Opcional | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Opcional | Chave anon do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Opcional | Chave service_role (somente backend) |

> **Segurança:** `ACESSORIAS_API_TOKEN`, `DISCORD_WEBHOOK_*`, `SUPABASE_SERVICE_ROLE_KEY` e `CRON_SECRET` são lidos exclusivamente pelo backend (API Routes). Nenhuma dessas variáveis é exposta ao frontend.

---

## Integração com a API Acessórias

O cliente em `lib/acessorias/client.ts` se comunica diretamente com `https://app.acessorias.com` usando o token configurado em `ACESSORIAS_API_TOKEN`.

**Toda comunicação ocorre exclusivamente pelo backend.** O frontend nunca recebe ou manipula o token.

### Fluxo de dados

1. Frontend solicita `/api/acessorias/summary`
2. API Route busca todas as empresas ativas (paginado)
3. Para cada empresa: busca entregas em lotes de 3 (com 1,5s de pausa entre lotes)
4. Calcula métricas e classifica empresas por tempo médio de visualização
5. Retorna JSON com cache de 10 minutos (bypass via `?refresh=1`)

### Proteção contra rate-limit

- Lotes de 3 empresas simultâneas
- 1.500ms de pausa entre lotes
- Até 2 retentativas automáticas por empresa (além dos retries internos do cliente)
- Respeita o header `Retry-After` em respostas HTTP 429

---

## Classificação de Empresas

Empresas são classificadas conforme o **tempo médio entre entrega e visualização** dos documentos:

| Classificação | Padrão | Configuração |
|---------------|--------|-------------|
| 🟢 Normal | ≤ 12 horas | `VERDE_MAX_HOURS` |
| 🟡 Média | 12–24 horas | `AMARELO_MAX_HOURS` |
| 🟠 Alta | 24–48 horas | `LARANJA_MAX_HOURS` |
| 🔴 Crítica | > 48 horas | acima de `LARANJA_MAX_HOURS` |

Os limites são configuráveis via variáveis de ambiente sem necessidade de alterar o código.

---

## Como Gerar Relatórios

### Geração automática (Cron)

Configurada em `vercel.json`:

| Relatório | Horário (BRT) | Dias |
|-----------|--------------|------|
| Diário | 18:00 | Segunda a Quinta |
| Semanal | 17:00 | Sexta-feira |

Os endpoints são protegidos por `Authorization: Bearer {CRON_SECRET}`.

### Geração manual

Acesse `/dashboard/relatorios` e clique em **Gerar Relatório Diário** ou **Gerar Relatório Semanal**. É possível escolher a data, enviar ou não ao Discord, e fazer download da planilha.

### Estrutura do Excel

Cada relatório gera uma planilha com 5 abas:

**Relatório Diário:**
1. Resumo Diário
2. Visualizados no Dia
3. Pendentes no Dia
4. Entregues Hoje
5. Resumo por Empresa

**Relatório Semanal:**
1. Resumo Semanal
2. Documentos Visualizados
3. Documentos Pendentes
4. Entregues na Semana
5. Resumo por Empresa

---

## Integração com Discord

O relatório é enviado ao Discord como mensagem formatada com o arquivo Excel em anexo, via webhook configurado nas variáveis de ambiente.

O envio ocorre via `multipart/form-data` diretamente do servidor — a URL do webhook nunca é exposta ao frontend.

Para testar o envio manual via terminal (requer `CRON_SECRET` configurado):

```bash
# Relatório diário
curl -X GET "http://localhost:3000/api/cron/daily" \
  -H "Authorization: Bearer SEU_CRON_SECRET"

# Relatório semanal
curl -X GET "http://localhost:3000/api/cron/weekly" \
  -H "Authorization: Bearer SEU_CRON_SECRET"
```

---

## Supabase (Opcional)

O Supabase é usado apenas para armazenar o **histórico de relatórios gerados**. O dashboard funciona completamente sem ele — basta deixar as variáveis `SUPABASE_*` em branco.

### Configuração

1. Crie um projeto em [supabase.com](https://supabase.com)
2. Acesse **SQL Editor** e execute:
   ```
   supabase/migrations/002_create_report_logs.sql
   ```
3. Adicione as credenciais ao `.env.local`

---

## Deploy na Vercel

1. Faça push do repositório para o GitHub
2. Importe o projeto em [vercel.com](https://vercel.com)
3. Configure todas as variáveis de ambiente em **Settings → Environment Variables**
4. O deploy ocorre automaticamente a cada push na branch `main`
5. Os Cron Jobs são ativados automaticamente pelo `vercel.json`

> **Importante:** Nunca configure variáveis com `NEXT_PUBLIC_` para secrets — elas ficam visíveis no bundle do cliente.

---

## Segurança

- Token da API Acessórias lido exclusivamente de variável de ambiente no servidor
- Frontend nunca recebe, exibe ou manipula tokens
- Webhooks do Discord configurados apenas como variáveis de servidor
- Endpoints de Cron protegidos por `CRON_SECRET`
- `.env.local` listado no `.gitignore` — nunca versionado
- `SUPABASE_SERVICE_ROLE_KEY` usada apenas em API Routes (nunca com prefixo `NEXT_PUBLIC_`)
