@echo off
chcp 65001 >nul
title Yunxu Plan - Public Demo
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18+.
  pause
  exit /b 1
)

echo Starting local server + Cloudflare Quick Tunnel...
echo The public URL will be copied and opened automatically.
echo Press Ctrl+C to stop.
node scripts\start-tunnel.mjs
pause
