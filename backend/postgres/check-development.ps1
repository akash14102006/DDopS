# Only the approved development endpoint. Never inherit deployment settings.
param([string]$PrivateDir = (Join-Path $env:LOCALAPPDATA 'DDopS/Recovery-4350494'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$endpoint = 'ep-quiet-bonus-bs0jiumr.c-7.ap-southeast-1.aws.neon.tech'
$marker = 'dev-check-' + [guid]::NewGuid().ToString('N')
try {
    $path = Join-Path $PrivateDir 'neon-sg-development.dpapi'
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect(
        [IO.File]::ReadAllBytes($path), $null, 'CurrentUser')
    $config = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    if ($config.project -cne 'gentle-dream-86297940') { throw 'Wrong project' }
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $python = (Resolve-Path "$PSScriptRoot/../agents/.venv/Scripts/python.exe").Path
} catch {
    throw 'Development profile or runtime unavailable. No database test started.'
} finally {
    if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
}

function Invoke-StorageProbe([string]$Component, [string]$Phase) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.WorkingDirectory = $PSScriptRoot
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardError = $true
    $start.RedirectStandardOutput = $true
    $start.EnvironmentVariables.Clear()
    $start.EnvironmentVariables['SystemRoot'] = $env:SystemRoot
    $start.EnvironmentVariables['DDOPS_STORAGE'] = 'postgres'
    $prefix = 'DDOPS_' + $Component.ToUpperInvariant()
    $pin = $config.($Component + '_pin')
    if ($pin -cnotmatch '^[a-f0-9]{32}$' -or !$config.$Component) { throw 'Invalid profile' }
    $password = [Uri]::EscapeDataString($config.$Component)
    $start.EnvironmentVariables[$prefix + '_STORE_ID'] = $pin
    $start.EnvironmentVariables[$prefix + '_POSTGRES'] =
        "postgresql://ddops_${Component}_app:${password}@${endpoint}/neondb"
    if ($Component -eq 'web') {
        $start.FileName = $node
        $start.Arguments = "probe-web.mjs $Phase $marker"
    } else {
        $start.FileName = $python
        $start.Arguments = "-E probe_worker.py $Phase $marker"
    }
    $child = [Diagnostics.Process]::Start($start)
    try {
        $errors = $child.StandardError.ReadToEndAsync()
        $output = $child.StandardOutput.ReadToEndAsync()
        if (!$child.WaitForExit(60000)) { $child.Kill(); throw 'Probe timeout' }
        if ($child.ExitCode -ne 0 -or $output.Result.Trim() -cne 'ok') {
            throw "Development $Component $Phase failed. Diagnostics withheld."
        }
        Write-Host "$Component $Phase passed"
    } finally { $child.Dispose() }
}

foreach ($component in 'web','worker') {
    try {
        Invoke-StorageProbe $component write
        Invoke-StorageProbe $component restart
    } finally {
        Invoke-StorageProbe $component cleanup
    }
}
