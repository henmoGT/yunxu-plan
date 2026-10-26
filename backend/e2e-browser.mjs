import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const backend = resolve(root, 'backend')
const wranglerBin = resolve(backend, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const port = 20000 + (Date.now() % 10000)
const debugPort = port + 1
const stateDir = resolve(backend, '.wrangler', `e2e-state-${runId}`)
const profileDir = resolve(backend, '.wrangler', `e2e-edge-${runId}`)
const screenshotDir = resolve(root, 'output', 'screenshots')
const username = `admin`
const password = `E2ePass-${runId}`
const edgeCandidates = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]
const browserPath = edgeCandidates.find((candidate) => existsSync(candidate))

let server = null
let browser = null
let client = null

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms))
}

function killTree(proc) {
  if (!proc) return
  try {
    proc.kill()
  } catch {
    /* process may already be gone */
  }
  spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
    stdio: 'ignore',
    windowsHide: true,
    timeout: 5000,
  })
}

function killProcessOnPort(targetPort) {
  const result = spawnSync('netstat', ['-ano'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  })
  const processIds = new Set()
  for (const line of String(result.stdout || '').split(/\r?\n/)) {
    if (!line.includes(`:${targetPort}`) || !line.includes('LISTENING')) continue
    const processId = line.trim().split(/\s+/).at(-1)
    if (/^\d+$/.test(processId)) processIds.add(processId)
  }
  for (const processId of processIds) {
    try {
      process.kill(Number(processId))
    } catch {
      /* process may already be gone */
    }
    spawnSync('taskkill', ['/PID', processId, '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 5000,
    })
  }
}

async function waitFor(check, timeout = 20000, interval = 250) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    try {
      if (await check()) return true
    } catch {
      /* retry */
    }
    await delay(interval)
  }
  return false
}

async function captureScreenshot(name) {
  const result = await client.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  })
  writeFileSync(resolve(screenshotDir, name), Buffer.from(result.data, 'base64'))
}

async function fetchJson(url, init) {
  const response = await fetch(url, init)
  const text = await response.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(
      `Expected JSON from ${url}, received HTTP ${response.status}: ${text.slice(0, 300)}`,
    )
  }
  return { response, data }
}

class CdpClient {
  constructor(url) {
    this.url = url
    this.id = 0
    this.pending = new Map()
  }

  async connect() {
    this.socket = new WebSocket(this.url)
    await new Promise((resolveOpen, rejectOpen) => {
      this.socket.addEventListener('open', resolveOpen, { once: true })
      this.socket.addEventListener('error', rejectOpen, { once: true })
    })
    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (!message.id) return
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.error) {
        pending.reject(
          new Error(`${pending.method}: ${message.error.message}`),
        )
      }
      else pending.resolve(message.result)
    })
  }

  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolveSend, rejectSend) => {
      this.pending.set(id, {
        method,
        resolve: resolveSend,
        reject: rejectSend,
      })
      this.socket.send(JSON.stringify({ id, method, params }))
      setTimeout(() => {
        if (!this.pending.has(id)) return
        this.pending.delete(id)
        rejectSend(new Error(`CDP timeout: ${method}`))
      }, 20000)
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text ||
          'Browser evaluation failed',
      )
    }
    return result.result.value
  }

  close() {
    try {
      this.socket.close()
    } catch {
      /* ignore */
    }
  }
}

async function waitForPage() {
  const end = Date.now() + 20000
  while (Date.now() < end) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
      const pages = await response.json()
      const page = pages.find(
        (item) => item.type === 'page' && item.webSocketDebuggerUrl,
      )
      if (page) return page
    } catch {
      /* browser is still starting */
    }
    await delay(250)
  }
  return null
}

