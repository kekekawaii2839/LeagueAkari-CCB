// Captures the 功能介绍 card pictures from synthetic Storybook fixtures only
// (src/renderer/src-main-window/views/member-analysis/stories/FeatureIntroCapture.stories.ts).
// It never connects to a running Akari instance, the League client or any user data.
//
//   node scripts/member-analysis/capture-feature-intro.mjs [--only id,id] [--themes dark,light]
//        [--storybook-url http://localhost:6006] [--missing] [--jobs 4] [--contact-dir <dir>]
//
// Fast path: point --storybook-url at a Storybook that is already running (starting one takes
// minutes), add --missing to take only pictures that do not exist yet, or --only for the ones
// whose page changed. --jobs pictures are taken at the same time, each in its own tab.
// Without --storybook-url it starts its own Storybook on a free port and stops it afterwards.
// The headless browser (Edge, else Chrome) uses one fixed temporary profile that is deleted
// when the run ends, also after a failure.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.join(root, 'src/renderer/src-main-window/shards/feature-intro/images')
const profileDir = path.join(os.tmpdir(), 'akari-feature-intro-capture-profile')
// Page areas: the default window (1500×860) leaves 1448×824 for the page; a medium window
// leaves about 1120, and the smallest windows (sidebar open) about 744. Each picture uses the
// width whose layout shows its subject best, so the pictures are real layouts of the app.
const WIDE = 1448
const MEDIUM = 1120
const NARROW = 744
const HEIGHT = 824
const DEVICE_SCALE = 4 / 3
// Every picture is 960×540: a 720×405 crop at 4/3, or a larger crop scaled down for subjects
// that only fit whole in a wider area.
const CROPS = {
  small: { width: 720, height: 405, scale: 1 },
  large: { width: 1080, height: 607.5, scale: 2 / 3 },
  // The whole narrow page (1160) of a page area 1300 or wider, e.g. 阵容胜率预测's one-row lineup.
  wide: { width: 1200, height: 675, scale: 720 / 1200 },
  // From 同队人数 to 「收起高级筛选」 with the advanced rows open.
  filters: { width: 984, height: 553.5, scale: 720 / 984 }
}
const MAX_BYTES = 90 * 1024

