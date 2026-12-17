/**
 * 独立版浏览器入口。
 * 复用插件的 React 面板（client.js 里的 Panel），不走 DSH 的 slots 系统，
 * 直接把 Panel 挂到 #root。client-module 由 scripts/build-standalone.mjs 生成。
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import api from './.client-module.js'

const { Panel } = api.__components

if (!Panel) {
  document.getElementById('root').textContent = '面板组件加载失败，请重新执行 npm run build:standalone'
} else {
  createRoot(document.getElementById('root')).render(React.createElement(Panel))
}

/* 顶层明暗切换：syncTheme 会跟 body 背景色自动同步整套 token */
const toggle = document.getElementById('theme-toggle')

toggle?.addEventListener('click', () => {
  const dark = document.documentElement.dataset.dbDark === '1'
  document.documentElement.dataset.dbDark = dark ? '0' : '1'
  document.body.dataset.theme = dark ? 'light' : 'dark'
  toggle.textContent = dark ? '🌙' : '☀️'
})
