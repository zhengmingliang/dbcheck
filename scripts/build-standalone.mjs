/**
 * 构建独立版前端 bundle：
 *   1) 把插件的 client.js（window.__ModuleLoader__.load 形式）转成 ES 模块，
 *      注入 React，导出它返回的组件（Panel 等）——生成 standalone/.client-module.js。
 *   2) 用 esbuild 把 standalone/app.jsx + .client-module.js 打成一个浏览器可直接跑的 bundle。
 *
 * 用到的 React / ReactDOM 都是本地依赖，面板源码（client/ui.js）完全复用，不重写 UI。
 *
 * 用法：node scripts/build-standalone.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const standalone = join(root, 'standalone')
const requireFrom = createRequire(join(root, 'package.json'))
const esbuild = requireFrom('esbuild')

/* ---------- 1. client.js → ES 模块 ---------- */

const clientSource = await readFile(join(root, 'client.js'), 'utf8')

/**
 * client.js 形态：
 *   window.__ModuleLoader__.load({ id, factory(require) {...} })
 * 我们把 load 换成一个捕获器，调用 factory 并把 React 作为唯一依赖注入，
 * 最后 export default factory 的返回值（含 __components）。
 */
const clientModule = `/* 由 scripts/build-standalone.mjs 生成，请勿手改。 */
import React from 'react'

let resolved
const loader = {
  load(def) {
    resolved = def.factory((id) => (id === 'react' ? React : undefined))
  },
}

/* 面板加载时不依赖浏览器全局，先临时补一个 window 壳再执行 */
const hadWindow = typeof window !== 'undefined'
const sandboxWindow = hadWindow ? window : {}
if (!hadWindow) globalThis.window = sandboxWindow
sandboxWindow.__ModuleLoader__ = loader

${clientSource}

if (!hadWindow) delete globalThis.window

export default resolved
`

await mkdir(standalone, { recursive: true })
await writeFile(join(standalone, '.client-module.js'), clientModule, 'utf8')

/* ---------- 2. esbuild 打包 ---------- */

const result = await esbuild.build({
  entryPoints: [join(standalone, 'app.jsx')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: false,
  outfile: join(standalone, 'app.bundle.js'),
  loader: { '.js': 'jsx' },
  jsx: 'automatic',
  logLevel: 'info',
})

if (result.errors?.length) {
  console.error('前端构建失败')
  process.exit(1)
}

console.log('独立版前端已构建：standalone/app.bundle.js')
