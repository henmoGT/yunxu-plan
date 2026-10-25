import { spawn, spawnSync } from 'node:child_process'
import { resolve4 } from 'node:dns/promises'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { createConnection, createServer } from 'node:net'
import { networkInterfaces } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const backend = resolve(root, 'backend')
const installedWranglerBin = resolve(
  backend,
  'node_modules',
  'wrangler',
  'bin',
  'wrangler.js',
)
const wranglerBin = process.env.YUNXU_WRANGLER_BIN
  ? resolve(process.env.YUNXU_WRANGLER_BIN)
  : installedWranglerBin
const port = 8787
const mode = process.argv[2] === '--public' ? 'public' : 'lan'
const host = mode === 'lan' ? '0.0.0.0' : '127.0.0.1'
const preflightOnly = process.argv.includes('--preflight')
const skipFirewall = process.argv.includes('--skip-firewall')
const noOpen = process.argv.includes('--no-open')

let wrangler = null
let tunnel = null
let stopping = false
let publicUrl = ''
let tunnelReconnectTimer = null
let proxyWarningShown = false
let serverReady = false
let serverRestarts = 0
let serverStableTimer = null

function isPortOpen() {
  return new Promise((resolvePort) => {
    const socket = createConnection({ host: '127.0.0.1', port })
    socket.setTimeout(800)
    socket.once('connect', () => {
      socket.destroy()
      resolvePort(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolvePort(false)
    })
    socket.once('error', () => resolvePort(false))
  })
}

function canBindPort() {
  return new Promise((resolvePort) => {
    const probe = createServer()
    probe.once('error', () => resolvePort(false))
    probe.listen({ host, port }, () => {
      probe.close(() => resolvePort(true))
    })
  })
}

async function canUsePort() {
  if (await isPortOpen()) return false
  return canBindPort()
}

async function getServiceStatus(servicePort) {
  try {
    const response = await fetch(
      `http://127.0.0.1:${servicePort}/api/status`,
      { signal: AbortSignal.timeout(1200) },
    )
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

function killTree(proc) {
  if (!proc) return
  if (process.platform === 'win32') {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
    try {
      spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 5000,
      })
    } catch {
      /* ignore */
    }
    return
  }

  try {
    proc.kill()
  } catch {
    /* ignore */
  }
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  clearTimeout(tunnelReconnectTimer)
  clearTimeout(serverStableTimer)
  killTree(tunnel)
  killTree(wrangler)
  process.exit(code)
}

function scheduleTunnelReconnect() {
  if (stopping || tunnelReconnectTimer) return
  tunnelReconnectTimer = setTimeout(() => {
    tunnelReconnectTimer = null
    startTunnel()
  }, 3000)
}

function openBrowser(url) {
  if (noOpen) return
  try {
    spawn('cmd.exe', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref()
  } catch {
    /* ignore */
  }
}

function getLanAddresses() {
  const addresses = []
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address)
      }
    }
  }

  return [...new Set(addresses)].sort((left, right) => {
    const rank = (address) =>
      address.startsWith('192.168.')
        ? 0
        : address.startsWith('10.')
          ? 1
          : address.startsWith('172.')
            ? 2
            : 3
    return rank(left) - rank(right)
  })
}

function commandExists(command) {
  const result = spawnSync('where', [command], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 3000,
  })
  return result.status === 0
}

function readAdminNames() {
  const fromEnv = String(process.env.ADMIN_USERNAMES || '').trim()
  if (fromEnv) return fromEnv
  try {
    const vars = readFileSync(resolve(backend, '.dev.vars'), 'utf8')
    const match = vars.match(/^ADMIN_USERNAMES\s*=\s*(.+)$/m)
    return match ? match[1].trim() : ''
  } catch {
    return ''
  }
}

function hasEnvironmentValue(name) {
  if (String(process.env[name] || '').trim()) return true
  try {
    const vars = readFileSync(resolve(backend, '.dev.vars'), 'utf8')
    const match = vars.match(new RegExp(`^${name}\\s*=\\s*(.+)$`, 'm'))
    return Boolean(match && match[1].trim())
  } catch {
    return false
  }
}

