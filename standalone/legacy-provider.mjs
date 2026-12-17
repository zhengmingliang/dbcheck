/**
 * OpenSSL legacy provider 自举。
 *
 * 达梦 dmdb 驱动在握手时会按服务端协商结果使用 DES-CBC / RC4 等旧算法做消息加密
 * （见 node_modules/dmdb/src/security/symmCipher.js）。Node 17+ 的 OpenSSL 3
 * 默认禁用这些算法，连接时会报 error:0308010C:digital envelope routines::unsupported。
 *
 * 加密算法由服务端协商，客户端没有配置项可强制改用 AES，因此只能给 Node 进程
 * 加上 --openssl-legacy-provider。本模块在检测到旧算法不可用时，自动用该参数
 * 重新拉起入口脚本，调用方据此跳过本进程的后续初始化。
 */
import { spawn } from 'node:child_process'
import { createCipheriv } from 'node:crypto'

/** 防循环标记：子进程带此标记，避免再次自举 */
const RELAUNCH_FLAG = 'DSH_DBCHECK_LEGACY_RELAUNCHED'
/** 用户显式关闭自举的开关 */
const OPT_OUT_FLAG = 'DSH_DBCHECK_NO_LEGACY'

/**
 * 旧算法（达梦可能协商的 DES-CBC）当前是否可用
 * @returns {boolean} 可用返回 true
 */
function legacyAlgorithmsAvailable() {
  try {
    const cipher = createCipheriv('des-cbc', Buffer.alloc(8), Buffer.alloc(8))

    cipher.update(Buffer.alloc(8))
    return true
  } catch (error) {
    // 只有"不支持的加密套件"才需要处理，其它异常不干预
    return error?.code !== 'ERR_OSSL_EVP_UNSUPPORTED'
  }
}

/**
 * 确保当前进程具备旧加密算法能力；必要时自举重启。
 * @param {string} entryFile 入口脚本绝对路径（import.meta.url 经 fileURLToPath 转换）
 * @returns {boolean} true 表示已拉起子进程，当前进程应停止后续初始化
 */
export function ensureLegacyProvider(entryFile) {
  // 旧算法本来就可用（Node 16 / 已启用 legacy / 自定义构建），无需处理
  if (legacyAlgorithmsAvailable()) return false

  // 已经是自举后的子进程：说明加了参数仍不可用，只提示不循环重启
  if (process.env[RELAUNCH_FLAG] === '1') {
    console.warn('[dbcheck] 警告：OpenSSL legacy provider 未生效，达梦（DES/RC4 加密）连接可能失败')
    return false
  }

  // 用户显式关闭
  if (process.env[OPT_OUT_FLAG] === '1') {
    console.warn(`[dbcheck] 已按 ${OPT_OUT_FLAG}=1 跳过多重加密兼容处理；达梦连接如遇 0308010C 请去掉该设置`)
    return false
  }

  const args = [
    '--openssl-legacy-provider',
    ...process.execArgv,
    entryFile,
    ...process.argv.slice(2),
  ]

  console.log('[dbcheck] 检测到 OpenSSL 3 未启用旧加密算法（达梦所需），正在以 legacy provider 重启…')

  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, [RELAUNCH_FLAG]: '1' },
  })

  child.on('error', (error) => {
    console.error('[dbcheck] 自动重启失败：', error?.message ?? error)
    console.error('[dbcheck] 请手动以 legacy provider 启动：node --openssl-legacy-provider standalone/server.mjs')
    process.exit(1)
  })

  child.on('exit', (code, signal) => {
    process.exit(code ?? (signal ? 1 : 0))
  })

  return true
}
