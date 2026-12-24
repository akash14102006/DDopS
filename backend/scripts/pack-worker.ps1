# Run on Windows after setting up backend/agents/.venv with Python 3.12.
# Keep this key outside source control. Only deploy the new worker directory.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $homeDir = 'data/catalyst'
    $out = Join-Path $homeDir ('agent-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force "$homeDir/worker/state", "$out/state" | Out-Null
    node -e "const fs=require('fs'),file='data/catalyst/worker/state/backend.key';if(!fs.existsSync(file))fs.writeFileSync(file,require('crypto').randomBytes(40).toString('base64url'),{flag:'wx',mode:384})"
    if ($LASTEXITCODE) { throw 'Service credential unavailable' }
    Copy-Item -LiteralPath "$homeDir/worker/state/backend.key" -Destination "$out/state/backend.key"
    if (Test-Path "$homeDir/provider.bin") {
        Copy-Item -LiteralPath "$homeDir/provider.bin" -Destination "$out/state/provider.bin"
    }
    foreach ($file in 'server','evidence','graph','graph_reader','groq_client','llm_store','observatory','catalyst_worker') {
        Copy-Item -LiteralPath "agents/$file.py" -Destination "$out/$file.py"
    }
    & .\agents\.venv\Scripts\python.exe -m pip install --target "$out/vendor" --only-binary=:all: --platform manylinux2014_x86_64 --platform manylinux_2_28_x86_64 --python-version 3.12 --no-compile --no-deps -r scripts/catalyst-linux.txt
    if ($LASTEXITCODE) { throw 'Failed to prepare Linux dependencies' }
    Write-Output (Resolve-Path $out).Path
} finally { Pop-Location }
