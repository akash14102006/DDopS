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
    # pip on Windows writes Windows console launchers even when selecting Linux wheels.
    # Stage all wheels outside the deployment and copy only importable packages and metadata.
    $staging = Join-Path $homeDir ('pip-' + [guid]::NewGuid().ToString('N'))
    & .\agents\.venv\Scripts\python.exe -m pip install --target $staging --only-binary=:all: --platform manylinux2014_x86_64 --platform manylinux_2_28_x86_64 --python-version 3.12 --no-compile --no-deps -r scripts/catalyst-linux.txt
    if ($LASTEXITCODE) { throw 'Failed to prepare Linux dependencies' }
    New-Item -ItemType Directory -Path "$out/vendor" | Out-Null
    Get-ChildItem -LiteralPath $staging | Where-Object { $_.Name -notin 'bin','Scripts' } |
        ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination "$out/vendor" -Recurse }
    if (Get-ChildItem -LiteralPath $out -File -Recurse -Filter '*.exe') { throw 'Windows executable in Linux deployment' }
    Write-Output (Resolve-Path $out).Path
} finally { Pop-Location }