const argv = process.argv.slice(2)
const option = (name) => {
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : undefined
}
const only = option('only')?.split(',').filter(Boolean)
const themes = (option('themes') ?? 'dark,light').split(',')
const contactDir = option('contact-dir')
const missingOnly = argv.includes('--missing')
const jobs = Math.max(1, Number(option('jobs') ?? 4))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------------------------------------------------------------- shots
// `run` executes inside the story page with the helpers below (`c`) and returns the crop's
// top-left corner in CSS pixels. Interactions go through the rendered controls, except where
// the story's store or a component's state stands in for a long series of menu picks.
// `c.page()` crops from the sub-tab row, so each picture shows which page it is.
const shots = [
  // 组排分析: page shell
  { id: 'ma-tabs', width: WIDE, section: 'roles', run: async () => ({ x: 0, y: 0 }) },
  {
    id: 'ma-filters',
    width: WIDE,
    crop: 'filters',
    section: 'roles',
    run: async (c) => {
      c.click(c.leaf('高级筛选'))
      await c.until(() => c.leaf('收起高级筛选'))
      return { x: c.rect(c.leaf('三人及以上同队')).x - 20, y: 0 }
    }
  },
  // 个人分析
  {
    id: 'roles-chart',
    width: MEDIUM,
    crop: 'large',
    section: 'roles',
    run: async () => ({ x: 20, y: 0 })
  },
  {
    id: 'roles-table',
    width: NARROW,
    section: 'roles',
    run: async (c) => {
      const groups = c.leaf('核心表现')
      await c.scrollTo(groups, c.navBottom() + 16)
      return { x: 12, y: c.rect(groups).y - 16 }
    }
  },
  { id: 'champions-pool', width: WIDE, section: 'champions', run: async (c) => c.page(0) },
  {
    id: 'champions-detail',
    width: WIDE,
    section: 'champions',
    run: async (c) => {
      c.click(c.$('.pool-heroes .pool-hero'))
      const popover = await c.until(() => c.$('.pool-popover'))
      await c.until(() => c.leaf('收起英雄指标'))
      // Show the hero list from its top, with the detail of the chosen hero under it.
      c.$('.pool-popover .n-scrollbar-container').scrollTop = 0
      await c.sleep(300)
      const box = c.rect(popover)
      return { x: box.x - 80, y: box.y - 16 }
    }
  },
  {
    id: 'jungle-groups',
    width: NARROW,
    section: 'jungle',
    run: async (c) => {
      c.click(c.leaf('资源控制'))
      await c.sleep(500)
      return c.page()
    }
  },
  {
    id: 'jungle-rings',
    width: WIDE,
    section: 'jungle',
    run: async (c) => {
      // Close-up of the 开野归属 and 首营地构成 rings for all five members.
      const heading = c.rect(c.leaf('开野归属'))
      return { x: heading.x - 20, y: heading.y - 24 }
    }
  },
  { id: 'lp-trend', width: NARROW, section: 'lp-trend', run: async (c) => c.page() },
  // 组合分析
  { id: 'pairs-table', width: NARROW, section: 'pairs', run: async (c) => c.page() },
  {
    id: 'pairs-detail',
    width: NARROW,
    section: 'pairs',
    run: async (c) => {
      c.click(c.$('.ma-workspace tbody tr'))
      const combos = await c.until(() =>
        c.$$('h4').find((h) => h.textContent.trim().startsWith('英雄共同组合'))
      )
      await c.sleep(800)
      // The end of the second member's heroes, then the hero combinations (end of the page).
      await c.scrollTo(combos, 250)
      return { x: 12, y: c.rect(combos).y - 190 }
    }
  },
  { id: 'synergy-list', width: NARROW, section: 'synergy', run: async (c) => c.page() },
  {
    id: 'synergy-reading',
    width: WIDE,
    section: 'synergy',
    run: async (c) => {
      // Largest differences first, where the circle and the diamond sit apart.
      c.click(c.$('button[aria-label^="同队胜率差绝对值"]'))
      await c.sleep(500)
      // The column's own legend: 圆点为共同胜率，菱形为个人基线，短线为 95% 区间。
      const legend = c.$('button[aria-label="共同胜率 / 个人基线说明"]')
      c.hover(legend)
      await c.sleep(600)
      if (!c.$('.n-tooltip, .n-popover')) legend.click()
      await c.until(() => c.$('.n-tooltip, .n-popover'))
      return { x: 240, y: c.page().y }
    }
  },
  // 团队分析
  { id: 'team-metrics', width: NARROW, section: 'team-metrics', run: async (c) => c.page() },
  {
    id: 'teamfight-table',
    width: MEDIUM,
    crop: 'large',
    section: 'teamfight',
    run: async (c) => c.page(20)
  },
  {
    id: 'teamfight-groups',
    width: NARROW,
    section: 'teamfight',
    run: async (c) => {
      // One member chosen: the comparison can then group by 分路, 英雄, 时间段 or 区域.
      const view = c.vue('TeamfightOverview')
      view.setupState.setMember(view.setupState.members[2].value)
      await c.sleep(600)
      c.click(c.leaf('按英雄'))
      await c.sleep(600)
      c.click(c.$('button[aria-label^="展开"][aria-label$="团战明细"]'))
      await c.until(() => c.leaf('团后先手资源明细'))
      await c.sleep(400)
      c.scroller().scrollTop = 0
      await c.sleep(300)
      return c.page()
    }
  },
  { id: 'early', width: NARROW, section: 'early', run: async (c) => c.page() },
  {
    id: 'prediction',
    // The default window: the five lanes in one row, as most people see the page.
    width: WIDE,
    crop: 'wide',
    section: 'prediction',
    run: async (c) => {
      Object.assign(c.store.predictionViewState.lineup, {
        TOP: 'Member 1#TEST',
        JUNGLE: 'Member 2#TEST',
        MIDDLE: 'Member 3#TEST',
        BOTTOM: 'Member 4#TEST',
        UTILITY: 'Member 5#TEST'
      })
      await c.sleep(500)
      c.click(c.leaf('计算'))
      await c.until(() => c.leaf('预测胜率'))
      return c.page(c.rect(c.$('.prediction-workbench')).x - 20)
    }
  },
  {
    id: 'opponent-ranks',
    // The default window: the selected rank's details sit beside the table, not below it.
    width: WIDE,
    crop: 'wide',
    section: 'opponent-ranks',
    run: async (c) => {
      c.click(c.leaf('铂金').closest('tr'))
      await c.sleep(400)
      // Centres the 1200 crop on the narrow page (1160) of the 1448 page area.
      return c.page(124)
    }
  },
  { id: 'champion-tier-list', width: NARROW, section: 'champion-tier', run: async (c) => c.page() },
  {
    id: 'champion-tier-detail',
    // The default window: 英雄详情 opens beside the list, not below it.
    width: WIDE,
    crop: 'wide',
    section: 'champion-tier',
    run: async (c) => {
      c.click(c.$('button[aria-label^="查看发条魔灵"]'))
      await c.until(() => c.leaf('英雄详情'))
      await c.sleep(300)
      // Centres the 1200 crop on the narrow page (1160) of the 1448 page area.
      return c.page(124)
    }
  },
  // 指标分析
  {
    id: 'scatter-chart',
    width: MEDIUM,
    crop: 'large',
    section: 'scatter',
    run: async (c) => c.page(20)
  },
  {
    id: 'scatter-modes',
    width: WIDE,
    section: 'scatter',
    run: async (c) => {
      Object.assign(c.store.scatterViewState, {
        matchMode: true,
        xMetric: 'csd15',
        yMetric: 'gd15'
      })
      await c.sleep(800)
      const modes = c.rect(c.leaf('成员汇总'))
      return { x: modes.x - 46, y: modes.y - 30 }
    }
  },
  {
    id: 'scatter-linked',
    width: WIDE,
    section: 'scatter',
    run: async (c) => {
      Object.assign(c.store.scatterViewState, {
        matchMode: true,
        xMetric: 'csd15',
        yMetric: 'gd15'
      })
      await c.sleep(800)
      // A point low in the chart whose row is the first of its table page, so the chart and the
      // highlighted row fit in one picture.
      const selected = () => c.$('tr.scatter-selected-row')
      const modes = c.rect(c.leaf('成员汇总'))
      const candidates = c
        .$$('svg circle.match-point')
        .map((point) => ({ point, r: c.rect(point) }))
        .filter(({ r }) => r.x > modes.x && r.x < modes.x + 620)
        .sort((a, b) => b.r.y - a.r.y)
        .slice(0, 80)
      for (const { point } of candidates) {
        c.scroller().scrollTop = 0
        await c.sleep(150)
        c.press(point)
        await c.sleep(350)
        const row = selected()
        if (row && [...row.parentElement.children].indexOf(row) === 0) break
      }
      c.scroller().scrollTop = 0
      await c.sleep(400)
      const row = c.rect(selected())
      return { x: modes.x - 46, y: row.y + row.height + 12 - 405 }
    }
  },
  {
    id: 'conditional-sentence',
    width: MEDIUM,
    crop: 'large',
    section: 'conditional-metrics',
    run: async (c) => {
      c.vue('ConditionalMetricsView').setupState.tree = c.group('and', [
        c.row('member', 'Member 1#TEST', [c.metric('member:gd15', 'gte', 300)]),
        c.row('game', null, [c.metric('gold15', 'gte', 0)])
      ])
      await c.sleep(800)
      return c.page(20)
    }
  },
  {
    id: 'conditional-combine',
    width: MEDIUM,
    crop: 'large',
    section: 'conditional-metrics',
    run: async (c) => {
      c.vue('ConditionalMetricsView').setupState.tree = c.group('and', [
        c.row('member', 'Member 1#TEST', [c.metric('member:gd15', 'gte', 300)]),
        c.group('or', [
          c.row('member', 'Member 2#TEST', [c.champions(['Vi', 'LeeSin'])]),
          c.row('game', null, [c.metric('gold15', 'gte', 1000)])
        ])
      ])
      await c.sleep(800)
      return c.page(20)
    }
  },
  {
    id: 'version-trend',
    width: MEDIUM,
    crop: 'large',
    section: 'version-trend',
    run: async (c) => c.page(20)
  },
  // 对局列表
  {
    id: 'matches-list',
    width: NARROW,
    section: 'matches',
    run: async (c) => {
      c.click(c.$('button.ten-expand'))
      await c.until(() => c.leaf('详尽表格'))
      await c.sleep(600)
      c.scroller().scrollTop = 0
      await c.sleep(300)
      return c.page()
    }
  },
  {
    id: 'matches-scope',
    width: NARROW,
    section: 'matches',
    run: async (c) => {
      // The scope a 「查看对局」 action hands over; here the games of one bucket of
      // 前期与胜负 (20 分钟, +500 to +1,500 gold).
      const ids = c.store.overview.games
        .filter((game) => game.duration >= 1200 && game.gold20Diff >= 500 && game.gold20Diff < 1500)
        .map((game) => game.gameId)
      if (
        !c.store.navigateToMatches(
          ids,
          '20 分钟 · 全部 · +500 ≤ 差值 < +1,500',
          c.store.overviewGeneration
        )
      )
        throw new Error('scope rejected: ' + c.store.matchListScopeError)
      await c.until(() => c.leaf('清除筛选'))
      await c.sleep(300)
      document.activeElement?.blur()
      return c.page()
    }
  },
  // BP 推荐 and 版本改动
  {
    id: 'bp-cards',
    width: NARROW,
    story: 'bp',
    ready: '.n-button',
    run: async (c) => {
      // Confirm the enemy in my lane, so the cards add OP.GG 线杀率.
      for (let i = 0; i < 2; i++) {
        c.click(c.$$('button').find((b) => b.textContent.includes('沙漠皇帝')))
        await c.sleep(600)
      }
      await c.until(() => c.leaf('OP.GG 线杀率'))
      return { x: 12, y: c.rect(c.leaf('我的英雄池')).y - 14 }
    }
  },
  {
    id: 'bp-adjust',
    width: NARROW,
    story: 'bp',
    ready: '.n-button',
    run: async () => ({ x: 12, y: 0 })
  },
  {
    id: 'patch-notes',
    width: NARROW,
    story: 'patch-notes',
    ready: '.n-button',
    run: async (c) => {
      await c.until(() => c.leaf('九尾妖狐'))
      c.click(c.$$('button').find((b) => b.textContent.trim() === '展开'))
      await c.sleep(600)
      return { x: 12, y: 0 }
    }
  }
]

