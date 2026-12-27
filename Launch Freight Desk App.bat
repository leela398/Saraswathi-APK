@echo off
title Saraswathi Enterprises - Freight Desk App
cd /d "%~dp0"

:: Check if Freight Desk backend is already listening on 127.0.0.1:3000
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 3000); $c.Close(); exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
  start /min "Freight Desk Backend" cmd /c "node --no-warnings local-server.js"
  powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){ try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 3000); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 250 } }"
)

set "APP_URL=http://127.0.0.1:3000/admin"
set "PROFILE_DIR=%LOCALAPPDATA%\SaraswathiFreightDeskApp"

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app="%APP_URL%" --user-data-dir="%PROFILE_DIR%" --new-window
  exit /b 0
)
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app="%APP_URL%" --user-data-dir="%PROFILE_DIR%" --new-window
  exit /b 0
)

start "" "%APP_URL%"
