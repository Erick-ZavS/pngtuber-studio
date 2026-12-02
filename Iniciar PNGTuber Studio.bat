@echo off
title PNGTuber Studio
cd /d "%~dp0"
where node >nul 2>nul || (echo Necesitas instalar Node.js desde https://nodejs.org & pause & exit /b 1)
if not exist node_modules (
  echo Instalando dependencias por primera vez...
  call npm install --omit=dev || (pause & exit /b 1)
)
start "" http://localhost:7474
node server.js
pause