// Helpers injected into every story page before a shot runs.
const pageHelpers = `
window.__cap = {
  store: window.__featureIntro.store,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  $: (selector, scope = document) => scope.querySelector(selector),
  $$: (selector, scope = document) => [...scope.querySelectorAll(selector)],
  visible(el) {
    if (!el) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  },
  /** The innermost visible element whose whole text is exactly this. */
  leaf(text, scope = document) {
    const list = [...scope.querySelectorAll('body *')].filter(
      (el) => el.textContent.trim() === text && window.__cap.visible(el)
    )
    return list.find((el) => ![...el.children].some((child) => child.textContent.trim() === text)) ?? null
  },
  click(el) {
    if (!el) throw new Error('click target missing')
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup'])
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }))
    el.click()
  },
  hover(el) {
    if (!el) throw new Error('hover target missing')
    const r = el.getBoundingClientRect()
    const at = { bubbles: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
    for (const type of ['pointerenter', 'mouseenter', 'pointerover', 'mouseover', 'pointermove', 'mousemove'])
      el.dispatchEvent(new MouseEvent(type, at))
  },
  /** A pointer click at the element's centre (SVG marks have no click()). */
  press(el) {
    if (!el) throw new Error('press target missing')
    const r = el.getBoundingClientRect()
    const at = { bubbles: true, cancelable: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
      el.dispatchEvent(new MouseEvent(type, at))
  },
  rect(el) {
    if (!el) throw new Error('rect target missing')
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  },
  async until(fn, timeout = 8000) {
    const end = Date.now() + timeout
    for (;;) {
      const value = fn()
      if (value) return value
      if (Date.now() > end) throw new Error('timed out: ' + fn)
      await window.__cap.sleep(100)
    }
  },
  scroller: () => document.querySelector('.member-analysis-scroll'),
  /** Bottom of the sticky 组排分析 tabs: content scrolled under it is hidden. */
  navBottom: () => document.querySelector('.member-analysis-navigation').getBoundingClientRect().bottom,
  /** Crop corner at the lowest tab row of 组排分析, so the picture names its page. */
  page(x = 12) {
    const rows = document.querySelectorAll('.member-analysis-navigation > .n-tabs')
    return { x, y: rows[rows.length - 1].getBoundingClientRect().top }
  },
  scrollParent(el) {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
    }
    return document.scrollingElement
  },
  /** Scrolls the element's scroll container until the element's top sits at this viewport y. */
  async scrollTo(el, y) {
    if (!el) throw new Error('scroll target missing')
    const page = window.__cap.scroller()
    const scroller = page && page.contains(el) ? page : window.__cap.scrollParent(el)
    scroller.scrollTop += el.getBoundingClientRect().top - y
    await window.__cap.sleep(400)
  },
  /** A mounted component instance by its file name. */
  vue(name) {
    for (const node of document.querySelectorAll('#storybook-root *')) {
      let instance = node.__vueParentComponent
      while (instance && instance.type.__name !== name) instance = instance.parent
      if (instance) return instance
    }
    throw new Error('component not mounted: ' + name)
  },
  // 条件筛选 condition trees, in the shape the editor itself builds.
  metric: (metric, operator, low, high = null) => ({
    id: crypto.randomUUID(), field: 'metric', metric, operator, low, high
  }),
  champions: (champions) => ({ id: crypto.randomUUID(), field: 'champion', negate: false, champions }),
  row: (subject, member, clauses) => ({
    id: crypto.randomUUID(), kind: 'row', subject, member, negate: false, join: 'and', clauses
  }),
  group: (logic, children) => ({ id: crypto.randomUUID(), kind: 'group', negate: false, logic, children })
}
`

