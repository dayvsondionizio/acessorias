$ErrorActionPreference = 'Continue'

$envPath = Join-Path $PSScriptRoot '.env.local'
$linha   = Get-Content $envPath | Where-Object { $_ -match '^ACESSORIAS_API_TOKEN=' } | Select-Object -First 1
$token   = $linha.Split('=', 2)[1].Trim()
$headers = @{ Authorization = "Bearer $token" }

$paginas = @(1,5,10,20,30,40,50,60,70,80,85,90,95,100,110,125,140,155,170,185,195)

Write-Host ""
Write-Host "Mapeando a ordenacao da lista..." -ForegroundColor Cyan
Write-Host ""
Write-Host ("{0,-7} {1,-8} {2,-22} {3,-8} {4,-22}" -f "PAGINA", "1o SolID", "1o UAt", "ult SolID", "ult UAt")
Write-Host ("-" * 75)

foreach ($p in $paginas) {
    try {
        $r = Invoke-RestMethod -Uri "https://app.acessorias.com/api/requests/ListAll?Pagina=$p" -Headers $headers -TimeoutSec 30
        if (-not $r -or $r.Count -eq 0) {
            Write-Host ("{0,-7} (vazia)" -f $p) -ForegroundColor DarkGray
        } else {
            $pri = $r[0]
            $ult = $r[$r.Count - 1]
            Write-Host ("{0,-7} {1,-8} {2,-22} {3,-8} {4,-22}" -f `
                $p, $pri.SolID, $pri.SolDHUAt, $ult.SolID, $ult.SolDHUAt)
        }
    } catch {
        $code = 0
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        Write-Host ("{0,-7} ERRO HTTP {1}" -f $p, $code) -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 400
}

Write-Host ""
Write-Host "O que observar: se o DIA DO MES (primeiros 2 digitos da UAt) cair de forma" -ForegroundColor Yellow
Write-Host "continua de 31 ate 01 ao longo das paginas, a hipotese esta confirmada." -ForegroundColor Yellow
Write-Host ""
Write-Host "Copie tudo acima e mande no chat." -ForegroundColor Green
Write-Host ""
