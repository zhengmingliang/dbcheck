/**
 * 独立版 HTTP 服务：不依赖 DSH / Cordis，直接起一个 Node HTTP 服务。
 *
 *  - API：复用插件 index.js 里的 route()（采集 / 规则 / 评分 / 报告 / 数据源 / 定时巡检全都在）。
 *  - 前端：把 standalone/ 目录当静态站点提供（index.html + app.bundle.js）。
 *  - 定时任务：复用 lib/schedule.js 的 startScheduler。
 *
 * 用法：
 *   npm run standalone
 *   npm run standalone -- --port 8080
 *   HOST=0.0.0.0 PORT=8080 node standalone/server.mjs
 *
 * 数据仍落在 ~/.dsh/dsh-dbcheck/state.json（可用 DSH_DBCHECK_DIR 覆盖）。
 */
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const dir = path.dirname(__filename)
const root = path.join(dir, '..')
const staticDir = dir

/* 达梦旧加密算法（DES/RC4）在 OpenSSL 3 下需 legacy provider；
   必须早于下面 import index.js（加载 dmdb 驱动）执行。 */
const { ensureLegacyProvider } = await import('./legacy-provider.mjs')
if (ensureLegacyProvider(__filename)) {
  // 已拉起带 legacy provider 的子进程，本进程不再初始化
  process.exit(0)
}

/* 复用插件核心：route 只用到 req/res/url，不依赖 DSH context */
const { route, runScheduled } = await import(path.join(root, 'index.js'))
const { startScheduler } = await import(path.join(root, 'lib', 'schedule.js'))

const args = process.argv.slice(2)
const portArg = args.indexOf('--port')
const PORT = Number(portArg >= 0 ? args[portArg + 1] : process.env.PORT) || 3001
const HOST = process.env.HOST || '127.0.0.1'
const PREFIX = '/dbcheck'

/** 静态文件 MIME */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
}

/** 轻量日志（替代 DSH 的 ctx.logger） */
const log = (...parts) => console.log('[dbcheck]', ...parts)

/** 给 route() 用的假 context：只有日志，没有 webServer/tools/slots */
const ctx = {
  logger: {
    info: (m) => log(m),
    warn: (m) => log('WARN', m),
    error: (m) => log('ERROR', m),
  },
}

/**
 * 提供静态文件
 * @param {import('node:http').IncomingMessage} req 请求
 * @param {import('node:http').ServerResponse} res 响应
 * @param {string} pathname 路径
 * @returns {Promise<boolean>} 是否已处理
 */
async function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname

  // 只允许访问 standalone 目录内的文件
  const target = path.normalize(path.join(staticDir, rel))

  if (!target.startsWith(staticDir)) {
    res.writeHead(403)
    res.end('Forbidden')
    return true
  }

  try {
    const info = await stat(target)

    if (!info.isFile()) return false

    const body = await readFile(target)
    const ext = path.extname(target).toLowerCase()

    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': body.length,
      'cache-control': 'no-cache',
    })
    res.end(body)
    return true
  } catch {
    return false
  }
}

/** HTTP 服务入口 */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host || '127.0.0.1'}`)
  const pathname = decodeURIComponent(url.pathname)

  try {
    // 1) 插件 API：/dbcheck/... 交给原来的 route()
    if (pathname.startsWith(PREFIX)) {
      const rest = pathname.slice(PREFIX.length)

      await route(ctx, req, res, url, rest)
      return
    }

    // 2) 静态资源
    if (await serveStatic(req, res, pathname)) return

    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('404 Not Found')
  } catch (error) {
    if (res.headersSent) {
      res.end()
      return
    }

    log('请求异常：', error?.message ?? String(error))
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: String(error?.message ?? error) }))
  }
})

server.listen(PORT, HOST, () => {
  const shown = HOST === '127.0.0.1' || HOST === 'localhost' ? 'localhost' : HOST
  log(`独立版已启动： http://${shown}:${PORT}/`)
  log(`数据目录： ${process.env.DSH_DBCHECK_DIR || path.join(process.env.HOME || '~', '.dsh', 'dsh-dbcheck')}`)
  log('按 Ctrl+C 退出')
})

/* 定时巡检：和 DSH 插件版共用同一套调度 */
const scheduler = startScheduler(
  (schedule) => runScheduled(schedule),
  (message) => log('定时调度异常：', message),
)

function shutdown() {
  log('正在退出…')
  scheduler.stop()
  server.close(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
