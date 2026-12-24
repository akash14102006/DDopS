# Rotate a local Groq key without storing plaintext in shell history or the project.
$ErrorActionPreference = 'Stop'
$directory = Join-Path $env:LOCALAPPDATA 'DDopS'
[void][IO.Directory]::CreateDirectory($directory)
$key = Read-Host 'Enter your new Groq API key' -AsSecureString
try {
    if ($key.Length -lt 36) { throw 'Key is too short.' }
    $protected = ConvertFrom-SecureString -SecureString $key
    [IO.File]::WriteAllText((Join-Path $directory 'groq.dpapi'),$protected)
    Write-Output 'Saved for this Windows account. Restart DDopS to load the new key.'
} finally {
    $key.Dispose()
}
