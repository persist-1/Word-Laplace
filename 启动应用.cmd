@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
set "ELECTRON_CACHE=%~dp0.cache\electron"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 24 或更新版本。
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
  call npm ci --cache .cache/npm
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
if not exist "dist\index.html" (
  call npm run build:icons
  if errorlevel 1 exit /b 1
  call npm run build
  if errorlevel 1 exit /b 1
)
set "TEMP=%~dp0data\temp"
set "TMP=%TEMP%"
if not exist "%TEMP%" mkdir "%TEMP%"
start "" "node_modules\electron\dist\electron.exe" .