async function main() {
  assert(browserPath, '未找到 Microsoft Edge 或 Chrome，无法运行浏览器 E2E')
  rmSync(stateDir, { recursive: true, force: true })
  rmSync(profileDir, { recursive: true, force: true })
  mkdirSync(profileDir, { recursive: true })
  mkdirSync(screenshotDir, { recursive: true })

  const init = spawnSync(
    process.execPath,
    [
      wranglerBin,
      'd1',
      'execute',
      'yunxu-db',
      '--local',
      '--persist-to',
      stateDir,
      '--file=schema.sql',
    ],
    {
      cwd: backend,
      shell: false,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 30000,
    },
  )
  assert(init.status === 0, `初始化隔离数据库失败：${init.stderr || init.stdout}`)

  server = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      stateDir,
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: backend,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, ADMIN_USERNAMES: username },
    },
  )
  let serverOutput = ''
  server.stdout.on('data', (data) => {
    serverOutput += data.toString()
  })
  server.stderr.on('data', (data) => {
    serverOutput += data.toString()
  })

  const serverReady = await waitFor(async () => {
    try {
      return (await fetch(`http://127.0.0.1:${port}/api/status`)).ok
    } catch {
      return false
    }
  }, 30000)
  assert(serverReady, `Wrangler 未就绪：${serverOutput.slice(-1000)}`)

  browser = spawn(
    browserPath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-proxy-server',
      '--remote-allow-origins=*',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      `http://127.0.0.1:${port}/`,
    ],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    },
  )
  let browserOutput = ''
  browser.stderr.on('data', (data) => {
    browserOutput += data.toString()
  })

  const page = await waitForPage()
  assert(page, `浏览器调试端口未就绪：${browserOutput.slice(-1000)}`)
  client = new CdpClient(page.webSocketDebuggerUrl)
  await client.connect()
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Page.navigate', {
    url: `http://127.0.0.1:${port}/`,
  })
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })

  const loaded = await waitFor(
    async () =>
      (await client.evaluate(
        "document.readyState === 'complete' && !!document.querySelector('#l-u')",
      )) === true,
  )
  assert(loaded, '登录页面没有完成加载')

  await client.evaluate("localStorage.clear(); sessionStorage.clear(); location.reload(); true")
  const cleanLogin = await waitFor(
    async () =>
      (await client.evaluate(
        "document.readyState === 'complete' && !!document.querySelector('#l-u') && getComputedStyle(document.querySelector('#login')).display === 'flex'",
      )) === true,
  )
  assert(cleanLogin, '无法清理浏览器测试会话')
  const origin = await client.evaluate('location.href')
  assert(
    origin.startsWith(`http://127.0.0.1:${port}/`),
    `浏览器导航到了错误地址：${origin}`,
  )

  const registration = await client.evaluate(`
    (async () => {
      lm = 'user';
      reg = true;
      loginUI();
      document.querySelector('#l-u').value = ${JSON.stringify(username)};
      document.querySelector('#l-p').value = ${JSON.stringify(password)};
      await doLogin();
      if (!TOKEN) return { ok: false, body: document.body.innerText.slice(0, 300) };
      document.querySelector('#splash').style.display = 'none';
      const activeToken = TOKEN;
      TOKEN = '';
      const cookieUser = await api('/api/me');
      TOKEN = activeToken;
      return {
        ok: true,
        role: ROLE,
        name: ME,
        token: TOKEN,
        width: innerWidth,
        cookieAuth: cookieUser.user?.username === ME,
        tokenStored: localStorage.getItem('yunduo_token') !== null
      };
    })()
  `)
  assert(registration.ok, `浏览器注册失败：${registration.body}`)
  assert(registration.width === 390, '移动端视口没有生效')
  assert(registration.cookieAuth, '登录 Cookie 会话不可用')
  assert(!registration.tokenStored, '浏览器仍然把 Token 写入 localStorage')
  console.log('✓ 移动端注册登录')

  const toastCheck = await client.evaluate(`
    (() => {
      toast('E2E 顶部提示');
      const rect = document.querySelector('#toast').getBoundingClientRect();
      const visible = getComputedStyle(document.querySelector('#toast')).display !== 'none';
      return { visible, top: rect.top, half: innerHeight / 2 };
    })()
  `)
  assert(toastCheck.visible && toastCheck.top < toastCheck.half, 'toast 没有显示在顶部')
  console.log('✓ 顶部 toast 与移动端布局')

  const themeCheck = await client.evaluate(`
    (() => {
      const rgb = value => {
        if (value.startsWith('#')) {
          const hex = value.slice(1);
          return [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16));
        }
        return value.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number);
      };
      const luminance = value => {
        const channels = rgb(value).map(channel => {
          const v = channel / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      const contrast = (left, right) => {
        const a = luminance(left), b = luminance(right);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const originalAccent = S.accent || 'apple';
      const sample = theme => {
        S.theme = theme;
        applyAccent();
        const card = document.querySelector('.card');
        const rootStyle = getComputedStyle(document.documentElement);
        const cardColor = rootStyle.getPropertyValue('--card').trim();
        const bodyColor = rootStyle.getPropertyValue('--bg').trim();
        const textColor = rootStyle.getPropertyValue('--ink').trim();
        return {
          body: bodyColor,
          card: cardColor,
          text: textColor,
          heading: getComputedStyle(document.querySelector('h1')).color,
          bodyContrast: contrast(textColor, bodyColor),
          cardContrast: contrast(textColor, cardColor)
        };
      };
      const soft = sample('soft');
      const light = sample('light');
      const dark = sample('dark');
      const accentChecks = [];
      for (const theme of ['soft', 'light', 'dark']) {
        for (const accent of ['apple', 'pink', 'warm', 'night']) {
          S.theme = theme;
          S.accent = accent;
          applyAccent();
          const style = getComputedStyle(document.documentElement);
          const primary = style.getPropertyValue('--pri').trim();
          const onPrimary = style.getPropertyValue('--on-pri').trim();
          const primaryInk = style.getPropertyValue('--pri-ink').trim();
          const card = style.getPropertyValue('--card').trim();
          accentChecks.push({
            theme,
            accent,
            buttonContrast: contrast(onPrimary, primary),
            accentContrast: contrast(primaryInk, card)
          });
        }
      }
      S.theme = 'soft';
      S.accent = originalAccent;
      applyAccent();
      return { soft, light, dark, accentChecks };
    })()
  `)
  assert(
    new Set([
      themeCheck.soft.body,
      themeCheck.light.body,
      themeCheck.dark.body,
    ]).size === 3 &&
      new Set([
        themeCheck.soft.card,
        themeCheck.light.card,
        themeCheck.dark.card,
      ]).size === 3 &&
      new Set([
        themeCheck.soft.heading,
        themeCheck.light.heading,
        themeCheck.dark.heading,
      ]).size === 3 &&
      [themeCheck.soft, themeCheck.light, themeCheck.dark].every(
        theme => theme.bodyContrast >= 4.5 && theme.cardContrast >= 4.5,
      ),
    '主题没有改变页面背景和卡片颜色',
  )
  assert(
    themeCheck.accentChecks.every(
      (check) =>
        check.buttonContrast >= 4.5 && check.accentContrast >= 4.5,
    ),
    `主题强调色对比度不足：${JSON.stringify(
      themeCheck.accentChecks.filter(
        (check) =>
          check.buttonContrast < 4.5 || check.accentContrast < 4.5,
      ),
    )}`,
  )
  console.log('✓ 护眼、浅色与深色主题背景')
  console.log('✓ 三种主题 × 四种强调色文字对比度')

  await client.evaluate(`
    (() => {
      const previous = { theme: S.theme, accent: S.accent };
      S.theme = 'dark';
      S.accent = 'pink';
      applyAccent();
      view = 'home';
      render();
      window.__e2eThemeCleanup = () => {
        S.theme = previous.theme;
        S.accent = previous.accent;
        applyAccent();
        render();
      };
      return true;
    })()
  `)
  await captureScreenshot('04-深色主题.png')
  await client.evaluate("window.__e2eThemeCleanup(); true")

  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 720,
    deviceScaleFactor: 1,
    mobile: true,
  })
  const mobileFloor = await client.evaluate(
    "document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1",
  )
  assert(mobileFloor, '320px 宽度出现横向溢出')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  console.log('✓ 320px 移动端无横向溢出')

  const exportCheck = await client.evaluate(`
    (() => {
      const originalCreate = URL.createObjectURL;
      const originalClick = HTMLAnchorElement.prototype.click;
      let exportedSize = 0;
      URL.createObjectURL = blob => {
        exportedSize = blob.size;
        return 'blob:e2e-export';
      };
      HTMLAnchorElement.prototype.click = () => {};
      exportUserData('tasks');
      URL.createObjectURL = originalCreate;
      HTMLAnchorElement.prototype.click = originalClick;
      return exportedSize > 10;
    })()
  `)
  assert(exportCheck, '用户数据导出失败')
  console.log('✓ 用户数据导出')

  const tooltipCheck = await client.evaluate(`
    (() => {
      go('me');
      const button = document.querySelector('.tip');
      button.click();
      const opened = button.classList.contains('open') && button.getAttribute('aria-expanded') === 'true';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const closed = !button.classList.contains('open');
      go('home');
      return { opened, closed, hasText: (button.dataset.tip || '').length > 20 };
    })()
  `)
  assert(
    tooltipCheck.opened && tooltipCheck.closed && tooltipCheck.hasText,
    'Tooltip 无法通过点击和键盘正常开关',
  )
  await client.evaluate("go('me'); document.querySelector('.tip').click(); true")
  await captureScreenshot('07-Tooltip.png')
  await client.evaluate("document.querySelector('.tip').classList.remove('open'); go('home'); true")
  console.log('✓ 长说明 Tooltip 交互')

  const dataHubCheck = await client.evaluate(`
    (() => {
      go('me');
      const hub = document.querySelector('.data-hub');
      const text = hub?.innerText || '';
      const headings = [...document.querySelectorAll('#main h2')].map(node => node.innerText);
      const result = {
        merged: Boolean(hub),
        importExport: text.includes('导出全部') && text.includes('导入 JSON'),
        clear: text.includes('清空数据'),
        duplicateManagement: headings.includes('数据管理')
      };
      go('home');
      return result;
    })()
  `)
  assert(
    dataHubCheck.merged &&
      !dataHubCheck.importExport &&
      !dataHubCheck.clear &&
      !dataHubCheck.duplicateManagement,
    `数据与备份区域检查失败：${JSON.stringify(dataHubCheck)}`,
  )
  await client.evaluate(`
    (() => {
      go('me');
      document.querySelector('.data-hub').open = true;
      return true;
    })()
  `)
  const dataHubOpenText = await client.evaluate(
    "document.querySelector('.data-hub')?.innerText || ''",
  )
  assert(
    dataHubOpenText.includes('导出全部') &&
      dataHubOpenText.includes('导入 JSON') &&
      dataHubOpenText.includes('清空数据') &&
      !dataHubOpenText.includes('数据管理'),
    '数据与备份合并区域内容不完整',
  )
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 720,
    deviceScaleFactor: 1,
    mobile: true,
  })
  const dataHubMobileFloor = await client.evaluate(
    "document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1",
  )
  assert(dataHubMobileFloor, '320px 宽度下数据与备份区域出现横向溢出')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await client.evaluate(
    "document.querySelector('.data-hub').scrollIntoView({block: 'center'}); true",
  )
  await captureScreenshot('02-数据与备份.png')
  await client.evaluate("closeSheet(); go('home'); true")
  console.log('✓ 我的页数据与备份合并')

  const timeCheck = await client.evaluate(
    "fmtServerTime('2026-10-23 15:20:00')",
  )
  assert(timeCheck === '2026-10-23 23:20', `服务端时间未转换为本地时间：${timeCheck}`)
  console.log('✓ 服务端 UTC 时间本地化')

  const confirmCheck = await client.evaluate(`
    (() => {
      confirmSheet('E2E 确认弹窗', '确认');
      const text = document.querySelector('#sheet').innerText;
      finishConfirm(false);
      return text.includes('E2E 确认弹窗') && text.includes('取消');
    })()
  `)
  assert(confirmCheck, '应用内确认弹窗未正常显示')
  console.log('✓ 应用内确认弹窗')

  const quickRecord = await client.evaluate(`
    (() => {
      S.habits = [{ id: 'e2e-habit', name: 'E2E 习惯', log: [] }];
      go('home');
      const collapsedInitial = !document.querySelector('.quick-record').open;
      setQuickTab('notes');
      document.querySelector('#quick-note').value = 'E2E 首页灵感';
      quickAddNote();
      setQuickTab('habits');
      ck('e2e-habit');
      setQuickTab('review');
      rv('done', 'E2E 今日复盘');
      return {
        collapsedInitial,
        note: S.notes.some(item => item.text === 'E2E 首页灵感'),
        habit: S.habits[0].log.includes(TODAY),
        review: S.review[TODAY].done === 'E2E 今日复盘',
        inline: document.querySelector('#main').innerText.includes('今日快速记录'),
        open: document.querySelector('.quick-record').open
      };
    })()
  `)
  assert(
    quickRecord.collapsedInitial &&
      quickRecord.note &&
      quickRecord.habit &&
      quickRecord.review &&
      quickRecord.inline &&
      quickRecord.open,
    '首页快捷记录失败',
  )
  await client.evaluate("go('home'); true")
  await captureScreenshot('01-首页工作台.png')
  console.log('✓ 首页习惯、灵感与复盘')

  const adjustActions = await client.evaluate(`
    (async () => {
      const originalApi = api;
      const originalPoints = S.pts;
      const originalAiLength = AIM.length;
      S.pts = 20;
      api = async () => ({
        summary: '本周安排偏满，需要减少并行任务。',
        changes: [{ title: '减少晚间任务', detail: '每天保留一个核心任务。' }],
        suggestions: ['优先完成高优先级任务']
      });
      planSheet('adjust');
      await runAdjust();
      const result = {
        actions: document.querySelector('#adj-actions')?.innerText || '',
        toast: document.querySelector('#toast')?.innerText || '',
        synced: (AIM[AIM.length - 1]?.t || '').includes('本周安排偏满'),
        structured: AIM[AIM.length - 1]?.kind === 'adjust' &&
          aiMessageHtml(AIM[AIM.length - 1]).includes('assistant-adjust'),
        fullText: AIM[AIM.length - 1]?.t === LAST_ADJUST_TEXT,
        generateReplaced: !document.querySelector('#adj-run')
      };
      window.__e2eAdjustCleanup = () => {
        closeSheet();
        document.querySelector('#aip').style.display = 'none';
        api = originalApi;
        S.pts = originalPoints;
        AIM.length = originalAiLength;
        go('home');
      };
      return result;
    })()
  `)
  assert(
    adjustActions.actions.includes('复制建议') &&
      adjustActions.actions.includes('知道了') &&
      adjustActions.actions.includes('查看云序助手记录') &&
      adjustActions.toast.includes('已同步到云序助手聊天记录') &&
      adjustActions.synced &&
      adjustActions.structured &&
      adjustActions.fullText &&
      adjustActions.generateReplaced,
    `AI 计划调整后续动作失败：${JSON.stringify(adjustActions)}`,
  )
  await captureScreenshot('03-AI调整反馈.png')
  await client.evaluate("openAdjustInAssistant(); true")
  await captureScreenshot('06-云序助手调整记录.png')
  await client.evaluate("window.__e2eAdjustCleanup(); true")
  console.log('✓ AI 调整建议复制、确认与云序助手同步')

  const insightWrite = await client.evaluate(`
    (async () => {
      const original = {
        api, points: S.pts, tasks: S.tasks, review: S.review[TODAY],
        aiins: AIINS, ready: AI_READY, view
      };
      S.tasks = [
        { id: 'ai1', title: 'AI 任务 1', date: TODAY, s: '08:00', e: '08:30', done: true, cat: 'study' },
        { id: 'ai2', title: 'AI 任务 2', date: TODAY, s: '09:00', e: '09:30', done: false, cat: 'study' },
        { id: 'ai3', title: 'AI 任务 3', date: addDays(TODAY, -1), s: '10:00', e: '10:30', done: false, cat: 'health' }
      ];
      S.pts = 10;
      S.review[TODAY] = {};
      AIINS = null;
      AI_READY = false;
      api = async () => ({
        summary: '最近执行稳定，但仍有任务待完成。',
        findings: [{ title: '完成率偏低', detail: '继续减少并行任务。' }],
        suggestion: '明天只安排三个核心任务。',
        points: 8
      });
      view = 'stats';
      render();
      await runInsight();
      const button = document.querySelector('#ai-write-review');
      const visible = getComputedStyle(button).display !== 'none';
      await writeInsightToReview();
      const review = S.review[TODAY] || {};
      const wrote = review.done?.includes('最近执行稳定') &&
        review.block?.includes('完成率偏低') &&
        review.plan?.includes('三个核心任务');
      api = original.api;
      S.pts = original.points;
      S.tasks = original.tasks;
      S.review[TODAY] = original.review;
      AIINS = original.aiins;
      AI_READY = original.ready;
      view = original.view;
      render();
      return { visible, wrote };
    })()
  `)
  assert(
    insightWrite.visible && insightWrite.wrote,
    `移动端 AI 写入复盘按钮或写入逻辑失败：${JSON.stringify(insightWrite)}`,
  )
  console.log('✓ AI 分析后写入今日复盘')

  const goalCheck = await client.evaluate(`
    (() => {
      S.goals = [{
        id: 'e2e-goal',
        name: 'E2E 长期目标',
        due: addDays(TODAY, 10),
        created: TODAY,
        p: 0,
        milestones: [
          { id: 'm1', text: '完成第一步', done: true },
          { id: 'm2', text: '完成第二步', done: false }
        ]
      }];
      S.tasks = [
        { id: 'g1', title: '目标任务 1', date: TODAY, s: '08:00', e: '08:30', goalId: 'e2e-goal', done: true, cat: 'study' },
        { id: 'g2', title: '目标任务 2', date: TODAY, s: '09:00', e: '09:30', goalId: 'e2e-goal', done: false, cat: 'study' }
      ];
      save();
      return {
        progress: goalProgress(S.goals[0]),
        deadline: deadlineInfo(S.goals[0].due).text,
        time: goalTimeProgress(S.goals[0])
      };
    })()
  `)
  assert(
    goalCheck.progress === 50 &&
      goalCheck.deadline.includes('剩余') &&
      goalCheck.time === 0,
    '长期目标自动进度或截止日期计算失败',
  )
  console.log('✓ 长期任务关联、里程碑与时间进度')

  const cloudMerge = await client.evaluate(`
    (() => {
      const original = { tasks: S.tasks, goals: S.goals, review: S.review, notes: S.notes };
      S.tasks = [];
      S.goals = [];
      S.review = {};
      S.notes = [];
      applyCloud({
        tasks: [{ id: 'cloud-task', title: '云端任务', date: TODAY, s: '12:00', e: '12:30', done: false, cat: 'study' }],
        goals: [{ id: 'cloud-goal', name: '云端目标', created: TODAY, milestones: [] }],
        review: { [TODAY]: { done: '云端复盘' } },
        data: { notes: [{ id: 'cloud-note', text: '云端灵感', d: TODAY }] }
      });
      const result = {
        task: S.tasks.some(item => item.id === 'cloud-task'),
        goal: S.goals.some(item => item.id === 'cloud-goal'),
        review: S.review[TODAY]?.done === '云端复盘',
        data: S.notes.some(item => item.id === 'cloud-note')
      };
      Object.assign(S, original);
      return result;
    })()
  `)
  assert(
    cloudMerge.task && cloudMerge.goal && cloudMerge.review && cloudMerge.data,
    `云端合并丢失顶层数据：${JSON.stringify(cloudMerge)}`,
  )
  console.log('✓ 云端任务、目标、复盘与扩展数据完整合并')

  const singleDayStats = await client.evaluate(`
    (() => {
      const originalTasks = S.tasks;
      const originalRange = statRange;
      const originalView = view;
      const yesterday = addDays(TODAY, -1);
      S.tasks = [
        { id: 's1', title: '昨日任务', date: yesterday, s: '09:00', e: '09:30', done: true, cat: 'study' },
        { id: 's2', title: '今日任务', date: TODAY, s: '10:00', e: '10:30', done: true, cat: 'life' },
        { id: 's3', title: '未来任务', date: addDays(TODAY, 1), s: '11:00', e: '11:30', done: false, cat: 'study' }
      ];
      statRange = 'yesterday';
      view = 'stats';
      render();
      const compact = document.querySelector('#main').innerText.includes('昨日完成率') &&
        !document.querySelector('#main svg');
      S.tasks = [
        { id: 's4', title: '今日任务 A', date: TODAY, s: '10:00', e: '10:30', done: true, cat: 'study' },
        { id: 's5', title: '今日任务 B', date: TODAY, s: '11:00', e: '11:30', done: false, cat: 'study' },
        { id: 's6', title: '明日任务', date: addDays(TODAY, 1), s: '12:00', e: '12:30', done: false, cat: 'study' }
      ];
      render();
      const emptyText = document.querySelector('#main').innerText;
      const empty = emptyText.includes('没有任务记录');
      S.tasks = originalTasks;
      statRange = originalRange;
      view = originalView;
      render();
      return { compact, empty, emptyText: empty ? '' : emptyText.slice(0, 320) };
    })()
  `)
  assert(
    singleDayStats.compact && singleDayStats.empty,
    `单日复盘展示了不合适的图表：${JSON.stringify(singleDayStats)}`,
  )
  console.log('✓ 单日复盘使用紧凑展示')

  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await client.evaluate(`
    (() => {
      const original = { tasks: S.tasks, view, statRange };
      S.tasks = [
        { id: 'desktop-1', title: '完成任务 1', date: TODAY, s: '08:00', e: '08:30', done: true, cat: 'study' },
        { id: 'desktop-2', title: '完成任务 2', date: addDays(TODAY, -1), s: '09:00', e: '09:30', done: true, cat: 'life' },
        { id: 'desktop-3', title: '未完成任务', date: addDays(TODAY, -2), s: '10:00', e: '10:30', done: false, cat: 'health' }
      ];
      statRange = '7';
      view = 'stats';
      render();
      window.__e2eDesktopStatsCleanup = () => {
        S.tasks = original.tasks;
        view = original.view;
        statRange = original.statRange;
        render();
      };
      return true;
    })()
  `)
  const desktopChart = await client.evaluate(`
    (() => {
      const chart = document.querySelector('#main .day-chart');
      const rect = chart?.getBoundingClientRect();
      return { height: rect?.height || 0, width: rect?.width || 0 };
    })()
  `)
  assert(
    desktopChart.height > 0 && desktopChart.height <= 190,
    `桌面端趋势图高度失控：${JSON.stringify(desktopChart)}`,
  )
  await captureScreenshot('09-桌面复盘.png')
  await client.evaluate("window.__e2eDesktopStatsCleanup(); true")
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  console.log('✓ 桌面端复盘图表高度')

  const importCheck = await client.evaluate(`
    (() => {
      const before = S.tasks.length;
      const payload = {
        tasks: [{ id: 'import-task', title: '导入任务', date: TODAY, s: '11:00', e: '11:30', done: false, cat: 'study' }],
        goals: [],
        habits: [],
        notes: [{ id: 'import-note', text: '导入灵感', d: TODAY }],
        review: { [TODAY]: { done: '导入复盘', block: '', plan: '' } },
        health: { ex: [], diet: [] },
        knowledge: { books: [] }
      };
      PENDING_IMPORT = importObject(payload);
      applyImport(false);
      return {
        tasks: S.tasks.length === before + 1 && S.tasks.some(item => item.id === 'import-task'),
        notes: S.notes.some(item => item.id === 'import-note'),
        review: S.review[TODAY]?.done === '导入复盘'
      };
    })()
  `)
  assert(importCheck.tasks && importCheck.notes && importCheck.review, 'JSON 数据合并导入失败')
  console.log('✓ JSON 数据导入与合并')

  const reading = await client.evaluate(`
    (() => {
      const id = 'e2e-book';
      S.knowledge.books = [{ id, title: 'E2E 阅读', cat: '学习方法', tags: ['测试'], total: 100, progress: 0, note: '' }];
      save();
      knowledgeSheet('read');
      setBook(id, '12', 'range');
      const pageInput = document.querySelector('#book-page-' + id).value;
      const count = document.querySelector('#book-count-' + id).textContent;
      return { pageInput, count };
    })()
  `)
  assert(
    reading.pageInput === '12' && reading.count === '12/100 页',
    '阅读进度没有实时同步',
  )

  const readingDetail = await client.evaluate(`
    (() => {
      bookDetail('e2e-book');
      document.querySelector('#bd-tags').value = '测试，成长';
      document.querySelector('#bd-note').value = 'E2E 阅读笔记';
      saveBookDetail('e2e-book');
      BOOK_FILTER = '测试';
      knowledgeSheet('read');
      const book = S.knowledge.books.find(item => item.id === 'e2e-book');
      return {
        note: book.note,
        tags: book.tags,
        filtered: document.querySelector('#sheet').innerText.includes('E2E 阅读')
      };
    })()
  `)
  assert(
    readingDetail.note === 'E2E 阅读笔记' &&
      readingDetail.tags.includes('成长') &&
      readingDetail.filtered,
    '阅读笔记、标签或分类筛选失败',
  )
  console.log('✓ 阅读笔记、标签、筛选与统计')

  const drawerCheck = await client.evaluate(`
    (() => {
      knowledgeSheet('read', true);
      bookDetail('e2e-book');
      const detailOpened = document.querySelector('#sheet').innerText.includes('阅读笔记');
      sheetBack();
      return {
        detailOpened,
        returnedToList: document.querySelector('#sheet').innerText.includes('我的书架')
      };
    })()
  `)
  assert(
    drawerCheck.detailOpened && drawerCheck.returnedToList,
    '抽屉多级返回没有恢复到上一层',
  )
  console.log('✓ 抽屉多级返回')

  const bookEntry = await client.evaluate(`
    (() => {
      addBook('custom');
      const input = document.querySelector('#book-title');
      const before = document.querySelector('#book-pages').value;
      let stable = true;
      for (const char of 'E2E 流畅添加') {
        input.value += char;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, data: char }));
        stable = stable && input === document.querySelector('#book-title');
      }
      const noRecommendations = !document.querySelector('[data-book-id]');
      document.querySelector('#book-pages').value = '88';
      addCustomBook();
      const added = S.knowledge.books.some(book => book.title === 'E2E 流畅添加' && book.total === 88);
      return { stable, noRecommendations, added, pagesDefault: before };
    })()
  `)
  assert(
    bookEntry.stable && bookEntry.noRecommendations && bookEntry.added,
    `书籍自定义输入不稳定：${JSON.stringify(bookEntry)}`,
  )
  console.log('✓ 书籍自定义添加输入稳定')

  const bookDelete = await client.evaluate(`
    (() => {
      const book = S.knowledge.books.find(item => item.title === 'E2E 流畅添加');
      delBook(book.id);
      const stayedInShelf = document.querySelector('#wrap').style.display === 'flex' &&
        document.querySelector('#sheet').innerText.includes('我的书架');
      const undoVisible = document.querySelector('#undo-toast').style.display === 'flex';
      const removed = !S.knowledge.books.some(item => item.id === book.id);
      document.querySelector('#undo-toast button').click();
      return {
        stayedInShelf,
        undoVisible,
        removed,
        restored: S.knowledge.books.some(item => item.id === book.id)
      };
    })()
  `)
  assert(
    bookDelete.stayedInShelf &&
      bookDelete.undoVisible &&
      bookDelete.removed &&
      bookDelete.restored,
    `书籍删除与撤销失败：${JSON.stringify(bookDelete)}`,
  )
  console.log('✓ 书籍删除保留书架并支持撤销')

  const readingDone = await client.evaluate(`
    (async () => {
      await kReadDone();
      const response = await fetch('/api/points', {
        headers: { Authorization: 'Bearer ' + TOKEN }
      });
      return await response.json();
    })()
  `)
  assert(readingDone.points >= 101, '阅读打卡积分没有写入服务端')
  console.log('✓ 阅读进度、震动入口与阅读积分')

  const englishCap = await client.evaluate(`
    (async () => {
      const originalAddPoints = addPts;
      const originalDone = S.knowledge.doneDate;
      S.knowledge.doneDate = '';
      addPts = async () => ({ ok: false, cap: true, message: '今日积分已达上限' });
      knowledgeSheet('en', true);
      await kDone();
      const result = {
        toast: document.querySelector('#toast').innerText,
        checkedIn: S.knowledge.doneDate === TODAY,
        singleLayer: SHEET_STACK.length === 0
      };
      addPts = originalAddPoints;
      S.knowledge.doneDate = originalDone;
      saveLocal();
      return result;
    })()
  `)
  assert(
    englishCap.toast.includes('成长积分已达 10 分上限') &&
      !englishCap.toast.includes('+1 积分') &&
      englishCap.checkedIn &&
      englishCap.singleLayer,
    `英文打卡积分上限提示失败：${JSON.stringify(englishCap)}`,
  )
  console.log('✓ 英文打卡准确提示积分上限')

  const health = await client.evaluate(`
    (async () => {
      const originalAddPoints = addPts;
      addPts = async () => ({ ok: true, granted: 1, points: S.pts });
      healthSheet(true);
      S.health.ex = [];
      await recordExercise('拉伸', 15);
      await recordExercise('拉伸', 15);
      const duplicateBlocked = document.querySelector('#toast').innerText.includes('请勿重复打卡');
      document.querySelector('#diet-meal').value = '午餐';
      document.querySelector('#diet-name').value = 'E2E 健康餐';
      document.querySelector('#diet-kcal').value = '520';
      addDiet();
      document.querySelector('#diet-meal').value = '午餐';
      document.querySelector('#diet-name').value = 'E2E 健康餐';
      document.querySelector('#diet-kcal').value = '520';
      addDiet();
      const duplicateDiet = document.querySelector('#toast').innerText.includes('请勿重复提交');
      addPts = originalAddPoints;
      return {
        exercise: S.health.ex.filter(item => item.t === '拉伸' && item.m === 15).length === 1,
        duplicateBlocked,
        history: document.querySelector('#sheet').innerText.includes('拉伸') &&
          document.querySelector('#sheet').innerText.includes('15 分钟'),
        singleLayer: SHEET_STACK.length === 0,
        diet: S.health.diet.filter(item => item.food === 'E2E 健康餐').length === 1,
        duplicateDiet,
        dietHistory: document.querySelector('#sheet').innerText.includes('午餐 · E2E 健康餐')
      };
    })()
  `)
  assert(
    health.exercise && health.duplicateBlocked && health.history && health.singleLayer &&
      health.diet && health.duplicateDiet && health.dietHistory,
    `健康运动记录或抽屉层级失败：${JSON.stringify(health)}`,
  )
  await client.evaluate(`
    (() => {
      const heading = [...document.querySelectorAll('#sheet h2')]
        .find(node => node.textContent === '运动记录');
      heading?.scrollIntoView({ block: 'start' });
      return true;
    })()
  `)
  await captureScreenshot('08-运动记录.png')
  await client.evaluate("closeSheet(); true")
  console.log('✓ 健康模板、饮食记录与趋势数据')

  const outfit = await client.evaluate(`
    (() => {
      ensureWardrobe();
      outfitSheet();
      document.querySelector('#o-t').value = '18';
      document.querySelector('#o-w').value = '晴';
      document.querySelector('#o-feel').value = '正常';
      document.querySelector('#o-act').value = '通勤';
      document.querySelector('#o-o').value = '上课';
      genOutfit();
      const classResult = document.querySelector('#o-out').innerText;
      document.querySelector('#o-o').value = '运动';
      genOutfit();
      const sportResult = document.querySelector('#o-out').innerText;
      return { classResult, sportResult };
    })()
  `)
  assert(
    outfit.classResult !== outfit.sportResult &&
      outfit.sportResult.includes('运动'),
    '穿搭没有根据场景变化',
  )
  console.log('✓ 穿搭场景、天气和活动规则')

  const workspace = await client.evaluate(`
    (async () => {
      closeSheet();
      S.tasks = [{ id: 'e2e-task', title: '设备 A 任务', date: TODAY, s: '09:00', e: '09:30', cat: 'study', pri: 'medium', done: false }];
      save();
      await syncWorkspace();
      return { rev: WS_REV, token: TOKEN };
    })()
  `)

  const secondLogin = await fetchJson(`http://127.0.0.1:${port}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  assert(secondLogin.response.ok, '第二设备登录失败')
  const secondToken = secondLogin.data.token
  const secondWorkspace = await fetchJson(
    `http://127.0.0.1:${port}/api/workspace`,
    { headers: { Authorization: `Bearer ${secondToken}` } },
  )
  assert(
    secondWorkspace.data.tasks.some((task) => task.id === 'e2e-task'),
    '第二设备没有读取到同步任务',
  )

  const secondWrite = await fetchJson(
    `http://127.0.0.1:${port}/api/workspace`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${secondToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRev: workspace.rev,
        tasks: [
          ...secondWorkspace.data.tasks,
          {
            id: 'e2e-task-b',
            title: '设备 B 任务',
            date: new Date().toISOString().slice(0, 10),
            s: '10:00',
            e: '10:30',
            cat: 'study',
            pri: 'medium',
            done: false,
          },
        ],
        goals: secondWorkspace.data.goals,
        review: secondWorkspace.data.review,
        data: secondWorkspace.data.data,
      }),
    },
  )
  assert(secondWrite.response.ok, '第二设备写入失败')

  const conflictStatus = await fetchJson(
    `http://127.0.0.1:${port}/api/workspace`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${workspace.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRev: workspace.rev,
        tasks: [{ id: 'stale', title: '过期写入', date: '2026-01-01' }],
        goals: [],
        review: {},
      }),
    },
  )
  assert(conflictStatus.response.status === 409, '版本冲突没有返回 409')
  console.log('✓ 跨设备同步与版本冲突')

  const serviceWorkerReady = await client.evaluate(`
    (async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return true;
    })()
  `)
  assert(serviceWorkerReady, '离线缓存 Service Worker 未就绪')
  const apiCacheExcluded = await client.evaluate(`
    (async () => {
      const cacheNames = await caches.keys();
      for (const cacheName of cacheNames) {
        const requests = await (await caches.open(cacheName)).keys();
        if (requests.some(request => new URL(request.url).pathname.startsWith('/api/'))) {
          return false;
        }
      }
      return true;
    })()
  `)
  assert(apiCacheExcluded, 'API 响应被错误写入离线缓存')
  await client.send('Network.enable')
  await client.send('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  })
  await client.send('Page.reload', { ignoreCache: false })
  const offlineLoaded = await waitFor(
    async () =>
      (await client.evaluate(
        "document.readyState === 'complete' && document.querySelector('#main')?.innerText.length > 0",
      )) === true,
    15000,
  )
  assert(offlineLoaded, '断网重载后应用外壳没有恢复')
  const offlineState = await client.evaluate(
    "document.querySelector('#sync-state')?.innerText || ''",
  )
  assert(offlineState.includes('离线'), '断网状态没有显示')
  await captureScreenshot('05-离线恢复.png')
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })
  await client.evaluate("window.dispatchEvent(new Event('online')); true")
  await delay(600)
  console.log('✓ 离线外壳与现有会话恢复')

  const bulkSuffix = Date.now().toString(36).slice(-4);
  const bulkUsers = [`bulk_${bulkSuffix}_1`, `bulk_${bulkSuffix}_2`];
  for (const [index, name] of bulkUsers.entries()) {
    let created;
    try {
      created = await fetchJson(`http://127.0.0.1:${port}/api/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': `203.0.113.${20 + index}`,
        },
        body: JSON.stringify({ username: name, password: 'BulkPass-123' }),
      });
    } catch (error) {
      throw new Error(`${error.message}\nSERVER LOG:\n${serverOutput.slice(-3000)}`)
    }
    assert(created.response.ok, `批量删除测试用户创建失败：${name}`);
  }

  await client.evaluate(`
    (async () => {
      await logout();
      lm = 'admin';
      reg = false;
      loginUI();
      return true;
    })()
  `)
  await waitFor(
    async () =>
      (await client.evaluate(
        "document.readyState === 'complete' && !!document.querySelector('#l-u')",
      )) === true,
    5000,
  )
  const admin = await client.evaluate(`
    (async () => {
      document.querySelector('#l-u').value = ${JSON.stringify(username)};
      document.querySelector('#l-p').value = ${JSON.stringify(password)};
      await doLogin();
      await new Promise(resolve => setTimeout(resolve, 600));
      document.querySelector('#k-k').value = 'sk-e2e-browser-1234567890';
      document.querySelector('#k-m').value = 'deepseek-chat';
      await saveKey();
      await new Promise(resolve => setTimeout(resolve, 500));
      const filterUser = ADMIN_POINT_LOGS[0]?.username || 'all';
      setAdminPointFilter('user', filterUser);
      setAdminPointFilter('range', 'all');
      const pointText = document.querySelector('#admin-point-logs')?.innerText || '';
      const normalNoCheckboxes = document.querySelectorAll('#main input[data-u]').length === 0 &&
        document.querySelector('#main').innerText.includes('批量管理');
      ADMIN_BATCH_MODE = true;
      await renderAdmin();
      await new Promise(resolve => setTimeout(resolve, 200));
      const batchMode = document.querySelectorAll('#main input[data-u]').length >= 2 &&
        document.querySelector('#main').innerText.includes('退出批量');
      ADMIN_SELECTED_USERS = new Set(${JSON.stringify(bulkUsers)});
      const deletion = batchDeleteUsers();
      await new Promise(resolve => setTimeout(resolve, 50));
      finishConfirm(true);
      await deletion;
      await new Promise(resolve => setTimeout(resolve, 400));
      const usersAfterDelete = await api('/api/admin/users');
      return {
        role: ROLE,
        configured: AI_CFG.configured,
        hasLog: document.querySelector('#main').innerText.includes('管理员操作日志'),
        hasPointLogs: document.querySelector('#main').innerText.includes('积分明细'),
        pointFilter: Boolean(document.querySelector('#admin-point-user')) &&
          document.querySelectorAll('#main .seg button').length >= 4,
        pointFiltered: filterUser === 'all' || pointText.includes(filterUser),
        pointGrouped: Boolean(document.querySelector('.admin-point-date')),
        normalNoCheckboxes,
        batchMode,
        bulkDeleted: ${JSON.stringify(bulkUsers)}.every(
          name => !(usersAfterDelete.users || []).some(user => user.username === name),
        ),
        mainText: document.querySelector('#main').innerText.slice(0, 600),
        leaked: document.body.innerText.includes('sk-e2e-browser'),
        token: TOKEN
      };
    })()
  `)
  console.log('管理员页面检查:', {
    role: admin.role,
    configured: admin.configured,
    hasLog: admin.hasLog,
    hasPointLogs: admin.hasPointLogs,
    leaked: admin.leaked,
    mainText: admin.mainText,
  })
  if (!admin.hasLog) {
    const rendered = await waitFor(
      async () =>
        (await client.evaluate(
          "document.querySelector('#main').innerText.includes('管理员操作日志')",
        )) === true,
      3000,
    )
    admin.hasLog = rendered
  }
  assert(admin.role === 'admin' && admin.configured, '管理员 AI 配置失败')
  assert(admin.hasPointLogs, '管理员积分明细没有显示')
  assert(
    admin.pointFilter && admin.pointFiltered && admin.pointGrouped,
    `管理员积分筛选或时间分组失败：${JSON.stringify({
      pointFilter: admin.pointFilter,
      pointFiltered: admin.pointFiltered,
      pointGrouped: admin.pointGrouped,
      normalNoCheckboxes: admin.normalNoCheckboxes,
      batchMode: admin.batchMode,
    })}`,
  )
  assert(admin.normalNoCheckboxes, '普通用户列表默认不应显示勾选框')
  assert(admin.batchMode, '管理员批量管理模式未正确显示')
  assert(admin.bulkDeleted, '管理员批量删除用户失败')

  const logs = await fetchJson(`http://127.0.0.1:${port}/api/admin/logs`, {
    headers: { Authorization: `Bearer ${admin.token}` },
  })
  console.log('管理员日志接口:', {
    status: logs.response.status,
    count: logs.data.logs?.length || 0,
  })
  assert(
    logs.data.logs.some((item) => item.action === 'ai_config_update'),
    'AI 配置修改没有写入管理员日志',
  )
  assert(admin.hasLog && !admin.leaked, '管理员日志或密钥隐藏失败')
  console.log('✓ 管理员 AI 配置、密钥隐藏与操作日志')

  console.log('\n浏览器端到端测试全部通过。')
}

try {
  await main()
} catch (error) {
  console.error('\n浏览器端到端测试失败：')
  console.error(error)
  process.exitCode = 1
} finally {
  client?.close()
  killProcessOnPort(port)
  killProcessOnPort(debugPort)
  killTree(browser)
  killTree(server)
  await delay(1800)
  for (const target of [profileDir, stateDir]) {
    const normalized = resolve(target).toLowerCase()
    const allowedRoot = resolve(backend, '.wrangler').toLowerCase()
    if (normalized.startsWith(`${allowedRoot}\\`)) {
      try {
        rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 })
      } catch {
        /* Windows may keep a browser profile file open briefly. */
      }
    }
  }
  process.exit(process.exitCode || 0)
}
