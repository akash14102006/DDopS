# Use only the private Windows operator profile. No credentials in arguments or output.
param(
 [Parameter(Mandatory)][ValidateSet('save','verify','restore','capture','index','check-index','inspect')][string]$Mode,
 [string]$Archive,
 [string]$Project = (Join-Path $PSScriptRoot '../data/catalyst/slate-deploy'),
 [string]$PrivateDir = (Join-Path $env:LOCALAPPDATA 'DDopS/Recovery-4350494')
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$dir=(Resolve-Path -LiteralPath $PrivateDir).Path
$projectPath=(Resolve-Path -LiteralPath $Project).Path
$owner=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$acl=Get-Acl -LiteralPath $dir
foreach($rule in $acl.Access){
 if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $owner,'S-1-5-18','S-1-5-32-544'){throw 'Use a protected private directory'}
}
function Read-ProtectedHistory([string]$File){
 return [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($File),$null,'CurrentUser'))
}
function Save-ProtectedHistory([string]$File,[byte[]]$Bytes){
 $sealed=[Security.Cryptography.ProtectedData]::Protect($Bytes,$null,'CurrentUser')
 $out=[IO.File]::Open($File,'CreateNew','Write','None')
 try{$out.Write($sealed,0,$sealed.Length)}finally{$out.Dispose()}
 if((Read-ProtectedHistory $File) -cne [Convert]::ToBase64String($Bytes)){throw 'Readback failed'}
 (Get-Item -LiteralPath $File).IsReadOnly=$true
}
$request=@{}
if($Mode -eq 'inspect' -and !$Archive){
 $latest=Get-ChildItem -LiteralPath $dir -File -Filter 'restore-*.dpapi' | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
 if(!$latest){throw 'A protected recovery baseline is required'}
 $Archive=$latest.FullName
}
if($Mode -in 'save','verify','inspect'){
 $file=(Resolve-Path -LiteralPath $Archive).Path
 if([IO.Path]::GetDirectoryName($file) -ne $dir -or [IO.Path]::GetExtension($file) -ne '.dpapi'){throw 'Expected protected archive'}
 $request.archive=Read-ProtectedHistory $file
}
$key=Join-Path $dir 'history-key.dpapi'
if(!(Test-Path -LiteralPath $key)){
 if($Mode -ne 'save'){throw 'No archive key. Restore the original protected key.'}
 $bytes=New-Object byte[] 32
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
 try{$rng.GetBytes($bytes);Save-ProtectedHistory $key $bytes}finally{$rng.Dispose();[Array]::Clear($bytes,0,$bytes.Length)}
}
$request.key=Read-ProtectedHistory $key
if($Mode -in 'capture','inspect'){
 $request.service=[IO.File]::ReadAllText((Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../data/catalyst/worker/state/backend.key')).Path).Trim()
}
$writeLock=$null
Push-Location $projectPath
try{
 if($Mode -in 'save','capture','index','restore'){
  $writeLock=[IO.File]::Open((Join-Path $dir 'archive-writer.lock'),'OpenOrCreate','ReadWrite','None')
 }
 $raw=($request | ConvertTo-Json -Compress) | node (Join-Path $PSScriptRoot 'catalyst-history.mjs') $Mode
 if($LASTEXITCODE -ne 0){throw 'Catalyst history command failed'}
 $result=$raw | ConvertFrom-Json
 if($Mode -eq 'restore'){
  $file=Join-Path $dir ('restore-'+[guid]::NewGuid().ToString('N')+'.dpapi')
  Save-ProtectedHistory $file ([Text.Encoding]::UTF8.GetBytes($raw))
  Write-Output ('Verified private copy: '+[IO.Path]::GetFileName($file))
 }
 if($Mode -eq 'inspect'){
  $result | Select-Object verified,matched,indexed,events,visible,windowFull,missingFromWindow,pendingCapture,knownOriginal,beforeFirstLoss
 }else{$result | Select-Object created,verified,matched,events,indexed}
}finally{
 if($writeLock){$writeLock.Dispose()}
 $request.Clear()
 Pop-Location
}
