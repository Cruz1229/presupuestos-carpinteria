param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('generate:initial','generate','check','migrate','status','seed','seed:dev','test')]
    [string]$Action
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    & pnpm.cmd --filter @presupuestos/backend "db:$Action"
    if ($LASTEXITCODE -ne 0) { throw "Operacion de base de datos fallida: $Action" }
} finally { Pop-Location }