// Shots only: no transitions or carets, and the Storybook-only diagnostics button stays out.
const captureStyle = `
*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }
`

// ---------------------------------------------------------------- processes
function freePort(preferred) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(freePort(0)))
    server.listen(preferred, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function killTree(pid) {
  if (!pid) return
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  else {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {}
    }
  }
}

async function startStorybook() {
  const port = await freePort(6117)
  const dispatcher = path.join(root, 'node_modules/storybook/dist/bin/dispatcher.js')
  const child = spawn(
    process.execPath,
    [dispatcher, 'dev', '-p', String(port), '--ci', '--no-open'],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' }
  )
  let log = ''
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Storybook did not start:\n' + log)), 240_000)
    const onData = (chunk) => {
      log += chunk.toString()
      // --ci moves to another port when the requested one is taken; read the one it chose.
      const match = log.replace(/\x1b\[[0-9;]*m/g, '').match(/Local:\s+(http:\/\/localhost:\d+)\//)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
      }
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.once('exit', (code) => reject(new Error(`Storybook exited (${code}):\n${log}`)))
  })
  child.stdout.removeAllListeners('data')
  child.stderr.removeAllListeners('data')
  child.stdout.resume()
  child.stderr.resume()
  return { url, pid: child.pid }
}

function browserPath() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files/Google/Chrome/Application/chrome.exe'
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
          ]
        : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium']
  const found = candidates.find((candidate) => fs.existsSync(candidate))
  if (!found) throw new Error('No Edge or Chrome installation found')
  return found
}

