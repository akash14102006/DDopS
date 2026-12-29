# Windows only. Import on the account which runs the local website.
[CmdletBinding()]
param([switch]$SecureInput)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
    Add-Type -AssemblyName System.Security
    $folder = Join-Path $env:LOCALAPPDATA 'DDopS'
    [void][IO.Directory]::CreateDirectory($folder)
    if ((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid store' }
    $path = Join-Path $folder 'accounts.dpapi'
    if ($SecureInput) {
        $line = [Text.StringBuilder]::new()
        while ($line.Length -lt 4096) {
            $c = [Console]::ReadKey($true).KeyChar
            if ($c -eq [char]13 -or $c -eq [char]10) { break }
            [void]$line.Append($c)
        }
        $inputValues = $line.ToString() | ConvertFrom-Json
        [void]$line.Clear()
    } else {
        $inputValues = @{}
        foreach ($field in 'GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SMTP_USER','SMTP_PASSWORD','SMTP_FROM','POSTHOG_PROJECT_TOKEN','POSTHOG_PROJECT_ID','GROQ_API_KEY') {
            $value = Read-Host $field -AsSecureString
            try { $inputValues[$field] = [Net.NetworkCredential]::new('', $value).Password }
            finally { $value.Dispose() }
        }
    }
    $config = [ordered]@{
        GOOGLE_CLIENT_ID = $inputValues.GOOGLE_CLIENT_ID
        GOOGLE_CLIENT_SECRET = $inputValues.GOOGLE_CLIENT_SECRET
        SMTP_USER = $inputValues.SMTP_USER
        SMTP_PASSWORD = $inputValues.SMTP_PASSWORD
        SMTP_FROM = $inputValues.SMTP_FROM
        SMTP_HOST = 'smtp-relay.brevo.com'
        SMTP_PORT = '587'
        POSTHOG_PROJECT_TOKEN = $inputValues.POSTHOG_PROJECT_TOKEN
        POSTHOG_PROJECT_ID = $inputValues.POSTHOG_PROJECT_ID
        POSTHOG_HOST = 'https://us.i.posthog.com'
    }
    foreach ($item in $config.Values) {
        if ($item -isnot [string] -or $item -notmatch '^[!-~]{1,512}$') { throw 'Invalid field' }
    }
    if ($config.GOOGLE_CLIENT_ID -notmatch '^[\w.-]+\.apps\.googleusercontent\.com$' -or
        $config.GOOGLE_CLIENT_SECRET -notmatch '^GOCSPX-[\w-]+$' -or
        $config.SMTP_USER -notmatch '^[\w.-]+@smtp-brevo\.com$' -or
        $config.SMTP_PASSWORD -notmatch '^xsmtpsib-[\w-]+$' -or
        $config.SMTP_FROM -notmatch '^[\w.+-]+@[\w.-]+\.[a-z]+$' -or
        $config.POSTHOG_PROJECT_ID -notmatch '^\d+$' -or
        $config.POSTHOG_PROJECT_TOKEN -notmatch '^phc_[\w-]+$' -or
        $inputValues.GROQ_API_KEY -notmatch '^gsk_[\w-]{32,100}$') { throw 'Invalid configuration' }

    function Save-ProtectedSetting([string]$Target, [byte[]]$Data, [bool]$HexFormat) {
        $temp = Join-Path $folder ([Guid]::NewGuid().ToString('N') + '.tmp')
        try {
            $cipher = [Security.Cryptography.ProtectedData]::Protect($Data,$null,'CurrentUser')
            if ($HexFormat) {
                [IO.File]::WriteAllText($temp,[BitConverter]::ToString($cipher).Replace('-',''))
            } else { [IO.File]::WriteAllBytes($temp,$cipher) }
            $check = [Security.Cryptography.ProtectedData]::Unprotect($cipher,$null,'CurrentUser')
            if ([Convert]::ToBase64String($check) -cne [Convert]::ToBase64String($Data)) { throw 'Readback failed' }
            if ([IO.File]::Exists($Target)) {
                if ((Get-Item -LiteralPath $Target).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid file' }
                $old = if ($HexFormat) {
                    [byte[]]$bytes = [regex]::Matches([IO.File]::ReadAllText($Target),'..') | ForEach-Object { [Convert]::ToByte($_.Value,16) }
                    $bytes
                } else { [IO.File]::ReadAllBytes($Target) }
                $previous = [Security.Cryptography.ProtectedData]::Unprotect([byte[]]$old,$null,'CurrentUser')
                try {
                    if ([Convert]::ToBase64String($previous) -ceq [Convert]::ToBase64String($Data)) { return }
                } finally { [Array]::Clear($previous,0,$previous.Length) }
                [IO.File]::Replace($temp,$Target,($Target+'.previous'))
            } else { [IO.File]::Move($temp,$Target) }
        } finally {
            [Array]::Clear($Data,0,$Data.Length)
            if ($check) { [Array]::Clear($check,0,$check.Length) }
            if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
        }
    }
    Save-ProtectedSetting $path ([Text.Encoding]::UTF8.GetBytes(($config | ConvertTo-Json -Compress))) $false
    Save-ProtectedSetting (Join-Path $folder 'groq.dpapi') ([Text.Encoding]::Unicode.GetBytes($inputValues.GROQ_API_KEY)) $true
    Write-Output 'Settings encrypted for this Windows account.'
} catch {
    throw 'Provider import failed. Check all fields and Windows permissions.'
} finally { $inputValues=$null; $config=$null }
