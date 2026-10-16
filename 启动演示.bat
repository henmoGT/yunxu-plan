@echo off
chcp 65001 >nul
title 云序计划 · 本地演示
cd /d "%~dp0backend"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node 18+
  pause
  exit /b 1
)

echo 正在启动本地服务，浏览器将自动打开...
start "" /min cmd /c "timeout /t 3 /nobreak >nul & start "" http://127.0.0.1:8787"
npx wrangler dev
pause
