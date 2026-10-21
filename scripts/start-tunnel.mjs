import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const backend = resolve(root, 'backend')
const port = Number(process.env.PORT || 8787)

const candidates = [
  process.env.CLOUDFLARED_BIN,
  resolve(root, 'cloudflared.exe'),
  'C:/Users/TBW/Desktop/云朵计划/cloudflared.exe',
].filter(Boolean)

const cloudflared = candidates.find((p) => existsSync(p)) || 'cloudflared'
let wrangler = null
let tunnel = null
let stopping = false
let publicUrl = ''

function killTree(proc) {
  if (!proc) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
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

function stop() {
  if (stopping) return
  stopping = true
  killTree(tunnel)
  killTree(wrangler)
  setTimeout(() => process.exit(0), 500)
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/status`)
      if (response.ok) return true
    } catch {
      /* not ready */
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return false
}

async function main() {
  console.log('正在启动本地 Worker...')
  wrangler = spawn(
    'npx',
    ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(port)],
    {
      cwd: backend,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  wrangler.stdout.on('data', (data) => process.stdout.write(data))
  wrangler.stderr.on('data', (data) => process.stderr.write(data))
  wrangler.on('error', (error) => {
    console.error('启动 wrangler 失败:', error.message)
    stop()
  })
  wrangler.on('exit', (code) => {
    if (!stopping) {
      console.error('wrangler 已退出，code:', code)
      stop()
    }
  })

  if (!(await waitReady())) {
    console.error(`本地服务未在 http://127.0.0.1:${port} 就绪`)
    stop()
    return
  }

  console.log('本地服务已就绪，正在启动 Cloudflare Quick Tunnel...')
  tunnel = spawn(
    cloudflared,
    ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )

  let buffer = ''
  const handle = (data) => {
    const text = data.toString()
    process.stdout.write(text)
    buffer += text
    if (publicUrl) return
    const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
    if (!match) return
    publicUrl = match[0]
    console.log('\n========================================')
    console.log('公网地址:', publicUrl)
    console.log('已复制到剪贴板，正在打开浏览器...')
    console.log('保持这个窗口运行；按 Ctrl+C 停止。')
    console.log('========================================\n')
    try {
      const clip = spawn('clip', [], { windowsHide: true })
      clip.stdin.end(publicUrl)
    } catch {
      /* ignore */
    }
    try {
      spawn('cmd.exe', ['/c', 'start', '', publicUrl], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref()
    } catch {
      /* ignore */
    }
  }

  tunnel.stdout.on('data', handle)
  tunnel.stderr.on('data', handle)
  tunnel.on('error', (error) => {
    console.error(
      '无法启动 cloudflared:',
      error.message,
      '\n可以设置环境变量 CLOUDFLARED_BIN 指向 cloudflared.exe。',
    )
    stop()
  })
  tunnel.on('exit', (code) => {
    if (!stopping) {
      console.error('cloudflared 已退出，code:', code)
      stop()
    }
  })
}

main().catch((error) => {
  console.error(error)
  stop()
})
