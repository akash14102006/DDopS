# The AppSail service key is supplied by the deployment environment.
param([string]$WheelCache)
$ErrorActionPreference = 'Stop'
if ($WheelCache) {
    $WheelCache = (Resolve-Path -LiteralPath $WheelCache).Path
    if (-not (Test-Path -LiteralPath $WheelCache -PathType Container)) { throw 'Expected a locked wheel directory' }
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $homeDir = 'data/catalyst'
    $out = Join-Path $homeDir ('agent-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force "$out/state" | Out-Null
    foreach ($file in 'server','evidence','graph','graph_reader','groq_client','llm_store','observatory','worker_state','pg_worker','catalyst_worker') {
        Copy-Item -LiteralPath "agents/$file.py" -Destination "$out/$file.py"
    }
    # pip on Windows writes Windows console launchers even when selecting Linux wheels.
    # Stage all wheels outside the deployment and copy only importable packages and metadata.
    $staging = Join-Path $homeDir ('pip-' + [guid]::NewGuid().ToString('N'))
    $python = '.\agents\.venv\Scripts\python.exe'
    $wheels = "$staging-wheels"
    $target = @('--only-binary=:all:', '--platform', 'manylinux2014_x86_64', '--platform', 'manylinux_2_28_x86_64',
        '--python-version', '3.12', '--no-deps', '--require-hashes', '-r', 'scripts/catalyst-linux.txt')
    if ($WheelCache) {
        # Both pip and worker_release.py verify the pinned hashes, including on offline rebuilds.
        $wheels = $WheelCache
    } else {
        & $python -I -m pip --isolated download --no-cache-dir --index-url https://pypi.org/simple -d $wheels @target
        if ($LASTEXITCODE) { throw 'Locked wheel download failed' }
    }
    & $python -I -m pip --isolated install --no-index --find-links $wheels --target $staging --no-compile @target
    if ($LASTEXITCODE) { throw 'Failed to prepare Linux dependencies' }
    New-Item -ItemType Directory -Path "$out/vendor" | Out-Null
    Get-ChildItem -LiteralPath $staging | Where-Object { $_.Name -notin 'bin','Scripts' } |
        ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination "$out/vendor" -Recurse }
    if (Get-ChildItem -LiteralPath $out -File -Recurse -Filter '*.exe') { throw 'Windows executable in Linux deployment' }
    & $python -I scripts/worker_release.py $out $wheels
    if ($LASTEXITCODE) { throw 'Worker release verification failed' }
    Write-Output (Resolve-Path $out).Path
} finally { Pop-Location }
