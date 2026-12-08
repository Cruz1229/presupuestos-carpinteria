param(
    [string]$AdminUser = 'postgres'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    Get-Command node.exe, pnpm.cmd -ErrorAction Stop | Out-Null
    & node.exe -e "const [a,b]=process.versions.node.split('.').map(Number); if(!((a===22&&b>=12)||a===24||a===26)){console.error('Use Node 22.12+, 24 LTS or 26.');process.exit(1)}"
    if ($LASTEXITCODE -ne 0) { throw 'Version de Node no compatible.' }
    $pnpmVersion = & pnpm.cmd --version
    if ($LASTEXITCODE -ne 0 -or $pnpmVersion -notmatch '^(10|11)\.') { throw 'Se requiere pnpm 10 u 11.' }
    Write-Host 'Instalando dependencias...'
    if (Test-Path 'pnpm-lock.yaml') {
        & pnpm.cmd install --frozen-lockfile
    } else {
        & pnpm.cmd install
    }
    if ($LASTEXITCODE -ne 0) { throw 'Fallo pnpm install.' }
    & pnpm.cmd build
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion.' }
    & pnpm.cmd check
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la comprobacion de tipos.' }

    $envFile = Join-Path $root 'apps/backend/.env'
    $dbScript = Join-Path $root 'apps/backend/scripts/setup-db.mjs'
    if (Test-Path -LiteralPath $envFile) {
        Write-Host 'Existe .env; se verificara sin modificarlo.'
        & node.exe $dbScript --verify
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo validar .env y PostgreSQL.' }
    } else {
        Write-Host 'Se creara una base de desarrollo nueva. PostgreSQL debe estar iniciado en 127.0.0.1:5432.'
        $secure = Read-Host "Contrasena local de PostgreSQL ($AdminUser)" -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $oldPassword = $env:PRESUPUESTOS_SETUP_PASSWORD
        $oldUser = $env:PRESUPUESTOS_SETUP_USER
        try {
            $env:PRESUPUESTOS_SETUP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            $env:PRESUPUESTOS_SETUP_USER = $AdminUser
            & node.exe $dbScript
            if ($LASTEXITCODE -ne 0) { throw 'No se completo la preparacion de PostgreSQL. Revisa el mensaje anterior.' }
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secure.Dispose()
            $env:PRESUPUESTOS_SETUP_PASSWORD = $oldPassword
            $env:PRESUPUESTOS_SETUP_USER = $oldUser
        }
    }
    Write-Host 'Preparacion completada. Ejecuta scripts/start-local.ps1.'
} finally {
    Pop-Location
}