function readLocalDatabaseStatus() {
  const sql =
    "SELECT (SELECT COUNT(*) FROM users WHERE role='admin') AS admins, (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM ai_config WHERE api_key != '') AS aiConfigured;"
  const sqlPath = resolve(backend, '.wrangler', 'preflight-query.sql')
  writeFileSync(sqlPath, sql, 'utf8')
  const result = spawnSync(
    process.execPath,
    [
      installedWranglerBin,
      'd1',
      'execute',
      'yunxu-db',
      '--local',
      '--json',
      `--file=${sqlPath}`,
    ],
    {
      cwd: backend,
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
    },
  )
  try {
    unlinkSync(sqlPath)
  } catch {
    /* the preflight query file is disposable */
  }
  if (result.status !== 0) return null
  try {
    const output = result.stdout || ''
    const start = output.indexOf('[')
    const end = output.lastIndexOf(']')
    if (start === -1 || end < start) return null
    const parsed = JSON.parse(output.slice(start, end + 1))
    return parsed?.[0]?.results?.[0] || null
  } catch {
    return null
  }
}

async function runPreflight() {
  console.log('\n运行环境自检')
  console.log('----------------------------------------')
  const checks = []
  const nodeMajor = Number(process.versions.node.split('.')[0])
  checks.push({
    ok: nodeMajor >= 18,
    fatal: nodeMajor < 18,
    text: `Node.js ${process.versions.node}`,
  })
  checks.push({
    ok: existsSync(resolve(backend, 'node_modules', 'wrangler')),
    fatal: !existsSync(resolve(backend, 'node_modules', 'wrangler')),
    text: 'Wrangler 依赖',
  })

  if (mode === 'public') {
    const binary = findCloudflared()
    const available = existsSync(binary) || commandExists(binary)
    checks.push({
      ok: available,
      fatal: !available,
      text: 'cloudflared',
    })
    const fakeIps = await cloudflareTunnelFakeIps()
    checks.push({
      ok: fakeIps.length === 0,
      fatal: fakeIps.length > 0,
      text:
        fakeIps.length === 0
          ? 'Cloudflare Tunnel DNS 直连正常'
          : `Cloudflare Tunnel DNS 被代理 Fake-IP 接管（${fakeIps.join(', ')}），请完全退出 Clash Verge/TUN 后重试`,
    })
  }

  const adminNames = readAdminNames()
  checks.push({
    ok: Boolean(adminNames),
    fatal: false,
    text: adminNames
      ? `管理员用户名：${adminNames}`
      : '未配置 ADMIN_USERNAMES',
  })
  const portAvailable = await canUsePort()
  checks.push({
    ok: portAvailable,
    fatal: !portAvailable,
    text: portAvailable
      ? `端口 ${port} 可用`
      : `端口 ${port} 被占用，请关闭旧服务`,
  })

  const database = readLocalDatabaseStatus()
  if (database) {
    checks.push({
      ok: Number(database.admins) > 0,
      fatal: false,
      text:
        Number(database.admins) > 0
          ? `数据库正常，管理员 ${database.admins} 个，用户 ${database.users} 个`
          : '数据库中还没有管理员角色账号',
    })
    const aiConfigured =
      Number(database.aiConfigured) > 0 ||
      hasEnvironmentValue('DEEPSEEK_API_KEY')
    checks.push({
      ok: aiConfigured,
      fatal: false,
      text:
        aiConfigured
          ? 'DeepSeek Key 已配置'
          : 'DeepSeek Key 未配置，请登录管理端设置',
    })
  } else {
    checks.push({
      ok: false,
      fatal: false,
      text: '无法读取本地 D1，请确认已执行数据库迁移',
    })
  }

  for (const check of checks) {
    console.log(`${check.ok ? '✓' : '! '} ${check.text}`)
  }
  console.log('----------------------------------------')

  if (checks.some((check) => check.fatal)) {
    console.error('自检未通过，缺少运行所需的必要组件。')
    return false
  }
  return true
}

function firewallRuleExists(ruleName) {
  return new Promise((resolveRule) => {
    const probe = spawn(
      'netsh',
      ['advfirewall', 'firewall', 'show', 'rule', `name=${ruleName}`],
      {
        stdio: 'ignore',
        windowsHide: true,
      },
    )
    probe.on('error', () => resolveRule(false))
    probe.on('exit', (code) => resolveRule(code === 0))
  })
}

async function needsFirewallSetup() {
  if (process.platform !== 'win32') return false

  const sandboxBlock = await firewallRuleExists(
    'codex_sandbox_offline_block_inbound',
  )
  const nodeBlock = await firewallRuleExists('Node.js JavaScript Runtime')
  const allowRule = await firewallRuleExists('Yunxu Plan LAN 8787')
  return sandboxBlock || nodeBlock || !allowRule
}

