param([switch]$Offline)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
Set-Location $PSScriptRoot
if (-not (Test-Path '.venv\Scripts\python.exe')) {
    & py -3 -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Virtual environment creation failed' }
}
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$requirements = if ($Offline) { 'requirements.txt' } else { 'requirements-proxy.txt' }
$imports = if ($Offline) { 'import yaml, ruamel.yaml' } else { 'import yaml, ruamel.yaml, mitmproxy' }
# Windows PowerShell can turn redirected native stderr into a terminating error.
$dependencyCheck = @"
try:
    $imports
except ImportError:
    raise SystemExit(1)
"@
& $python -c $dependencyCheck
if ($LASTEXITCODE -ne 0) {
    & $python -m pip install -r $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
}
& $python server.py @args
exit $LASTEXITCODE
