param([switch]$Offline)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path '.venv\Scripts\python.exe')) {
    & py -3 -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Virtual environment creation failed' }
}
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$requirements = if ($Offline) { 'requirements.txt' } else { 'requirements-proxy.txt' }
$imports = if ($Offline) { 'import yaml, ruamel.yaml' } else { 'import yaml, ruamel.yaml, mitmproxy' }
& $python -c $imports 2>$null
if ($LASTEXITCODE -ne 0) {
    & $python -m pip install -r $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
}
& $python server.py @args