async function startBrowser() {
  fs.rmSync(profileDir, { recursive: true, force: true })
  const child = spawn(
    browserPath(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-background-networking',
      '--hide-scrollbars',
      // Several tabs render at once; none of them may be throttled as a background tab.
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--force-color-profile=srgb',
      'about:blank'
    ],
    { stdio: 'ignore' }
  )
  const portFile = path.join(profileDir, 'DevToolsActivePort')
  for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await sleep(100)
  await sleep(200)
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim()
  return { port, pid: child.pid }
}

// Processes started with this run's own profile directory; nothing else is touched.
function profileProcesses() {
  if (process.platform === 'win32') {
    const needle = path.basename(profileDir)
    const result = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${needle}*' -and $_.Name -match '^(msedge|chrome)\\.exe$' } | ForEach-Object { $_.ProcessId }`
      ],
      { encoding: 'utf8' }
    )
    return (result.stdout ?? '').split(/\s+/).filter(Boolean).map(Number)
  }
  const result = spawnSync('pgrep', ['-f', profileDir], { encoding: 'utf8' })
  return (result.stdout ?? '').split(/\s+/).filter(Boolean).map(Number)
}

async function closeBrowser(browser) {
  // The launcher process can hand over to a new browser process, so close it over CDP and then
  // stop whatever still runs with this run's profile.
  try {
    const { webSocketDebuggerUrl } = await (
      await fetch(`http://127.0.0.1:${browser.port}/json/version`)
    ).json()
    const ws = new WebSocket(webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      ws.onopen = resolve
      ws.onerror = reject
    })
    ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
    await sleep(500)
    ws.close()
  } catch {}
  for (let i = 0; i < 20 && profileProcesses().length; i++) await sleep(250)
  for (const pid of profileProcesses()) killTree(pid)
  killTree(browser.pid)
}

