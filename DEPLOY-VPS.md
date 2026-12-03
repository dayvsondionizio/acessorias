# Deploy na VPS (Easypanel / Docker)

## Antes de subir
O `Dockerfile` precisa estar na **raiz** do repositório que o Easypanel usa
(na mesma pasta do `package.json`). Confira:

    repositorio/
      Dockerfile      <- aqui
      package.json
      app/ lib/ ...

Ao baixar o ZIP do GitHub, os arquivos vêm dentro de uma pasta
(`Acessorias-Processos-main/`). **Suba o CONTEÚDO dessa pasta, não a pasta nem o .zip.**
Se ficar `repositorio/Acessorias-Processos-main/Dockerfile`, o build falha com
`open Dockerfile: no such file or directory`.

## Easypanel
1. Serviço > Source: Github > repositório e branch `main`; Build path: `/`.
2. Build: Dockerfile (arquivo `Dockerfile`).
3. Environment: variáveis do `.env.example` (ACESSORIAS_API_TOKEN, DISCORD_WEBHOOK_*, CRON_SECRET, Supabase...).
4. Domains: porta do serviço `3000`.
5. Mounts (se não usar Supabase): volume em `/app/.dashboard-cache`.

## Crons
O `vercel.json` não funciona na VPS. Agende no servidor chamando
`/api/cron/daily` (seg-qui 21h) e `/api/cron/weekly` (sex 20h) com o `CRON_SECRET`.
