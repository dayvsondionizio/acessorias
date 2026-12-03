$ErrorActionPreference = 'Stop'

# Le o token do .env.local (mesma pasta deste script)
$envPath = Join-Path $PSScriptRoot '.env.local'
$linha   = Get-Content $envPath | Where-Object { $_ -match '^ACESSORIAS_API_TOKEN=' } | Select-Object -First 1
$token   = $linha.Split('=', 2)[1].Trim()
$headers = @{ Authorization = "Bearer $token" }

function Mostrar($pagina) {
    Write-Host ""
    Write-Host "===== PAGINA $pagina =====" -ForegroundColor Cyan
    try {
        $r = Invoke-RestMethod -Uri "https://app.acessorias.com/api/requests/ListAll?Pagina=$pagina" -Headers $headers -TimeoutSec 60
        if (-not $r -or $r.Count -eq 0) {
            Write-Host "  (vazia)" -ForegroundColor Yellow
            return
        }
        Write-Host "  registros nesta pagina: $($r.Count)"
        $r | Select-Object -First 3 SolID, SolStatus, SolDHAbertura, SolDHUAt | Format-Table -AutoSize
    } catch {
        Write-Host "  ERRO: $($_.Exception.Message)" -ForegroundColor Red
    }
}

Mostrar 1
Mostrar 100
Mostrar 195

Write-Host ""
Write-Host "Copie tudo acima e mande no chat." -ForegroundColor Green
Write-Host ""
