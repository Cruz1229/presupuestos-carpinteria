$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    if (-not (Test-Path 'apps/backend/.env')) {
        throw 'Ejecuta scripts/setup-local.ps1 primero.'
    }
    & node.exe 'apps/backend/scripts/setup-db.mjs' --verify
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL local no disponible.' }
    Write-Host 'Frontend: http://127.0.0.1:3000'
    Write-Host 'API: http://127.0.0.1:3001/health'
    Write-Host 'Para detener ambos servicios, usa Ctrl+C.'
    & pnpm.cmd dev
    if ($LASTEXITCODE -ne 0) { throw 'Error al iniciar el sistema.' }
} finally {
    Pop-Location
}