// ---------------------------------------------------------------- CDP
async function openPage(port) {
  const target = await (
    await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
  ).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  let id = 0
  const pending = new Map()
  const listeners = new Set()
  ws.onmessage = (message) => {
    const data = JSON.parse(message.data)
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) reject(new Error(`${data.error.message}`))
      else resolve(data.result)
    } else for (const listener of listeners) listener(data)
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    })
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ?? result.exceptionDetails.text
      )
    return result.result.value
  }
  await send('Page.enable')
  await send('Runtime.enable')
  return { ws, send, evaluate, listeners, targetId: target.id }
}

function storyUrl(base, shot, theme) {
  const story =
    shot.story === 'bp'
      ? 'member-analysis-feature-intro-capture--bp'
      : shot.story === 'patch-notes'
        ? 'member-analysis-feature-intro-capture--patch-notes-page'
        : 'member-analysis-feature-intro-capture--analysis'
  const args = shot.section ? `&args=section:${shot.section}` : ''
  return `${base}/iframe.html?id=${story}&viewMode=story&globals=themeId:${theme};locale:zh-CN${args}`
}

const viewport = (width) => ({
  width,
  height: HEIGHT,
  deviceScaleFactor: DEVICE_SCALE,
  mobile: false
})

async function captureShot(page, base, shot, theme) {
  await page.send('Emulation.setDeviceMetricsOverride', viewport(shot.width))
  await page.send('Page.navigate', { url: storyUrl(base, shot, theme) })
  // Ready: the story published its handles and the page drew its main content.
  await page.evaluate(`(async () => {
    const end = Date.now() + 15000
    while (Date.now() < end) {
      const ready = window.__featureIntro && document.documentElement.dataset.themeId === ${JSON.stringify(theme)}
        && document.querySelector(${JSON.stringify(shot.ready ?? 'main')})
      if (ready) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    throw new Error('story not ready')
  })()`)
  await page.evaluate(`(() => {
    const style = document.createElement('style')
    style.textContent = ${JSON.stringify(captureStyle)}
    document.head.append(style)
    ${pageHelpers}
  })()`)
  await page.evaluate('document.fonts.ready.then(() => true)')
  await sleep(shot.settle ?? 1000)
  const corner = await page.evaluate(`(${shot.run.toString()})(window.__cap)`)
  // Dev-only diagnostics never appear in the product; leave them out of the pictures.
  await page.evaluate(`(() => {
    for (const el of document.querySelectorAll('button'))
      if (/识别调试/.test(el.textContent)) el.style.visibility = 'hidden'
    // 阵容胜率预测's 「数据与说明」 (model profiles) exists only in development builds.
    for (const el of document.querySelectorAll('.prediction-evidence')) el.style.visibility = 'hidden'
  })()`)
  await sleep(shot.after ?? 600)
  // Wait until every image on screen finished loading (champion icons come from Community Dragon).
  await page.evaluate(`(async () => {
    const end = Date.now() + 15000
    while (Date.now() < end && [...document.images].some((img) => !img.complete)) await new Promise((r) => setTimeout(r, 150))
    return true
  })()`)
  const crop = CROPS[shot.crop ?? 'small']
  const x = Math.max(0, Math.min(shot.width - crop.width, Math.round(corner.x)))
  const y = Math.max(0, Math.min(HEIGHT - crop.height, Math.round(corner.y)))
  let quality = 80
  let data
  for (;;) {
    const shot = await page.send('Page.captureScreenshot', {
      format: 'webp',
      quality,
      clip: { x, y, ...crop }
    })
    data = Buffer.from(shot.data, 'base64')
    if (data.length <= MAX_BYTES || quality <= 50) break
    quality -= 6
  }
  return { data, quality, x, y }
}

function webpSize(buffer) {
  // VP8 / VP8L / VP8X headers; enough to confirm the output is 960×540.
  const chunk = buffer.toString('ascii', 12, 16)
  if (chunk === 'VP8X')
    return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) }
  if (chunk === 'VP8L') {
    const bits = buffer.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff }
}

