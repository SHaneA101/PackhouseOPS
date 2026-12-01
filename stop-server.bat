@echo off
setlocal

set "PACKHOUSE_PORT=%~1"
if not defined PACKHOUSE_PORT set "PACKHOUSE_PORT=3000"

powershell.exe -NoProfile -Command "$port = [int]$env:PACKHOUSE_PORT; $processIds = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if (-not $processIds) { Write-Host ('No server is listening on port ' + $port); exit 0 }; foreach ($listenerProcessId in $processIds) { $process = Get-Process -Id $listenerProcessId -ErrorAction SilentlyContinue; if (-not $process) { continue }; if ($process.ProcessName -ne 'node') { Write-Host ('Skipping non-Node process ' + $listenerProcessId + ' (' + $process.ProcessName + ')'); continue }; Write-Host ('Node process ' + $listenerProcessId + ' is listening on port ' + $port); $confirm = Read-Host 'Stop this process? [y/N]'; if ($confirm -match '^[Yy]$') { try { Stop-Process -Id $listenerProcessId -ErrorAction Stop; Wait-Process -Id $listenerProcessId -Timeout 5 -ErrorAction Stop; Write-Host 'Server stopped.' } catch { Write-Error ('Could not stop process ' + $listenerProcessId + '. Try running PowerShell as Administrator. ' + $_.Exception.Message); exit 1 } } else { Write-Host 'Server left running.' } }"
exit /b %ERRORLEVEL%


