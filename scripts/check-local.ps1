$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    & node.exe 'apps/backend/scripts/setup-db.mjs' --verify
    if ($LASTEXITCODE -ne 0) { throw 'Conexion directa con PostgreSQL fallida.' }
    $checks = @(
        @{ Url = 'http://127.0.0.1:3001/health'; Service = 'api' },
        @{ Url = 'http://127.0.0.1:3001/health/db'; Service = 'postgresql' },
        @{ Url = 'http://127.0.0.1:3000/api/health'; Service = 'api' },
        @{ Url = 'http://127.0.0.1:3000/api/health/db'; Service = 'postgresql' }
    )
    $failed = $false
    foreach ($check in $checks) {
        try {
            $result = Invoke-RestMethod -Uri $check.Url -TimeoutSec 10
            if ($result.status -ne 'ok' -or $result.service -ne $check.Service) {
                throw 'Respuesta inesperada.'
            }
            Write-Host "[OK] $($check.Url)"
        } catch {
            Write-Host "[ERROR] $($check.Url)" -ForegroundColor Red
            $failed = $true
        }
    }
    try {
        $page = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 30
        if ($page.StatusCode -ne 200 -or $page.Content -notmatch 'Presupuestos Carpinter') { throw 'Pagina inesperada.' }
        Write-Host '[OK] Frontend'
    } catch {
        Write-Host '[ERROR] Frontend' -ForegroundColor Red
        $failed = $true
    }
    if ($failed) { throw 'Una o mas comprobaciones fallaron. Verifica que start-local.ps1 este ejecutandose.' }
    Write-Host 'Todas las comprobaciones de conectividad fueron satisfactorias.'
} finally {
    Pop-Location
}
