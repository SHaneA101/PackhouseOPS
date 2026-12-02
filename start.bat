@echo off
setlocal
cd /d "%~dp0"

rem Keep the public API tunnel available for the GitHub Pages frontend.
rem The Windows Cloudflared service may be installed without the tunnel
rem arguments, so start a correctly configured connector when the public
rem health endpoint is not already reachable.
set "CLOUDFLARED=%ProgramFiles(x86)%\cloudflared\cloudflared.exe"
if not exist "%CLOUDFLARED%" set "CLOUDFLARED=%ProgramFiles%\cloudflared\cloudflared.exe"
set "TUNNEL_CONFIG=%~dp0cloudflared\config.yml"
set "TUNNEL_ID=f767154e-2d6a-44b3-bc2a-02daf0ffabff"

if exist "%CLOUDFLARED%" if exist "%TUNNEL_CONFIG%" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'https://api.packhouse-operations.com/health' -TimeoutSec 3 | Out-Null; exit 0 } catch { exit 1 }"
  if errorlevel 1 start "Packhouse API tunnel" /b "%CLOUDFLARED%" --config "%TUNNEL_CONFIG%" tunnel run "%TUNNEL_ID%"
)

"C:\Program Files\nodejs\node.exe" server\index.js
exit /b %ERRORLEVEL%
