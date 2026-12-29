# The AppSail service key is supplied by the deployment environment.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $homeDir = 'data/catalyst'
    $out = Join-Path $homeDir ('agent-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force "$out/state" | Out-Null
    foreach ($file in 'server','evidence','graph','graph_reader','groq_client','llm_store','observatory','catalyst_worker') {
        Copy-Item -LiteralPath "agents/$file.py" -Destination "$out/$file.py"
    }
    & .\agents\.venv\Scripts\python.exe -m pip install --target "$out/vendor" --only-binary=:all: --platform manylinux2014_x86_64 --platform manylinux_2_28_x86_64 --python-version 3.12 --no-compile --no-deps -r scripts/catalyst-linux.txt
    if ($LASTEXITCODE) { throw 'Failed to prepare Linux dependencies' }
    Write-Output (Resolve-Path $out).Path
} finally { Pop-Location }