async function contactSheet(page, theme, ids, file) {
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#202124;color:#e8eaed;font:16px system-ui,sans-serif}
    .grid{display:grid;grid-template-columns:repeat(4,480px);gap:12px;padding:12px;width:max-content}
    figure{margin:0} img{width:480px;height:270px;display:block;border:1px solid #444}
    figcaption{padding:4px 0 0}</style><div class="grid">${ids
      .map(
        (id) =>
          `<figure><img src="${pathToFileURL(path.join(outDir, theme, id + '.webp')).href}"><figcaption>${id}</figcaption></figure>`
      )
      .join('')}</div>`
  const htmlFile = path.join(os.tmpdir(), `akari-feature-intro-contact-${theme}.html`)
  fs.writeFileSync(htmlFile, html)
  try {
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1980,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    })
    await page.send('Page.navigate', { url: pathToFileURL(htmlFile).href })
    await sleep(1500)
    const size = await page.evaluate(
      '(() => { const r = document.querySelector(".grid").getBoundingClientRect(); return { width: Math.ceil(r.width), height: Math.ceil(r.height) } })()'
    )
    const result = await page.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, ...size, scale: 1 }
    })
    fs.writeFileSync(file, Buffer.from(result.data, 'base64'))
  } finally {
    fs.rmSync(htmlFile, { force: true })
  }
}

// ---------------------------------------------------------------- main
const selected = shots.filter((shot) => !only || only.includes(shot.id))
if (!selected.length) throw new Error('No shot matches --only')
let storybook = null
let browser = null
const results = []
const failures = []
try {
  const base = option('storybook-url') ?? (storybook = await startStorybook()).url
  console.log(`Storybook: ${base}${storybook ? ` (pid ${storybook.pid})` : ''}`)
  browser = await startBrowser()
  const tasks = themes.flatMap((theme) => {
    fs.mkdirSync(path.join(outDir, theme), { recursive: true })
    return selected
      .filter((shot) => !missingOnly || !fs.existsSync(path.join(outDir, theme, `${shot.id}.webp`)))
      .map((shot) => ({ theme, shot }))
  })
  console.log(`${tasks.length} pictures, ${Math.min(jobs, tasks.length)} at a time`)
  const pages = await Promise.all(
    Array.from({ length: Math.max(1, Math.min(jobs, tasks.length)) }, () => openPage(browser.port))
  )
  const page = pages[0]
  const work = async (tab) => {
    for (let task = tasks.shift(); task; task = tasks.shift()) {
      const { theme, shot } = task
      let attempt = 0
      for (;;) {
        try {
          const { data, quality, x, y } = await captureShot(tab, base, shot, theme)
          const file = path.join(outDir, theme, `${shot.id}.webp`)
          fs.writeFileSync(file, data)
          const size = webpSize(data)
          results.push({ theme, id: shot.id, bytes: data.length, quality, ...size })
          console.log(
            `${theme}/${shot.id}.webp ${size.width}x${size.height} ${data.length} B q${quality} @${x},${y}`
          )
          break
        } catch (error) {
          // A Storybook hot reload can interrupt a page, so a shot gets a second try.
          const message = `${theme}/${shot.id}: ${error.message.split('\n')[0]}`
          if (++attempt >= 2) {
            failures.push(message)
            console.error(`failed ${message}`)
            break
          }
          console.warn(`retry ${message}`)
        }
      }
    }
  }
  await Promise.all(pages.map(work))
  if (contactDir) {
    fs.mkdirSync(contactDir, { recursive: true })
    const ids = selected.map((shot) => shot.id)
    for (const theme of themes)
      await contactSheet(
        page,
        theme,
        ids,
        path.join(contactDir, `feature-intro-contact-${theme}.png`)
      )
  }
  for (const tab of pages) tab.ws.close()
  if (results.length) {
    const largest = results.reduce((max, item) => (item.bytes > max.bytes ? item : max))
    console.log(
      `${results.length} pictures; largest ${largest.theme}/${largest.id} ${largest.bytes} B`
    )
  }
  if (failures.length) {
    console.error(`${failures.length} failed:\n${failures.join('\n')}`)
    process.exitCode = 1
  }
} finally {
  if (browser) {
    await closeBrowser(browser)
    // The profile can stay locked for a moment after the browser exits.
    for (let i = 0; i < 20; i++) {
      try {
        fs.rmSync(profileDir, { recursive: true, force: true })
        break
      } catch {
        await sleep(250)
      }
    }
    if (fs.existsSync(profileDir)) console.warn(`Could not delete ${profileDir}`)
  }
  if (storybook) killTree(storybook.pid)
}
