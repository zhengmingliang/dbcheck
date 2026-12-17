# 独立版（不依赖 DSH 运行）

本项目原本是 DeepSeek Harness（DSH）插件。这里提供一条**不安装 DSH 也能用**的路线：起一个普通的 Node HTTP 服务，用浏览器打开即可，功能与插件版完全一致。

原理：采集、规则、评分、报告全在 `lib/` 里，本来就不依赖 DSH；`index.js` 的 `route()` 提供全部 HTTP API，也不依赖 DSH 上下文；浏览器面板 `client.js` 是一个自包含的 React 组件（原本挂到 DSH 的 slots，这里直接挂到 `#root`）。独立版只是给这三者加了一层薄的 HTTP 服务与静态页面，没有重写任何业务逻辑。

## 快速开始

需要 Node.js 20.19+ 或 22.5+（SQLite 采集用到内置 `node:sqlite`；低于该版本仍可用，只是 SQLite 类型会提示缺驱动）。

```bash
# 1. 安装依赖
npm install

# 2. 构建前端 + 启动服务（一条命令）
npm run standalone

# 3. 浏览器打开
#    http://localhost:3000
```

也可以构建和启动分开：

```bash
npm run build:standalone   # 生成 standalone/app.bundle.js
npm run standalone:start   # 只启动服务
```

## 配置

| 环境变量 / 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` / `--port` | `3000` | 监听端口，如 `PORT=8080 npm run standalone` |
| `HOST` | `127.0.0.1` | 监听地址；设 `0.0.0.0` 可供局域网访问 |
| `DSH_DBCHECK_DIR` | `~/.dsh/dsh-dbcheck` | 数据源、历史、规则、模板等状态文件目录 |
| `DSH_DBCHECK_CHROME` | 自动探测 | PDF 导出用的 Chrome / Edge 可执行文件 |

示例：

```bash
HOST=0.0.0.0 PORT=8080 DSH_DBCHECK_DIR=./my-state npm run standalone
```

> 注意：`HOST=0.0.0.0` 会把服务暴露到局域网，且不带鉴权。仅在你信任的网络里这样做。

## 如何配置数据源、跑真实数据库巡检

数据源配置入口在网页面板里，不需要改代码或配置文件：

1. 打开 `http://localhost:3000`，点左侧 **「数据源」**。
2. 点右上 **「新增数据源」**：选数据库类型 → 填连接信息（主机 / 端口 / 账号 / 密码 / 默认库；SQLite 填数据库文件绝对路径）→ 先点 **「测试连接」** 确认能连通，再点 **「保存」**。
   - 如果「测试连接」失败，先看提示：缺驱动就在项目目录执行 `npm install`；连不上就检查地址、端口、账号、防火墙，以及服务进程能否访问目标（远程库要保证网络可达）。
   - 想先看效果、不连真库，可以直接点演示实例卡片的「跑一遍」——演示数据不写历史。
3. 回到 **「总览」**，点健康评分卡上的 **「开始巡检」**，或在数据源列表里点该行的 **「巡检」**。进度层跑完会自动收起，评分和风险清单就在总览里。
4. 结果在 **「巡检历史」** 里留档，可导出 Markdown / HTML / Word / PDF。

> 界面路径：`数据源 → 新增数据源 → 测试连接 → 保存 → 总览/数据源行 → 开始巡检`。这就是全部操作，不再需要 DSH。

### 常见踩坑

- **总览显示「这个数据源还没有巡检记录」/ 评分空白**：多半是浏览器 `localStorage` 里记着已失效的数据源 ID（比如清过数据目录或换过库）。去「数据源」确认该数据源还在，点该行的「巡检」重新跑一次即可；必要时在浏览器开发者工具里清掉 `dsh-dbcheck:active` 这个 key 再刷新。
- **SQLite 填相对路径连不上**：填绝对路径（如 `/data/app.db` / `D:\data\app.db`），且运行服务的进程要有读取权限。
- **远程数据库连不上**：确认 `HOST` 与服务所在机器到目标库的网络/白名单；数据库监听地址别只绑 `127.0.0.1`。

## 功能对照

- 完全复用：23 种数据库采集、161 条只读规则、健康评分与五维模型、问题清单与风险详情、采集明细、数据源管理（含测试连接）、规则库、报告模板、定时巡检、历史对比、四种报告导出（Markdown / HTML / Word / PDF）、明暗主题。
- `agent 工具`（`dbcheck_inspect` / `dbcheck_sources`）和 DSH 侧栏入口属于 DSH 宿主能力，独立版没有；巡检操作改为在网页面板里点「开始巡检」。

## 数据存放

与插件版一致：状态落在 `~/.dsh/dsh-dbcheck/state.json`（可用 `DSH_DBCHECK_DIR` 覆盖）。密码不会回传浏览器。想清空数据，删除该目录下的状态文件即可。

## 常见问题

- **PDF 导出失败**：需要本机安装 Chrome / Edge，或设置 `DSH_DBCHECK_CHROME` 指向浏览器可执行文件。其它导出格式不依赖浏览器。
- **某个数据库类型测试连接提示缺驱动**：`package.json` 里已声明主流驱动；Db2 需要额外安装可选的 `ibm_db` 及 IBM Data Server CLI Driver。缺驱动不影响其它数据库类型。
- **达梦 DM8 报 `[6071] 消息加密失败 error:0308010C:digital envelope routines::unsupported`**：这是 Node 17+ 的 OpenSSL 3 禁用了达梦 dmdb 驱动握手时协商的 DES/RC4 旧加密算法。独立版服务启动时会自动检测，若旧算法不可用会用 `--openssl-legacy-provider` 重启自身，通常**无需手动处理**；重启服务后再测试连接即可。若你的环境无法自举（例如自定义启动方式），可手动用兼容模式启动：`node --openssl-legacy-provider standalone/server.mjs`，或设置环境变量 `NODE_OPTIONS=--openssl-legacy-provider`。如确实不需要该兼容处理，可设 `DSH_DBCHECK_NO_LEGACY=1` 关闭自举。
- **改了 UI 想重新构建**：编辑 `client/ui.js` 后先 `npm run build`（更新 `client.js`），再 `npm run build:standalone`。
