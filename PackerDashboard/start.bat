@echo off
setlocal
cd /d "%~dp0.."
"C:\Program Files\nodejs\node.exe" server\index.js
exit /b %ERRORLEVEL%
