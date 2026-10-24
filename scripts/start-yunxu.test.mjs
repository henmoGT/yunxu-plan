import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')

function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms))
}

async function waitFor(check, timeout = 10000, interval = 100) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await check()) return true
    await delay(interval)
  }
  return false
}

async function readStatus() {
  try {
    const response = await fetch('http://127.0.0.1:8787/api/status', {
      signal: AbortSignal.timeout(800),
    })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

test(
  'launcher restarts Wrangler after a startup crash',
  { timeout: 45000 },
  async () => {
    assert.equal(await readStatus(), null, '测试开始前 8787 端口已被占用')

    const fixtureDir = mkdtempSync(join(tmpdir(), 'yunxu-launcher-'))
    const markerPath = join(fixtureDir, 'run-count.txt')
    const fakePidPath = join(fixtureDir, 'fake-pid.txt')
    const stopPath = join(fixtureDir, 'stop.txt')
    const fakeWrangler = join(fixtureDir, 'fake-wrangler.mjs')
    writeFileSync(
      fakeWrangler,
      `
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

let run = 1
try {
  run = Number(readFileSync(${JSON.stringify(markerPath)}, 'utf8')) + 1
} catch {}
writeFileSync(${JSON.stringify(markerPath)}, String(run))
writeFileSync(${JSON.stringify(fakePidPath)}, String(process.pid))

const server = createServer((request, response) => {
  if (request.url === '/api/status') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ name: '云序计划', run }))
    if (run === 1) setTimeout(() => process.exit(17), 250)
    return
  }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  response.end('<!doctype html><title>fixture</title>')
})

server.listen(8787, '0.0.0.0')
const stopTimer = setInterval(() => {
  if (!existsSync(${JSON.stringify(stopPath)})) return
  clearInterval(stopTimer)
  process.exit(0)
}, 100)
`,
      'utf8',
    )

    const launcher = spawn(
      process.execPath,
      [
        resolve(scriptDir, 'start-yunxu.mjs'),
        '--skip-firewall',
        '--no-open',
      ],
      {
        cwd: root,
        env: { ...process.env, YUNXU_WRANGLER_BIN: fakeWrangler },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    )
    let output = ''
    launcher.stdout.on('data', (data) => {
      output += data.toString()
    })
    launcher.stderr.on('data', (data) => {
      output += data.toString()
    })

    let failure = null
    try {
      assert.equal(
        await waitFor(() => output.includes('将在 2 秒后重启'), 30000),
        true,
        `启动器没有安排自动重启：\n${output}`,
      )
      assert.equal(
        await waitFor(async () => (await readStatus())?.run === 2, 12000),
        true,
        `启动器没有成功拉起第二个进程：\n${output}`,
      )
      assert.match(output, /第 1\/3 次/)
    } catch (error) {
      failure = error
    } finally {
      writeFileSync(stopPath, '1', 'utf8')
      launcher.kill('SIGTERM')
      try {
        const fakePid = Number(readFileSync(fakePidPath, 'utf8'))
        if (Number.isInteger(fakePid) && fakePid > 0) process.kill(fakePid)
      } catch {
        /* the fixture may have already stopped */
      }
      assert.equal(
        await waitFor(async () => (await readStatus()) === null, 8000),
        true,
        '测试结束后本地服务仍未释放 8787 端口',
      )
    }
    if (failure) throw failure
  },
)
