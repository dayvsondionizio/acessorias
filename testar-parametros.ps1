$ErrorActionPreference = 'Continue'

$envPath = Join-Path $PSScriptRoot '.env.local'
$linha   = Get-Content $envPath | Where-Object { $_ -match '^ACESSORIAS_API_TOKEN=' } | Select-Object -First 1
$token   = $linha.Split('=', 2)[1].Trim()
$headers = @{ Authorization = "Bearer $token" }

$base = "https://app.acessorias.com/api/requests/ListAll"

function Testar($rotulo, $query) {
    $url = "$base`?$query"
    try {
        $r = Invoke-RestMethod -Uri $url -Headers $headers -TimeoutSec 30
        if (-not $r -or $r.Count -eq 0) {
            Write-Host ("{0,-42} -> vazio" -f $rotulo) -ForegroundColor DarkGray
        } else {
            $p = $r[0]
            Write-Host ("{0,-42} -> n={1,3}  1o SolID={2,-6} status={3,-12} UAt={4}" -f `
                $rotulo, $r.Count, $p.SolID, $p.SolStatus, $p.SolDHUAt)
        }
    } catch {
        $code = 0
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        Write-Host ("{0,-42} -> ERRO HTTP {1}" -f $rotulo, $code) -ForegroundColor Red
    }
    Start-Sleep -Milliseconds 400
}

Write-Host ""
Write-Host "=== REFERENCIA (sem parametro extra) ===" -ForegroundColor Cyan
Testar "Pagina=1" "Pagina=1"

Write-Host ""
Write-Host "=== TENTATIVAS DE ORDENACAO ===" -ForegroundColor Cyan
Testar "Ordem=SolDHUAt"           "Pagina=1&Ordem=SolDHUAt"
Testar "Ordenar=SolDHUAt"         "Pagina=1&Ordenar=SolDHUAt"
Testar "Order=SolDHUAt"           "Pagina=1&Order=SolDHUAt"
Testar "OrderBy=SolDHUAt"         "Pagina=1&OrderBy=SolDHUAt"
Testar "Sort=SolDHUAt"            "Pagina=1&Sort=SolDHUAt"
Testar "SortBy=SolDHUAt"          "Pagina=1&SortBy=SolDHUAt"
Testar "Campo=SolDHUAt"           "Pagina=1&Campo=SolDHUAt"
Testar "OrderBy=SolDHUAt desc"    "Pagina=1&OrderBy=SolDHUAt%20desc"
Testar "Ordem=UltAtualizacao"     "Pagina=1&Ordem=UltAtualizacao"
Testar "Ordem=SolDHUAt&Dir=desc"  "Pagina=1&Ordem=SolDHUAt&Dir=desc"

Write-Host ""
Write-Host "=== TENTATIVAS DE FILTRO POR STATUS ===" -ForegroundColor Cyan
Testar "SolStatus=Nova"           "Pagina=1&SolStatus=Nova"
Testar "Status=Nova"              "Pagina=1&Status=Nova"
Testar "status=Nova"              "Pagina=1&status=Nova"
Testar "situation=Nova"           "Pagina=1&situation=Nova"
Testar "Situacao=Nova"            "Pagina=1&Situacao=Nova"
Testar "SolStatus=Finalizada"     "Pagina=1&SolStatus=Finalizada"
Testar "Encerrada=0"              "Pagina=1&Encerrada=0"
Testar "SolEncerrada=0"           "Pagina=1&SolEncerrada=0"

Write-Host ""
Write-Host "=== TENTATIVAS DE FILTRO POR DATA ===" -ForegroundColor Cyan
Testar "DtInitial/DtFinal"        "Pagina=1&DtInitial=2026-09-14&DtFinal=2026-09-18"
Testar "DataInicial/DataFinal"    "Pagina=1&DataInicial=2026-09-14&DataFinal=2026-09-18"
Testar "SolDHUAtIni/Fim"          "Pagina=1&SolDHUAtIni=2026-09-14&SolDHUAtFim=2026-09-18"

Write-Host ""
Write-Host "COMO LER: qualquer linha cujo '1o SolID' seja DIFERENTE da referencia" -ForegroundColor Yellow
Write-Host "significa que o parametro foi aceito. Se todas forem iguais, a API ignora tudo." -ForegroundColor Yellow
Write-Host ""
Write-Host "Copie tudo acima e mande no chat." -ForegroundColor Green
Write-Host ""