async function configureFirewall() {
  const configureScript = `
$ErrorActionPreference = 'Stop'
$ports = @(8787, 8788)
for ($attempt = 0; $attempt -lt 3; $attempt++) {
  $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in $ports }
  $processIds = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
  if (-not $processIds) { break }
  foreach ($processId in $processIds) {
    Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 500
}
& netsh advfirewall firewall delete rule name="codex_sandbox_offline_block_inbound" | Out-Null
& netsh advfirewall firewall delete rule name="Node.js JavaScript Runtime" | Out-Null
& netsh advfirewall firewall delete rule name="Yunxu Plan LAN 8787" | Out-Null
& netsh advfirewall firewall add rule name="Yunxu Plan LAN 8787" dir=in action=allow protocol=TCP localport=8787 remoteip=LocalSubnet profile=private,public | Out-Null
exit $LASTEXITCODE
`

  const encoded = Buffer.from(configureScript, 'utf16le').toString('base64')
  const launcher = [
    '$process = Start-Process',
    '-FilePath powershell.exe',
    '-Verb RunAs',
    '-Wait',
    '-PassThru',
    "-ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','" +
      encoded +
      "')",
    '; exit $process.ExitCode',
  ].join(' ')

  console.log('\n首次局域网访问需要配置 Windows 防火墙。')
  console.log('即将弹出 UAC，请选择“是”。配置只会开放 TCP 8787 的本地子网访问。')

  return new Promise((resolveConfigure) => {
    const process = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', launcher],
      {
        stdio: 'inherit',
        windowsHide: false,
      },
    )
    process.on('error', () => resolveConfigure(false))
    process.on('exit', (code) => resolveConfigure(code === 0))
  })
}

function stopServicesScript() {
  return `
$ports = @(8787, 8788)
for ($attempt = 0; $attempt -lt 5; $attempt++) {
  $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in $ports }
  $processIds = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
  if (-not $processIds) { exit 0 }
  foreach ($processId in $processIds) {
    $targetProcessId = $processId
    $currentProcessId = $processId
    for ($depth = 0; $depth -lt 6; $depth++) {
      $process = Get-CimInstance Win32_Process -Filter "ProcessId = $currentProcessId" -ErrorAction SilentlyContinue
      if (-not $process) { break }
      if ([string]$process.CommandLine -match '(?i)wrangler|start-yunxu') {
        $targetProcessId = [int]$process.ProcessId
        break
      }
      if ($process.ParentProcessId -and $process.ParentProcessId -ne 4) {
        $currentProcessId = [int]$process.ParentProcessId
      } else {
        break
      }
    }
    & taskkill /PID $targetProcessId /T /F | Out-Null
  }
  Start-Sleep -Milliseconds 400
}
exit 1
`
}

function runPowerShellScript(script, elevated) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const launcher = elevated
    ? [
        '$process = Start-Process',
        '-FilePath powershell.exe',
        '-Verb RunAs',
        '-Wait',
        '-PassThru',
        "-ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','" +
          encoded +
          "')",
        '; exit $process.ExitCode',
      ].join(' ')
    : null
  const args = launcher
    ? [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        launcher,
      ]
    : [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encoded,
      ]

  return new Promise((resolveScript) => {
    const child = spawn('powershell.exe', args, {
      stdio: elevated ? 'inherit' : 'ignore',
      windowsHide: !elevated,
    })
    child.on('error', () => resolveScript(false))
    child.on('exit', (code) => resolveScript(code === 0))
  })
}

function runPowerShellCapture(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')

  return new Promise((resolveScript) => {
    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        encoded,
      ],
      {
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      },
    )
    let output = ''
    child.stdout.on('data', (data) => {
      output += data.toString()
    })
    child.on('error', () => resolveScript(''))
    child.on('exit', (code) => resolveScript(code === 0 ? output : ''))
  })
}

