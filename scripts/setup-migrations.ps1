param([string]$AdminUser = 'postgres')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    & node.exe apps/backend/scripts/setup-db.mjs --verify
    if ($LASTEXITCODE -ne 0) { throw 'Ejecuta primero setup-local.ps1.' }
    if (Test-Path 'apps/backend/.env.migration') {
        & node.exe apps/backend/scripts/setup-migration-role.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Credenciales de migracion invalidas.' }
    } else {
        $secure = Read-Host "Contrasena local de PostgreSQL ($AdminUser)" -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $oldPassword = $env:PRESUPUESTOS_SETUP_PASSWORD
        $oldUser = $env:PRESUPUESTOS_SETUP_USER
        try {
            $env:PRESUPUESTOS_SETUP_USER = $AdminUser
            $env:PRESUPUESTOS_SETUP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            & node.exe apps/backend/scripts/setup-migration-role.mjs
            if ($LASTEXITCODE -ne 0) { throw 'No se completo la preparacion del rol de migracion.' }
        } finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secure.Dispose()
            $env:PRESUPUESTOS_SETUP_PASSWORD = $oldPassword
            $env:PRESUPUESTOS_SETUP_USER = $oldUser
        }
    }
} finally { Pop-Location }
