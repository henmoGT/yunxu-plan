@echo off
chcp 65001 >nul
title 云序计划 · 公网演示
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node 18+
  pause
  exit /b 1
)

echo 正在启动本地服务 + Cloudflare Quick Tunnel...
echo 出现公网地址后会自动复制并打开浏览器。
echo 停止请按 Ctrl+C。
node scripts\start-tunnel.mjs
pause
