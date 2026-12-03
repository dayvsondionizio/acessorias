$ErrorActionPreference = 'Continue'

$envPath = Join-Path $PSScriptRoot '.env.local'
$linha   = Get-Content $envPath | Where-Object { $_ -match '^ACESSORIAS_API_TOKEN=' } | Select-Object -First 1
$token   = $linha.Split('=', 2)[1].Trim()
$headers = @{ Authorization = "Bearer $token" }

$PAGINAS = 40   # quantas paginas testar em cada configuracao

function Testar($nome, $pausaMs) {
    Write-Host ""
    Write-Host "===== $nome (serial, pausa ${pausaMs}ms) =====" -ForegroundColor Cyan

    $erros429 = 0
    $outrosErros = 0
    $registros = 0
    $inicio = Get-Date

    for ($p = 1; $p -le $PAGINAS; $p++) {
        try {
            $r = Invoke-RestMethod -Uri "https://app.acessorias.com/api/requests/ListAll?Pagina=$p" -Headers $headers -TimeoutSec 30
            if ($r) { $registros += $r.Count }
        } catch {
            $code = 0
            if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
            if ($code -eq 429) { $erros429++ } else { $outrosErros++ }
        }
        Start-Sleep -Milliseconds $pausaMs
    }

    $seg = ((Get-Date) - $inicio).TotalSeconds
    $projecao = ($seg / $PAGINAS) * 195

    Write-Host ("  tempo em {0} paginas : {1:N1}s" -f $PAGINAS, $seg)
    Write-Host ("  registros lidos      : {0}" -f $registros)
    Write-Host ("  erros 429            : {0}" -f $erros429) -ForegroundColor $(if ($erros429 -gt 0) { 'Red' } else { 'Green' })
    Write-Host ("  outros erros         : {0}" -f $outrosErros)
    Write-Host ("  PROJECAO 195 paginas : {0:N0}s  (~{1:N1} min)" -f $projecao, ($projecao / 60)) -ForegroundColor Yellow
}

Write-Host "Medindo o ritmo tolerado pela API do Acessorias." -ForegroundColor White
Write-Host "Nao abra o dashboard nem rode o npm run warm durante o teste." -ForegroundColor White

Testar "CONFIG A - rapido"     200
Write-Host "`n  ...pausa de 15s para a API respirar..." -ForegroundColor DarkGray
Start-Sleep -Seconds 15

Testar "CONFIG B - medio"      400
Write-Host "`n  ...pausa de 15s para a API respirar..." -ForegroundColor DarkGray
Start-Sleep -Seconds 15

Testar "CONFIG C - conservador" 700

Write-Host ""
Write-Host "Copie tudo acima e mande no chat." -ForegroundColor Green
Write-Host ""
