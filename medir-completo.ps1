param(
    [int]$PausaMs = 250,
    [int]$Paginas = 195,
    [int]$DescansoSeg = 120
)

$ErrorActionPreference = 'Continue'

$envPath = Join-Path $PSScriptRoot '.env.local'
$linha   = Get-Content $envPath | Where-Object { $_ -match '^ACESSORIAS_API_TOKEN=' } | Select-Object -First 1
$token   = $linha.Split('=', 2)[1].Trim()
$headers = @{ Authorization = "Bearer $token" }

Write-Host ""
Write-Host "Descansando ${DescansoSeg}s para a API recompor o saldo antes de medir..." -ForegroundColor DarkGray
Write-Host "(nao abra o dashboard nem rode mais nada ate terminar)" -ForegroundColor DarkGray
Start-Sleep -Seconds $DescansoSeg

Write-Host ""
Write-Host "===== VARREDURA COMPLETA: $Paginas paginas, serial, pausa ${PausaMs}ms =====" -ForegroundColor Cyan

$ok         = 0
$e429       = 0
$outros     = 0
$registros  = 0
$primeiro429 = 0
$retryAfters = @()
$inicio = Get-Date

for ($p = 1; $p -le $Paginas; $p++) {
    try {
        $resp = Invoke-WebRequest -Uri "https://app.acessorias.com/api/requests/ListAll?Pagina=$p" -Headers $headers -TimeoutSec 30 -UseBasicParsing
        $ok++
        $dados = $resp.Content | ConvertFrom-Json
        if ($dados) { $registros += $dados.Count }
    } catch {
        $code = 0
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        if ($code -eq 429) {
            $e429++
            if ($primeiro429 -eq 0) { $primeiro429 = $p }
            try {
                $ra = $_.Exception.Response.Headers['Retry-After']
                if ($ra) { $retryAfters += $ra }
            } catch { }
        } else {
            $outros++
        }
    }

    if ($p % 25 -eq 0) {
        $parcial = ((Get-Date) - $inicio).TotalSeconds
        Write-Host ("  pagina {0,3} | ok: {1,3} | 429: {2,3} | {3:N0}s" -f $p, $ok, $e429, $parcial) -ForegroundColor DarkGray
    }

    Start-Sleep -Milliseconds $PausaMs
}

$seg = ((Get-Date) - $inicio).TotalSeconds

Write-Host ""
Write-Host "----- RESULTADO -----" -ForegroundColor Yellow
Write-Host ("  pausa usada          : {0}ms" -f $PausaMs)
Write-Host ("  tempo total          : {0:N1}s  (~{1:N1} min)" -f $seg, ($seg / 60))
Write-Host ("  paginas com sucesso  : {0} de {1}" -f $ok, $Paginas)
Write-Host ("  registros lidos      : {0}" -f $registros)
Write-Host ("  erros 429            : {0}" -f $e429) -ForegroundColor $(if ($e429 -gt 0) { 'Red' } else { 'Green' })
Write-Host ("  outros erros         : {0}" -f $outros)
if ($primeiro429 -gt 0) {
    Write-Host ("  PRIMEIRO 429 na pag. : {0}   <- tamanho da rajada tolerada" -f $primeiro429) -ForegroundColor Magenta
}
if ($retryAfters.Count -gt 0) {
    Write-Host ("  Retry-After recebido : {0}" -f (($retryAfters | Select-Object -Unique) -join ', ')) -ForegroundColor Magenta
} else {
    Write-Host "  Retry-After recebido : (nenhum cabecalho)"
}
Write-Host ""
Write-Host "Copie tudo acima e mande no chat." -ForegroundColor Green
Write-Host ""