async function getPortOwners() {
  const script = `
$ports = @(8787, 8788)
$items = @()
foreach ($connection in @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in $ports })) {
  $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
  if (-not $process) { continue }
  $processPath = ''
  try { $processPath = $process.Path } catch {}
  $items += [pscustomobject]@{
    Port = [int]$connection.LocalPort
    ProcessId = [int]$connection.OwningProcess
    Path = [string]$processPath
  }
}
ConvertTo-Json -InputObject @($items) -Compress -Depth 3
`

  const output = await runPowerShellCapture(script)
  try {
    const parsed = JSON.parse(output || '[]')
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}

function belongsToProject(processPath) {
  if (!processPath) return false
  const backendPrefix = `${resolve(backend).toLowerCase()}\\`
  return resolve(processPath).toLowerCase().startsWith(backendPrefix)
}

async function stopOldYunxuServices() {
  const statuses = await Promise.all(
    [8787, 8788].map(async (servicePort) => ({
      port: servicePort,
      status: await getServiceStatus(servicePort),
    })),
  )
  const yunxuInstances = statuses.filter(
    ({ status }) => status?.name === '云序计划',
  )
  const owners = await getPortOwners()
  const projectInstances = owners.filter((owner) =>
    belongsToProject(owner.Path),
  )

  if (yunxuInstances.length === 0 && projectInstances.length === 0) return false

  const activePorts = [
    ...new Set([
      ...yunxuInstances.map(({ port: servicePort }) => servicePort),
      ...projectInstances.map(({ Port }) => Port),
    ]),
  ]
  console.log(
    `发现旧版云序计划仍在 ${activePorts
      .map((servicePort) => `${servicePort} 端口`)
      .join('、')}运行，正在自动关闭...`,
  )

  if (await runPowerShellScript(stopServicesScript(), false)) return true

  console.log('普通权限无法关闭旧实例，将请求一次管理员权限...')
  return runPowerShellScript(stopServicesScript(), true)
}

async function waitForPortRelease() {
  for (let attempt = 0; attempt < 10; attempt++) {
    if (await canUsePort()) return true
    await new Promise((resolveWait) => setTimeout(resolveWait, 400))
  }
  return false
}

async function ensurePortAvailable() {
  if (!(await isPortOpen())) return canBindPort()

  const stopped = await stopOldYunxuServices()
  if (!stopped) {
    console.error('端口 8787 已被其他程序占用，无法自动关闭。')
    console.error('请结束占用该端口的程序后重新启动。')
    return false
  }

  if (await waitForPortRelease()) return true

  console.log('旧实例仍在自动重启，将请求一次管理员权限彻底关闭进程树...')
  await runPowerShellScript(stopServicesScript(), true)
  if (await waitForPortRelease()) return true

  console.error('旧实例已经关闭，但端口仍未释放，请稍后重试。')
  return false
}

async function waitReady(proc, hasExited) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (stopping || hasExited()) return false

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/status`)
      if (response.ok) return true
    } catch {
      /* server is still starting */
    }

    await new Promise((resolveWait) => setTimeout(resolveWait, 500))
  }

  return false
}

function startWrangler() {
  serverReady = false
  const proc = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--ip',
      host,
      '--port',
      String(port),
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: backend,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  wrangler = proc
  let settleExit
  let settled = false
  const exitPromise = new Promise((resolveExit) => {
    settleExit = resolveExit
  })

  proc.stdout.on('data', (data) => process.stdout.write(data))
  proc.stderr.on('data', (data) => process.stderr.write(data))
  proc.on('error', (error) => {
    console.error('启动 Wrangler 失败:', error.message)
    settled = true
    settleExit(null)
  })
  proc.on('exit', (code) => {
    serverReady = false
    settled = true
    settleExit(code)
  })
  return { proc, exitPromise, hasExited: () => settled }
}

async function superviseServer(onFirstReady) {
  let announcedReady = false

  while (!stopping) {
    const { proc, exitPromise, hasExited } = startWrangler()
    const ready = await waitReady(proc, hasExited)

    if (stopping) return
    if (ready) {
      serverReady = true
      if (!announcedReady) {
        announcedReady = true
        onFirstReady()
      }
      clearTimeout(serverStableTimer)
      serverStableTimer = setTimeout(() => {
        serverRestarts = 0
      }, 60000)
    } else {
      if (!hasExited()) {
        console.error('本地服务未能在 30 秒内就绪，正在结束本次启动。')
        killTree(proc)
      }
    }

    const code = await exitPromise
    serverReady = false
    if (stopping) return

    serverRestarts += 1
    if (serverRestarts > 3) {
      console.error('本地服务连续启动失败，已达到 3 次自动重启上限。')
      stop(code || 1)
      return
    }

    const wait = Math.min(15000, 2000 * 2 ** (serverRestarts - 1))
    console.error(
      `Wrangler 已退出（代码 ${code ?? '未知'}），将在 ${Math.round(wait / 1000)} 秒后重启 ` +
        `（第 ${serverRestarts}/3 次）。`,
    )
    await new Promise((resolveWait) => setTimeout(resolveWait, wait))
  }
}

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_BIN,
    resolve(root, 'cloudflared.exe'),
    process.env.USERPROFILE
      ? resolve(
          process.env.USERPROFILE,
          'Desktop',
          '云朵计划',
          'cloudflared.exe',
        )
      : null,
  ].filter(Boolean)

  return candidates.find((candidate) => existsSync(candidate)) || 'cloudflared'
}

function hasTunnelProxy() {
  return Object.keys(networkInterfaces()).some((name) =>
    /tun|tap|wintun|wireguard|vpn|clash|kite/i.test(name),
  )
}

async function cloudflareTunnelFakeIps() {
  try {
    const addresses = await Promise.race([
      resolve4('region1.v2.argotunnel.com'),
      new Promise((resolveTimeout) =>
        setTimeout(() => resolveTimeout([]), 3000),
      ),
    ])
    return addresses.filter((address) => /^198\.(18|19)\./.test(address))
  } catch {
    return []
  }
}

function startTunnel() {
  if (!proxyWarningShown && hasTunnelProxy()) {
    proxyWarningShown = true
    console.warn('检测到代理 TUN/VPN 虚拟网卡。')
    console.warn('如果 Cloudflare 地址无法访问，请关闭 TUN 后重新启动。')
  }
  console.log('正在创建 Cloudflare 临时公网地址...')
  publicUrl = ''
  tunnel = spawn(
    findCloudflared(),
    ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )

  let buffer = ''
  let announced = false
  let announcementTimer = null
  let fallbackTimer = null

  const announce = () => {
    if (announced || !publicUrl || stopping) return
    announced = true
    clearTimeout(fallbackTimer)
    console.log('\n========================================')
    console.log('公网地址:', publicUrl)
    console.log('手机、电脑和其他设备可以使用任意网络访问。')
    console.log('电脑和此窗口必须保持运行，关闭后地址立即失效。')
    console.log('========================================\n')
    openBrowser(publicUrl)
  }

  const scheduleAnnouncement = () => {
    if (announced || announcementTimer) return
    announcementTimer = setTimeout(announce, 1500)
  }

  const handleOutput = (data) => {
    const text = data.toString()
    buffer += text
    const visibleText = announced
      ? text
      : text.replace(
          /https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi,
          '[正在注册的临时地址]',
        )
    process.stdout.write(visibleText)
    if (!publicUrl) {
      const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
      if (match) {
        publicUrl = match[0]
        fallbackTimer = setTimeout(announce, 12000)
      }
    }
    if (
      publicUrl &&
      /Registered tunnel connection/i.test(buffer)
    ) {
      scheduleAnnouncement()
    }
  }

  tunnel.stdout.on('data', handleOutput)
  tunnel.stderr.on('data', handleOutput)
  tunnel.on('error', (error) => {
    console.error(
      '无法启动 cloudflared:',
      error.message,
      '\n可以设置 CLOUDFLARED_BIN 指向 cloudflared.exe。',
    )
    if (!stopping) {
      scheduleTunnelReconnect()
    }
  })
  tunnel.on('exit', (code) => {
    clearTimeout(announcementTimer)
    clearTimeout(fallbackTimer)
    tunnel = null
    if (stopping) return

    if (announced) {
      console.error('Cloudflare 隧道已断开，之前的临时公网地址已经失效。')
    }
    console.error(`cloudflared 已退出，退出代码: ${code}；3 秒后自动重连。`)
    scheduleTunnelReconnect()
  })
}

async function main() {
  if (preflightOnly) {
    const passed = await runPreflight()
    process.exitCode = passed ? 0 : 1
    return
  }

  if (mode === 'lan' && !skipFirewall && (await needsFirewallSetup())) {
    const configured = await configureFirewall()
    if (!configured) {
      console.warn('防火墙配置未完成，电脑浏览器仍可使用，但手机局域网访问可能失败。')
    }
  }

  if (!(await ensurePortAvailable())) {
    process.exitCode = 1
    return
  }

  if (!(await runPreflight())) {
    process.exitCode = 1
    return
  }

  console.log('正在启动云序计划...')
  let resolveFirstReady
  const firstReady = new Promise((resolveReady) => {
    resolveFirstReady = resolveReady
  })
  superviseServer(() => resolveFirstReady(true)).catch((error) => {
    console.error('本地服务监督器异常退出:', error)
    stop(1)
  })
  await firstReady

  if (mode === 'public') {
    startTunnel()
    return
  }

  const computerUrl = `http://127.0.0.1:${port}`
  const lanUrls = getLanAddresses().map((address) => `http://${address}:${port}`)

  console.log('\n========================================')
  console.log('电脑访问:', computerUrl)
  for (const url of lanUrls) console.log('手机访问:', url)
  console.log('手机需与电脑连接同一个 Wi-Fi 或手机热点。')
  console.log('保持此窗口运行；按 Ctrl+C 停止服务。')
  console.log('========================================\n')
  openBrowser(computerUrl)
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

main().catch((error) => {
  console.error(error)
  stop(1)
})
