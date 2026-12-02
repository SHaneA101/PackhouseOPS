#requires -RunAsAdministrator

$ErrorActionPreference = 'Stop'
$taskName = 'Packhouse Operations Backend'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverPath = Join-Path $projectRoot 'server\index.js'
$nodePath = 'C:\Program Files\nodejs\node.exe'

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

Write-Host "Scheduled task '$taskName' installed successfully."
Write-Host 'It will start automatically when Windows starts.'
Write-Host 'The current Node process is already serving port 3000; leave it running until the next restart.'
