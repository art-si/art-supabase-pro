$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../../supabase/transfer-common.ps1')

$projectRef = 'ckbftoopuyophiebamwy'
$originalToken = $env:SUPABASE_ACCESS_TOKEN
$script:calls = 0
$script:scenario = ''
$script:loggedIn = $false
$script:loginCalls = 0

function Start-Sleep { param([int]$Seconds) }

function supabase {
  if (($args -join ' ') -ne 'login --agent=no') { throw 'Unexpected login CLI arguments.' }
  $script:loginCalls++
  if ($script:scenario -in @('interactive-login', 'empty-null', 'empty-array', 'forbidden', 'unauthorized-status')) {
    if ($env:SUPABASE_ACCESS_TOKEN) { throw 'Inherited token overrides browser login.' }
    $script:loggedIn = $true
    $global:LASTEXITCODE = 0
  }
  else { $global:LASTEXITCODE = 1 }
}

function Invoke-SupabaseQuiet {
  param([string[]]$Arguments)

  if (($Arguments -join ' ') -ne 'projects list --agent=no --output json') {
    throw 'Project lookup must use supported CLI arguments.'
  }

  $script:calls++
  if (($script:scenario -eq 'saved-login' -and -not $env:SUPABASE_ACCESS_TOKEN) -or
      ($script:scenario -eq 'environment-token' -and $env:SUPABASE_ACCESS_TOKEN) -or
      ($script:scenario -eq 'transient-recovery' -and $script:calls -gt 1) -or
      ($script:scenario -in @('interactive-login', 'empty-null', 'empty-array', 'forbidden', 'unauthorized-status') -and $script:loggedIn)) {
    return [pscustomobject]@{
      Succeeded = $true
      Output = '{"projects":[{"ref":"ckbftoopuyophiebamwy"}]}'
    }
  }
  if ($script:scenario -eq 'array') {
    return [pscustomobject]@{ Succeeded = $true; Output = '[{"ref":"ckbftoopuyophiebamwy"}]' }
  }
  if ($script:scenario -eq 'empty-null') {
    return [pscustomobject]@{ Succeeded = $true; Output = 'null' }
  }
  if ($script:scenario -eq 'empty-array') {
    return [pscustomobject]@{ Succeeded = $true; Output = '[]' }
  }
  if ($script:scenario -eq 'forbidden') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'unexpected list projects status 403: permission denied' }
  }
  if ($script:scenario -eq 'unauthorized-status') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'unexpected list projects status 401' }
  }
  if ($script:scenario -eq 'malformed') {
    return [pscustomobject]@{ Succeeded = $true; Output = '{not-json' }
  }
  if ($script:scenario -eq 'network') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'connection timeout' }
  }
  if ($script:scenario -eq 'transient-recovery') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'connection timeout' }
  }
  if ($script:scenario -eq 'proxy-unavailable') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'proxyconnect tcp: fixture-secret' }
  }
  if ($script:scenario -eq 'cli-error') {
    return [pscustomobject]@{ Succeeded = $false; Output = ''; Error = 'unknown flag: fixture-secret' }
  }
  return [pscustomobject]@{ Succeeded = $false; Output = '{"error":{"message":"Invalid access token"}}'; Error = '' }
}

