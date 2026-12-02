#requires -RunAsAdministrator

$ErrorActionPreference = 'Stop'
$defaultTaskName = 'Packhouse Operations Backend'
$legacyTaskName = 'Start Packhouse OPS server'
$taskName = if (Get-ScheduledTask -TaskName $legacyTaskName -ErrorAction SilentlyContinue) {
  $legacyTaskName
} else {
  $defaultTaskName
}
$tunnelTaskName = 'Packhouse API Tunnel'
$projectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$serverPath = Join-Path $projectRoot 'server\index.js'
$nodePath = 'C:\Program Files\nodejs\node.exe'
$cloudflaredPath = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$tunnelConfigPath = Join-Path $projectRoot 'cloudflared\config.yml'
$tunnelId = 'f767154e-2d6a-44b3-bc2a-02daf0ffabff'

if (-not (Test-Path -LiteralPath $nodePath)) {
  $nodeCommand = Get-Command node.exe -ErrorAction Stop
  $nodePath = $nodeCommand.Source
}

if (-not (Test-Path -LiteralPath $serverPath)) {
  throw "Backend entry point not found: $serverPath"
}

$action = New-ScheduledTaskAction `
  -Execute $nodePath `
  -Argument ('"' + $serverPath + '"') `
  -WorkingDirectory $projectRoot
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RestartCount 5 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger $trigger `
  -Principal $principal `
  -Settings $settings `
  -Description 'Runs the Packhouse Operations Node backend on port 3000.' `
  -Force | Out-Null

if (Test-Path -LiteralPath $cloudflaredPath) {
  if (-not (Test-Path -LiteralPath $tunnelConfigPath)) {
    throw "Cloudflared is installed but the tunnel config is missing: $tunnelConfigPath"
  }

  $tunnelAction = New-ScheduledTaskAction `
    -Execute $cloudflaredPath `
    -Argument ('--config "' + $tunnelConfigPath + '" tunnel run ' + $tunnelId) `
    -WorkingDirectory $projectRoot

  Register-ScheduledTask `
    -TaskName $tunnelTaskName `
    -Action $tunnelAction `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Description 'Publishes the Packhouse Node API through the Cloudflare tunnel.' `
    -Force | Out-Null

  Write-Host "Scheduled task '$tunnelTaskName' installed successfully."
} else {
  Write-Warning "Cloudflared was not found at $cloudflaredPath; the backend task was installed, but the public API tunnel still needs to be configured."
}

Write-Host "Scheduled task '$taskName' installed successfully and points to $projectRoot."
Write-Host 'It will start automatically when Windows starts.'
Write-Host 'The current Node process is already serving port 3000; leave it running until the next restart.'
