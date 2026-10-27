param(
  [Parameter(Mandatory = $true)]
  [string]$VideoPath,

  [Parameter(Mandatory = $true)]
  [string]$TeamInfoPath
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$outputRoot = Join-Path $root "output"
$packageRoot = Join-Path $outputRoot "submission"
$staging = Join-Path $packageRoot "云序计划-作品提交包"
$sourceDir = Join-Path $staging "01-源代码"
$docDir = Join-Path $staging "02-技术文档"
$videoDir = Join-Path $staging "03-演示视频"
$guideDir = Join-Path $staging "04-评委说明"
$stamp = Get-Date -Format "yyyyMMdd"
$zipPath = Join-Path $packageRoot "云序计划-作品提交包-$stamp.zip"

foreach ($required in @(
  (Resolve-Path $VideoPath).Path,
  (Resolve-Path $TeamInfoPath).Path,
  (Join-Path $outputRoot "pdf\云序计划-技术文档.pdf"),
  (Join-Path $outputRoot "pdf\云序计划-评委使用说明.pdf")
)) {
  if (-not (Test-Path -LiteralPath $required)) {
    throw "缺少提交材料：$required"
  }
}

New-Item -ItemType Directory -Force -Path $packageRoot | Out-Null
$resolvedPackageRoot = (Resolve-Path $packageRoot).Path
if (-not $staging.StartsWith($resolvedPackageRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw "提交包暂存目录超出 output/submission，已停止。"
}
if (Test-Path -LiteralPath $staging) {
  Remove-Item -LiteralPath $staging -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $sourceDir, $docDir, $videoDir, $guideDir | Out-Null

$robocopyArgs = @(
  $root,
  $sourceDir,
  "/E",
  "/XD", ".git", "node_modules", ".wrangler", "tmp", "backups", "submission",
  "/XF", "cloudflared.exe", ".dev.vars", "*.log",
  "/NFL", "/NDL", "/NJH", "/NJS", "/NP"
)
& robocopy @robocopyArgs
if ($LASTEXITCODE -gt 7) {
  throw "复制源代码失败，robocopy 退出代码：$LASTEXITCODE"
}

Copy-Item -LiteralPath (Join-Path $outputRoot "pdf\云序计划-技术文档.pdf") -Destination (Join-Path $docDir "云序计划-技术文档.pdf") -Force
Copy-Item -LiteralPath (Join-Path $outputRoot "pdf\云序计划-评委使用说明.pdf") -Destination (Join-Path $guideDir "云序计划-评委使用说明.pdf") -Force
Copy-Item -LiteralPath (Resolve-Path $VideoPath).Path -Destination (Join-Path $videoDir "云序计划-演示视频.mp4") -Force
Copy-Item -LiteralPath (Resolve-Path $TeamInfoPath).Path -Destination (Join-Path $staging "团队与评审信息.txt") -Force
$subtitlePath = Join-Path $outputRoot "video\云序计划-字幕.srt"
if (Test-Path -LiteralPath $subtitlePath) {
  Copy-Item -LiteralPath $subtitlePath -Destination (Join-Path $videoDir "云序计划-字幕.srt") -Force
}

$gitLogPath = Join-Path $sourceDir "Git提交记录.txt"
git -C $root log --date=iso --pretty=format:"%h  %ad  %s" | Set-Content -LiteralPath $gitLogPath -Encoding UTF8
"https://github.com/henmoGT/yunxu-plan" | Set-Content -LiteralPath (Join-Path $sourceDir "Git仓库地址.txt") -Encoding UTF8

$files = Get-ChildItem -LiteralPath $staging -Recurse -File
$manifest = @(
  "云序计划作品提交包",
  "生成时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
  "Git 仓库：https://github.com/henmoGT/yunxu-plan",
  "源代码文件：$($files.Count) 个",
  "源代码总大小：$([math]::Round((($files | Measure-Object Length -Sum).Sum / 1MB), 2)) MB",
  "",
  "目录说明：",
  "01-源代码：正式项目源码、README、环境变量模板和 Git 提交记录",
  "02-技术文档：比赛要求的 PDF 技术文档",
  "03-演示视频：5-8 分钟 1080p MP4，附带可选 SRT 字幕",
  "04-评委说明：评审体验路径和常见问题",
  "团队与评审信息.txt：团队信息、演示地址和测试账号",
  "",
  "安全说明：",
  "压缩包不包含 .dev.vars、API Key、Token、本地 D1、数据库备份、node_modules 或 cloudflared.exe。"
)
$manifest | Set-Content -LiteralPath (Join-Path $staging "提交清单.txt") -Encoding UTF8

if (Test-Path -LiteralPath $zipPath) {
  Remove-Item -LiteralPath $zipPath -Force
}
Compress-Archive -LiteralPath $staging -DestinationPath $zipPath -CompressionLevel Optimal

Write-Host ""
Write-Host "提交包已生成：" -ForegroundColor Green
Write-Host $zipPath
Write-Host "大小：$([math]::Round((Get-Item -LiteralPath $zipPath).Length / 1MB, 2)) MB"