try {
  $script:scenario = 'saved-login'
  $env:SUPABASE_ACCESS_TOKEN = 'invalid-fixture-token'
  Assert-SupabaseCliProjectAccess -ProjectRef $projectRef
  if ($script:calls -ne 2 -or $env:SUPABASE_ACCESS_TOKEN) {
    throw 'The saved CLI login did not replace an invalid inherited token.'
  }

  $script:scenario = 'environment-token'
  $script:calls = 0
  $env:SUPABASE_ACCESS_TOKEN = 'valid-fixture-token'
  Assert-SupabaseCliProjectAccess -ProjectRef $projectRef
  if ($script:calls -ne 1 -or $env:SUPABASE_ACCESS_TOKEN -ne 'valid-fixture-token') {
    throw 'A working environment token was not preserved.'
  }

  $script:scenario = 'no-access'
  $script:calls = 0
  $env:SUPABASE_ACCESS_TOKEN = 'invalid-fixture-token'
  $failed = $false
  try { Assert-SupabaseCliProjectAccess -ProjectRef $projectRef -NonInteractive }
  catch { $failed = $true }
  if (-not $failed -or $script:calls -ne 2 -or
      $env:SUPABASE_ACCESS_TOKEN -ne 'invalid-fixture-token') {
    throw 'An unavailable saved login did not fail and restore the environment token.'
  }

  $script:scenario = 'interactive-login'
  Assert-SupabaseCliProjectAccess -ProjectRef $projectRef
  if ($script:loginCalls -ne 1 -or $env:SUPABASE_ACCESS_TOKEN) {
    throw 'Browser login did not recover expired credentials.'
  }

  $script:scenario = 'array'
  Assert-SupabaseCliProjectAccess -ProjectRef $projectRef

  $script:scenario = 'transient-recovery'
  $script:calls = 0
  Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
  Assert-SupabaseCliProjectAccess -ProjectRef $projectRef
  if ($script:calls -ne 2) { throw 'A transient project lookup failure must retry and recover.' }

  foreach ($scenario in @('proxy-unavailable', 'cli-error')) {
    $script:scenario = $scenario
    $script:calls = 0
    $message = ''
    try { Assert-SupabaseCliProjectAccess -ProjectRef $projectRef -NonInteractive }
    catch { $message = $_.Exception.Message }
    $expectedCalls = if ($scenario -eq 'proxy-unavailable') { 3 } else { 1 }
    if ($script:calls -ne $expectedCalls -or $message -notmatch 'CLI error' -or $message -match 'fixture-secret') {
      throw "The $scenario failure did not produce a safe and actionable diagnostic."
    }
    if ($scenario -eq 'proxy-unavailable' -and $message -notmatch 'configured HTTP proxy') {
      throw 'A proxy connection failure must identify the proxy as the likely cause.'
    }
  }

  foreach ($scenario in @('empty-null', 'empty-array', 'forbidden', 'unauthorized-status')) {
    $script:scenario = $scenario
    $script:loggedIn = $false
    Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
    $beforeLogin = $script:loginCalls
    Assert-SupabaseCliProjectAccess -ProjectRef $projectRef
    if ($script:loginCalls -ne ($beforeLogin + 1)) {
      throw "The $scenario project lookup must allow interactive login."
    }
  }

  foreach ($scenario in @('empty-null', 'empty-array', 'forbidden', 'unauthorized-status')) {
    $script:scenario = $scenario
    $script:loggedIn = $false
    Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
    try {
      Assert-SupabaseCliProjectAccess -ProjectRef $projectRef -NonInteractive
      throw "The $scenario project lookup should require login or project access."
    }
    catch {
      if ($_.Exception.Message -notmatch 'login or project access is required') { throw }
    }
  }

  foreach ($scenario in @('network', 'malformed', 'cancelled')) {
    $script:scenario = $scenario
    $env:SUPABASE_ACCESS_TOKEN = 'invalid-fixture-token'
    $beforeLogin = $script:loginCalls
    $failed = $false
    try { Assert-SupabaseCliProjectAccess -ProjectRef $projectRef }
    catch { $failed = $true }
    if (-not $failed -or $env:SUPABASE_ACCESS_TOKEN -ne 'invalid-fixture-token') {
      throw 'Failed recovery must stop and preserve the inherited token.'
    }
    $expectedLoginCalls = if ($scenario -in @('network', 'malformed')) { 0 } else { 1 }
    if ($script:loginCalls -ne ($beforeLogin + $expectedLoginCalls)) {
      throw 'Network and invalid-response failures must not trigger login; cancelled login must not loop.'
    }
  }

  Write-Host 'Supabase CLI project authentication fallback checks passed.' -ForegroundColor Green
}
finally {
  if ($null -eq $originalToken) {
    Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
  }
  else {
    $env:SUPABASE_ACCESS_TOKEN = $originalToken
  }
}
