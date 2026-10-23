@echo off
chcp 65001 >nul
title Yunxu Plan
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18+.
  pause
  exit /b 1
)

echo.
echo  Yunxu Plan
echo.
echo  [1] Same Wi-Fi / hotspot - fastest, phone must be on the same network
echo  [2] Any network - temporary public URL, computer must stay on
echo.
set "networkMode="
set /p "networkMode=Choose 1 or 2 (Enter = 1): "

if "%networkMode%"=="2" (
  node scripts\start-yunxu.mjs --public
) else (
  node scripts\start-yunxu.mjs --lan
)
pause
