/**
 * 端到端测试：用本机 Edge / Chrome 无头模式加载未打包扩展，配合本地 HTTPS 测试站点，
 * 覆盖：
 *   A. 提取引擎（经济学人、南华早报、JSON-LD、通用 DOM、Next.js flight、硬付费墙、无正文、自定义规则）
 *   B. 真实弹窗 → 阅读视图 / 展开页面 / 复制正文 / 提示条跳转
 *   C. 设置页交互、持久化、恢复默认，以及设置对弹窗与阅读视图的影响
 *   D. 本地知识库：自动保存、去重、持久加载、管理页（搜索/筛选/收藏/标签笔记/排序/批量/导出导入/清空/清理）、弹窗历史文章
 *
 * 用法：node tests/e2e.mjs
 * 依赖：Node 22+（内置 WebSocket / fetch）与本机 Edge 或 Chrome；
 *       tests/assets/ 已包含本地自签名证书（仅用于 127.0.0.1 测试服务器）与测试配图。
 * 截图与下载文件输出到 tests/.artifacts/。
 */
import assert from 'node:assert/strict';
import https from 'node:https';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import * as Fixtures from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS = path.join(ROOT, 'tests', '.artifacts');
const DOWNLOADS = path.join(ARTIFACTS, 'downloads');

const SITES_SRC = await readFile(path.join(ROOT, 'lib', 'sites.js'), 'utf8');
const EXTRACT_SRC = await readFile(path.join(ROOT, 'content', 'extract.js'), 'utf8');
const UNLOCK_SRC = await readFile(path.join(ROOT, 'content', 'unlock.js'), 'utf8');
const PHOTO_PNG = await readFile(path.join(ROOT, 'tests', 'assets', 'photo.png'));

/* ------------------------------------------------------------------ */
/* 本地 HTTPS 测试站点                                                 */
/* ------------------------------------------------------------------ */

async function startServer() {
  const routes = {
    '/': ['text/html; charset=utf-8', Fixtures.INDEX_HTML],
    '/index.html': ['text/html; charset=utf-8', Fixtures.INDEX_HTML],
    '/economist': ['text/html; charset=utf-8', Fixtures.ECONOMIST_SOFT_PAYWALL_HTML],
    '/scmp': ['text/html; charset=utf-8', Fixtures.SCMP_NEXT_DATA_HTML],
    '/jsonld': ['text/html; charset=utf-8', Fixtures.JSON_LD_HTML],
    '/generic': ['text/html; charset=utf-8', Fixtures.GENERIC_DOM_HTML],
    '/next-flight': ['text/html; charset=utf-8', Fixtures.buildFlightHTML()],
    '/hard-paywall': ['text/html; charset=utf-8', Fixtures.HARD_PAYWALL_HTML],
    '/no-article': ['text/html; charset=utf-8', Fixtures.NO_ARTICLE_HTML],
    '/custom-rule': ['text/html; charset=utf-8', Fixtures.CUSTOM_RULE_HTML],
    '/plain-body': ['text/html; charset=utf-8', Fixtures.PLAIN_TEXT_BODY_HTML],
    '/economist-walled': ['text/html; charset=utf-8', Fixtures.ECONOMIST_WALLED_STATE_HTML],
    '/economist-full': ['text/html; charset=utf-8', Fixtures.ECONOMIST_FULL_STATE_HTML],
    '/scmp-state': ['text/html; charset=utf-8', Fixtures.SCMP_STATE_HTML],
    '/scmp-dom-only': ['text/html; charset=utf-8', Fixtures.SCMP_DOM_ONLY_HTML],
    '/atlantic-state': ['text/html; charset=utf-8', Fixtures.ATLANTIC_STATE_HTML],
    '/nyt-preloaded': ['text/html; charset=utf-8', Fixtures.NYT_PRELOADED_HTML],
    '/bbc-initial': ['text/html; charset=utf-8', Fixtures.BBC_INITIAL_DATA_HTML],
    '/nikkei-state': ['text/html; charset=utf-8', Fixtures.NIKKEI_STATE_HTML],
    '/wapo-arc': ['text/html; charset=utf-8', Fixtures.WASHINGTONPOST_ARC_HTML],
    '/wapo-arc-preview': ['text/html; charset=utf-8', Fixtures.WASHINGTONPOST_ARC_PREVIEW_HTML],
    '/wapo-modern': ['text/html; charset=utf-8', Fixtures.WASHINGTONPOST_MODERN_HTML],
    '/globe-arc': ['text/html; charset=utf-8', Fixtures.GLOBEANDMAIL_ARC_HTML],
    '/bloomberg-next-data': ['text/html; charset=utf-8', Fixtures.BLOOMBERG_ARTICLE_HTML],
    '/ft-jsonld': ['text/html; charset=utf-8', Fixtures.FT_JSONLD_HTML],
    '/newyorker-split': ['text/html; charset=utf-8', Fixtures.NEWYORKER_SPLIT_HTML],
    '/newyorker-preloaded': ['text/html; charset=utf-8', Fixtures.NEWYORKER_PRELOADED_HTML],
    '/csmonitor-body': ['text/html; charset=utf-8', Fixtures.CSMONITOR_BODY_HTML],
    '/techcrunch-entry': ['text/html; charset=utf-8', Fixtures.TECHCRUNCH_ENTRY_HTML],
    '/abc-article': ['text/html; charset=utf-8', Fixtures.ABC_ARTICLE_HTML],
    '/smh-article': ['text/html; charset=utf-8', Fixtures.SMH_ARTICLE_HTML],
    '/smh-live': ['text/html; charset=utf-8', Fixtures.SMH_LIVE_HTML],
    '/theage-article': ['text/html; charset=utf-8', Fixtures.THEAGE_ARTICLE_HTML],
    '/theaustralian-article': ['text/html; charset=utf-8', Fixtures.THEAUSTRALIAN_ARTICLE_HTML],
    '/subscribe/news/1/': ['text/html; charset=utf-8', Fixtures.THEAUSTRALIAN_SUBSCRIBE_HTML],
    '/foxnews-article': ['text/html; charset=utf-8', Fixtures.FOXNEWS_ARTICLE_HTML],
    '/aljazeera-split': ['text/html; charset=utf-8', Fixtures.ALJAZEERA_SPLIT_HTML],
    '/reuters-article': ['text/html; charset=utf-8', Fixtures.REUTERS_ARTICLE_HTML],
    '/wsj-article': ['text/html; charset=utf-8', Fixtures.WSJ_ARTICLE_HTML],
    '/wsj-full': ['text/html; charset=utf-8', Fixtures.WSJ_FULL_ARTICLE_HTML],
    '/wsj-dom-full': ['text/html; charset=utf-8', Fixtures.WSJ_DOM_FULL_HTML],
    '/cgtn': ['text/html; charset=utf-8', Fixtures.CGTN_HTML],
    '/chinadaily': ['text/html; charset=utf-8', Fixtures.CHINADAILY_HTML],
    '/globaltimes': ['text/html; charset=utf-8', Fixtures.GLOBALTIMES_HTML],
    '/guardian-article': ['text/html; charset=utf-8', Fixtures.GUARDIAN_ARTICLE_HTML],
    '/guardian-fallback-trap': ['text/html; charset=utf-8', Fixtures.GUARDIAN_FALLBACK_TRAP_HTML],
    '/apnews-article': ['text/html; charset=utf-8', Fixtures.AP_NEWS_ARTICLE_HTML],
    '/cnbc-article': ['text/html; charset=utf-8', Fixtures.CNBC_ARTICLE_HTML],
    '/afp-article': ['text/html; charset=utf-8', Fixtures.AFP_ARTICLE_HTML],
    '/cbc-article': ['text/html; charset=utf-8', Fixtures.CBC_NEWS_ARTICLE_HTML],
    '/nationalpost-article': ['text/html; charset=utf-8', Fixtures.NATIONALPOST_ARTICLE_HTML],
    '/nationalpost-trimmed': ['text/html; charset=utf-8', Fixtures.NATIONALPOST_TRIMMED_HTML],
    '/thestar-article': ['text/html; charset=utf-8', Fixtures.TORONTOSTAR_ARTICLE_HTML],
    '/skynews-article': ['text/html; charset=utf-8', Fixtures.SKYNEWS_ARTICLE_HTML],
    '/wsj-dom-only': ['text/html; charset=utf-8', Fixtures.WSJ_DOM_ONLY_HTML],
    '/wsj-plain-dom': ['text/html; charset=utf-8', Fixtures.WSJ_PLAIN_DOM_HTML],
    '/wsj-jsonld-only': ['text/html; charset=utf-8', Fixtures.WSJ_JSONLD_ONLY_HTML]
  };
  const server = https.createServer(
    {
      cert: await readFile(path.join(ROOT, 'tests', 'assets', 'cert.pem')),
      key: await readFile(path.join(ROOT, 'tests', 'assets', 'key.pem'))
    },
    (req, res) => {
      const pathname = new URL(req.url, 'https://localhost').pathname;
      if (pathname === '/img/photo.png' || pathname === '/img/hero.png' || pathname.endsWith('/hero.png')) {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
        res.end(PHOTO_PNG);
        return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const route = routes[pathname];
      if (route) {
        res.writeHead(200, { 'content-type': route[0], 'cache-control': 'no-store' });
        res.end(route[1]);
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
    }
  );
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/* ------------------------------------------------------------------ */
/* 浏览器与 CDP                                                        */
/* ------------------------------------------------------------------ */

function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

class CDP {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP WebSocket 连接失败')), { once: true });
      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (msg.id) {
          const pending = this.pending.get(msg.id);
          if (!pending) return;
          this.pending.delete(msg.id);
          if (msg.error) pending.reject(new Error(`${pending.method}: ${msg.error.message}`));
          else pending.resolve(msg.result);
          return;
        }
        const key = `${msg.sessionId || ''}:${msg.method}`;
        const list = this.handlers.get(key);
        if (!list) return;
        for (const fn of [...list]) {
          try {
            fn(msg.params);
          } catch (err) {
            console.error('CDP handler error:', err);
          }
        }
      });
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP 调用超时：${method}`));
      }, 30000);
      this.pending.set(id, {
        method,
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(method, handler, sessionId) {
    const key = `${sessionId || ''}:${method}`;
    if (!this.handlers.has(key)) this.handlers.set(key, []);
    this.handlers.get(key).push(handler);
  }

  once(method, { timeout = 20000, sessionId, predicate } = {}) {
    return new Promise((resolve, reject) => {
      const key = `${sessionId || ''}:${method}`;
      if (!this.handlers.has(key)) this.handlers.set(key, []);
      const list = this.handlers.get(key);
      const wrapper = (params) => {
        if (predicate && !predicate(params)) return;
        clearTimeout(timer);
        const index = list.indexOf(wrapper);
        if (index >= 0) list.splice(index, 1);
        resolve(params);
      };
      const timer = setTimeout(() => {
        const index = list.indexOf(wrapper);
        if (index >= 0) list.splice(index, 1);
        reject(new Error(`等待 CDP 事件超时：${method}`));
      }, timeout);
      list.push(wrapper);
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* 忽略 */
    }
  }
}

async function waitForCondition(fn, label, { timeout = 10000, interval = 100 } = {}) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(interval);
  }
  throw new Error(`等待超时：${label}${lastError ? `（最后错误：${lastError.message}）` : ''}`);
}

/* ------------------------------------------------------------------ */
/* 运行时环境                                                          */
/* ------------------------------------------------------------------ */

let server = null;
let browser = null;
let cdp = null;
let profileDir = null;
let baseUrl = '';
let economistUrl = '';
let scmpUrl = '';
let atlanticUrl = '';
let sitePort = 0;
let extensionId = '';
let extensionDir = '';
let swEval = null;
const exceptions = [];
const consoleErrors = [];
let stepNo = 0;

function step(title) {
  stepNo += 1;
  console.log(`\n[${stepNo}] ${title}`);
}

function info(text) {
  console.log(`  ${text}`);
}

function makeEval(cdpClient, sessionId, label) {
  return async function evalIn(expression) {
    const res = await cdpClient.send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true, userGesture: true },
      sessionId
    );
    if (res.exceptionDetails) {
      const details = res.exceptionDetails;
      const text = (details.exception && details.exception.description) || details.text || '未知错误';
      throw new Error(`${label} 页面脚本异常：${text}`);
    }
    return res.result ? res.result.value : undefined;
  };
}

async function attachSession(targetId, label) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  cdp.on(
    'Runtime.exceptionThrown',
    (params) => {
      const d = params.exceptionDetails || {};
      exceptions.push({
        label,
        text: (d.exception && d.exception.description) || d.text || '未知异常',
        url: d.url || ''
      });
    },
    sessionId
  );
  cdp.on(
    'Runtime.consoleAPICalled',
    (params) => {
      if (params.type === 'error') {
        const text = (params.args || []).map((arg) => arg.value ?? arg.description ?? '').join(' ');
        consoleErrors.push({ label, text });
      }
    },
    sessionId
  );
  await cdp.send('Runtime.enable', {}, sessionId);
  return sessionId;
}

/**
 * 无头自动化无法真正“点击”浏览器工具栏上的扩展按钮，因此无法获得 activeTab 授权。
 * 这里复制一份扩展用于测试，只在其 manifest 中额外加入 tabs + <all_urls> 权限，
 * 以模拟真实点击后 activeTab 授予的页面访问能力；业务代码与界面完全一致。
 * 正式发布的 manifest.json 仍然保持最小权限（见单元测试）。
 */
async function prepareTestExtension(targetDir) {
  const skip = new Set(['tests', 'docs', 'scripts', 'node_modules', '.git', 'package.json', '.gitignore', 'README.md']);
  await cp(ROOT, targetDir, {
    recursive: true,
    filter: (source) => {
      const rel = path.relative(ROOT, source);
      if (!rel) return true;
      const top = rel.split(path.sep)[0];
      return !skip.has(top);
    }
  });
  const manifestPath = path.join(targetDir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.permissions = [...new Set([...manifest.permissions, 'tabs'])];
  manifest.host_permissions = ['<all_urls>'];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

async function launchBrowser(debugPort, dir) {
  const browserPath = findBrowser();
  if (!browserPath) throw new Error('找不到 Edge / Chrome，请设置 EDGE_PATH 或 CHROME_PATH');

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-default-apps',
    '--metrics-recording-only',
    '--mute-audio',
    '--hide-scrollbars',
    '--no-proxy-server',
    '--ignore-certificate-errors',
    '--host-resolver-rules=MAP www.economist.com 127.0.0.1, MAP www.scmp.com 127.0.0.1, MAP www.theatlantic.com 127.0.0.1, MAP www.nytimes.com 127.0.0.1, MAP www.bbc.com 127.0.0.1, MAP asia.nikkei.com 127.0.0.1, MAP www.washingtonpost.com 127.0.0.1, MAP www.theglobeandmail.com 127.0.0.1, MAP www.bloomberg.com 127.0.0.1, MAP www.ft.com 127.0.0.1, MAP www.newyorker.com 127.0.0.1, MAP www.aljazeera.com 127.0.0.1, MAP www.reuters.com 127.0.0.1, MAP www.wsj.com 127.0.0.1, MAP www.cgtn.com 127.0.0.1, MAP www.chinadaily.com.cn 127.0.0.1, MAP www.globaltimes.cn 127.0.0.1, MAP techcrunch.com 127.0.0.1, MAP www.csmonitor.com 127.0.0.1, MAP www.abc.net.au 127.0.0.1, MAP www.smh.com.au 127.0.0.1, MAP www.theage.com.au 127.0.0.1, MAP www.theaustralian.com.au 127.0.0.1, MAP www.foxnews.com 127.0.0.1, MAP www.theguardian.com 127.0.0.1, MAP apnews.com 127.0.0.1, MAP www.cnbc.com 127.0.0.1, MAP www.afp.com 127.0.0.1, MAP www.cbc.ca 127.0.0.1, MAP nationalpost.com 127.0.0.1, MAP www.thestar.com 127.0.0.1, MAP news.sky.com 127.0.0.1',
    `--disable-extensions-except=${extensionDir}`,
    `--load-extension=${extensionDir}`,
    `--user-data-dir=${dir}`,
    `--remote-debugging-port=${debugPort}`,
    '--window-size=1280,1000',
    'about:blank'
  ];

  const child = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-16000);
  });

  const wsUrl = await waitForCondition(
    async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
        if (!response.ok) return null;
        const data = await response.json();
        return data.webSocketDebuggerUrl || null;
      } catch {
        return null;
      }
    },
    'Edge 调试端口就绪',
    { timeout: 25000, interval: 250 }
  ).catch((err) => {
    try {
      child.kill();
    } catch {
      /* 忽略 */
    }
    throw new Error(`${err.message}\nEdge stderr:\n${stderr.slice(-1500)}`);
  });

  return { child, wsUrl, getStderr: () => stderr };
}

function killBrowser() {
  if (browser && browser.child && browser.child.pid) {
    try {
      browser.child.kill();
    } catch {
      /* 忽略 */
    }
    if (process.platform === 'win32') {
      try {
        spawnSync('taskkill', ['/PID', String(browser.child.pid), '/T', '/F'], { windowsHide: true });
      } catch {
        /* 忽略 */
      }
    }
  }
  browser = null;
}

async function getTargets() {
  return (await cdp.send('Target.getTargets')).targetInfos;
}

async function findOurServiceWorker() {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const candidates = targetInfos.filter(
    (t) => t.type === 'service_worker' && /^chrome-extension:\/\/[a-p]{32}\/background\.js$/.test(t.url)
  );
  for (const target of candidates) {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    try {
      const res = await cdp.send(
        'Runtime.evaluate',
        { expression: 'chrome.runtime.getManifest().short_name', returnByValue: true },
        sessionId
      );
      if (res.result && res.result.value === '阅页') {
        await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
        return target;
      }
    } catch {
      /* 不是我们的 Service Worker */
    }
    await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 页面与截图辅助                                                      */
/* ------------------------------------------------------------------ */

async function openPage(url, { label, width = 1280, height = 1000 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const sessionId = await attachSession(targetId, label);
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  const loaded = cdp.once('Page.loadEventFired', { sessionId, timeout: 25000 });
  await cdp.send('Page.navigate', { url }, sessionId);
  await loaded;
  await sleep(180);
  return {
    targetId,
    sessionId,
    label,
    eval: makeEval(cdp, sessionId, label),
    send: (method, params) => cdp.send(method, params, sessionId)
  };
}

async function attachExistingPage(targetId, label, { width = 1280, height = 1000 } = {}) {
  const sessionId = await attachSession(targetId, label);
  await cdp.send('Page.enable', {}, sessionId).catch(() => {});
  if (width && height) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId).catch(() => {});
  }
  return {
    targetId,
    sessionId,
    label,
    eval: makeEval(cdp, sessionId, label),
    send: (method, params) => cdp.send(method, params, sessionId)
  };
}

async function closeTarget(targetId) {
  if (!targetId) return;
  await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
}

async function captureScreenshot(page, fileName, { fullPage = false } = {}) {
  let restoreViewport = null;
  if (fullPage) {
    const metrics = await page.send('Page.getLayoutMetrics');
    const size = metrics.cssContentSize || metrics.contentSize;
    const current = await page.eval('({ w: innerWidth, h: innerHeight, y: window.scrollY })');
    const captureHeight = Math.min(5000, Math.max(current.h, Math.ceil(size.height)));
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: current.w, height: captureHeight, deviceScaleFactor: 1, mobile: false
    });
    await sleep(350);
    restoreViewport = current;
  }
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(ARTIFACTS, fileName), Buffer.from(data, 'base64'));
  info(`↳ 截图 tests/.artifacts/${fileName}`);
  if (restoreViewport) {
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: restoreViewport.w, height: restoreViewport.h, deviceScaleFactor: 1, mobile: false
    });
    await page.eval(`window.scrollTo({ top: ${restoreViewport.y || 0}, behavior: 'instant' })`).catch(() => {});
    await sleep(150);
  }
}

/** 截图仅为文档素材：弹窗目标偶尔在无头 Edge 中挂起，超时后跳过而不影响功能断言。 */
async function tryCaptureScreenshot(page, fileName, options) {
  try {
    await Promise.race([
      captureScreenshot(page, fileName, options),
      sleep(10000).then(function () { throw new Error('截图超时'); })
    ]);
    return true;
  } catch (err) {
    info(`↳ 跳过截图 ${fileName}：${err.message}`);
    return false;
  }
}

async function setColorScheme(page, value) {
  try {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  } catch (err) {
    // 弹窗可能在截图前被无头浏览器自动收起；后续流程会重新打开弹窗
    const message = String((err && err.message) || err);
    if (!/Session with given id not found|No session with given id|Target closed|Inspected target navigated or closed/i.test(message)) {
      throw err;
    }
  }
  await sleep(150);
}

async function activateTarget(targetId) {
  await cdp.send('Target.activateTarget', { targetId });
  await sleep(220);
}

async function injectEngine(page) {
  await page.eval(`${SITES_SRC}\n${EXTRACT_SRC}\n; true`);
}

async function extractOn(page, customRules = '') {
  return page.eval(`window.__newsReaderExtract(${JSON.stringify(customRules)})`);
}

function blocksDump(article) {
  return JSON.stringify(article.blocks || []);
}

function hasText(article, needle) {
  return blocksDump(article).includes(needle);
}

function summarize(article) {
  const ex = article.extraction || {};
  const warnings = (ex.warnings || []).map((w) => w.code).join(',') || '无';
  return `来源=${ex.source} | 方法=${ex.methodLabel} | 段落=${article.stats.paragraphs} | 词=${article.stats.words} | 字符=${article.stats.chars} | 置信度=${ex.confidence} | 提示=${warnings}`;
}

/* ------------------------------------------------------------------ */
/* 弹窗与阅读视图辅助                                                  */
/* ------------------------------------------------------------------ */

async function openPopupForActiveTab() {
  for (const target of await getTargets()) {
    if (target.url && target.url.startsWith(`chrome-extension://${extensionId}/popup/popup.html`)) {
      await closeTarget(target.targetId);
    }
  }
  const before = new Set((await getTargets()).map((t) => t.targetId));
  const opened = await swEval(
    `Promise.race([
      chrome.action.openPopup().then(() => 'opened').catch((e) => 'ERR: ' + e.message),
      new Promise((r) => setTimeout(() => r('TIMEOUT'), 5000))
    ])`
  );
  if (opened !== 'opened') throw new Error(`无法打开扩展弹窗：${opened}`);

  const target = await waitForCondition(
    async () => {
      const list = await getTargets();
      return list.find(
        (t) => !before.has(t.targetId) && t.url && t.url.startsWith(`chrome-extension://${extensionId}/popup/popup.html`)
      );
    },
    '扩展弹窗出现',
    { timeout: 8000, interval: 120 }
  );
  const popup = await attachExistingPage(target.targetId, 'popup', { width: 0, height: 0 });
  await waitForCondition(
    () =>
      popup.eval(`(() => {
        const btn = document.getElementById('btnReader');
        const name = document.getElementById('siteName');
        const footer = document.getElementById('footerText');
        return !!btn && !!name && !name.textContent.includes('正在读取') && !!footer && footer.textContent.includes('站点规则');
      })()`),
    '弹窗初始化',
    { timeout: 8000, interval: 100 }
  );
  return popup;
}

async function waitForNewReader(beforeIds, { timeout = 12000 } = {}) {
  const target = await waitForCondition(
    async () => {
      const list = await getTargets();
      return list.find(
        (t) => !beforeIds.has(t.targetId) && t.url && t.url.includes(`/reader/reader.html`)
      );
    },
    '阅读视图标签页出现',
    { timeout, interval: 150 }
  );
  const reader = await attachExistingPage(target.targetId, 'reader', { width: 1280, height: 1000 });
  await waitForCondition(
    () =>
      reader.eval(`(() => {
        const article = document.getElementById('article');
        const body = document.getElementById('body');
        const empty = document.getElementById('emptyState');
        if (!article || !body || !empty) return false;
        return !article.hidden ? body.children.length > 0 : !empty.hidden;
      })()`),
    '阅读视图渲染完成',
    { timeout: 10000, interval: 100 }
  );
  await reader.eval('window.scrollTo({ top: 0, behavior: "instant" }); true');
  await reader.eval(`Promise.race([
    document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true,
    new Promise((r) => setTimeout(() => r(true), 1500))
  ]).then(() => Promise.race([
    Promise.all(Array.from(document.images).map((img) => img.complete ? true : new Promise((r) => {
      img.addEventListener('load', () => r(true), { once: true });
      img.addEventListener('error', () => r(true), { once: true });
    }))),
    new Promise((r) => setTimeout(() => r(true), 3000))
  ]))`);
  await sleep(200);
  return reader;
}

async function waitForPopupClosed(popup) {
  await waitForCondition(async () => {
    const list = await getTargets();
    return !list.some((t) => t.targetId === popup.targetId);
  }, '弹窗关闭', { timeout: 5000, interval: 120 }).catch(() => {});
}

/**
 * 点击弹窗里的「阅读视图」并等待阅读视图标签页。
 * 无头 Edge 偶尔会在自动化点击前自动收起扩展弹窗；此时重新激活页面并重开弹窗重试。
 */
async function openReaderFromPopup(page, popup) {
  let currentPopup = popup;
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const before = new Set((await getTargets()).map((t) => t.targetId));
    await clickAndAllowClose(currentPopup, '#btnReader');
    try {
      const reader = await waitForNewReader(before, { timeout: attempt === 1 ? 6000 : 12000 });
      return { reader, popup: currentPopup };
    } catch (err) {
      lastError = err;
      const alive = (await getTargets()).some((t) => t.targetId === currentPopup.targetId);
      if (alive) {
        let notice = '';
        try {
          notice = await currentPopup.eval("document.getElementById('notice').textContent");
        } catch {
          /* 忽略 */
        }
        throw new Error(`弹窗未打开阅读视图：${notice || err.message}`);
      }
      info(`弹窗在点击前被浏览器自动收起，重新打开后重试（第 ${attempt} 次）`);
      await activateTarget(page.targetId);
      currentPopup = await openPopupForActiveTab();
    }
  }
  throw lastError;
}

function clickIn(page, selector) {
  return page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('missing ${selector}'); el.click(); return true; })()`);
}

/** 点击会调用 window.close() 的弹窗按钮：弹窗可能在 CDP 返回前就关闭，忽略会话已失效的错误。 */
async function clickAndAllowClose(page, selector) {
  try {
    await clickIn(page, selector);
  } catch (err) {
    const message = String((err && err.message) || err);
    if (!/Session with given id not found|No session with given id|Target closed|Inspected target navigated or closed/i.test(message)) {
      throw err;
    }
  }
}

/** 自动接受页面后续的 confirm / alert 对话框，并记录最后一条消息。 */
function autoAcceptDialogs(page) {
  const state = { lastMessage: '' };
  cdp.on(
    'Page.javascriptDialogOpening',
    (params) => {
      state.lastMessage = params.message || '';
      cdp.send('Page.handleJavaScriptDialog', { accept: true }, page.sessionId).catch(() => {});
    },
    page.sessionId
  );
  return state;
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

async function run() {
  await mkdir(ARTIFACTS, { recursive: true });
  await rm(DOWNLOADS, { recursive: true, force: true }).catch(() => {});
  await mkdir(DOWNLOADS, { recursive: true });

  server = await startServer();
  const port = server.address().port;
  sitePort = port;
  baseUrl = `https://127.0.0.1:${port}`;
  economistUrl = `https://www.economist.com:${port}/economist`;
  scmpUrl = `https://www.scmp.com:${port}/scmp`;
  atlanticUrl = `https://www.theatlantic.com:${port}/atlantic-state`;

  const debugPort = await getFreePort();
  profileDir = await mkdtemp(path.join(os.tmpdir(), 'yueye-e2e-'));
  extensionDir = await mkdtemp(path.join(os.tmpdir(), 'yueye-ext-'));
  await prepareTestExtension(extensionDir);
  browser = await launchBrowser(debugPort, profileDir);
  cdp = new CDP(browser.wsUrl);
  await cdp.connect();

  step('启动浏览器并加载扩展');
  const swTarget = await waitForCondition(findOurServiceWorker, '找到阅页 Service Worker', { timeout: 20000, interval: 300 });
  extensionId = new URL(swTarget.url).host;
  info(`扩展 ID：${extensionId}`);
  const swSession = await attachSession(swTarget.targetId, 'service-worker');
  swEval = makeEval(cdp, swSession, 'service-worker');
  await cdp.send('Log.enable', {}, swSession).catch(() => {});
  await cdp.send('Browser.grantPermissions', {
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
    origin: `chrome-extension://${extensionId}`
  }).catch((err) => info(`剪贴板权限授予失败（将跳过剪贴板内容断言）：${err.message}`));
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: DOWNLOADS,
    eventsEnabled: true
  }).catch((err) => info(`下载目录设置失败：${err.message}`));

  /* ================================================================ */
  /* A. 提取引擎                                                       */
  /* ================================================================ */

  step('A1 · 经济学人风格：站点专属选择器 + 软付费墙隐藏全文');
  const ecoPage = await openPage(economistUrl, { label: 'economist-extract' });
  await injectEngine(ecoPage);
  const ecoArticle = await extractOn(ecoPage);
  info(summarize(ecoArticle));
  assert.equal(ecoArticle.ok, true);
  assert.equal(ecoArticle.extraction.source, 'site-dom');
  assert.equal(ecoArticle.extraction.ruleId, 'economist');
  assert.equal(ecoArticle.extraction.methodLabel, '站点专属规则');
  assert.equal(ecoArticle.title, 'Why the world is rereading the news');
  assert.equal(ecoArticle.byline, 'By A. Correspondent');
  assert.equal(ecoArticle.section, 'International');
  assert.equal(ecoArticle.siteName, 'The Economist');
  assert.match(ecoArticle.publishedAt, /^2026-12-18T09:30:00/);
  assert.ok(ecoArticle.heroImage && /\/img\/hero\.png$/.test(ecoArticle.heroImage.src));
  assert.ok(ecoArticle.stats.words > 380, `词数偏少：${ecoArticle.stats.words}`);
  assert.ok(ecoArticle.stats.paragraphs >= 9, `段落数偏少：${ecoArticle.stats.paragraphs}`);
  assert.ok(ecoArticle.stats.readingMinutes >= 2);
  assert.ok(hasText(ecoArticle, 'The reading room on Fleet Street opens before dawn'));
  assert.ok(hasText(ecoArticle, 'Not everyone is convinced'));
  assert.ok(hasText(ecoArticle, 'The oldest tools of the trade remain the most powerful'));
  assert.ok(hasText(ecoArticle, 'The hidden epilogue adds one more quiet observation'), '隐藏的正文片段也应被提取');
  assert.ok(hasText(ecoArticle, 'A newspaper is a subscription business with a public conscience'));
  assert.ok(hasText(ecoArticle, 'The meter turns'));
  assert.ok(hasText(ecoArticle, 'A reading room in London'));
  assert.ok(!hasText(ecoArticle, 'Sign up to our daily newsletter for more analysis'), '不应包含新闻邮件推广块');
  assert.ok(!hasText(ecoArticle, 'Related: The next crisis in slow motion'), '不应包含相关推荐块');
  assert.deepEqual(ecoArticle.extraction.warnings, []);
  assert.equal(ecoArticle.extraction.confidence, 'high');
  assert.ok(ecoArticle.extraction.paywallHints.length > 0);
  const ecoImageBlock = ecoArticle.blocks.find((b) => b.type === 'image');
  assert.ok(ecoImageBlock && ecoImageBlock.caption === 'A reading room in London');

  info('展开页面（解除遮罩 / 渐隐 / 滚动锁定）');
  await ecoPage.eval(`${UNLOCK_SRC}\n; true`);
  const unlockResult = await ecoPage.eval(`window.__newsReaderUnlock('')`);
  info(`unlock => ${JSON.stringify(unlockResult)}`);
  assert.ok(unlockResult.overlaysHidden >= 1);
  assert.ok(unlockResult.rootsRevealed >= 1);
  const unlockedState = await ecoPage.eval(`(() => {
    const modal = document.getElementById('paywall-modal');
    const grad = document.querySelector('.paywall-gradient');
    const epi = document.getElementById('hidden-epilogue');
    const host = document.getElementById('newsreader-toast-host');
    const gradStyle = getComputedStyle(grad);
    return {
      modalDisplay: getComputedStyle(modal).display,
      modalMarked: modal.getAttribute('data-newsreader-hidden'),
      gradMaxHeight: gradStyle.maxHeight,
      gradOverflow: gradStyle.overflow,
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      bodyOverflowX: getComputedStyle(document.body).overflowX,
      bodyClasses: document.body.className,
      epiHiddenAttr: epi.hasAttribute('hidden'),
      epiDisplay: getComputedStyle(epi).display,
      toastText: host && host.shadowRoot ? host.shadowRoot.querySelector('.toast').textContent : '',
      hasPrimary: !!(host && host.shadowRoot && host.shadowRoot.querySelector('.primary')),
      hasClose: !!(host && host.shadowRoot && host.shadowRoot.querySelector('.close'))
    };
  })()`);
  info(`解锁后状态 => modal=${unlockedState.modalDisplay}, gradient.maxHeight=${unlockedState.gradMaxHeight}, body.overflowY=${unlockedState.bodyOverflowY}`);
  assert.equal(unlockedState.modalDisplay, 'none');
  assert.equal(unlockedState.modalMarked, '1');
  assert.equal(unlockedState.gradMaxHeight, 'none');
  assert.equal(unlockedState.gradOverflow, 'visible');
  assert.notEqual(unlockedState.bodyOverflowY, 'hidden');
  assert.notEqual(unlockedState.bodyOverflowX, 'hidden');
  assert.ok(!/locked|overflow-hidden/.test(unlockedState.bodyClasses), `body 类名仍包含锁定类：${unlockedState.bodyClasses}`);
  assert.equal(unlockedState.epiHiddenAttr, false);
  assert.notEqual(unlockedState.epiDisplay, 'none');
  assert.ok(unlockedState.toastText.includes('已展开页面正文'));
  assert.equal(unlockedState.hasPrimary, true);
  assert.equal(unlockedState.hasClose, true);
  await captureScreenshot(ecoPage, 'unlock-page.png');
  await closeTarget(ecoPage.targetId);

  step('A1b · 经济学人真实结构：__NEXT_DATA__ 只下发首段（未登录硬墙）');
  const ecoWallPage = await openPage(`${economistUrl.replace(/\/economist$/, '')}/economist-walled`, { label: 'economist-walled-extract' });
  await injectEngine(ecoWallPage);
  const wallArticle = await extractOn(ecoWallPage);
  info(summarize(wallArticle));
  assert.equal(wallArticle.ok, true);
  assert.equal(wallArticle.extraction.source, 'embedded-state');
  assert.equal(wallArticle.extraction.methodDetail, 'The Economist · __NEXT_DATA__ content.body');
  assert.equal(wallArticle.title, 'Taxing is hard. Even in China');
  assert.equal(wallArticle.description, 'The government fears autonomy and accountability');
  assert.equal(wallArticle.byline, '', '不应把出版机构 The Economist 当作作者署名');
  assert.equal(wallArticle.section, 'Leaders · The dragon’s hiss');
  assert.ok(wallArticle.heroImage && /20270102_LDD501\.jpg$/.test(wallArticle.heroImage.src));
  assert.equal(wallArticle.heroImage.caption, 'Illustration: Rose Wong');
  assert.equal(wallArticle.blocks.length, 1, '只应包含 content.body 中的首段，不混入页面推荐与分享噪声');
  assert.equal(wallArticle.stats.paragraphs, 1);
  assert.ok(hasText(wallArticle, 'China’s government has grand ambitions'));
  assert.ok(!hasText(wallArticle, 'Save 50%'), '内联注册墙文案不应进入正文');
  assert.ok(!hasText(wallArticle, 'AI Chernobyl'), '相关推荐不应进入正文');
  assert.ok(!hasText(wallArticle, 'Reuse this content'), '分享按钮不应进入正文');
  const wallCodes = wallArticle.extraction.warnings.map((w) => w.code);
  assert.ok(wallCodes.includes('paywall-hint'), `缺少付费墙提示：${wallCodes}`);
  assert.ok(wallCodes.includes('short-content'), `缺少内容较短提示：${wallCodes}`);
  const wallHint = wallArticle.extraction.warnings.find((w) => w.code === 'paywall-hint');
  assert.ok(wallHint.text.includes('服务器只下发首段'), `付费墙提示应说明经济学人只下发首段：${wallHint.text}`);

  info('展开页面：内联注册墙应被隐藏且不会被“恢复正文”步骤重新显示');
  await ecoWallPage.eval(`${UNLOCK_SRC}\n; true`);
  const wallUnlock = await ecoWallPage.eval(`window.__newsReaderUnlock('')`);
  info(`unlock => ${JSON.stringify(wallUnlock)}`);
  assert.ok(wallUnlock.overlaysHidden >= 1);
  const wallUnlockState = await ecoWallPage.eval(`(() => {
    const el = document.getElementById('tp-regwall');
    return { display: getComputedStyle(el).display, marked: el.getAttribute('data-newsreader-hidden') };
  })()`);
  assert.equal(wallUnlockState.display, 'none', '内联注册墙应保持隐藏');
  assert.equal(wallUnlockState.marked, '1');
  await closeTarget(ecoWallPage.targetId);

  step('A1c · 经济学人真实结构：有权限时 content.body 下发全文，按块解析');
  const ecoFullPage = await openPage(`${economistUrl.replace(/\/economist$/, '')}/economist-full`, { label: 'economist-full-extract' });
  await injectEngine(ecoFullPage);
  const fullArticle = await extractOn(ecoFullPage);
  info(summarize(fullArticle));
  assert.equal(fullArticle.ok, true);
  assert.equal(fullArticle.extraction.source, 'embedded-state');
  assert.equal(fullArticle.extraction.methodDetail, 'The Economist · __NEXT_DATA__ content.body');
  assert.equal(fullArticle.title, 'Taxing is hard. Even in China');
  assert.equal(fullArticle.byline, 'Elena Marsh');
  assert.equal(fullArticle.byline.indexOf('The Economist'), -1);
  assert.equal(fullArticle.section, 'Leaders · The dragon’s hiss');
  assert.equal(fullArticle.stats.paragraphs, 8);
  assert.ok(fullArticle.stats.chars > 1600, `全文应超过 1600 字符，实际 ${fullArticle.stats.chars}`);
  const fullTypes = fullArticle.blocks.map((b) => b.type);
  assert.deepEqual(fullTypes, [
    'paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'quote', 'paragraph',
    'paragraph', 'list', 'quote', 'divider', 'heading', 'paragraph', 'paragraph', 'paragraph'
  ]);
  const fullHeadings = fullArticle.blocks.filter((b) => b.type === 'heading');
  assert.equal(fullHeadings.length, 2);
  assert.ok(fullHeadings.every((h) => h.level === 2), 'CROSSHEAD 应映射为二级标题');
  assert.deepEqual(fullHeadings.map((h) => h.text), ['A tangled tax base', 'The long unwinding']);
  const fullImg = fullArticle.blocks.find((b) => b.type === 'image');
  assert.ok(fullImg.src.endsWith('/20261219_IRD000.jpg'));
  assert.ok(fullImg.caption.includes('Where the money no longer comes from'));
  assert.ok(fullImg.caption.includes('Chloe Cushman'));
  const fullQuotes = fullArticle.blocks.filter((b) => b.type === 'quote');
  assert.equal(fullQuotes.length, 2);
  assert.ok(fullQuotes[0].text.includes('arithmetic better than their public statements'));
  assert.ok(fullQuotes[1].text.includes('ECON_BLOCK_QUOTE'));
  assert.deepEqual(fullArticle.blocks.find((b) => b.type === 'list').items, [
    'Land sales have collapsed.', 'Consumption tax remains low.', 'Property tax is still postponed.'
  ]);
  assert.ok(hasText(fullArticle, 'ECON_INFOBOX'), 'INFOBOX.components 中的段落不应丢失');
  assert.ok(hasText(fullArticle, 'The Fiscal Labyrinth'), 'BOOK_INFO 内容不应丢失');
  assert.ok(hasText(fullArticle, 'before the next downturn arrives'));
  assert.ok(!hasText(fullArticle, 'open.spotify.com'), 'GENERIC_EMBED 不应混入正文');
  assert.ok(!hasText(fullArticle, 'AI Chernobyl'), '全文模式同样不应混入相关推荐');
  assert.ok(!hasText(fullArticle, 'Reuse this content'));
  assert.deepEqual(fullArticle.extraction.warnings, []);
  await closeTarget(ecoFullPage.targetId);

  step('A2 · 南华早报风格：DOM 只有导语，全文位于 __NEXT_DATA__');
  const scmpPage = await openPage(scmpUrl, { label: 'scmp-extract' });
  await injectEngine(scmpPage);
  const scmpArticle = await extractOn(scmpPage);
  info(summarize(scmpArticle));
  assert.equal(scmpArticle.ok, true);
  assert.equal(scmpArticle.extraction.source, 'embedded-state');
  assert.equal(scmpArticle.extraction.ruleId, 'scmp');
  assert.ok(scmpArticle.extraction.methodDetail.includes('__NEXT_DATA__'), scmpArticle.extraction.methodDetail);
  assert.ok(scmpArticle.extraction.methodDetail.includes('body'), scmpArticle.extraction.methodDetail);
  assert.equal(scmpArticle.title, "Hong Kong's quiet tech renaissance");
  assert.equal(scmpArticle.byline, 'Jane Cheung');
  assert.equal(scmpArticle.section, 'Tech');
  assert.equal(scmpArticle.siteName, 'South China Morning Post');
  assert.ok(scmpArticle.stats.paragraphs >= 6);
  assert.ok(hasText(scmpArticle, 'On the ninth floor of a converted warehouse in Kwun Tong'));
  assert.ok(hasText(scmpArticle, 'the next decade will surprise people who still think of the city'));
  assert.ok(!hasText(scmpArticle, 'Already a subscriber? Sign in to unlock the full story'), '不应包含付费墙弹窗文案');
  assert.deepEqual(scmpArticle.extraction.warnings, []);
  await closeTarget(scmpPage.targetId);

  step('A2b · 南华早报真实结构：只解析 article.body，排除侧边栏、相关推荐与广告挂件');
  const scmpStatePage = await openPage(`${scmpUrl.replace(/\/scmp$/, '')}/scmp-state`, { label: 'scmp-state-extract' });
  await injectEngine(scmpStatePage);
  const scmpStateArticle = await extractOn(scmpStatePage);
  info(summarize(scmpStateArticle));
  assert.equal(scmpStateArticle.ok, true);
  assert.equal(scmpStateArticle.extraction.source, 'embedded-state');
  assert.equal(scmpStateArticle.extraction.methodDetail, 'South China Morning Post · __NEXT_DATA__ article.body');
  assert.equal(scmpStateArticle.extraction.ruleId, 'scmp');
  assert.equal(scmpStateArticle.title, 'Hong Kong’s container port finds a second wind');
  assert.equal(scmpStateArticle.description, 'Cargo volumes are rising again, but the waterfront is changing faster than the cranes.');
  assert.equal(scmpStateArticle.byline, 'Jane Cheung, Tom Wong');
  assert.equal(scmpStateArticle.section, 'Society');
  assert.equal(scmpStateArticle.publishedAt, '2026-12-30T08:00:00.000Z');
  assert.ok(scmpStateArticle.heroImage && /scmp-hero\.jpg$/.test(scmpStateArticle.heroImage.src));
  assert.ok(scmpStateArticle.heroImage.caption.includes('Container cranes at Kwai Chung'));
  assert.equal(scmpStateArticle.stats.paragraphs, 5);
  assert.ok(scmpStateArticle.stats.chars > 800, `正文字符数偏少：${scmpStateArticle.stats.chars}`);
  assert.deepEqual(
    scmpStateArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'image', 'heading', 'paragraph', 'quote', 'paragraph', 'list', 'paragraph'],
    '正文块应只来自 article.body.json（段落、图片、小标题、引用、列表），跳过广告与嵌入挂件'
  );
  const scmpImage = scmpStateArticle.blocks.find((b) => b.type === 'image');
  assert.ok(scmpImage.src.endsWith('/photo-inline.jpg'));
  assert.ok(scmpImage.caption.includes('A container ship docks at Kwai Chung. Photo: Sam Tsang'));
  const scmpHeading = scmpStateArticle.blocks.find((b) => b.type === 'heading');
  assert.equal(scmpHeading.text, 'A changing waterfront');
  assert.equal(scmpHeading.level, 3);
  const scmpRich = scmpStateArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('Operators say the busiest berths'));
  assert.ok(scmpRich.text.includes('Kwai Chung'));
  assert.ok(scmpRich.text.includes('record year'));
  assert.ok(scmpRich.text.includes('despite the trade war'));
  assert.ok(!/[<>]/.test(scmpRich.text), '富文本节点应转换为纯文字而不是保留 HTML 标签');
  assert.ok(scmpStateArticle.blocks.find((b) => b.type === 'quote').text.includes('negotiates with the world'));
  assert.deepEqual(scmpStateArticle.blocks.find((b) => b.type === 'list').items, [
    'Transshipment volumes reached a record high.',
    'Cold-chain storage capacity doubled.',
    'Warehouse rents rose for a fourth year.'
  ]);
  assert.ok(hasText(scmpStateArticle, 'the city on the hills above remains a place where goods'));
  assert.ok(!hasText(scmpStateArticle, 'SIDEBAR_NOISE'), '侧边栏内容不应进入正文');
  assert.ok(!hasText(scmpStateArticle, 'RELATED_NOISE'), '底部相关推荐不应进入正文');
  assert.ok(!hasText(scmpStateArticle, 'Most popular'), '热门文章排行不应进入正文');
  assert.ok(!hasText(scmpStateArticle, 'Subscribe to continue reading'), '订阅墙文案不应进入正文');
  assert.ok(!hasText(scmpStateArticle, 'IFRAME_FALLBACK_SHOULD_NOT_APPEAR'), '嵌入 iframe 容器不应被当作正文');
  assert.deepEqual(scmpStateArticle.extraction.warnings, [], '完整下发的结构化正文不应因页面存在 Piano 遮罩而误报不完整');
  assert.ok(scmpStateArticle.extraction.paywallHints.length > 0);
  assert.equal(scmpStateArticle.extraction.confidence, 'high');
  await closeTarget(scmpStatePage.targetId);

  step('A2c · 南华早报无内嵌数据时：DOM 只取专属正文容器，不取侧边栏/推荐');
  const scmpDomPage = await openPage(`${scmpUrl.replace(/\/scmp$/, '')}/scmp-dom-only`, { label: 'scmp-dom-only-extract' });
  await injectEngine(scmpDomPage);
  const scmpDomArticle = await extractOn(scmpDomPage);
  info(summarize(scmpDomArticle));
  assert.equal(scmpDomArticle.ok, true);
  assert.equal(scmpDomArticle.extraction.source, 'site-dom');
  assert.equal(scmpDomArticle.extraction.ruleId, 'scmp');
  assert.equal(scmpDomArticle.extraction.methodLabel, '站点专属规则');
  assert.equal(scmpDomArticle.title, 'Inside the new logistics hubs of the Greater Bay Area');
  assert.equal(scmpDomArticle.description, 'How warehouses, robots and cold chains are reshaping trade in southern China.');
  assert.equal(scmpDomArticle.stats.paragraphs, 3);
  assert.deepEqual(scmpDomArticle.blocks.map((b) => b.type), ['paragraph', 'paragraph', 'image', 'heading', 'paragraph']);
  assert.ok(hasText(scmpDomArticle, 'DOM_ONLY_P1'));
  assert.ok(hasText(scmpDomArticle, 'DOM_ONLY_P2'));
  assert.ok(hasText(scmpDomArticle, 'DOM_ONLY_P3'));
  assert.ok(hasText(scmpDomArticle, 'Robots in the aisles'));
  assert.ok(hasText(scmpDomArticle, 'A modern logistics hub at dawn'));
  assert.ok(!hasText(scmpDomArticle, 'SIDEBAR_NOISE'), 'DOM 回退路径也不能包含侧边栏');
  assert.ok(!hasText(scmpDomArticle, 'RELATED_NOISE'), 'DOM 回退路径也不能包含底部推荐');
  assert.ok(!hasText(scmpDomArticle, 'Most popular'));
  assert.deepEqual(scmpDomArticle.extraction.warnings, []);
  await closeTarget(scmpDomPage.targetId);

  step('A2d · 大西洋月刊真实结构：DOM 只显示试读，全文位于 __NEXT_DATA__ urqlState');
  const atlPage = await openPage(atlanticUrl, { label: 'atlantic-state-extract' });
  await injectEngine(atlPage);
  const atlArticle = await extractOn(atlPage);
  info(summarize(atlArticle));
  assert.equal(atlArticle.ok, true);
  assert.equal(atlArticle.extraction.source, 'embedded-state');
  assert.equal(atlArticle.extraction.ruleId, 'theatlantic');
  assert.equal(atlArticle.extraction.ruleName, '大西洋月刊');
  assert.equal(atlArticle.extraction.methodDetail, 'The Atlantic · __NEXT_DATA__ urqlState article.content');
  assert.equal(atlArticle.title, 'The Quiet War Over Your Attention');
  assert.equal(atlArticle.description, 'Why the calmest rooms in journalism are learning to ask for less.');
  assert.equal(atlArticle.byline, 'Maya Alvarez', '作者应取自 urqlState article.authors[].displayName，并覆盖页面署名');
  assert.equal(atlArticle.section, 'Ideas');
  assert.equal(atlArticle.siteName, 'The Atlantic');
  assert.equal(atlArticle.publishedAt, '2026-12-28T10:15:00.000Z');
  assert.ok(atlArticle.heroImage && /atlantic-hero\.jpg$/.test(atlArticle.heroImage.src));
  assert.ok(atlArticle.heroImage.caption.includes('morning light'));
  assert.ok(atlArticle.heroImage.caption.includes('Hannah Park'));
  assert.equal(atlArticle.stats.paragraphs, 6);
  assert.ok(atlArticle.stats.chars > 1200, `正文字符数偏少：${atlArticle.stats.chars}`);
  assert.deepEqual(
    atlArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'paragraph', 'quote', 'paragraph', 'list', 'paragraph'],
    '正文块应只来自 article.content（段落、小标题、图片、引用、列表），跳过 null / iframe / 相关链接块'
  );
  const atlHeading = atlArticle.blocks.find((b) => b.type === 'heading');
  assert.equal(atlHeading.text, 'A narrower door');
  assert.equal(atlHeading.level, 2);
  const atlImage = atlArticle.blocks.find((b) => b.type === 'image');
  assert.ok(atlImage.src.endsWith('/atlantic-inline.jpg'));
  assert.ok(atlImage.caption.includes('A quiet reading room in Baltimore.'));
  assert.ok(atlImage.caption.includes('Hannah Park'));
  const atlRich = atlArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('quietly radical idea'));
  assert.ok(atlRich, '应包含带行内标签的段落');
  assert.ok(atlRich.text.includes('narrower door'));
  assert.ok(atlRich.text.includes('welcome mat'));
  assert.ok(!/[<>]/.test(atlRich.text), '行内 HTML 标签应转换为纯文字');
  assert.ok(atlArticle.blocks.find((b) => b.type === 'quote').text.includes('a promise, not a toll booth'));
  assert.deepEqual(atlArticle.blocks.find((b) => b.type === 'list').items, [
    'Ask at the right moment.',
    'Explain what the reporting costs.',
    'Make the reading experience calm.'
  ]);
  assert.ok(hasText(atlArticle, 'belongs to the reader'), '应识别出 urqlState 中的最后一段全文');
  assert.ok(!hasText(atlArticle, 'SIDEBAR_NOISE'), '侧边栏内容不应进入正文');
  assert.ok(!hasText(atlArticle, 'RELATED_LINK_NOISE'), '相关链接块不应进入正文');
  assert.ok(!hasText(atlArticle, 'IFRAME_FALLBACK_SHOULD_NOT_APPEAR'), '嵌入 iframe 容器不应被当作正文');
  assert.ok(!hasText(atlArticle, 'To read this story'), '订阅墙文案不应进入正文');
  assert.ok(!hasText(atlArticle, 'META_DESCRIPTION_PLACEHOLDER'), '导语应取自 article.dek');
  assert.ok(atlArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(atlArticle.extraction.warnings, [], '完整下发的结构化正文不应因页面存在付费墙遮罩而误报不完整');
  assert.equal(atlArticle.extraction.confidence, 'high');

  info('展开页面：隐藏付费墙容器并露出正文容器');
  await atlPage.eval(`${UNLOCK_SRC}\n; true`);
  const atlUnlock = await atlPage.eval(`window.__newsReaderUnlock('')`);
  info(`unlock => ${JSON.stringify(atlUnlock)}`);
  assert.ok(atlUnlock.overlaysHidden >= 1);
  const atlUnlockState = await atlPage.eval(`(() => {
    const wall = document.querySelector('.Paywall_root__p1x9');
    const body = document.querySelector('.ArticleBody_root__k9x2p');
    return { wallDisplay: getComputedStyle(wall).display, bodyDisplay: getComputedStyle(body).display };
  })()`);
  assert.equal(atlUnlockState.wallDisplay, 'none');
  assert.notEqual(atlUnlockState.bodyDisplay, 'none');
  await closeTarget(atlPage.targetId);

  step('A2e · 纽约时报真实结构：__preloadedData 补全被截断的正文');
  const nytPage = await openPage(`https://www.nytimes.com:${sitePort}/nyt-preloaded`, { label: 'nyt-preloaded-extract' });
  await injectEngine(nytPage);
  const nytArticle = await extractOn(nytPage);
  info(summarize(nytArticle));
  assert.equal(nytArticle.ok, true);
  assert.equal(nytArticle.extraction.source, 'embedded-state');
  assert.equal(nytArticle.extraction.ruleId, 'nytimes');
  assert.equal(nytArticle.extraction.methodDetail, 'The New York Times · __preloadedData sprinkledBody.content');
  assert.equal(nytArticle.title, 'The Quiet Return of the Long Read');
  assert.equal(nytArticle.description, 'Why slower stories are finding a larger audience again.');
  assert.equal(nytArticle.byline, 'By Nora Bennett');
  assert.equal(nytArticle.publishedAt, '2026-12-27T12:00:00.000Z');
  assert.equal(nytArticle.section, 'Media');
  assert.equal(nytArticle.siteName, 'The New York Times');
  assert.ok(nytArticle.heroImage && /nyt-hero\.jpg$/.test(nytArticle.heroImage.src));
  assert.ok(nytArticle.heroImage.caption.includes('A reader in a Brooklyn café.'));
  assert.ok(nytArticle.heroImage.caption.includes('Hannah Park'));
  assert.equal(nytArticle.stats.paragraphs, 6);
  assert.deepEqual(
    nytArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'paragraph', 'quote', 'list', 'paragraph', 'paragraph'],
    '正文块应只来自 sprinkledBody.content（段落、小标题、图片、引用、列表），跳过 header / 相关推荐 / 订阅块 / Dropzone'
  );
  assert.equal(nytArticle.blocks.find((b) => b.type === 'heading').text, 'A slower kind of story');
  const nytRich = nytArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('NYT_RICH'));
  assert.ok(nytRich && nytRich.text.includes('long-form reporting'));
  assert.ok(nytRich.text.includes('a calmer rhythm'));
  assert.ok(nytRich.text.includes('a new industry survey'));
  assert.ok(!/[<>]/.test(nytRich.text), '行内格式应转换为纯文字');
  const nytImage = nytArticle.blocks.find((b) => b.type === 'image');
  assert.ok(nytImage.src.endsWith('/nyt-inline.jpg'));
  assert.ok(nytImage.caption.includes('A reading room in Manhattan.'));
  assert.ok(nytImage.caption.includes('Hiroko Masuike/The New York Times'));
  assert.ok(nytArticle.blocks.find((b) => b.type === 'quote').text.includes('worth the walk'));
  assert.deepEqual(nytArticle.blocks.find((b) => b.type === 'list').items, [
    'Give the opening room to breathe.',
    'Let the reporting carry the pace.'
  ]);
  assert.ok(hasText(nytArticle, 'keep the ending worth the walk'), '应识别出预加载数据中的最后一段');
  assert.ok(!hasText(nytArticle, 'NYT_RELATED_NOISE'));
  assert.ok(!hasText(nytArticle, 'NYT_NEWSLETTER_NOISE'));
  assert.ok(!hasText(nytArticle, 'Subscribe to The Times'), '订阅墙文案不应进入正文');
  assert.ok(!hasText(nytArticle, 'NYT_LD_DESCRIPTION_SHOULD_BE_REPLACED'));
  assert.ok(nytArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(nytArticle.extraction.warnings, [], '完整下发的预加载正文不应因付费墙遮罩而误报不完整');
  assert.equal(nytArticle.extraction.confidence, 'high');
  await closeTarget(nytPage.targetId);

  step('A2f · BBC 真实结构：__INITIAL_DATA__ 双重编码 JSON 内容块');
  const bbcPage = await openPage(`https://www.bbc.com:${sitePort}/bbc-initial`, { label: 'bbc-initial-extract' });
  await injectEngine(bbcPage);
  const bbcArticle = await extractOn(bbcPage);
  info(summarize(bbcArticle));
  assert.equal(bbcArticle.ok, true);
  assert.equal(bbcArticle.extraction.source, 'embedded-state');
  assert.equal(bbcArticle.extraction.ruleId, 'bbc');
  assert.equal(bbcArticle.extraction.methodDetail, 'BBC · __INITIAL_DATA__ article content blocks');
  assert.equal(bbcArticle.title, 'Why cities are planting more trees');
  assert.equal(bbcArticle.description, 'Shade, cooler streets and a little patience: how urban forests are growing.');
  assert.equal(bbcArticle.byline, 'By Lena Morris, Environment correspondent');
  assert.equal(bbcArticle.publishedAt, '2026-12-26T08:00:00.000Z');
  assert.equal(bbcArticle.siteName, 'BBC News');
  assert.equal(bbcArticle.stats.paragraphs, 5);
  assert.deepEqual(
    bbcArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'list', 'heading', 'image', 'paragraph', 'list', 'paragraph', 'paragraph']
  );
  const bbcLists = bbcArticle.blocks.filter((b) => b.type === 'list');
  assert.equal(bbcLists.length, 2);
  assert.equal(bbcLists[0].ordered, false);
  assert.deepEqual(bbcLists[0].items, ['Plant native species first.', 'Water young trees for two summers.']);
  assert.equal(bbcLists[1].ordered, true);
  assert.deepEqual(bbcLists[1].items, ['Survey the pavement for underground pipes.', 'Choose a species that suits the soil.']);
  assert.equal(bbcArticle.blocks.find((b) => b.type === 'heading').text, 'Cooler streets');
  const bbcRich = bbcArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('BBC_RICH'));
  assert.ok(bbcRich && bbcRich.text.includes('quietly'));
  assert.ok(bbcRich.text.includes('plant a tree for every new home'));
  assert.ok(bbcRich.text.includes('cool streets by several degrees'));
  assert.ok(!/[<>]/.test(bbcRich.text));
  const bbcImage = bbcArticle.blocks.find((b) => b.type === 'image');
  assert.ok(bbcImage.src.endsWith('/976/cpsprodpb/bbc-tree.jpg'), '应优先使用 originalSrc');
  assert.ok(bbcImage.caption.includes('Trees along a residential street in Sheffield.'));
  assert.ok(hasText(bbcArticle, 'putting a chair outside the door'));
  assert.ok(!hasText(bbcArticle, 'BBC_VIDEO_NOISE'));
  assert.ok(!hasText(bbcArticle, 'BBC_LINKS_NOISE'));
  assert.ok(!hasText(bbcArticle, 'BBC_DOM_NOISE'));
  assert.ok(!hasText(bbcArticle, 'BBC_LD_DESCRIPTION_SHOULD_BE_REPLACED'));
  assert.deepEqual(bbcArticle.extraction.warnings, []);
  assert.equal(bbcArticle.extraction.confidence, 'high');
  await closeTarget(bbcPage.targetId);

  step('A2g · 日经亚洲真实结构：__NEXT_DATA__ pageProps.data.body');
  const nikkeiPage = await openPage(`https://asia.nikkei.com:${sitePort}/nikkei-state`, { label: 'nikkei-state-extract' });
  await injectEngine(nikkeiPage);
  const nikkeiArticle = await extractOn(nikkeiPage);
  info(summarize(nikkeiArticle));
  assert.equal(nikkeiArticle.ok, true);
  assert.equal(nikkeiArticle.extraction.source, 'embedded-state');
  assert.equal(nikkeiArticle.extraction.ruleId, 'nikkei');
  assert.equal(nikkeiArticle.extraction.methodDetail, 'Nikkei Asia · __NEXT_DATA__ pageProps.data.body');
  assert.equal(nikkeiArticle.title, 'Japan’s chipmakers bet on a new cycle');
  assert.equal(nikkeiArticle.description, 'Export controls and a weak yen are redrawing the supply chain.');
  assert.equal(nikkeiArticle.byline, 'Kenji Watanabe');
  assert.equal(nikkeiArticle.section, 'Technology');
  assert.equal(nikkeiArticle.publishedAt, '2026-12-29T02:00:00.000Z');
  assert.equal(nikkeiArticle.siteName, 'Nikkei Asia');
  assert.ok(nikkeiArticle.heroImage && /nikkei-hero\.jpg$/.test(nikkeiArticle.heroImage.src));
  assert.ok(nikkeiArticle.heroImage.caption.includes('A technician checks equipment at a semiconductor plant in Kumamoto.'));
  assert.deepEqual(
    nikkeiArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'heading', 'image', 'paragraph', 'quote', 'list', 'paragraph']
  );
  assert.equal(nikkeiArticle.stats.paragraphs, 4);
  assert.equal(nikkeiArticle.blocks.find((b) => b.type === 'heading').text, 'A new cycle');
  const nikkeiImage = nikkeiArticle.blocks.find((b) => b.type === 'image');
  assert.ok(nikkeiImage.src.endsWith('/nikkei-inline.jpg'));
  assert.ok(nikkeiImage.caption.includes('A worker inspects a silicon wafer in Kumamoto.'));
  const nikkeiRich = nikkeiArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('NIKKEI_RICH'));
  assert.ok(nikkeiRich && nikkeiRich.text.includes('a new fab in Kumamoto'));
  assert.ok(nikkeiRich.text.includes('quietly'));
  assert.ok(!/[<>]/.test(nikkeiRich.text));
  assert.ok(nikkeiArticle.blocks.find((b) => b.type === 'quote').text.includes('who controls the supply chain'));
  assert.deepEqual(nikkeiArticle.blocks.find((b) => b.type === 'list').items, [
    'Wafer capacity is expected to rise by a fifth.',
    'Equipment orders are recovering.',
    'Export curbs remain a risk.'
  ]);
  assert.ok(hasText(nikkeiArticle, 'trial production in the spring'));
  assert.ok(!hasText(nikkeiArticle, 'NIKKEI_DOM_TEASER'));
  assert.ok(!hasText(nikkeiArticle, 'NIKKEI_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(nikkeiArticle, 'NIKKEI_LD_HEADLINE_SHOULD_BE_REPLACED'));
  assert.ok(nikkeiArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(nikkeiArticle.extraction.warnings, []);
  assert.equal(nikkeiArticle.extraction.confidence, 'high');
  await closeTarget(nikkeiPage.targetId);

  step('A2h · 华盛顿邮报真实结构：Arc XP __NEXT_DATA__ globalContent');
  const wapoPage = await openPage(`https://www.washingtonpost.com:${sitePort}/wapo-arc`, { label: 'wapo-arc-extract' });
  await injectEngine(wapoPage);
  const wapoArticle = await extractOn(wapoPage);
  info(summarize(wapoArticle));
  assert.equal(wapoArticle.ok, true);
  assert.equal(wapoArticle.extraction.source, 'embedded-state');
  assert.equal(wapoArticle.extraction.ruleId, 'washingtonpost');
  assert.equal(wapoArticle.extraction.methodDetail, 'The Washington Post · Arc XP globalContent.content_elements');
  assert.equal(wapoArticle.title, 'The Senate’s long night');
  assert.equal(wapoArticle.description, 'A late deal ended a shutdown threat, but the fight over the funding bill is far from over.');
  assert.equal(wapoArticle.byline, 'Elena Ruiz, Marcus Lee');
  assert.equal(wapoArticle.section, 'Politics');
  assert.equal(wapoArticle.publishedAt, '2026-12-29T23:30:00.000Z');
  assert.equal(wapoArticle.siteName, 'The Washington Post');
  assert.ok(wapoArticle.heroImage && /wapo-hero\.jpg$/.test(wapoArticle.heroImage.src));
  assert.ok(wapoArticle.heroImage.caption.includes('The Capitol at dusk.'));
  assert.ok(wapoArticle.heroImage.caption.includes('Alex Brandon/AP'));
  assert.deepEqual(
    wapoArticle.blocks.map((b) => b.type),
    ['paragraph', 'heading', 'paragraph', 'image', 'paragraph', 'quote', 'list', 'paragraph']
  );
  assert.equal(wapoArticle.stats.paragraphs, 4);
  assert.equal(wapoArticle.blocks.find((b) => b.type === 'heading').text, 'A deal at dawn');
  const wapoRich = wapoArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('WAPO_RICH'));
  assert.ok(wapoRich && wapoRich.text.includes('a procedural gambit'));
  assert.ok(wapoRich.text.includes('quietly'));
  assert.ok(!/[<>]/.test(wapoRich.text));
  const wapoImage = wapoArticle.blocks.find((b) => b.type === 'image');
  assert.ok(wapoImage.src.endsWith('wapo-inline.jpg'));
  assert.ok(wapoImage.caption.includes('Senators leave the chamber.'));
  assert.ok(wapoImage.caption.includes('Alex Brandon/AP'));
  assert.ok(wapoArticle.blocks.find((b) => b.type === 'quote').text.includes('one vote away from a very different morning'));
  assert.deepEqual(wapoArticle.blocks.find((b) => b.type === 'list').items, [
    'The bill funds agencies through March.',
    'A second vote is expected on Friday.'
  ]);
  assert.ok(hasText(wapoArticle, 'treating the calm as settled'));
  assert.ok(!hasText(wapoArticle, 'WAPO_RELATED_NOISE'));
  assert.ok(!hasText(wapoArticle, 'WAPO_VIDEO_NOISE'));
  assert.ok(!hasText(wapoArticle, 'WAPO_DOM_TEASER'));
  assert.ok(!hasText(wapoArticle, 'WAPO_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(wapoArticle, 'WAPO_LD_HEADLINE_SHOULD_BE_REPLACED'));
  assert.ok(wapoArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(wapoArticle.extraction.warnings, []);
  assert.equal(wapoArticle.extraction.confidence, 'high');
  await closeTarget(wapoPage.targetId);

  step('A2h2 · 华盛顿邮报真实结构：Arc XP restricted 试读 + subscribe-cta 提示不完整');
  const wapoPreviewPage = await openPage(`https://www.washingtonpost.com:${sitePort}/wapo-arc-preview`, { label: 'wapo-arc-preview-extract' });
  await injectEngine(wapoPreviewPage);
  const wapoPreview = await extractOn(wapoPreviewPage);
  info(summarize(wapoPreview));
  assert.equal(wapoPreview.ok, true);
  assert.equal(wapoPreview.extraction.source, 'embedded-state');
  assert.equal(wapoPreview.extraction.ruleId, 'washingtonpost');
  assert.equal(wapoPreview.extraction.methodDetail, 'The Washington Post · Arc XP globalContent.content_elements');
  assert.equal(wapoPreview.title, 'Iran’s foreign minister says country is primed for more war in 2027');
  assert.equal(wapoPreview.byline, 'Cate Cadell');
  assert.equal(wapoPreview.section, 'Middle East');
  assert.equal(wapoPreview.publishedAt, '2026-12-31T18:14:15.070Z');
  assert.deepEqual(wapoPreview.blocks.map((b) => b.type), ['image', 'paragraph']);
  assert.ok(wapoPreview.blocks[1].text.includes('WAPO_PREVIEW_P1'));
  assert.ok(wapoPreview.blocks[1].text.includes('weighing a fresh round of military strikes'));
  assert.ok(!hasText(wapoPreview, 'WAPO_FULL_SHOULD_NOT_APPEAR'));
  assert.ok(!hasText(wapoPreview, 'WAPO_DOM_TEASER'));
  const wapoPreviewCodes = wapoPreview.extraction.warnings.map((w) => w.code);
  assert.ok(wapoPreviewCodes.includes('paywall-hint'), `缺少付费墙提示：${wapoPreviewCodes}`);
  assert.ok(wapoPreviewCodes.includes('short-content'), `缺少内容较短提示：${wapoPreviewCodes}`);
  const wapoPreviewHint = wapoPreview.extraction.warnings.find((w) => w.code === 'paywall-hint');
  assert.ok(wapoPreviewHint.text.includes('仅向订阅用户下发全文'));
  assert.equal(wapoPreview.extraction.confidence, 'low');
  await closeTarget(wapoPreviewPage.targetId);

  step('A2h3 · 华盛顿邮报新版模板（Astro）：[data-article-body] 内的 data-article-content 正文块');
  const wapoModernPage = await openPage(`https://www.washingtonpost.com:${sitePort}/wapo-modern`, { label: 'wapo-modern-extract' });
  await injectEngine(wapoModernPage);
  const wapoModern = await extractOn(wapoModernPage);
  info(summarize(wapoModern));
  assert.equal(wapoModern.ok, true);
  assert.equal(wapoModern.extraction.source, 'site-dom');
  assert.equal(wapoModern.extraction.ruleId, 'washingtonpost');
  assert.equal(wapoModern.extraction.methodDetail, 'The Washington Post · 新版模板 data-article-content 正文块');
  assert.equal(wapoModern.title, 'WAPO_NEW_H1: Only 22 days in office, Israel’s Eisenkot takes risk of renewed war on Iran');
  assert.equal(wapoModern.description, 'By joining U.S. President Donald Trump in attacking Iran, Gadi Eisenkot risks angering U.S. Democrats and political fractures at home.');
  assert.equal(wapoModern.byline, 'Jane Reporter, Tom Editor');
  assert.equal(wapoModern.section, 'Middle East');
  assert.equal(wapoModern.publishedAt, '2027-01-02T15:21:54.890Z');
  assert.equal(wapoModern.siteName, 'The Washington Post');
  assert.ok(wapoModern.heroImage && /wapo-modern-hero\.jpg$/.test(wapoModern.heroImage.src));
  assert.deepEqual(wapoModern.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'quote', 'list', 'paragraph', 'paragraph'
  ]);
  assert.equal(wapoModern.stats.paragraphs, 5);
  assert.equal(wapoModern.blocks.find((b) => b.type === 'heading').text, 'WAPO_NEW_H2: A new template');
  const wapoNewRich = wapoModern.blocks.find((b) => b.type === 'paragraph' && b.text.includes('WAPO_NEW_RICH'));
  assert.ok(wapoNewRich && wapoNewRich.text.includes('brief meeting at Mar-a-Lago'));
  assert.ok(!/[<>]/.test(wapoNewRich.text));
  const wapoNewImage = wapoModern.blocks.find((b) => b.type === 'image');
  assert.ok(wapoNewImage.src.includes('wapo-modern-inline.jpg'));
  assert.ok(wapoNewImage.caption.includes('WAPO_NEW_CAPTION: Reporters at work.'));
  assert.ok(wapoNewImage.caption.includes('Photo: Jane Doe/The Washington Post'));
  assert.ok(wapoModern.blocks.find((b) => b.type === 'quote').text.includes('WAPO_NEW_QUOTE'));
  assert.deepEqual(wapoModern.blocks.find((b) => b.type === 'list').items, [
    'WAPO_NEW_LI1: Democrats take control of Congress this week.',
    'WAPO_NEW_LI2: A second vote is expected on Friday.'
  ]);
  assert.ok(hasText(wapoModern, 'WAPO_NEW_LAST'));
  assert.ok(!hasText(wapoModern, 'WAPO_NEW_NOISE'), '“What others are reading” 预览不应进入正文');
  assert.ok(!hasText(wapoModern, 'Continue reading'), '页脚推荐不应进入正文');
  assert.ok(!hasText(wapoModern, 'is a reporter covering the Middle East'), '作者简介不应进入正文');
  assert.ok(!hasText(wapoModern, 'By Jane Reporter'), '页头署名不应进入正文');
  assert.ok(!hasText(wapoModern, 'WAPO_NEW_OG_TITLE_SHOULD_BE_REPLACED'));
  assert.deepEqual(wapoModern.extraction.warnings, []);
  assert.equal(wapoModern.extraction.confidence, 'high');
  await closeTarget(wapoModernPage.targetId);

  step('A2i · 环球邮报真实结构：Arc XP Fusion.globalContent（DOM 正文已被移除）');
  const globePage = await openPage(`https://www.theglobeandmail.com:${sitePort}/globe-arc`, { label: 'globe-arc-extract' });
  await injectEngine(globePage);
  const globeArticle = await extractOn(globePage);
  info(summarize(globeArticle));
  assert.equal(globeArticle.ok, true);
  assert.equal(globeArticle.extraction.source, 'embedded-state');
  assert.equal(globeArticle.extraction.ruleId, 'globeandmail');
  assert.equal(globeArticle.extraction.methodDetail, 'The Globe and Mail · Arc XP globalContent.content_elements');
  assert.equal(globeArticle.title, 'The port city betting on a colder future');
  assert.equal(globeArticle.description, 'Icebreakers, cold storage and a new railway are redrawing the map of northern trade.');
  assert.equal(globeArticle.byline, 'Claire Dubois');
  assert.equal(globeArticle.section, 'Business');
  assert.equal(globeArticle.publishedAt, '2026-12-30T11:00:00.000Z');
  assert.equal(globeArticle.siteName, 'The Globe and Mail');
  assert.ok(globeArticle.heroImage && /globe-hero\.jpg$/.test(globeArticle.heroImage.src));
  assert.ok(globeArticle.heroImage.caption.includes('A container ship in a northern harbour.'));
  assert.ok(globeArticle.heroImage.caption.includes('Claire Dubois'));
  assert.deepEqual(
    globeArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'heading', 'image', 'paragraph', 'list', 'paragraph']
  );
  assert.equal(globeArticle.stats.paragraphs, 4);
  assert.equal(globeArticle.blocks.find((b) => b.type === 'heading').text, 'A colder future');
  const globeRich = globeArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('GLOBE_RICH'));
  assert.ok(globeRich && globeRich.text.includes('cold chain'));
  assert.ok(globeRich.text.includes('a second railway'));
  assert.ok(!/[<>]/.test(globeRich.text));
  const globeImage = globeArticle.blocks.find((b) => b.type === 'image');
  assert.ok(globeImage.src.endsWith('globe-inline.jpg'));
  assert.ok(globeImage.caption.includes('Cranes at the harbour.'));
  assert.ok(globeImage.caption.includes('Evan Mitsui'));
  const globeList = globeArticle.blocks.find((b) => b.type === 'list');
  assert.equal(globeList.ordered, true);
  assert.deepEqual(globeList.items, ['Extend the icebreaking season.', 'Double cold-storage capacity.']);
  assert.ok(hasText(globeArticle, 'the long wait is part of the plan'));
  assert.ok(!hasText(globeArticle, 'GLOBE_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(globeArticle, 'GLOBE_LD_HEADLINE_SHOULD_BE_REPLACED'));
  assert.ok(globeArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(globeArticle.extraction.warnings, []);
  assert.equal(globeArticle.extraction.confidence, 'high');
  await closeTarget(globePage.targetId);

  step('A2j · 彭博社真实结构：__NEXT_DATA__ story.body 文档 AST 正文');
  const bbPage = await openPage(`https://www.bloomberg.com:${sitePort}/bloomberg-next-data`, { label: 'bloomberg-next-data-extract' });
  await injectEngine(bbPage);
  const bbArticle = await extractOn(bbPage);
  info(summarize(bbArticle));
  assert.equal(bbArticle.ok, true);
  assert.equal(bbArticle.extraction.source, 'embedded-state');
  assert.equal(bbArticle.extraction.ruleId, 'bloomberg');
  assert.equal(bbArticle.extraction.methodDetail, 'Bloomberg · __NEXT_DATA__ pageProps.story.body');
  assert.equal(bbArticle.title, 'Copper’s quiet rally');
  assert.equal(bbArticle.description, 'Empty warehouses and falling processing fees point to a tighter market.');
  assert.equal(bbArticle.byline, 'Bloomberg News');
  assert.equal(bbArticle.siteName, 'Bloomberg');
  assert.equal(bbArticle.section, 'Markets');
  assert.equal(bbArticle.publishedAt, '2026-12-28T06:00:00.000Z');
  assert.ok(bbArticle.heroImage && /bb-hero\.jpg$/.test(bbArticle.heroImage.src));
  assert.deepEqual(
    bbArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'image', 'paragraph', 'list', 'quote', 'paragraph']
  );
  assert.equal(bbArticle.stats.paragraphs, 6);
  assert.equal(bbArticle.blocks.find((b) => b.type === 'heading').text, 'A widening spread');
  const bbSaid = bbArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('BB_SAID'));
  assert.ok(bbSaid && bbSaid.text.includes('Islamic Revolutionary Guard Corps said in a statement'));
  assert.ok(!bbArticle.blocks.some((b) => b.text === 'said'));
  const bbPerson = bbArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('BB_PERSON'));
  assert.ok(bbPerson && bbPerson.text.includes('said BB_PERSON: Claire Jungman, data and analytics firm'));
  const bbRich = bbArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('BB_RICH'));
  assert.ok(bbRich && bbRich.text.includes('a series of quiet purchases'));
  assert.ok(bbRich.text.includes('steady demand'));
  assert.ok(!/[<>]/.test(bbRich.text));
  const bbImages = bbArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(bbImages.length, 2);
  assert.ok(bbImages[0].src.endsWith('/bb-photo/v1/-1x-1.webp'));
  assert.equal(bbImages[0].caption, 'Traders on a floor in New York. Photographer: Alex Flynn');
  assert.ok(bbImages[1].src.endsWith('/bb-chart/v3/bb-chart.png'));
  assert.ok(!/toaster/.test(bbImages[1].src));
  assert.ok(bbImages[1].caption.includes('Copper inventories'));
  assert.ok(bbImages[1].caption.includes('Stockpiles are near a five-year low'));
  assert.ok(bbImages[1].caption.includes('Note: Data are weekly.'));
  assert.ok(bbImages[1].caption.includes('Source: BloombergNEF'));
  assert.deepEqual(bbArticle.blocks.find((b) => b.type === 'list').items, [
    'Demand for copper rose for a third month.',
    'Shipping rates remain elevated.',
    'Inventory levels are near a five-year low.'
  ]);
  assert.ok(bbArticle.blocks.find((b) => b.type === 'quote').text.includes('BB_QUOTE'));
  assert.ok(hasText(bbArticle, 'no longer dismissing them as noise'));
  assert.ok(!hasText(bbArticle, 'BB_DOM_TEASER'));
  assert.ok(!hasText(bbArticle, 'Subscribe to continue reading'));
  assert.ok(!hasText(bbArticle, 'BB_CARD_SHOULD_BE_SKIPPED'));
  assert.ok(!hasText(bbArticle, 'BB_READMORE_SHOULD_BE_SKIPPED'));
  assert.ok(!hasText(bbArticle, 'BB_TABLE_LINK_SHOULD_BE_SKIPPED'));
  assert.ok(!hasText(bbArticle, 'BB_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(bbArticle, 'BB_DOM_DESCRIPTION_SHOULD_BE_REPLACED'));
  assert.ok(bbArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(bbArticle.extraction.warnings, []);
  assert.equal(bbArticle.extraction.confidence, 'high');
  await closeTarget(bbPage.targetId);

  step('A2k · 金融时报真实结构：JSON-LD articleBody（段落 + 方括号图片标记）');
  const ftPage = await openPage(`https://www.ft.com:${sitePort}/ft-jsonld`, { label: 'ft-jsonld-extract' });
  await injectEngine(ftPage);
  const ftArticle = await extractOn(ftPage);
  info(summarize(ftArticle));
  assert.equal(ftArticle.ok, true);
  assert.equal(ftArticle.extraction.source, 'jsonld');
  assert.equal(ftArticle.extraction.ruleId, 'ft');
  assert.equal(ftArticle.extraction.methodDetail, 'Financial Times · JSON-LD articleBody');
  assert.equal(ftArticle.title, 'A fragile truce in the chip war');
  assert.equal(ftArticle.description, 'Why the latest export deal may hold longer than either side expects.');
  assert.equal(ftArticle.byline, 'Daniel Okafor');
  assert.equal(ftArticle.section, 'Technology');
  assert.equal(ftArticle.publishedAt, '2026-12-28T06:00:00.000Z');
  assert.equal(ftArticle.siteName, 'Financial Times');
  assert.ok(ftArticle.heroImage && /ft-hero\.jpg$/.test(ftArticle.heroImage.src));
  assert.deepEqual(
    ftArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'image', 'paragraph', 'paragraph']
  );
  assert.equal(ftArticle.stats.paragraphs, 4);
  const ftRich = ftArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('FT_RICH'));
  assert.ok(ftRich && ftRich.text.includes('a fragile understanding rather than a treaty'));
  assert.ok(!/[<>]/.test(ftRich.text));
  const ftImage = ftArticle.blocks.find((b) => b.type === 'image');
  assert.ok(ftImage.src.includes('ft-inline.jpg'));
  assert.ok(
    ftArticle.blocks.filter((b) => b.type === 'paragraph').every((b) => !b.text.includes('ft.com/__origami') && !b.text.includes('[https://')),
    '方括号图片标记不应作为正文文字出现'
  );
  assert.ok(hasText(ftArticle, 'likely to be disappointed'));
  assert.ok(!hasText(ftArticle, 'FT_DOM_TEASER'));
  assert.ok(!hasText(ftArticle, 'FT_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(ftArticle, 'META_DESCRIPTION_PLACEHOLDER'));
  assert.ok(ftArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(ftArticle.extraction.warnings, []);
  assert.equal(ftArticle.extraction.confidence, 'high');
  await closeTarget(ftPage.targetId);

  step('A2l · 纽约客真实结构：合并多个 .body__inner-container 正文块');
  const nyerPage = await openPage(`https://www.newyorker.com:${sitePort}/newyorker-split`, { label: 'newyorker-split-extract' });
  await injectEngine(nyerPage);
  const nyerArticle = await extractOn(nyerPage);
  info(summarize(nyerArticle));
  assert.equal(nyerArticle.ok, true);
  assert.equal(nyerArticle.extraction.source, 'site-dom');
  assert.equal(nyerArticle.extraction.ruleId, 'thenewyorker');
  assert.equal(nyerArticle.extraction.methodDetail, 'The New Yorker · 合并多个 .body__inner-container 正文块');
  assert.equal(nyerArticle.title, 'The Cost of a Perfect Sentence');
  assert.equal(nyerArticle.description, 'How a generation of editors learned to trust the pause.');
  assert.equal(nyerArticle.byline, 'Iris Bell');
  assert.equal(nyerArticle.publishedAt, '2026-12-24T10:00:00.000Z');
  assert.equal(nyerArticle.siteName, 'The New Yorker');
  assert.deepEqual(
    nyerArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'paragraph', 'quote', 'paragraph', 'paragraph']
  );
  assert.equal(nyerArticle.stats.paragraphs, 5);
  const nyerAll = nyerArticle.blocks.map((b) => b.text || '').join('\n');
  const nyerOrder = ['NYER_P1', 'NYER_P2', 'NYER_RICH', 'NYER_P3', 'NYER_LAST'].map((k) => nyerAll.indexOf(k));
  assert.ok(nyerOrder.every((idx) => idx >= 0), `缺少正文段落：${nyerOrder}`);
  assert.deepEqual(nyerOrder.slice().sort((a, b) => a - b), nyerOrder, '多个正文容器应按文档顺序合并');
  const nyerRich = nyerArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('NYER_RICH'));
  assert.ok(nyerRich.text.includes('long-form editors'));
  assert.ok(nyerRich.text.includes('the pause is not empty time'));
  assert.ok(!/[<>]/.test(nyerRich.text));
  assert.ok(nyerArticle.blocks.find((b) => b.type === 'quote').text.includes('a place to stand still'));
  assert.ok(hasText(nyerArticle, 'some things are worth waiting for'));
  assert.ok(!hasText(nyerArticle, 'NEWYORKER_PROMO_NOISE'), '正文容器之间的推广块不应进入正文');
  assert.ok(!hasText(nyerArticle, 'NEWYORKER_RELATED_NOISE'), '正文容器之间的推荐块不应进入正文');
  assert.ok(!hasText(nyerArticle, 'Subscribe to keep reading'));
  assert.ok(nyerArticle.extraction.paywallHints.length > 0);
  assert.deepEqual(nyerArticle.extraction.warnings, []);
  assert.equal(nyerArticle.extraction.confidence, 'high');
  await closeTarget(nyerPage.targetId);

  step('A2l2 · 纽约客真实结构：DOM 被裁剪后仍从 __PRELOADED_STATE__ 恢复全文');
  const nyerPrePage = await openPage(`https://www.newyorker.com:${sitePort}/newyorker-preloaded`, { label: 'newyorker-preloaded-extract' });
  await injectEngine(nyerPrePage);
  const nyerPre = await extractOn(nyerPrePage);
  info(summarize(nyerPre));
  assert.equal(nyerPre.ok, true);
  assert.equal(nyerPre.extraction.source, 'embedded-state');
  assert.equal(nyerPre.extraction.ruleId, 'thenewyorker');
  assert.equal(nyerPre.extraction.methodDetail, 'The New Yorker · __PRELOADED_STATE__ transformed.article.body');
  assert.equal(nyerPre.title, 'The Cost of Waiting for a Ceasefire');
  assert.equal(nyerPre.description, 'Why markets and diplomats are both watching the calendar.');
  assert.equal(nyerPre.byline, 'Iris Bell');
  assert.equal(nyerPre.section, 'Q. & A.');
  assert.equal(nyerPre.publishedAt, '2026-12-27T11:00:00.000Z');
  assert.equal(nyerPre.siteName, 'The New Yorker');
  assert.ok(nyerPre.heroImage && nyerPre.heroImage.src === 'https://media.newyorker.com/photos/nyr-hero/lg.jpg');
  assert.ok(nyerPre.heroImage.caption.includes('NYER_HERO_CAPTION'));
  assert.ok(nyerPre.heroImage.caption.includes('Hero Credit'));
  assert.deepEqual(nyerPre.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'paragraph', 'image', 'quote', 'heading', 'list', 'paragraph'
  ]);
  assert.equal(nyerPre.stats.paragraphs, 4);
  const nyerPreAll = nyerPre.blocks.map((b) => b.text || (b.items || []).join(' ')).join('\n');
  const nyerPreOrder = ['NYER_P1', 'NYER_P2', 'NYER_RICH', 'NYER_QUOTE', 'NYER_HEADING', 'NYER_LIST_1', 'NYER_LIST_2', 'NYER_LAST']
    .map((k) => nyerPreAll.indexOf(k));
  assert.ok(nyerPreOrder.every((idx) => idx >= 0), `缺少正文内容：${nyerPreOrder}`);
  assert.deepEqual(nyerPreOrder.slice().sort((a, b) => a - b), nyerPreOrder, '正文块应保持文档顺序');
  assert.ok(nyerPre.blocks[0].text.includes('cautiously constructive'), 'dropcap 包裹的首段不能漏掉');
  const nyerPreRich = nyerPre.blocks.find((b) => b.type === 'paragraph' && b.text.includes('NYER_RICH'));
  assert.ok(nyerPreRich.text.includes('next six months'));
  assert.ok(nyerPreRich.text.includes('fragile equilibrium'));
  assert.ok(!/[<>]/.test(nyerPreRich.text));
  const nyerPreImage = nyerPre.blocks.find((b) => b.type === 'image');
  assert.equal(nyerPreImage.src, 'https://media.newyorker.com/photos/nyr-inline/lg.jpg');
  assert.ok(nyerPreImage.caption.includes('NYER_INLINE_CAPTION'));
  assert.ok(nyerPreImage.caption.includes('Photograph by Jane Doe for The New Yorker'));
  assert.ok(nyerPre.blocks.find((b) => b.type === 'quote').text.includes('The market can live with uncertainty'));
  assert.deepEqual(nyerPre.blocks.find((b) => b.type === 'list').items, [
    'NYER_LIST_1: Shipping insurers have already raised premiums for the route by forty per cent.',
    'NYER_LIST_2: Energy buyers are extending contracts that once ran for three months to a full year.'
  ]);
  assert.ok(!hasText(nyerPre, 'NYER_DOM_PREVIEW_ONLY'), 'DOM 中的试读段落不应覆盖内嵌状态全文');
  assert.ok(!hasText(nyerPre, 'NYER_NEWSLETTER_NOISE'));
  assert.ok(!hasText(nyerPre, 'Subscribe to keep reading'));
  assert.ok(!hasText(nyerPre, 'NYER_SOCIAL_TITLE_SHOULD_NOT_BE_USED'));
  assert.deepEqual(nyerPre.extraction.warnings, []);
  assert.equal(nyerPre.extraction.confidence, 'high');
  await closeTarget(nyerPrePage.targetId);

  step('A2m · 半岛电视台真实结构：合并多个 .wysiwyg 正文块');
  const ajPage = await openPage(`https://www.aljazeera.com:${sitePort}/aljazeera-split`, { label: 'aljazeera-split-extract' });
  await injectEngine(ajPage);
  const ajArticle = await extractOn(ajPage);
  info(summarize(ajArticle));
  assert.equal(ajArticle.ok, true);
  assert.equal(ajArticle.extraction.source, 'site-dom');
  assert.equal(ajArticle.extraction.ruleId, 'aljazeera');
  assert.equal(ajArticle.extraction.methodDetail, 'Al Jazeera · 合并多个 .wysiwyg 正文块');
  assert.equal(ajArticle.title, 'Water shortage becomes a new normal');
  assert.equal(ajArticle.byline, 'Samira Haddad');
  assert.equal(ajArticle.publishedAt, '2026-12-30T09:00:00.000Z');
  assert.equal(ajArticle.siteName, 'Al Jazeera');
  assert.deepEqual(
    ajArticle.blocks.map((b) => b.type),
    ['paragraph', 'paragraph', 'quote', 'paragraph', 'list', 'paragraph']
  );
  assert.equal(ajArticle.stats.paragraphs, 4);
  const ajAll = ajArticle.blocks.map((b) => b.text || '').join('\n');
  const ajOrder = ['AJ_P1', 'AJ_RICH', 'AJ_P3', 'AJ_LAST'].map((k) => ajAll.indexOf(k));
  assert.ok(ajOrder.every((idx) => idx >= 0), `缺少正文段落：${ajOrder}`);
  assert.deepEqual(ajOrder.slice().sort((a, b) => a - b), ajOrder, '多个 .wysiwyg 正文块应按文档顺序合并');
  const ajRich = ajArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('AJ_RICH'));
  assert.ok(ajRich.text.includes('ration what remains'));
  assert.ok(ajRich.text.includes('mostly dry'));
  assert.ok(!/[<>]/.test(ajRich.text));
  assert.ok(ajArticle.blocks.find((b) => b.type === 'quote').text.includes('harder to reach'));
  assert.deepEqual(ajArticle.blocks.find((b) => b.type === 'list').items, [
    'Fill tanks at night.',
    'Repair leaking pipes first.',
    'Share the weekly ledger.'
  ]);
  assert.ok(hasText(ajArticle, 'one week at a time'));
  assert.ok(!hasText(ajArticle, 'ALJAZEERA_PROMO_NOISE'), '正文块之间的推广块不应进入正文');
  assert.ok(!hasText(ajArticle, 'ALJAZEERA_RELATED_NOISE'), '正文块之间的相关推荐不应进入正文');
  assert.ok(!hasText(ajArticle, 'Residents of a southern district are keeping their own ledger'), '导语不应重复进入正文');
  assert.deepEqual(ajArticle.extraction.warnings, []);
  assert.equal(ajArticle.extraction.confidence, 'high');
  await closeTarget(ajPage.targetId);

  step('A2n · 路透社真实结构：专属解析 [data-testid="ArticleBody"] + 清理「opens new tab」');
  const reutersPage = await openPage(`https://www.reuters.com:${sitePort}/reuters-article`, { label: 'reuters-article-extract' });
  await injectEngine(reutersPage);
  const reutersArticle = await extractOn(reutersPage);
  info(summarize(reutersArticle));
  assert.equal(reutersArticle.ok, true);
  assert.equal(reutersArticle.extraction.source, 'site-dom');
  assert.equal(reutersArticle.extraction.ruleId, 'reuters');
  assert.equal(reutersArticle.extraction.methodDetail, 'Reuters · [data-testid="ArticleBody"] 正文块');
  assert.equal(reutersArticle.title, 'Oil steady as traders weigh supply');
  assert.equal(reutersArticle.byline, 'Marta Silva');
  assert.equal(reutersArticle.siteName, 'Reuters');
  assert.equal(reutersArticle.stats.paragraphs, 3);
  const reutersText = reutersArticle.blocks.filter((b) => b.type === 'paragraph').map((b) => b.text).join('\n');
  assert.ok(reutersText.includes('the US Gulf Coast against signs of softer demand in Asia'), '隐藏的 opens new tab 应被清除且不破坏上下文');
  assert.ok(reutersText.includes('the cartel expected to keep output steady through the winter'));
  assert.ok(!reutersText.includes('opens new tab'));
  assert.ok(!hasText(reutersArticle, 'RELATED_NOISE'));
  assert.deepEqual(reutersArticle.extraction.warnings, []);
  await closeTarget(reutersPage.targetId);

  step('A2o · 华尔街日报真实结构：snippet 试读块，绝不读取 encryptedDataHash 密文');
  const wsjPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-article`, { label: 'wsj-article-extract' });
  await injectEngine(wsjPage);
  const wsjArticle = await extractOn(wsjPage);
  info(summarize(wsjArticle));
  assert.equal(wsjArticle.ok, true);
  assert.equal(wsjArticle.extraction.source, 'embedded-state');
  assert.equal(wsjArticle.extraction.ruleId, 'wsj');
  assert.equal(wsjArticle.extraction.methodDetail, 'The Wall Street Journal · __NEXT_DATA__ snippet');
  assert.equal(wsjArticle.title, 'Markets brace for a quieter January');
  assert.equal(wsjArticle.description, 'Traders are looking past the year-end rally toward a calendar light on earnings.');
  assert.equal(wsjArticle.byline, 'WSJ Staff');
  assert.equal(wsjArticle.siteName, 'The Wall Street Journal');
  assert.equal(wsjArticle.section, 'Markets');
  assert.equal(wsjArticle.publishedAt, '2026-12-31T16:00:00.000Z');
  assert.ok(wsjArticle.heroImage && wsjArticle.heroImage.src === 'https://images.wsj.net/im-wsj-lead?width=1280&size=1.499');
  assert.ok(wsjArticle.heroImage.caption.includes('Photographer: Alex Flynn for WSJ'));
  assert.deepEqual(wsjArticle.blocks.map((b) => b.type), ['image', 'paragraph', 'paragraph']);
  assert.equal(wsjArticle.stats.paragraphs, 2);
  assert.ok(wsjArticle.blocks[0].caption.includes('Traders on the floor of the New York Stock Exchange.'));
  assert.ok(wsjArticle.blocks[0].caption.includes('Photographer: Alex Flynn for WSJ'));
  const wsjP1 = wsjArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('WSJ_P1'));
  assert.ok(wsjP1 && wsjP1.text.includes('The S&P 500 finished the session little changed'));
  assert.ok(hasText(wsjArticle, 'WSJ_P2'));
  assert.ok(!hasText(wsjArticle, 'WSJ_GARBLED_SHOULD_NOT_APPEAR'), '加密密文不能当正文');
  assert.ok(!hasText(wsjArticle, 'QUJDREVGR0hJ'), 'base64 密文不能进入正文');
  assert.ok(!hasText(wsjArticle, 'WSJ_DOM_P1'), '预览模式下应使用 snippet 而不是 DOM 预览');
  assert.ok(!hasText(wsjArticle, 'Dow Jones'));
  assert.ok(!hasText(wsjArticle, 'Continue reading your article'));
  assert.ok(!hasText(wsjArticle, 'WSJ_DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.ok(!hasText(wsjArticle, 'WSJ_DOM_DESCRIPTION_SHOULD_BE_REPLACED'));
  assert.ok(wsjArticle.extraction.paywallHints.length > 0);
  assert.equal(wsjArticle.extraction.warnings.length, 1);
  assert.equal(wsjArticle.extraction.warnings[0].code, 'paywall-hint');
  assert.ok(wsjArticle.extraction.warnings[0].text.includes('仅向订阅用户下发全文'));
  assert.equal(wsjArticle.extraction.confidence, 'low');
  await closeTarget(wsjPage.targetId);

  step('A2p · 华尔街日报真实结构：已解锁全文 snippet 的标题、列表、引文与配图');
  const wsjFullPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-full`, { label: 'wsj-full-extract' });
  await injectEngine(wsjFullPage);
  const wsjFull = await extractOn(wsjFullPage);
  info(summarize(wsjFull));
  assert.equal(wsjFull.ok, true);
  assert.equal(wsjFull.extraction.source, 'embedded-state');
  assert.equal(wsjFull.extraction.ruleId, 'wsj');
  assert.equal(wsjFull.extraction.methodDetail, 'The Wall Street Journal · __NEXT_DATA__ snippet');
  assert.equal(wsjFull.title, 'Markets brace for a quieter January');
  assert.equal(wsjFull.description, 'Traders are looking past the year-end rally toward a calendar light on earnings.');
  assert.equal(wsjFull.byline, 'Jane Reporter');
  assert.equal(wsjFull.section, 'Markets · Stocks');
  assert.equal(wsjFull.publishedAt, '2026-12-31T16:00:00.000Z');
  assert.ok(wsjFull.heroImage && /im-wsj-lead\?/.test(wsjFull.heroImage.src));
  assert.deepEqual(wsjFull.blocks.map((b) => b.type), [
    'image', 'paragraph', 'heading', 'paragraph', 'list', 'quote', 'quote',
    'image', 'heading', 'paragraph', 'paragraph'
  ]);
  assert.equal(wsjFull.stats.paragraphs, 4);
  const wsjHead2 = wsjFull.blocks.find((b) => b.type === 'heading' && b.level === 2);
  const wsjHead3 = wsjFull.blocks.find((b) => b.type === 'heading' && b.level === 3);
  assert.equal(wsjHead2.text, 'A calmer stretch');
  assert.equal(wsjHead3.text, 'What to watch');
  const wsjFullP1 = wsjFull.blocks.find((b) => b.type === 'paragraph' && b.text.includes('WSJ_FULL_P1'));
  assert.ok(wsjFullP1 && wsjFullP1.text.includes('WSJ_FULL_CO finished the session little changed'));
  const wsjList = wsjFull.blocks.find((b) => b.type === 'list');
  assert.equal(wsjList.ordered, false);
  assert.deepEqual(wsjList.items, [
    'Treasury yields held steady.',
    'Energy shares lagged the broader market.',
    'Earnings season starts next week.'
  ]);
  const wsjQuotes = wsjFull.blocks.filter((b) => b.type === 'quote');
  assert.equal(wsjQuotes.length, 2);
  assert.ok(wsjQuotes[0].text.includes('WSJ_BLOCKQUOTE'));
  assert.ok(wsjQuotes[1].text.includes('WSJ_PULLQUOTE'));
  assert.ok(wsjQuotes[1].text.includes('— A Portfolio Manager'));
  const wsjFullImages = wsjFull.blocks.filter((b) => b.type === 'image');
  assert.equal(wsjFullImages.length, 2);
  assert.ok(wsjFullImages[1].src.includes('/im-wsj-inline'));
  assert.ok(wsjFullImages[1].caption.includes('A trading screen showing Treasury yields.'));
  assert.ok(wsjFullImages[1].caption.includes('Photo: Jane Doe for WSJ'));
  assert.ok(hasText(wsjFull, 'WSJ_FULL_LAST'));
  assert.ok(!hasText(wsjFull, 'WSJ_FULL_DOM_PREVIEW'));
  assert.ok(!hasText(wsjFull, 'WSJ_GARBLED_SHOULD_NOT_APPEAR'));
  assert.ok(!hasText(wsjFull, 'AD_INLINE_1'));
  assert.deepEqual(wsjFull.extraction.warnings, []);
  assert.equal(wsjFull.extraction.confidence, 'high');
  await closeTarget(wsjFullPage.targetId);

  step('A2q · 华尔街日报真实结构：订阅用户 DOM 全文回退、跳过行情芯片并清理版权哈希');
  const wsjDomPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-dom-full`, { label: 'wsj-dom-full-extract' });
  await injectEngine(wsjDomPage);
  const wsjDom = await extractOn(wsjDomPage);
  info(summarize(wsjDom));
  assert.equal(wsjDom.ok, true);
  assert.equal(wsjDom.extraction.source, 'site-dom');
  assert.equal(wsjDom.extraction.ruleId, 'wsj');
  assert.equal(wsjDom.extraction.methodDetail, 'The Wall Street Journal · 页面正文容器');
  assert.equal(wsjDom.title, 'Markets brace for a quieter January');
  assert.deepEqual(wsjDom.blocks.map((b) => b.type), [
    'heading', 'image', 'paragraph', 'paragraph', 'quote', 'list', 'paragraph', 'paragraph'
  ]);
  assert.equal(wsjDom.stats.paragraphs, 4);
  assert.equal(wsjDom.blocks[0].text, 'WSJ_DOM_HEADING: A calmer stretch');
  assert.ok(wsjDom.blocks[1].caption.includes('WSJ_DOM_CAPTION'));
  assert.ok(wsjDom.blocks[1].caption.includes('Photo: DOM Credit'));
  const wsjDomP1 = wsjDom.blocks.find((b) => b.type === 'paragraph' && b.text.includes('WSJ_DOM_P1'));
  assert.ok(wsjDomP1 && wsjDomP1.text.includes('WSJ_DOM_CO is getting creative'));
  assert.ok(!wsjDomP1.text.includes('0.91%'), '股票行情芯片不应进入正文');
  assert.ok(!wsjDomP1.text.includes('pointing triangle'), '隐藏无障碍标签不应进入正文');
  assert.ok(wsjDom.blocks.find((b) => b.type === 'quote').text.includes('WSJ_DOM_QUOTE'));
  assert.deepEqual(wsjDom.blocks.find((b) => b.type === 'list').items, [
    'WSJ_DOM_LI1: Treasury yields held steady.',
    'WSJ_DOM_LI2: Energy shares lagged the broader market.'
  ]);
  const wsjDomLast = wsjDom.blocks.filter((b) => b.type === 'paragraph').pop();
  assert.ok(wsjDomLast.text.includes('WSJ_DOM_LAST'));
  assert.ok(wsjDomLast.text.endsWith('before adding to risk.'), `版权行应被截断清理：${wsjDomLast.text.slice(-80)}`);
  assert.ok(!wsjDomLast.text.includes('Dow Jones'));
  assert.ok(!wsjDomLast.text.includes('87990cbe'));
  assert.ok(!hasText(wsjDom, 'WSJ_P1'), 'DOM 全文应优先于 snippet 试读');
  assert.ok(!hasText(wsjDom, 'WSJ_GARBLED_SHOULD_NOT_APPEAR'));
  assert.deepEqual(wsjDom.extraction.warnings, []);
  assert.equal(wsjDom.extraction.confidence, 'high');
  await closeTarget(wsjDomPage.targetId);

  step('A2r · TechCrunch 真实结构：只解析 .entry-content，排除 TC+ 侧栏作者简介与 Topics');
  const tcPage = await openPage(`https://techcrunch.com:${sitePort}/techcrunch-entry`, { label: 'techcrunch-entry-extract' });
  await injectEngine(tcPage);
  const tcArticle = await extractOn(tcPage);
  info(summarize(tcArticle));
  assert.equal(tcArticle.ok, true);
  assert.equal(tcArticle.extraction.source, 'site-dom');
  assert.equal(tcArticle.extraction.ruleId, 'techcrunch');
  assert.equal(tcArticle.extraction.methodDetail, 'TechCrunch · .entry-content 正文块');
  assert.equal(tcArticle.title, 'AI is coming up with math that even experts find strange');
  assert.equal(tcArticle.description, 'TC_DESCRIPTION: Why mathematicians are rethinking what a proof looks like.');
  assert.equal(tcArticle.byline, 'Connie Loizos');
  assert.equal(tcArticle.publishedAt, '2026-12-31T18:00:00.000Z');
  assert.equal(tcArticle.siteName, 'TechCrunch');
  assert.deepEqual(tcArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'paragraph', 'list', 'paragraph'
  ]);
  assert.equal(tcArticle.stats.paragraphs, 5);
  const tcAll = tcArticle.blocks.map((b) => b.text || (b.items || []).join(' ')).join('\n');
  const tcOrder = ['TC_P1', 'TC_P2', 'TC_HEADING', 'TC_RICH', 'TC_P3', 'TC_LIST_1', 'TC_LIST_2', 'TC_LAST']
    .map((k) => tcAll.indexOf(k));
  assert.ok(tcOrder.every((idx) => idx >= 0), `缺少正文内容：${tcOrder}`);
  assert.deepEqual(tcOrder.slice().sort((a, b) => a - b), tcOrder, '正文块应保持文档顺序');
  const tcRich = tcArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('TC_RICH'));
  assert.ok(tcRich.text.includes('don’t yet fully understand'));
  assert.ok(!/[<>]/.test(tcRich.text));
  const tcImage = tcArticle.blocks.find((b) => b.type === 'image');
  assert.ok(tcImage.src.includes('tc-inline.jpg'));
  assert.ok(tcImage.caption.includes('TC_IMAGE_CAPTION'));
  assert.deepEqual(tcArticle.blocks.find((b) => b.type === 'list').items, [
    'TC_LIST_1: The proof was checked by a small team of referees.',
    'TC_LIST_2: The method is already being applied to other open problems.'
  ]);
  assert.ok(!hasText(tcArticle, 'TC_AFFILIATE_NOISE'));
  assert.ok(!hasText(tcArticle, 'TC_BIO_NOISE'));
  assert.ok(!hasText(tcArticle, 'TC_RELATED_NOISE'));
  assert.ok(!hasText(tcArticle, 'TC_AUTHOR_IMAGE_ALT'));
  assert.ok(!hasText(tcArticle, 'Topics'));
  assert.ok(!hasText(tcArticle, 'View Bio'));
  assert.deepEqual(tcArticle.extraction.warnings, []);
  assert.equal(tcArticle.extraction.confidence, 'high');
  await closeTarget(tcPage.targetId);

  step('A2s · 基督教科学箴言报真实结构：只取 data-field="body" 正文并保留图片，过滤多余模块');
  const csmPage = await openPage(`https://www.csmonitor.com:${sitePort}/csmonitor-body`, { label: 'csmonitor-body-extract' });
  await injectEngine(csmPage);
  const csmArticle = await extractOn(csmPage);
  info(summarize(csmArticle));
  assert.equal(csmArticle.ok, true);
  assert.equal(csmArticle.extraction.source, 'site-dom');
  assert.equal(csmArticle.extraction.ruleId, 'csmonitor');
  assert.equal(csmArticle.extraction.methodDetail, 'The Christian Science Monitor · data-field="body" 正文块');
  assert.equal(csmArticle.title, 'How the economy leans on AI');
  assert.equal(csmArticle.description, 'CSM_DESCRIPTION: Economists say AI investment masked weaknesses elsewhere in 2026.');
  assert.equal(csmArticle.byline, 'Laurent Belsie');
  assert.equal(csmArticle.publishedAt, '2026-12-16T22:12:36.000Z');
  assert.equal(csmArticle.siteName, 'The Christian Science Monitor');
  assert.deepEqual(csmArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'paragraph', 'paragraph', 'heading', 'list', 'paragraph'
  ]);
  assert.equal(csmArticle.stats.paragraphs, 6);
  const csmAll = csmArticle.blocks.map((b) => b.text || (b.items || []).join(' ')).join('\n');
  const csmOrder = ['CSM_P1', 'CSM_P2', 'CSM_HEADING', 'CSM_RICH', 'CSM_P3', 'CSM_P4', 'CSM_HEADING2', 'CSM_LIST_1', 'CSM_LIST_2', 'CSM_LAST']
    .map((k) => csmAll.indexOf(k));
  assert.ok(csmOrder.every((idx) => idx >= 0), `缺少正文内容：${csmOrder}`);
  assert.deepEqual(csmOrder.slice().sort((a, b) => a - b), csmOrder, '正文块应保持文档顺序');
  const csmRich = csmArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('CSM_RICH'));
  assert.ok(csmRich.text.includes('tech-heavy Nasdaq'));
  assert.ok(csmRich.text.includes('both'));
  assert.ok(!/[<>]/.test(csmRich.text));
  const csmImage = csmArticle.blocks.find((b) => b.type === 'image');
  assert.ok(csmImage.src.includes('1216_NECON_stock_market.jpg'));
  assert.ok(csmImage.caption.includes('CSM_CAPTION'));
  assert.ok(csmImage.caption.includes('CSM_CREDIT'));
  assert.deepEqual(csmArticle.blocks.find((b) => b.type === 'list').items, [
    'CSM_LIST_1: Data-center investment remains concentrated in a handful of companies.',
    'CSM_LIST_2: Borrowing costs could rise further if the central bank keeps rates high.'
  ]);
  for (const noise of [
    'CSM_DECK_NOISE', 'CSM_BYLINE_NOISE', 'Play Pause',
    'CSM_EDITOR_COMMENT_NOISE', 'Why we wrote this', 'CSM_ASIDE_NOISE', 'Recommended',
    'CSM_NEWSLETTER_NOISE', 'CSM_PROMO_NOISE', 'NEXT UP', 'CSM_RELATED_NOISE',
    'CSM_SUBSCRIBE_NOISE', 'Already a subscriber', 'Log in to hide ads'
  ]) {
    assert.ok(!hasText(csmArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(csmArticle.extraction.warnings, []);
  assert.equal(csmArticle.extraction.confidence, 'high');
  await closeTarget(csmPage.targetId);

  step('A2t · ABC News 澳大利亚真实结构：__NEXT_DATA__ articledetail 描述树只取正文与图片');
  const abcPage = await openPage(`https://www.abc.net.au:${sitePort}/abc-article`, { label: 'abc-article-extract' });
  await injectEngine(abcPage);
  const abcArticle = await extractOn(abcPage);
  info(summarize(abcArticle));
  assert.equal(abcArticle.ok, true);
  assert.equal(abcArticle.extraction.source, 'embedded-state');
  assert.equal(abcArticle.extraction.ruleId, 'abcnewsau');
  assert.equal(abcArticle.extraction.methodDetail, 'ABC News (Australia) · __NEXT_DATA__ articledetail.text');
  assert.equal(abcArticle.title, 'ABC_TITLE: How orbital data centres are shaping the next space race');
  assert.equal(abcArticle.description, 'ABC_DESCRIPTION: As companies face pushback on land, they look to space for the solution.');
  assert.equal(abcArticle.byline, 'Maddie Nixon, Michael Li');
  assert.equal(abcArticle.publishedAt, '2027-01-02T03:40:27.000Z');
  assert.equal(abcArticle.section, 'Science');
  assert.equal(abcArticle.siteName, 'ABC News');
  assert.deepEqual(abcArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'image', 'heading', 'quote', 'paragraph', 'quote', 'list', 'paragraph'
  ]);
  assert.equal(abcArticle.stats.paragraphs, 4);
  const abcAll = abcArticle.blocks.map((b) => b.text || (b.items || []).join(' ') || b.caption || '').join('\n');
  const abcOrder = ['ABC_STANDFIRST', 'ABC_P1', 'ABC_HEADING', 'ABC_PULLQUOTE', 'ABC_P2', 'ABC_BLOCKQUOTE', 'ABC_LIST_1', 'ABC_LIST_2', 'ABC_LAST']
    .map((k) => abcAll.indexOf(k));
  assert.ok(abcOrder.every((idx) => idx >= 0), `缺少正文内容：${abcOrder}`);
  assert.deepEqual(abcOrder.slice().sort((a, b) => a - b), abcOrder, '正文块应保持文档顺序');
  const abcP1 = abcArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('ABC_P1'));
  assert.ok(abcP1.text.includes('ABC_RICH_EM: Several rivals are preparing their own demonstrations'));
  assert.ok(!/[<>]/.test(abcP1.text));
  const abcP2 = abcArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('ABC_P2'));
  assert.ok(abcP2.text.includes('ABC_P2_LINK: heat pipes and radiators'));
  assert.ok(!/[<>]/.test(abcP2.text));
  const abcImage = abcArticle.blocks.find((b) => b.type === 'image');
  assert.ok(abcImage.src.includes('abc-body-image'));
  assert.ok(abcImage.alt.includes('ABC_ALT'));
  assert.ok(abcImage.caption.includes('ABC_IMAGE_CAPTION'));
  assert.ok(abcImage.caption.includes('Supplied: ABC_CREDIT'));
  assert.equal(abcArticle.blocks.find((b) => b.type === 'heading').text, 'ABC_HEADING: Why go to space?');
  assert.equal(abcArticle.blocks.filter((b) => b.type === 'quote').length, 2);
  assert.deepEqual(abcArticle.blocks.find((b) => b.type === 'list').items, [
    'ABC_LIST_1: Launch costs have fallen sharply over the past decade.',
    'ABC_LIST_2: Cooling hardware remains the hardest engineering problem.'
  ]);
  for (const noise of [
    'DOM_TITLE_SHOULD_BE_REPLACED', 'DOM_DESCRIPTION_SHOULD_BE_REPLACED',
    'ABC_BYLINE_NOISE', 'ABC_TOPIC_NOISE', 'ABC_POSTED_NOISE', 'ABC_HERO_CAPTION_NOISE',
    'ABC_DOM_PREVIEW_NOISE', 'ABC_RECIRC_NOISE', 'ABC_NEWSLETTER_NOISE',
    'ABC_RELATED_NOISE', 'ABC_ARTICLE_EMBED_NOISE', 'ABC_ARTICLE_EMBED_DESC_NOISE', 'ABC_VIDEO_NOISE'
  ]) {
    assert.ok(!hasText(abcArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(abcArticle.extraction.warnings, []);
  assert.equal(abcArticle.extraction.confidence, 'high');
  await closeTarget(abcPage.targetId);

  step('A2u · 悉尼先驱晨报 Nine 真实结构：APOLLO_STATE body.blocks，过滤推广与相关阅读');
  const smhPage = await openPage(`https://www.smh.com.au:${sitePort}/smh-article`, { label: 'smh-article-extract' });
  await injectEngine(smhPage);
  const smhArticle = await extractOn(smhPage);
  info(summarize(smhArticle));
  assert.equal(smhArticle.ok, true);
  assert.equal(smhArticle.extraction.source, 'embedded-state');
  assert.equal(smhArticle.extraction.ruleId, 'smh');
  assert.equal(smhArticle.extraction.methodDetail, 'The Sydney Morning Herald · APOLLO_STATE body.blocks');
  assert.equal(smhArticle.title, 'SMH_TITLE: Inside the new senior space at Freshwater');
  assert.equal(smhArticle.description, 'SMH_DESCRIPTION: Students return to a redesigned campus after months of debate.');
  assert.equal(smhArticle.byline, 'Emily Kowal');
  assert.equal(smhArticle.publishedAt, '2027-01-02T08:30:00.000Z');
  assert.equal(smhArticle.section, 'Education');
  assert.equal(smhArticle.siteName, 'The Sydney Morning Herald');
  assert.deepEqual(smhArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'image', 'paragraph', 'list', 'paragraph'
  ]);
  assert.equal(smhArticle.stats.paragraphs, 4);
  const smhP1 = smhArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('SMH_P1'));
  assert.ok(smhP1.text.includes('SMH_LINK_TEXT: described'));
  assert.ok(!/[<>]/.test(smhP1.text));
  const smhRich = smhArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('SMH_RICH'));
  assert.ok(smhRich.text.includes('calm and open'));
  assert.ok(smhRich.text.includes('quiet corners'));
  assert.ok(!/[<>]/.test(smhRich.text));
  const smhImage = smhArticle.blocks.find((b) => b.type === 'image');
  assert.ok(smhImage.src.includes('a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'));
  assert.ok(smhImage.alt.includes('SMH_ALT'));
  assert.ok(smhImage.caption.includes('SMH_IMAGE_CAPTION'));
  assert.ok(smhImage.caption.includes('SMH_CREDIT'));
  assert.deepEqual(smhArticle.blocks.find((b) => b.type === 'list').items, [
    'SMH_LIST_1: The new space opens at the start of term one.',
    'SMH_LIST_2: Senior students will keep their own entry gate.'
  ]);
  for (const noise of [
    'DOM_TITLE_SHOULD_BE_REPLACED', 'DOM_DESCRIPTION_SHOULD_BE_REPLACED',
    'SMH_DOM_BODY_COPY_SHOULD_NOT_BE_USED', 'SMH_DOM_BYLINE_NOISE', 'SMH_DOM_CAPTION_NOISE',
    'SMH_ASIDE_NOISE', 'SMH_TAG_NOISE', 'SMH_BIO_NOISE',
    'SMH_NEWSLETTER_NOISE', 'Sign up to receive our Evening Edition newsletter',
    'SMH_RELATED_NOISE', 'Read more of our Education coverage', 'License this article',
    'maximum number of saved items'
  ]) {
    assert.ok(!hasText(smhArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(smhArticle.extraction.warnings, []);
  assert.equal(smhArticle.extraction.confidence, 'high');
  await closeTarget(smhPage.targetId);

  step('A2v · 时代报 Nine 真实结构：同一 Nine 解析器按站点名称与规则生效');
  const agePage = await openPage(`https://www.theage.com.au:${sitePort}/theage-article`, { label: 'theage-article-extract' });
  await injectEngine(agePage);
  const ageArticle = await extractOn(agePage);
  info(summarize(ageArticle));
  assert.equal(ageArticle.ok, true);
  assert.equal(ageArticle.extraction.source, 'embedded-state');
  assert.equal(ageArticle.extraction.ruleId, 'theage');
  assert.equal(ageArticle.extraction.methodDetail, 'The Age · APOLLO_STATE body.blocks');
  assert.equal(ageArticle.title, 'AGE_TITLE: A new senior courtyard opens in Melbourne');
  assert.equal(ageArticle.description, 'AGE_DESCRIPTION: Parents and students tour the rebuilt school facilities.');
  assert.equal(ageArticle.byline, 'Bridie Smith');
  assert.equal(ageArticle.section, 'Victoria');
  assert.equal(ageArticle.siteName, 'The Age');
  assert.deepEqual(ageArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'image', 'paragraph', 'list', 'paragraph'
  ]);
  const ageAll = ageArticle.blocks.map((b) => b.text || (b.items || []).join(' ') || b.caption || '').join('\n');
  for (const marker of ['AGE_P1', 'AGE_LINK_TEXT', 'AGE_IMAGE_CAPTION', 'AGE_RICH', 'AGE_P3', 'AGE_LIST_1', 'AGE_LIST_2']) {
    assert.ok(ageAll.includes(marker), `缺少正文内容：${marker}`);
  }
  for (const noise of ['AGE_NEWSLETTER_NOISE', 'AGE_RELATED_NOISE', 'AGE_ASIDE_NOISE', 'AGE_BIO_NOISE', 'AGE_DOM_BODY_COPY_SHOULD_NOT_BE_USED']) {
    assert.ok(!hasText(ageArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.ok(ageArticle.blocks.find((b) => b.type === 'image').src.includes('b2c3d4e5f60718293a4b5c6d7e8f9012345678901'));
  assert.deepEqual(ageArticle.extraction.warnings, []);
  assert.equal(ageArticle.extraction.confidence, 'high');
  await closeTarget(agePage.targetId);

  step('A2w · 悉尼先驱晨报直播博客：按时间顺序合并 LiveArticleAsset 的 Post 更新');
  const smhLivePage = await openPage(`https://www.smh.com.au:${sitePort}/smh-live`, { label: 'smh-live-extract' });
  await injectEngine(smhLivePage);
  const smhLive = await extractOn(smhLivePage);
  info(summarize(smhLive));
  assert.equal(smhLive.ok, true);
  assert.equal(smhLive.extraction.source, 'embedded-state');
  assert.equal(smhLive.extraction.ruleId, 'smh');
  assert.equal(smhLive.extraction.methodDetail, 'The Sydney Morning Herald · APOLLO_STATE LiveArticleAsset posts');
  assert.equal(smhLive.title, 'SMH_LIVE_TITLE: US attacks Iran live updates');
  assert.equal(smhLive.description, 'SMH_LIVE_DESCRIPTION: Follow the latest developments as they happen.');
  assert.equal(smhLive.byline, 'Rachel Rasker, Sarah McPhee');
  assert.equal(smhLive.publishedAt, '2027-01-02T10:00:00.000Z');
  assert.equal(smhLive.section, 'World');
  assert.deepEqual(smhLive.blocks.map((b) => b.type), ['heading', 'paragraph', 'heading', 'paragraph']);
  assert.equal(smhLive.blocks[0].text, 'SMH_LIVE_POST_EARLY: Strikes reported near Tehran');
  assert.equal(smhLive.blocks[2].text, 'SMH_LIVE_POST_LATE: Flights cancelled across the region');
  const smhLiveAll = smhLive.blocks.map((b) => b.text || '').join('\n');
  assert.ok(smhLiveAll.includes('SMH_LIVE_UPDATE_EARLY'));
  assert.ok(smhLiveAll.includes('SMH_LIVE_UPDATE_LATE'));
  assert.ok(smhLiveAll.indexOf('SMH_LIVE_UPDATE_EARLY') < smhLiveAll.indexOf('SMH_LIVE_UPDATE_LATE'), '直播更新应按发布时间排序');
  assert.ok(!hasText(smhLive, 'SMH_LIVE_READMORE_NOISE'));
  assert.ok(!hasText(smhLive, 'Read more'));
  assert.ok(!hasText(smhLive, 'SMH_LIVE_DOM_NOISE'));
  assert.ok(!hasText(smhLive, 'DOM_TITLE_SHOULD_BE_REPLACED'));
  assert.deepEqual(smhLive.extraction.warnings, []);
  await closeTarget(smhLivePage.targetId);

  step('A2x · 澳大利亚人报 News DNA：只取 #story-primary 正文，过滤播放器、广告与推荐');
  const taPage = await openPage(`https://www.theaustralian.com.au:${sitePort}/theaustralian-article`, { label: 'theaustralian-article-extract' });
  await injectEngine(taPage);
  const taArticle = await extractOn(taPage);
  info(summarize(taArticle));
  assert.equal(taArticle.ok, true);
  assert.equal(taArticle.extraction.source, 'site-dom');
  assert.equal(taArticle.extraction.ruleId, 'theaustralian');
  assert.equal(taArticle.extraction.methodDetail, 'The Australian · #story-primary 正文块');
  assert.equal(taArticle.title, 'TA_TITLE: PM warns of economic pain as conflict escalates');
  assert.equal(taArticle.description, 'TA_DESCRIPTION: The Prime Minister warned that the conflict will affect households at home.');
  assert.equal(taArticle.byline, 'Blair Jackson');
  assert.equal(taArticle.publishedAt, '2027-01-02T01:34:00.000Z');
  assert.equal(taArticle.siteName, 'The Australian');
  assert.deepEqual(taArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'image', 'heading', 'paragraph', 'list', 'paragraph'
  ]);
  assert.equal(taArticle.stats.paragraphs, 4);
  const taAll = taArticle.blocks.map((b) => b.text || (b.items || []).join(' ') || b.caption || '').join('\n');
  const taOrder = ['TA_P1', 'TA_RICH', 'TA_HEADING', 'TA_P2', 'TA_LIST_1', 'TA_LIST_2', 'TA_LAST']
    .map((k) => taAll.indexOf(k));
  assert.ok(taOrder.every((idx) => idx >= 0), `缺少正文内容：${taOrder}`);
  assert.deepEqual(taOrder.slice().sort((a, b) => a - b), taOrder, '正文块应保持文档顺序');
  const taRich = taArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('TA_RICH'));
  assert.ok(taRich.text.includes('halt attacks on commercial shipping'));
  assert.ok(!/[<>]/.test(taRich.text));
  const taImage = taArticle.blocks.find((b) => b.type === 'image');
  assert.ok(taImage.src.includes('ta-inline-image'));
  assert.ok(taImage.caption.includes('TA_IMAGE_CAPTION'));
  assert.deepEqual(taArticle.blocks.find((b) => b.type === 'list').items, [
    'TA_LIST_1: Freight insurers have raised premiums for the route.',
    'TA_LIST_2: Airlines are rerouting flights around closed airspace.'
  ]);
  for (const noise of [
    'TA_INTRO_META_NOISE', 'TA_BYLINE_NOISE', 'TA_PLAYER_NOISE', 'TA_OUTBRAIN_NOISE',
    'TA_AD_NOISE', 'TA_MORE_COVERAGE_NOISE', 'TA_VIDEO_NOISE', 'TA_NEWSLETTER_NOISE',
    'TA_RELATED_NOISE', 'TA_SECONDARY_NOISE', 'TA_FOOTER_NOISE', 'Video Player is loading'
  ]) {
    assert.ok(!hasText(taArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(taArticle.extraction.warnings, []);
  assert.equal(taArticle.extraction.confidence, 'high');
  await closeTarget(taPage.targetId);

  step('A2y · 澳大利亚人报订阅跳转页：明确提示未下发正文，不把订阅套餐当正文');
  const taSubPage = await openPage(
    `https://www.theaustralian.com.au:${sitePort}/subscribe/news/1/?sourceCode=TAWEB&dest=https%3A%2F%2Fwww.theaustralian.com.au%2Fnation%2Fstory%2Fnews-story%2Fabc123`,
    { label: 'theaustralian-subscribe-wall' }
  );
  await injectEngine(taSubPage);
  const taSub = await extractOn(taSubPage);
  info(summarize(taSub));
  assert.equal(taSub.ok, false);
  assert.equal(taSub.blocks.length, 0);
  assert.equal(taSub.stats.chars, 0);
  assert.equal(taSub.extraction.ruleId, 'theaustralian');
  assert.equal(taSub.extraction.confidence, 'low');
  assert.ok(
    taSub.extraction.warnings.some((w) => w.code === 'paywall-hint' && w.text.includes('订阅页面') && w.text.includes('登录或订阅')),
    `应提示订阅跳转页无正文：${JSON.stringify(taSub.extraction.warnings)}`
  );
  for (const noise of ['TA_SUBSCRIBE_PROMO_NOISE', 'TA_SUBSCRIBE_PRICE_NOISE', 'TA_SUBSCRIBE_NOISE', 'All your summer news']) {
    assert.ok(!hasText(taSub, noise), `订阅页推广内容不应进入正文：${noise}`);
  }
  await closeTarget(taSubPage.targetId);

  step('A2z · Fox News 真实结构：只解析 .article-body 正文，过滤视频、朗读、广告与导流链接');
  const foxPage = await openPage(`https://www.foxnews.com:${sitePort}/foxnews-article`, { label: 'foxnews-article-extract' });
  await injectEngine(foxPage);
  const foxArticle = await extractOn(foxPage);
  info(summarize(foxArticle));
  assert.equal(foxArticle.ok, true);
  assert.equal(foxArticle.extraction.source, 'site-dom');
  assert.equal(foxArticle.extraction.ruleId, 'foxnews');
  assert.equal(foxArticle.extraction.methodDetail, 'Fox News · .article-body 正文块');
  assert.equal(foxArticle.title, 'FOX_TITLE: Trump warns conflict is far from over');
  assert.equal(foxArticle.description, 'FOX_DESCRIPTION: The U.S. dropped a massive bomb on an Iranian island as the conflict escalated.');
  assert.equal(foxArticle.byline, 'Morgan Phillips');
  assert.equal(foxArticle.publishedAt, '2027-01-02T03:29:27.000Z');
  assert.equal(foxArticle.siteName, 'Fox News');
  assert.deepEqual(foxArticle.blocks.map((b) => b.type), [
    'paragraph', 'paragraph', 'image', 'heading', 'paragraph', 'paragraph'
  ]);
  assert.equal(foxArticle.stats.paragraphs, 4);
  const foxAll = foxArticle.blocks.map((b) => b.text || (b.items || []).join(' ') || b.caption || '').join('\n');
  const foxOrder = ['FOX_P1', 'FOX_RICH', 'FOX_HEADING', 'FOX_P2', 'FOX_P3'].map((k) => foxAll.indexOf(k));
  assert.ok(foxOrder.every((idx) => idx >= 0), `缺少正文内容：${foxOrder}`);
  assert.deepEqual(foxOrder.slice().sort((a, b) => a - b), foxOrder, '正文块应保持文档顺序');
  const foxRich = foxArticle.blocks.find((b) => b.type === 'paragraph' && b.text.includes('FOX_RICH'));
  assert.ok(foxRich.text.includes('President Donald Trump'));
  assert.ok(foxRich.text.includes('FOX_STRONG: a dramatic escalation'));
  assert.ok(!/[<>]/.test(foxRich.text));
  const foxImage = foxArticle.blocks.find((b) => b.type === 'image');
  assert.ok(foxImage.src.includes('fox-inline.jpg'));
  assert.ok(foxImage.alt.includes('FOX_ALT'));
  assert.ok(foxImage.caption.includes('FOX_IMAGE_CAPTION'));
  assert.equal(foxArticle.blocks.find((b) => b.type === 'heading').text, 'FOX_HEADING: What happens next');
  for (const noise of [
    'FOX_BYLINE_NOISE', 'FOX_HEADER_NOISE', 'FOX_VIDEO_NOISE', 'FOX_VIDEO_DESC_NOISE',
    'FOX_AUDIO_NOISE', 'FOX_AD_NOISE', 'FOX_AD_NOISE_2', 'FOX_RELATED_LINK_NOISE',
    'CLICK HERE TO DOWNLOAD THE FOX NEWS APP', 'FOX_AUTHOR_BIO_NOISE',
    'FOX_ASIDE_NOISE', 'FOX_FOOTER_NOISE'
  ]) {
    assert.ok(!hasText(foxArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(foxArticle.extraction.warnings, []);
  assert.equal(foxArticle.extraction.confidence, 'high');
  await closeTarget(foxPage.targetId);

  step('A3 · 通用页面：JSON-LD articleBody（含 HTML，且不应执行内嵌脚本）');
  const ldPage = await openPage(`${baseUrl}/jsonld`, { label: 'jsonld-extract' });
  await injectEngine(ldPage);
  const ldArticle = await extractOn(ldPage);
  info(summarize(ldArticle));
  assert.equal(ldArticle.ok, true);
  assert.equal(ldArticle.extraction.source, 'jsonld');
  assert.equal(ldArticle.extraction.methodLabel, 'JSON-LD 结构化数据');
  assert.equal(ldArticle.extraction.ruleId, null);
  assert.equal(ldArticle.title, 'The quiet economics of reading');
  assert.equal(ldArticle.description, 'Why attention is the scarcest resource in news, and how calm design earns it back.');
  assert.equal(ldArticle.byline, 'Elena Marsh');
  assert.equal(ldArticle.section, 'Culture');
  assert.match(ldArticle.publishedAt, /^2026-12-20T12:00:00/);
  assert.ok(ldArticle.heroImage && /\/img\/hero\.png$/.test(ldArticle.heroImage.src));
  assert.ok(hasText(ldArticle, 'Every morning, millions of people open a news site'));
  assert.ok(hasText(ldArticle, 'A different kind of bargain'));
  assert.ok(hasText(ldArticle, 'A good paywall should feel like a door held open, not a window slammed shut.'));
  const ldList = ldArticle.blocks.find((b) => b.type === 'list');
  assert.ok(ldList && ldList.items.length === 3 && ldList.items[0].includes('Show the value of the reporting'));
  assert.ok(ldArticle.blocks.some((b) => b.type === 'quote'));
  assert.ok(!hasText(ldArticle, 'window.__evil'), 'articleBody 中的 script 不应出现在正文里');
  assert.equal(await ldPage.eval('typeof window.__evil'), 'undefined', '页面中的恶意脚本不应被执行');
  assert.deepEqual(ldArticle.extraction.warnings, []);
  await closeTarget(ldPage.targetId);

  step('A4 · 通用页面：纯 DOM 正文识别（过滤推广、推荐与广告）');
  const domPage = await openPage(`${baseUrl}/generic`, { label: 'generic-dom-extract' });
  await injectEngine(domPage);
  const domArticle = await extractOn(domPage);
  info(summarize(domArticle));
  assert.equal(domArticle.ok, true);
  assert.equal(domArticle.extraction.source, 'generic-dom');
  assert.equal(domArticle.extraction.methodLabel, '通用正文识别引擎');
  assert.equal(domArticle.title, 'How a small city redesigned its mornings');
  assert.equal(domArticle.description, 'A experiment in buses, bikes and school bells offers lessons for larger places.');
  assert.equal(domArticle.byline, 'By Marcus Webb');
  assert.match(domArticle.publishedAt, /^2026-12-21T07:15:00/);
  assert.ok(hasText(domArticle, 'At seven o\'clock on a Tuesday'));
  assert.ok(hasText(domArticle, 'Small levers, large effects'));
  assert.ok(hasText(domArticle, 'Residents have noticed in quieter ways as well'), '用 div 充当段落的正文也应被提取');
  assert.ok(hasText(domArticle, 'Yet the wider lesson is hard to miss'), 'display:none 的剩余正文也应被提取');
  assert.ok(hasText(domArticle, 'a reminder that public policy can sometimes be measured'));
  const domList = domArticle.blocks.find((b) => b.type === 'list');
  assert.ok(domList && domList.items.length === 3);
  assert.ok(domArticle.blocks.some((b) => b.type === 'quote'));
  assert.ok(domArticle.blocks.some((b) => b.type === 'image' && b.caption.includes('An express bus leaves the depot')));
  assert.ok(!hasText(domArticle, 'Get the morning briefing delivered to your inbox'), '不应包含侧栏推广');
  assert.ok(!hasText(domArticle, 'Sign up for our weekly newsletter'), '不应包含新闻邮件注册块');
  assert.ok(!hasText(domArticle, 'Related: Ten ways to fix the commute'), '不应包含相关推荐');
  assert.ok(!hasText(domArticle, 'Advertisement: Discover our new season collection'), '不应包含广告块');
  assert.ok(!hasText(domArticle, '© The Civic Review'), '不应包含页脚版权');
  assert.deepEqual(domArticle.extraction.warnings, []);
  await closeTarget(domPage.targetId);

  step('A5 · Next.js App Router：flight 数据（self.__next_f.push）');
  const flightPage = await openPage(`${baseUrl}/next-flight`, { label: 'next-flight-extract' });
  await injectEngine(flightPage);
  const flightArticle = await extractOn(flightPage);
  info(summarize(flightArticle));
  assert.equal(flightArticle.ok, true);
  assert.equal(flightArticle.extraction.source, 'embedded-state');
  assert.ok(flightArticle.extraction.methodDetail.includes('flight'), flightArticle.extraction.methodDetail);
  assert.equal(flightArticle.title, 'The lighthouse that refuses to retire');
  assert.ok(flightArticle.stats.paragraphs >= 5);
  assert.ok(hasText(flightArticle, 'The lighthouse has stood at the northern tip of the island for a hundred and forty years'));
  assert.ok(hasText(flightArticle, 'Building work is expected to begin once the nesting season ends'));
  assert.equal(flightArticle.stats.paragraphs, 5, 'flight 正文不应出现重复或碎片段落');
  await closeTarget(flightPage.targetId);

  step('A6 · 硬付费墙：只应提取到导语并给出明确警告');
  const hardPage = await openPage(`${baseUrl}/hard-paywall`, { label: 'hard-paywall-extract' });
  await injectEngine(hardPage);
  const hardArticle = await extractOn(hardPage);
  info(summarize(hardArticle));
  assert.equal(hardArticle.ok, true);
  const hardCodes = hardArticle.extraction.warnings.map((w) => w.code);
  assert.ok(hardCodes.includes('paywall-hint'), `缺少付费墙提示：${hardCodes}`);
  assert.ok(hardCodes.includes('short-content'), `缺少内容过短提示：${hardCodes}`);
  assert.equal(hardArticle.extraction.confidence, 'low');
  assert.ok(hardArticle.stats.paragraphs === 2);
  assert.ok(hasText(hardArticle, 'Only the opening paragraph of this story was ever sent to the browser'));
  await closeTarget(hardPage.targetId);

  step('A7 · 无正文页面：应判定失败');
  const emptyPage = await openPage(`${baseUrl}/no-article`, { label: 'no-article-extract' });
  await injectEngine(emptyPage);
  const emptyArticle = await extractOn(emptyPage);
  info(summarize(emptyArticle));
  assert.equal(emptyArticle.ok, false);
  assert.equal(emptyArticle.blocks.length, 0);
  assert.ok(emptyArticle.extraction.warnings.some((w) => w.code === 'no-content'));
  await closeTarget(emptyPage.targetId);

  step('A8 · 自定义站点规则：覆盖通用识别并排除无关内容');
  const customPage = await openPage(`${baseUrl}/custom-rule`, { label: 'custom-rule-extract' });
  await injectEngine(customPage);
  const withoutRule = await extractOn(customPage, '');
  info(`未使用自定义规则 => ${summarize(withoutRule)}`);
  assert.equal(withoutRule.extraction.source, 'generic-dom');
  assert.ok(hasText(withoutRule, 'reading survey was conducted'), '未指定规则时通用引擎会把编辑按语一并收入');
  const withRule = await extractOn(customPage, '127.0.0.1 | .my-custom-body');
  info(`使用自定义规则 => ${summarize(withRule)}`);
  assert.equal(withRule.ok, true);
  assert.equal(withRule.extraction.source, 'site-dom');
  assert.equal(withRule.extraction.methodLabel, '自定义站点规则');
  assert.equal(withRule.extraction.ruleId, 'custom');
  assert.equal(withRule.stats.paragraphs, 5);
  assert.ok(hasText(withRule, 'In a basement two streets behind the station'));
  assert.ok(!hasText(withRule, 'reading survey was conducted'), '自定义规则应排除编辑器按语');
  assert.deepEqual(withRule.extraction.warnings, []);
  await closeTarget(customPage.targetId);

  step('A9 · 纯文本 articleBody：一行一段 + 小标题，且不被合并成巨段');
  const plainPage = await openPage(`${baseUrl}/plain-body`, { label: 'plain-body-extract' });
  await injectEngine(plainPage);
  const plainArticle = await extractOn(plainPage);
  info(summarize(plainArticle));
  assert.equal(plainArticle.ok, true);
  assert.equal(plainArticle.extraction.source, 'jsonld');
  assert.equal(plainArticle.title, 'Visible page headline', '页面 H1 应优先于 og:title / JSON-LD headline');
  assert.equal(plainArticle.byline, 'Chong Ming Lee');
  assert.equal(plainArticle.section, 'Policy');
  assert.ok(
    plainArticle.heroImage && /\/sites\/default\/files\/hero\.png$/.test(plainArticle.heroImage.src),
    '路径中出现 default 的图片不应被误判为占位图'
  );
  assert.equal(plainArticle.stats.paragraphs, 8);
  const plainHeading = plainArticle.blocks.filter((b) => b.type === 'heading');
  assert.equal(plainHeading.length, 1);
  assert.equal(plainHeading[0].text, 'A standalone subheading');
  assert.equal(plainArticle.blocks.length, 9);
  assert.ok(hasText(plainArticle, 'China is rushing to contain a surging wave'));
  assert.ok(hasText(plainArticle, 'Now AI is doing so too, and the defenders have to shorten the time'));
  assert.ok(!hasText(plainArticle, 'A standalone subheading The findings came'), '小标题不应与后续段落合并');
  assert.ok(
    plainArticle.blocks.filter((b) => b.type === 'paragraph').every((b) => b.text.length < 400),
    '段落不应被合并成超长文本'
  );
  assert.deepEqual(plainArticle.extraction.warnings, []);
  await closeTarget(plainPage.targetId);

  step('A10 · CGTN 风格：无 article/main，正文在 #cmsMainContent（含图片与重复图注）');
  const cgtnPage = await openPage(`https://www.cgtn.com:${port}/cgtn`, { label: 'cgtn-extract' });
  await injectEngine(cgtnPage);
  const cgtnArticle = await extractOn(cgtnPage);
  info(summarize(cgtnArticle));
  assert.equal(cgtnArticle.ok, true);
  assert.equal(cgtnArticle.extraction.source, 'site-dom');
  assert.equal(cgtnArticle.extraction.ruleId, 'cgtn');
  assert.equal(cgtnArticle.extraction.methodLabel, '站点专属规则');
  assert.equal(cgtnArticle.title, 'Open-source AI models gain ground in 2026');
  assert.equal(cgtnArticle.siteName, 'CGTN');
  assert.equal(cgtnArticle.section, 'Technology');
  assert.equal(cgtnArticle.stats.paragraphs, 7);
  const cgtnImages = cgtnArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(cgtnImages.length, 2, '两张正文图片都应保留');
  assert.ok(cgtnImages[0].src.endsWith('/img/photo.png'));
  assert.equal(cgtnImages[0].caption, 'A developer tests an open-source AI model at a lab in Beijing. /CFP');
  assert.ok(cgtnImages[1].src.endsWith('/img/hero.png'));
  assert.equal(cgtnImages[1].caption, 'Visitors try a robot dog at a technology expo in Shanghai. /Xinhua');
  assert.ok(hasText(cgtnArticle, 'CGTN_P1'));
  assert.ok(hasText(cgtnArticle, 'CGTN_P4'));
  assert.ok(hasText(cgtnArticle, 'CGTN_P5'));
  assert.ok(hasText(cgtnArticle, 'CGTN_P7'));
  assert.ok(!hasText(cgtnArticle, 'CHINA NEWS'), '不应包含订阅推广');
  assert.ok(!hasText(cgtnArticle, 'Keep up to date'), '不应包含订阅推广');
  assert.ok(!hasText(cgtnArticle, 'RELATED_NOISE'), '不应包含相关推荐');
  assert.ok(!hasText(cgtnArticle, 'All rights reserved'), '不应包含页脚版权');
  assert.deepEqual(cgtnArticle.extraction.warnings, []);
  await closeTarget(cgtnPage.targetId);

  step('A11 · China Daily 风格：正文在 .Artical_Content#Content 中');
  const chinaDailyPage = await openPage(`https://www.chinadaily.com.cn:${port}/chinadaily`, { label: 'chinadaily-extract' });
  await injectEngine(chinaDailyPage);
  const chinaDailyArticle = await extractOn(chinaDailyPage);
  info(summarize(chinaDailyArticle));
  assert.equal(chinaDailyArticle.ok, true);
  assert.equal(chinaDailyArticle.extraction.source, 'site-dom');
  assert.equal(chinaDailyArticle.extraction.ruleId, 'chinadaily');
  assert.equal(chinaDailyArticle.extraction.methodLabel, '站点专属规则');
  assert.equal(chinaDailyArticle.title, 'Cultural tourism gains momentum across China');
  assert.equal(chinaDailyArticle.siteName, 'China Daily');
  assert.equal(chinaDailyArticle.byline, 'GENG FEIFEI');
  assert.ok(hasText(chinaDailyArticle, 'CHINADAILY_P1'));
  assert.ok(hasText(chinaDailyArticle, 'CHINADAILY_P3'));
  assert.ok(!hasText(chinaDailyArticle, 'RELATED_NOISE'), '不应包含相关推荐');
  assert.ok(!hasText(chinaDailyArticle, 'All rights reserved'), '不应包含页脚版权');
  assert.ok(chinaDailyArticle.stats.paragraphs >= 3);
  await closeTarget(chinaDailyPage.targetId);

  step('A12 · Global Times 风格：.article_content 中用 <br><br> 分段');
  const globalTimesPage = await openPage(`https://www.globaltimes.cn:${port}/globaltimes`, { label: 'globaltimes-extract' });
  await injectEngine(globalTimesPage);
  const globalTimesArticle = await extractOn(globalTimesPage);
  info(summarize(globalTimesArticle));
  assert.equal(globalTimesArticle.ok, true);
  assert.equal(globalTimesArticle.extraction.source, 'site-dom');
  assert.equal(globalTimesArticle.extraction.ruleId, 'globaltimes');
  assert.equal(globalTimesArticle.extraction.methodLabel, '站点专属规则');
  assert.equal(globalTimesArticle.title, 'Expert warns of wider regional fallout');
  assert.equal(globalTimesArticle.siteName, 'Global Times');
  assert.equal(globalTimesArticle.byline, 'Xia Wenxin');
  const globalTimesParagraphs = globalTimesArticle.blocks.filter((b) => b.type === 'paragraph').map((b) => b.text);
  for (const marker of ['GLOBALTIMES_P1', 'GLOBALTIMES_P2', 'GLOBALTIMES_P3']) {
    const matched = globalTimesParagraphs.filter((text) => text.includes(marker));
    assert.equal(matched.length, 1, `${marker} 应单独成段`);
  }
  assert.ok(!hasText(globalTimesArticle, 'RELATED_NOISE'), '不应包含相关推荐');
  assert.ok(!globalTimesParagraphs.some((text) => /^Global Times$/.test(text)), '文末单独的 Global Times 署名行应被清理');
  await closeTarget(globalTimesPage.targetId);

  step('A13 · 卫报真实结构：只解析 .article-body-commercial-selector，过滤新闻邮件与主题/分享/作者简介');
  const guardianPage = await openPage(`https://www.theguardian.com:${sitePort}/guardian-article`, { label: 'guardian-article-extract' });
  await injectEngine(guardianPage);
  const guardianArticle = await extractOn(guardianPage);
  info(summarize(guardianArticle));
  assert.equal(guardianArticle.ok, true);
  assert.equal(guardianArticle.extraction.source, 'site-dom');
  assert.equal(guardianArticle.extraction.ruleId, 'guardian');
  assert.equal(guardianArticle.extraction.methodDetail, 'The Guardian · .article-body-commercial-selector 正文块');
  assert.equal(guardianArticle.title, 'How cities are redesigning the morning commute');
  assert.equal(guardianArticle.byline, 'Alex Example');
  assert.equal(guardianArticle.siteName, 'The Guardian');
  assert.equal(guardianArticle.section, 'Cities');
  assert.equal(guardianArticle.stats.paragraphs, 4);
  assert.ok(guardianArticle.blocks.some((b) => b.type === 'heading' && b.text.includes('GUARDIAN_H2')));
  assert.ok(guardianArticle.blocks.some((b) => b.type === 'quote' && b.text.includes('GUARDIAN_QUOTE')));
  const guardianImages = guardianArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(guardianImages.length, 1);
  assert.ok(guardianImages[0].caption.includes('GUARDIAN_CAPTION'));
  assert.ok(!hasText(guardianArticle, 'View image in fullscreen'), '图片放大按钮文字不应进入正文');
  for (const noise of ['GUARDIAN_NEWSLETTER_NOISE', 'GUARDIAN_SHARE_ISLAND_NOISE', 'Explore more on these topics', 'Reuse this content', 'is a Guardian foreign affairs commentator']) {
    assert.ok(!hasText(guardianArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(guardianArticle.extraction.warnings, []);
  assert.equal(guardianArticle.extraction.confidence, 'high');
  await closeTarget(guardianPage.targetId);

  step('A14 · 内置站点禁用统一引擎：卫报页面缺少专属正文容器时不得回退到 JSON-LD/通用 DOM/摘要');
  const guardianTrapPage = await openPage(`https://www.theguardian.com:${sitePort}/guardian-fallback-trap`, { label: 'guardian-fallback-trap' });
  await injectEngine(guardianTrapPage);
  const guardianTrap = await extractOn(guardianTrapPage);
  info(summarize(guardianTrap));
  assert.equal(guardianTrap.ok, false);
  assert.equal(guardianTrap.blocks.length, 0);
  assert.equal(guardianTrap.extraction.ruleId, 'guardian');
  assert.equal(guardianTrap.extraction.source, 'none');
  assert.equal(guardianTrap.extraction.confidence, 'low');
  assert.ok(guardianTrap.extraction.warnings.some((w) => w.code === 'no-content'));
  assert.ok(!hasText(guardianTrap, 'GUARDIAN_TRAP_JSONLD_NOISE'));
  assert.ok(!hasText(guardianTrap, 'GUARDIAN_TRAP_GENERIC_NOISE'));
  await closeTarget(guardianTrapPage.targetId);

  step('A15 · 美联社真实结构：只解析 .RichTextStoryBody，过滤 Infobox、相关阅读、广告与资助说明');
  const apPage = await openPage(`https://apnews.com:${sitePort}/apnews-article`, { label: 'apnews-article-extract' });
  await injectEngine(apPage);
  const apArticle = await extractOn(apPage);
  info(summarize(apArticle));
  assert.equal(apArticle.ok, true);
  assert.equal(apArticle.extraction.source, 'site-dom');
  assert.equal(apArticle.extraction.ruleId, 'apnews');
  assert.equal(apArticle.extraction.methodDetail, 'AP News · .RichTextStoryBody 正文块');
  assert.equal(apArticle.title, 'Storm prompts widespread travel warnings');
  assert.equal(apArticle.byline, 'Cara Test');
  assert.equal(apArticle.siteName, 'AP News');
  assert.equal(apArticle.section, 'Weather');
  assert.equal(apArticle.stats.paragraphs, 4);
  assert.ok(apArticle.blocks.some((b) => b.type === 'heading' && b.text.includes('AP_H2')));
  for (const noise of ['Follow live updates', 'AP_AD_NOISE', 'AP_RELATED_NOISE', 'AP_FUNDING_NOISE', 'AP_RELATED_LINE_NOISE', 'AP_SIDEBAR_NOISE']) {
    assert.ok(!hasText(apArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(apArticle.extraction.warnings, []);
  assert.notEqual(apArticle.extraction.confidence, 'low');
  await closeTarget(apPage.targetId);

  step('A16 · CNBC 真实结构：只解析 .ArticleBody-articleBody，保留图片/图注并清理行情、新闻邮件与导流块');
  const cnbcPage = await openPage(`https://www.cnbc.com:${sitePort}/cnbc-article`, { label: 'cnbc-article-extract' });
  await injectEngine(cnbcPage);
  const cnbcArticle = await extractOn(cnbcPage);
  info(summarize(cnbcArticle));
  assert.equal(cnbcArticle.ok, true);
  assert.equal(cnbcArticle.extraction.source, 'site-dom');
  assert.equal(cnbcArticle.extraction.ruleId, 'cnbc');
  assert.equal(cnbcArticle.extraction.methodDetail, 'CNBC · .ArticleBody-articleBody 正文块');
  assert.equal(cnbcArticle.title, 'Housing market faces a cooler spring');
  assert.equal(cnbcArticle.byline, 'Diana Test');
  assert.equal(cnbcArticle.siteName, 'CNBC');
  assert.equal(cnbcArticle.stats.paragraphs, 3);
  assert.ok(cnbcArticle.blocks.some((b) => b.type === 'heading' && b.text.includes('CNBC_H2')));
  const cnbcImages = cnbcArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(cnbcImages.length, 1, '带图片的正文图应保留，懒加载占位图不应生成图片块');
  assert.ok(cnbcImages[0].caption.includes('CNBC_IMAGE_CAPTION'));
  assert.ok(cnbcImages[0].caption.includes('Test Credit'));
  for (const noise of ['CNBC_SHARE_NOISE', 'In this article', 'CREATE FREE ACCOUNT', 'CNBC_NEWSLETTER_INTRO_NOISE', 'CNBC_LAZY_CAPTION_NOISE', 'CNBC_RELATED_NOISE', 'CNBC_AD_NOISE', 'CNBC_PREFERRED_NOISE', 'Choose CNBC as your preferred source']) {
    assert.ok(!hasText(cnbcArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(cnbcArticle.extraction.warnings, []);
  assert.notEqual(cnbcArticle.extraction.confidence, 'low');
  await closeTarget(cnbcPage.targetId);

  step('A17 · 法新社真实结构：只解析 .afp-story-page__body，并把 AFP 小标题转为标题');
  const afpPage = await openPage(`https://www.afp.com:${sitePort}/afp-article`, { label: 'afp-article-extract' });
  await injectEngine(afpPage);
  const afpArticle = await extractOn(afpPage);
  info(summarize(afpArticle));
  assert.equal(afpArticle.ok, true);
  assert.equal(afpArticle.extraction.source, 'site-dom');
  assert.equal(afpArticle.extraction.ruleId, 'afp');
  assert.equal(afpArticle.extraction.methodDetail, 'AFP · .afp-story-page__body 正文块');
  assert.equal(afpArticle.title, 'Carmaker reports record deliveries');
  assert.equal(afpArticle.siteName, 'AFP');
  assert.equal(afpArticle.stats.paragraphs, 3);
  const afpHeadings = afpArticle.blocks.filter((b) => b.type === 'heading');
  assert.equal(afpHeadings.length, 1);
  assert.equal(afpHeadings[0].text, 'A new chapter');
  assert.ok(!hasText(afpArticle, 'AFP_RELATED_NOISE'));
  assert.deepEqual(afpArticle.extraction.warnings, []);
  assert.notEqual(afpArticle.extraction.confidence, 'low');
  await closeTarget(afpPage.targetId);

  step('A18 · CBC News 真实结构：只解析 .story，保留列表/图片图注并把粗体小标题转为标题');
  const cbcPage = await openPage(`https://www.cbc.ca:${sitePort}/cbc-article`, { label: 'cbc-article-extract' });
  await injectEngine(cbcPage);
  const cbcArticle = await extractOn(cbcPage);
  info(summarize(cbcArticle));
  assert.equal(cbcArticle.ok, true);
  assert.equal(cbcArticle.extraction.source, 'site-dom');
  assert.equal(cbcArticle.extraction.ruleId, 'cbc');
  assert.equal(cbcArticle.extraction.methodDetail, 'CBC News · .story 正文块');
  assert.equal(cbcArticle.title, 'Tax changes to watch in 2027');
  assert.equal(cbcArticle.byline, 'Peter Test');
  assert.equal(cbcArticle.siteName, 'CBC News');
  assert.equal(cbcArticle.stats.paragraphs, 4);
  const cbcHeadings = cbcArticle.blocks.filter((b) => b.type === 'heading').map((b) => b.text);
  assert.ok(cbcHeadings.some((t) => t.includes('CBC_H2')));
  assert.ok(cbcHeadings.includes('Filing date'), '只含 <strong> 的短段落应转为小标题');
  const cbcImages = cbcArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(cbcImages.length, 1);
  assert.ok(cbcImages[0].caption.includes('CBC_IMAGE_CAPTION'));
  const cbcList = cbcArticle.blocks.find((b) => b.type === 'list');
  assert.ok(cbcList && cbcList.items.length === 2);
  for (const noise of ['CBC_AD_NOISE', 'CBC_RELATED_NOISE', 'CBC_AUTHOR_NOISE', 'With files from', 'CBC_FOOTER_NOISE']) {
    assert.ok(!hasText(cbcArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(cbcArticle.extraction.warnings, []);
  assert.notEqual(cbcArticle.extraction.confidence, 'low');
  await closeTarget(cbcPage.targetId);

  step('A19 · 国家邮报真实结构：优先读取页面内嵌的 .pmd-paywall-full-text 全文并清理推荐/作者简介');
  const npPage = await openPage(`https://nationalpost.com:${sitePort}/nationalpost-article`, { label: 'nationalpost-article-extract' });
  await injectEngine(npPage);
  const npArticle = await extractOn(npPage);
  info(summarize(npArticle));
  assert.equal(npArticle.ok, true);
  assert.equal(npArticle.extraction.source, 'site-dom');
  assert.equal(npArticle.extraction.ruleId, 'nationalpost');
  assert.equal(npArticle.extraction.methodDetail, 'National Post · .pmd-paywall-full-text 正文块');
  assert.equal(npArticle.title, 'Province outlines new plan for hospitals');
  assert.equal(npArticle.byline, 'Jordan Test');
  assert.equal(npArticle.siteName, 'National Post');
  assert.equal(npArticle.stats.paragraphs, 3);
  assert.equal(npArticle.blocks.filter((b) => b.type === 'heading').length, 1);
  assert.ok(hasText(npArticle, 'NP_P1'));
  assert.ok(hasText(npArticle, 'NP_P3'));
  assert.ok(!hasText(npArticle, 'NP_PREVIEW_P1'), '已有隐藏全文时不应只取试读段落');
  for (const noise of ['NP_RECOMMENDED_NOISE', 'NP_GOOGLE_NOISE', 'NP_AUTHOR_BIO_NOISE', 'Take control of your search results', 'Recommended']) {
    assert.ok(!hasText(npArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(npArticle.extraction.warnings, []);
  assert.notEqual(npArticle.extraction.confidence, 'low');
  await closeTarget(npPage.targetId);

  step('A20 · 国家邮报截断试读：只提取已下发试读并明确提示全文未下发');
  const npTrimmedPage = await openPage(`https://nationalpost.com:${sitePort}/nationalpost-trimmed`, { label: 'nationalpost-trimmed-extract' });
  await injectEngine(npTrimmedPage);
  const npTrimmed = await extractOn(npTrimmedPage);
  info(summarize(npTrimmed));
  assert.equal(npTrimmed.ok, true);
  assert.equal(npTrimmed.extraction.ruleId, 'nationalpost');
  assert.equal(npTrimmed.extraction.methodDetail, 'National Post · .article-content__content-group 试读片段');
  assert.equal(npTrimmed.stats.paragraphs, 1);
  assert.ok(hasText(npTrimmed, 'NP_TRIM_P1'));
  assert.ok(!npTrimmed.blocks.some((b) => b.type === 'paragraph' && /^The$/.test(b.text)), '截断的悬空段落不应进入正文');
  const npTrimHint = npTrimmed.extraction.warnings.find((w) => w.code === 'paywall-hint');
  assert.ok(npTrimHint && npTrimHint.text.includes('试读片段') && npTrimHint.text.includes('国家邮报'));
  assert.equal(npTrimmed.extraction.confidence, 'low');
  await closeTarget(npTrimmedPage.targetId);

  step('A21 · 多伦多星报真实结构：只解析 #article-body，保留订阅后段落并清理内嵌推荐/广告/署名');
  const starPage = await openPage(`https://www.thestar.com:${sitePort}/thestar-article`, { label: 'thestar-article-extract' });
  await injectEngine(starPage);
  const starArticle = await extractOn(starPage);
  info(summarize(starArticle));
  assert.equal(starArticle.ok, true);
  assert.equal(starArticle.extraction.source, 'site-dom');
  assert.equal(starArticle.extraction.ruleId, 'thestar');
  assert.equal(starArticle.extraction.methodDetail, 'Toronto Star · #article-body 正文块');
  assert.equal(starArticle.title, 'Mayor calls for ceasefire after strikes');
  assert.equal(starArticle.byline, 'Adshayah Test');
  assert.equal(starArticle.siteName, 'Toronto Star');
  assert.equal(starArticle.stats.paragraphs, 4);
  for (const marker of ['TS_P1', 'TS_P2', 'TS_P3', 'TS_P4']) {
    assert.ok(hasText(starArticle, marker), `缺少正文段落：${marker}`);
  }
  for (const noise of ['TS_RELATED_NOISE', 'TS_AD_LABEL_NOISE', 'TS_SIDEBAR_NOISE', 'With files from', 'TS_FOOTER_NOISE']) {
    assert.ok(!hasText(starArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(starArticle.extraction.warnings, []);
  assert.notEqual(starArticle.extraction.confidence, 'low');
  await closeTarget(starPage.targetId);

  step('A22 · 天空新闻真实结构：只解析 .sdc-article-body，转换图片组件并清理广告/推荐/新闻邮件/导流');
  const skyPage = await openPage(`https://news.sky.com:${sitePort}/skynews-article`, { label: 'skynews-article-extract' });
  await injectEngine(skyPage);
  const skyArticle = await extractOn(skyPage);
  info(summarize(skyArticle));
  assert.equal(skyArticle.ok, true);
  assert.equal(skyArticle.extraction.source, 'site-dom');
  assert.equal(skyArticle.extraction.ruleId, 'skynewsuk');
  assert.equal(skyArticle.extraction.methodDetail, 'Sky News · .sdc-article-body 正文块');
  assert.equal(skyArticle.title, 'Stocks slip as investors weigh central bank outlook');
  assert.equal(skyArticle.byline, 'Sky Test');
  assert.equal(skyArticle.siteName, 'Sky News');
  assert.equal(skyArticle.stats.paragraphs, 3);
  assert.ok(skyArticle.blocks.some((b) => b.type === 'heading' && b.text.includes('SKY_H2')));
  const skyImages = skyArticle.blocks.filter((b) => b.type === 'image');
  assert.equal(skyImages.length, 2);
  assert.ok(skyImages[0].caption.includes('SKY_IMAGE_CAPTION'));
  assert.ok(skyImages[1].caption.includes('SKY_IMAGE2_CAPTION'));
  for (const noise of ['SKY_AD_NOISE', 'SKY_RELATED_NOISE', 'SKY_NEWSLETTER_NOISE', 'SKY_ASIDE_NOISE', 'SKY_PROMO_NOISE', 'SKY_READMORE_NOISE', 'SKY_FOOTER_NOISE']) {
    assert.ok(!hasText(skyArticle, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(skyArticle.extraction.warnings, []);
  await closeTarget(skyPage.targetId);

  step('A23 · 华尔街日报无 __NEXT_DATA__：仍从专属 DOM 正文容器提取，过滤视频说明/广告/推荐/付费墙');
  const wsjDomOnlyPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-dom-only`, { label: 'wsj-dom-only-extract' });
  await injectEngine(wsjDomOnlyPage);
  const wsjDomOnly = await extractOn(wsjDomOnlyPage);
  info(summarize(wsjDomOnly));
  assert.equal(wsjDomOnly.ok, true);
  assert.equal(wsjDomOnly.extraction.source, 'site-dom');
  assert.equal(wsjDomOnly.extraction.ruleId, 'wsj');
  assert.equal(wsjDomOnly.extraction.methodDetail, 'The Wall Street Journal · 页面正文容器');
  assert.equal(wsjDomOnly.title, 'Factories rethink the winter supply chain');
  assert.equal(wsjDomOnly.byline, 'Rebecca Test');
  assert.equal(wsjDomOnly.siteName, 'The Wall Street Journal');
  assert.equal(wsjDomOnly.section, 'Business');
  assert.equal(wsjDomOnly.stats.paragraphs, 3);
  assert.ok(wsjDomOnly.blocks.some((b) => b.type === 'heading' && b.text.includes('WSJ_DOM_ONLY_H2')));
  assert.ok(wsjDomOnly.blocks.some((b) => b.type === 'quote' && b.text.includes('WSJ_DOM_ONLY_QUOTE')));
  const wsjDomList = wsjDomOnly.blocks.find((b) => b.type === 'list');
  assert.ok(wsjDomList && wsjDomList.items.length === 2);
  const wsjDomImages = wsjDomOnly.blocks.filter((b) => b.type === 'image');
  assert.equal(wsjDomImages.length, 1);
  assert.ok(wsjDomImages[0].caption.includes('WSJ_DOM_ONLY_CAPTION'));
  for (const noise of ['WSJ_VIDEO_CAPTION_NOISE', 'WSJ_DOM_RELATED_NOISE', 'WSJ_PAYWALL_NOISE', 'Continue reading your article', 'Save', 'Share']) {
    assert.ok(!hasText(wsjDomOnly, noise), `非正文内容不应进入正文：${noise}`);
  }
  assert.deepEqual(wsjDomOnly.extraction.warnings, []);
  assert.notEqual(wsjDomOnly.extraction.confidence, 'low');
  await closeTarget(wsjDomOnlyPage.targetId);

  step('A24 · 华尔街日报改版 DOM：没有 data-type="paragraph" 时只解析专属正文容器');
  const wsjPlainPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-plain-dom`, { label: 'wsj-plain-dom-extract' });
  await injectEngine(wsjPlainPage);
  const wsjPlain = await extractOn(wsjPlainPage);
  info(summarize(wsjPlain));
  assert.equal(wsjPlain.ok, true);
  assert.equal(wsjPlain.extraction.source, 'site-dom');
  assert.equal(wsjPlain.extraction.ruleId, 'wsj');
  assert.equal(wsjPlain.extraction.methodDetail, 'The Wall Street Journal · 页面正文容器');
  assert.equal(wsjPlain.title, 'Retailers trim holiday discounts');
  assert.equal(wsjPlain.byline, 'Jane Test');
  assert.equal(wsjPlain.stats.paragraphs, 2);
  assert.ok(wsjPlain.blocks.some((b) => b.type === 'heading' && b.text.includes('WSJ_PLAIN_H2')));
  const wsjPlainImages = wsjPlain.blocks.filter((b) => b.type === 'image');
  assert.equal(wsjPlainImages.length, 1);
  assert.ok(wsjPlainImages[0].caption.includes('WSJ_PLAIN_CAPTION'));
  assert.ok(hasText(wsjPlain, 'WSJ_PLAIN_P1'));
  assert.ok(hasText(wsjPlain, 'WSJ_PLAIN_P2'));
  assert.ok(!hasText(wsjPlain, 'WSJ_PLAIN_RELATED_NOISE'));
  assert.deepEqual(wsjPlain.extraction.warnings, []);
  await closeTarget(wsjPlainPage.targetId);

  step('A25 · 华尔街日报仅 JSON-LD：专属提取器兜底读取 articleBody，仍不使用统一引擎');
  const wsjLdPage = await openPage(`https://www.wsj.com:${sitePort}/wsj-jsonld-only`, { label: 'wsj-jsonld-only-extract' });
  await injectEngine(wsjLdPage);
  const wsjLd = await extractOn(wsjLdPage);
  info(summarize(wsjLd));
  assert.equal(wsjLd.ok, true);
  assert.equal(wsjLd.extraction.source, 'site-dom');
  assert.equal(wsjLd.extraction.ruleId, 'wsj');
  assert.equal(wsjLd.extraction.methodDetail, 'The Wall Street Journal · JSON-LD articleBody');
  assert.equal(wsjLd.title, 'Ports test new inspection rules');
  assert.equal(wsjLd.stats.paragraphs, 2);
  assert.ok(hasText(wsjLd, 'WSJ_JSONLD_P1'));
  assert.ok(hasText(wsjLd, 'WSJ_JSONLD_P2'));
  assert.ok(!hasText(wsjLd, 'WSJ_JSONLD_DOM_SHORT'));
  assert.deepEqual(wsjLd.extraction.warnings, []);
  await closeTarget(wsjLdPage.targetId);

  /* ================================================================ */
  /* B. 真实弹窗与阅读视图                                             */
  /* ================================================================ */

  step('B1 · 真实弹窗：经济学人页面 → 阅读视图');
  const readerFlowPage = await openPage(economistUrl, { label: 'economist-popup' });
  await activateTarget(readerFlowPage.targetId);
  const popup = await openPopupForActiveTab();
  const popupSize = await popup.eval('({ w: innerWidth, h: innerHeight })');
  info(`弹窗尺寸：${popupSize.w}×${popupSize.h}`);
  assert.ok((await popup.eval("document.getElementById('siteName').textContent")).includes('经济学人'));
  assert.ok((await popup.eval("document.getElementById('siteName').textContent")).includes('The Economist'));
  assert.equal(await popup.eval("document.getElementById('ruleBadge').textContent"), '专属规则');
  assert.ok((await popup.eval("document.getElementById('pageTitle').textContent")).includes('Why the world is rereading the news'));
  assert.equal(await popup.eval("document.getElementById('btnReader').disabled"), false);
  assert.equal(await popup.eval("document.getElementById('notice').hidden"), true);
  assert.ok((await popup.eval("document.getElementById('footerText').textContent")).includes('32 个站点规则'));
  const popupFont = await popup.eval('getComputedStyle(document.body).fontFamily');
  assert.ok(/Georgia/.test(popupFont) && /Microsoft YaHei/.test(popupFont), `弹窗字体应包含 Georgia 与微软雅黑：${popupFont}`);
  await setColorScheme(popup, 'light');
  await tryCaptureScreenshot(popup, 'popup-economist.png');
  await setColorScheme(popup, 'dark');
  await tryCaptureScreenshot(popup, 'popup-economist-dark.png');
  await setColorScheme(popup, 'light');

  const openedReader = await openReaderFromPopup(readerFlowPage, popup);
  const reader = openedReader.reader;
  await waitForPopupClosed(openedReader.popup);
  info('阅读视图已打开');
  const readerFonts = await reader.eval(`(() => ({
    body: getComputedStyle(document.getElementById('body')).fontFamily,
    title: getComputedStyle(document.getElementById('title')).fontFamily,
    ui: getComputedStyle(document.querySelector('.tool')).fontFamily,
    georgiaReady: document.fonts.check('19px "Georgia"'),
    yaheiReady: document.fonts.check('19px "Microsoft YaHei"')
  }))()`);
  info(`阅读视图正文/标题字体：${readerFonts.body}`);
  ['body', 'title', 'ui'].forEach((key) => {
    assert.ok(/Georgia/.test(readerFonts[key]) && /Microsoft YaHei/.test(readerFonts[key]), `${key} 字体栈应包含 Georgia 与微软雅黑：${readerFonts[key]}`);
  });
  assert.equal(readerFonts.georgiaReady, true, '系统应安装 Georgia');
  assert.equal(readerFonts.yaheiReady, true, '系统应安装 Microsoft YaHei');
  assert.ok((await reader.eval('document.title')).endsWith(' · 阅页'));
  assert.equal(await reader.eval("document.getElementById('title').textContent"), 'Why the world is rereading the news');
  assert.equal(await reader.eval("document.getElementById('sourceBadge').textContent"), 'The Economist');
  assert.equal(await reader.eval("document.getElementById('section').textContent"), 'International');
  assert.equal(await reader.eval("document.getElementById('byline').textContent"), 'By A. Correspondent');
  assert.ok((await reader.eval("document.getElementById('pubdate').textContent")).includes('2026'));
  assert.equal(await reader.eval("document.getElementById('readtime').hidden"), false);
  assert.equal(await reader.eval("document.getElementById('hero').hidden"), false);
  assert.equal(await reader.eval("document.getElementById('heroImg').naturalWidth"), 1200);
  if (!(await reader.eval("document.getElementById('warningBox').hidden"))) {
    info(`意外的阅读提示：${JSON.stringify(await reader.eval("Array.from(document.querySelectorAll('#warningList li')).map((li) => li.textContent)"))}`);
  }
  assert.equal(await reader.eval("document.getElementById('warningBox').hidden"), true);
  assert.equal(await reader.eval("document.getElementById('methodLabel').textContent"), '站点专属规则');
  assert.ok((await reader.eval("document.getElementById('statsLine').textContent")).includes('词'));
  assert.equal(await reader.eval("document.querySelectorAll('#body > p').length") >= 9, true);
  assert.ok((await reader.eval("document.getElementById('body').textContent")).includes('The oldest tools of the trade remain the most powerful'));
  assert.ok((await reader.eval("document.getElementById('body').textContent")).includes('The hidden epilogue adds one more quiet observation'));
  assert.equal(await reader.eval("document.querySelector('#body .drop-cap') !== null"), true);
  assert.equal(await reader.eval("document.getElementById('btnOriginal').href"), economistUrl);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'paper');
  await captureScreenshot(reader, 'reader-paper.png');

  info('切换主题与字号');
  await clickIn(reader, '#btnTheme');
  await sleep(320);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'sepia');
  await reader.eval("document.getElementById('toast').classList.remove('is-visible'); true");
  await sleep(120);
  await captureScreenshot(reader, 'reader-sepia.png');
  await clickIn(reader, '#btnTheme');
  await sleep(320);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'night');
  const nightFontSelect = await reader.eval(`(() => {
    const sel = document.getElementById('fontSelect');
    const opt = sel.options[0];
    return {
      optionBg: getComputedStyle(opt).backgroundColor,
      optionColor: getComputedStyle(opt).color,
      selectBg: getComputedStyle(sel).backgroundColor
    };
  })()`);
  info(`夜间主题字体下拉配色 => ${JSON.stringify(nightFontSelect)}`);
  assert.equal(nightFontSelect.optionBg, 'rgb(21, 27, 36)', '夜间主题下字体下拉选项应为深色背景');
  assert.equal(nightFontSelect.optionColor, 'rgb(229, 230, 226)', '夜间主题下字体下拉选项应为浅色文字');
  await reader.eval("document.getElementById('toast').classList.remove('is-visible'); true");
  await sleep(120);
  await captureScreenshot(reader, 'reader-night.png');
  await clickIn(reader, '#btnTheme');
  await sleep(320);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'paper');

  info('版心宽度：默认更宽，并可在 窄 / 标准 / 宽 / 超宽 之间循环切换');
  // 超宽版心（1500px）需要更宽的视口才能完整展示
  await reader.send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  const widthMetrics = function () {
    return reader.eval(`(() => {
      const p = document.querySelector('#body > p:not(.drop-cap)') || document.querySelector('#body > p');
      return {
        width: document.documentElement.dataset.width,
        label: document.getElementById('widthLabel').textContent,
        sheet: Math.round(document.getElementById('article').getBoundingClientRect().width),
        text: Math.round(p.getBoundingClientRect().width)
      };
    })()`);
  };
  const initialWidth = await widthMetrics();
  info(`标准版心 => ${JSON.stringify(initialWidth)}`);
  assert.equal(initialWidth.width, 'standard');
  assert.equal(initialWidth.label, '标准');
  assert.ok(initialWidth.sheet >= 1070 && initialWidth.sheet <= 1090, `标准版心纸张宽度应在 1070–1090px 之间，实际 ${initialWidth.sheet}`);
  assert.ok(initialWidth.text >= 975 && initialWidth.text <= 1000, `标准版心正文行宽应在 975–1000px 之间，实际 ${initialWidth.text}`);
  await clickIn(reader, '#btnWidth');
  await sleep(180);
  const wideMetrics = await widthMetrics();
  info(`宽版心 => ${JSON.stringify(wideMetrics)}`);
  assert.equal(wideMetrics.width, 'wide');
  assert.equal(wideMetrics.label, '宽');
  assert.ok(wideMetrics.sheet >= initialWidth.sheet + 150, '宽版心应明显更宽');
  assert.ok(wideMetrics.text >= initialWidth.text + 150, '宽版心正文行宽应明显增加');
  await reader.eval("document.getElementById('toast').classList.remove('is-visible'); true");
  await clickIn(reader, '#btnWidth');
  await sleep(180);
  const ultraWideMetrics = await widthMetrics();
  info(`超宽版心 => ${JSON.stringify(ultraWideMetrics)}`);
  assert.equal(ultraWideMetrics.width, 'ultrawide');
  assert.equal(ultraWideMetrics.label, '超宽');
  assert.ok(ultraWideMetrics.sheet >= wideMetrics.sheet + 200, '超宽版心应比宽版心更宽');
  assert.ok(ultraWideMetrics.text >= wideMetrics.text + 200, '超宽版心正文行宽应明显增加');
  assert.ok(ultraWideMetrics.sheet <= 1520, `超宽版心纸张宽度应约为 1500px，实际 ${ultraWideMetrics.sheet}`);
  await reader.eval("document.getElementById('toast').classList.remove('is-visible'); true");
  await clickIn(reader, '#btnWidth');
  await sleep(180);
  const narrowMetrics = await widthMetrics();
  info(`窄版心 => ${JSON.stringify(narrowMetrics)}`);
  assert.equal(narrowMetrics.width, 'narrow');
  assert.equal(narrowMetrics.label, '窄');
  assert.ok(narrowMetrics.sheet <= initialWidth.sheet - 250, '窄版心应明显更窄');
  assert.ok(narrowMetrics.text >= 690 && narrowMetrics.text <= 730, `窄版心应保持 690–730px 的可读行宽，实际 ${narrowMetrics.text}`);
  await clickIn(reader, '#btnWidth');
  await sleep(180);
  const standardAgain = await widthMetrics();
  assert.equal(standardAgain.width, 'standard');
  assert.equal(standardAgain.label, '标准');
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.lineWidth)()"), 'standard');
  await reader.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(150);

  info('阅读字体：10 种字体、下拉选择与 F 键循环切换');
  const fontInfo = await reader.eval(`(() => {
    const select = document.getElementById('fontSelect');
    const labels = Array.from(select.options).map((o) => o.textContent);
    return {
      count: labels.length,
      labels: labels,
      value: select.value,
      body: getComputedStyle(document.getElementById('body')).fontFamily,
      title: getComputedStyle(document.getElementById('title')).fontFamily
    };
  })()`);
  info(`可选字体：${fontInfo.labels.join(' / ')}`);
  assert.equal(fontInfo.count, 10);
  for (const required of ['Calibri', 'Georgia', 'Helvetica', 'Times New Roman', 'Arial']) {
    assert.ok(fontInfo.labels.includes(required), `缺少必备字体：${required}`);
  }
  assert.equal(fontInfo.value, 'georgia');
  assert.ok(/Georgia/.test(fontInfo.body) && /Microsoft YaHei/.test(fontInfo.body));
  assert.ok(/Georgia/.test(fontInfo.title));

  await reader.eval(`(() => {
    const sel = document.getElementById('fontSelect');
    sel.value = 'times-new-roman';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(160);
  const timesFonts = await reader.eval(`({
    body: getComputedStyle(document.getElementById('body')).fontFamily,
    title: getComputedStyle(document.getElementById('title')).fontFamily,
    heading: getComputedStyle(document.querySelector('#body h2')).fontFamily,
    select: document.getElementById('fontSelect').value
  })`);
  assert.equal(timesFonts.select, 'times-new-roman');
  assert.ok(/Times New Roman/.test(timesFonts.body) && /Microsoft YaHei/.test(timesFonts.body));
  assert.ok(/Times New Roman/.test(timesFonts.title), '标题应使用所选字体');
  assert.ok(/Times New Roman/.test(timesFonts.heading), '小标题应使用所选字体');
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.fontFamily)()"), 'times-new-roman');

  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true })); true");
  await sleep(160);
  assert.equal(await reader.eval("document.getElementById('fontSelect').value"), 'arial');
  assert.ok(/Arial/.test(await reader.eval("getComputedStyle(document.getElementById('body')).fontFamily")));
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.fontFamily)()"), 'arial');

  await reader.eval(`(() => {
    const sel = document.getElementById('fontSelect');
    sel.value = 'georgia';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(160);
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.fontFamily)()"), 'georgia');
  assert.ok(/Georgia/.test(await reader.eval("getComputedStyle(document.getElementById('body')).fontFamily")));

  info('显示 / 隐藏图片：顶栏开关与 I 键');
  const imagesInitial = await reader.eval(`(() => ({
    pressed: document.getElementById('btnImages').getAttribute('aria-pressed'),
    label: document.getElementById('imagesLabel').textContent,
    heroHidden: document.getElementById('hero').hidden,
    figures: document.querySelectorAll('#body figure').length
  }))()`);
  assert.equal(imagesInitial.pressed, 'true');
  assert.equal(imagesInitial.label, '有图');
  assert.equal(imagesInitial.heroHidden, false);
  assert.ok(imagesInitial.figures >= 1, '默认应显示正文配图');
  await clickIn(reader, '#btnImages');
  await sleep(160);
  const imagesOff = await reader.eval(`(() => ({
    pressed: document.getElementById('btnImages').getAttribute('aria-pressed'),
    label: document.getElementById('imagesLabel').textContent,
    heroHidden: document.getElementById('hero').hidden,
    figures: document.querySelectorAll('#body figure').length,
    hasOffClass: document.getElementById('btnImages').classList.contains('is-off'),
    toast: document.getElementById('toast').textContent
  }))()`);
  assert.equal(imagesOff.pressed, 'false');
  assert.equal(imagesOff.label, '无图');
  assert.equal(imagesOff.heroHidden, true, '隐藏图片后封面图应隐藏');
  assert.equal(imagesOff.figures, 0, '隐藏图片后正文配图应全部移除');
  assert.equal(imagesOff.hasOffClass, true);
  assert.ok(imagesOff.toast.includes('已隐藏图片'));
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.showImages)()"), false);

  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true })); true");
  await sleep(160);
  const imagesOn = await reader.eval(`(() => ({
    pressed: document.getElementById('btnImages').getAttribute('aria-pressed'),
    label: document.getElementById('imagesLabel').textContent,
    heroHidden: document.getElementById('hero').hidden,
    figures: document.querySelectorAll('#body figure').length,
    heroSrc: document.getElementById('heroImg').getAttribute('src'),
    toast: document.getElementById('toast').textContent
  }))()`);
  assert.equal(imagesOn.pressed, 'true');
  assert.equal(imagesOn.label, '有图');
  assert.equal(imagesOn.heroHidden, false, '重新显示图片后封面图应恢复');
  assert.equal(imagesOn.figures, imagesInitial.figures, '重新显示图片后正文配图应恢复');
  assert.ok(/\/img\/hero\.png$/.test(imagesOn.heroSrc || ''));
  assert.ok(imagesOn.toast.includes('已显示图片'));
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.showImages)()"), true);

  await clickIn(reader, '#btnFontUp');
  await sleep(260);
  assert.equal(await reader.eval("document.documentElement.style.getPropertyValue('--font-size')"), '20px');
  assert.equal(await reader.eval("getComputedStyle(document.getElementById('body')).fontSize"), '20px');
  assert.equal(await reader.eval("document.getElementById('fontValue').textContent"), '20');
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.fontSize)()"), 20);
  await clickIn(reader, '#btnFontDown');
  await sleep(260);
  assert.equal(await reader.eval("document.documentElement.style.getPropertyValue('--font-size')"), '19px');
  assert.equal(await reader.eval("(async () => (await chrome.storage.sync.get('settings')).settings.fontSize)()"), 19);

  info('复制 Markdown 与下载文件');
  await clickIn(reader, '#btnCopy');
  await waitForCondition(
    () => reader.eval("document.getElementById('toast').classList.contains('is-visible') && document.getElementById('toast').textContent.includes('已复制全文')"),
    '复制提示出现'
  );
  const clipboardText = await reader.eval('navigator.clipboard.readText()');
  assert.ok(clipboardText.startsWith('# Why the world is rereading the news'), '剪贴板应为 Markdown 全文');
  assert.ok(clipboardText.includes('## The meter turns'));
  assert.ok(clipboardText.includes('The hidden epilogue adds one more quiet observation'));
  assert.ok(clipboardText.includes('原文：[The Economist]('));

  await clickIn(reader, '#btnDownload');
  const downloaded = await waitForCondition(async () => {
    const files = await readdir(DOWNLOADS);
    const hit = files.find((name) => name.endsWith('.md') && !name.endsWith('.crdownload'));
    return hit || null;
  }, 'Markdown 文件下载完成', { timeout: 8000, interval: 150 });
  const downloadedText = await readFile(path.join(DOWNLOADS, downloaded), 'utf8');
  info(`已下载：${downloaded}（${downloadedText.length} 字符）`);
  assert.equal(downloaded, 'Why-the-world-is-rereading-the-news.md');
  assert.ok(downloadedText.startsWith('# Why the world is rereading the news'));

  info('导出 PDF');
  await clickIn(reader, '#btnPdf');
  const pdfName = await waitForCondition(async () => {
    const files = await readdir(DOWNLOADS);
    const hit = files.find((name) => name.endsWith('.pdf') && !name.endsWith('.crdownload'));
    return hit || null;
  }, 'PDF 文件下载完成', { timeout: 30000, interval: 200 });
  await sleep(300);
  const pdfBytes = await readFile(path.join(DOWNLOADS, pdfName));
  const pdfText = pdfBytes.toString('latin1');
  info(`已下载：${pdfName}（${pdfBytes.length} 字节）`);
  assert.equal(pdfName, 'Why-the-world-is-rereading-the-news.pdf');
  assert.ok(pdfBytes.length > 20000, `PDF 文件过小：${pdfBytes.length}`);
  assert.ok(pdfText.startsWith('%PDF-1.4\n'));
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'));
  const pdfPageCount = Number((pdfText.match(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/) || [])[1] || 0);
  assert.ok(pdfPageCount >= 1, 'PDF 应至少包含 1 页');
  assert.equal((pdfText.match(/\/Type \/Page /g) || []).length, pdfPageCount, '页面对象数应与 Count 一致');
  assert.equal((pdfText.match(/\/Subtype \/Image/g) || []).length, pdfPageCount, '每页应嵌入一张整页图像');
  assert.equal((pdfText.match(/\/Filter \/DCTDecode/g) || []).length, pdfPageCount);
  assert.ok(pdfText.includes('/Width 1588 /Height 2246'), '页面图像应为 2 倍分辨率 A4 画布');
  assert.ok(pdfText.includes('/Title <FEFF'), 'PDF 应写入文章标题元数据');
  let jpegCount = 0;
  for (let i = 0; i < pdfBytes.length - 1; i += 1) {
    if (pdfBytes[i] === 0xFF && pdfBytes[i + 1] === 0xD8) jpegCount += 1;
  }
  assert.ok(jpegCount >= pdfPageCount, '应包含每页的 JPEG 数据');
  const pdfToast = await reader.eval("document.getElementById('toast').textContent");
  assert.ok(pdfToast.includes('已导出 PDF'), `导出完成提示异常：${pdfToast}`);
  assert.ok(!pdfToast.includes('跳过'), `测试图片支持 CORS，不应跳过图片：${pdfToast}`);
  assert.equal(await reader.eval("document.getElementById('btnPdf').disabled"), false);

  info('滚动进度与回到顶部');
  await reader.eval("window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); true");
  await sleep(350);
  const progress = parseFloat(await reader.eval("document.getElementById('progressBar').style.width"));
  info(`滚动到底部时进度：${progress}%`);
  assert.ok(progress > 95, `进度条应接近 100%，实际 ${progress}`);
  assert.equal(await reader.eval("document.getElementById('btnTop').hidden"), false);
  await clickIn(reader, '#btnTop');
  await sleep(900);
  const backTop = await reader.eval('window.scrollY');
  info(`点击回到顶部后 scrollY=${backTop}`);
  assert.ok(backTop < 80, `应回到页面顶部，实际 scrollY=${backTop}`);

  info('键盘快捷键：+ / - / w / t');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.style.getPropertyValue('--font-size')"), '20px');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.style.getPropertyValue('--font-size')"), '19px');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.dataset.width"), 'wide');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.dataset.width"), 'ultrawide');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.dataset.width"), 'narrow');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true })); true");
  await sleep(150);
  assert.equal(await reader.eval("document.documentElement.dataset.width"), 'standard');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true })); true");
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'sepia');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true })); true");
  await sleep(150);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'night');
  await reader.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true })); true");
  await sleep(150);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'paper');
  await closeTarget(reader.targetId);

  step('B2 · 真实弹窗：展开页面正文 → 页面提示条 → 阅读视图');
  const unlockFlowPage = await openPage(`${economistUrl}?unlock=1`, { label: 'economist-popup-unlock' });
  await activateTarget(unlockFlowPage.targetId);
  const popup2 = await openPopupForActiveTab();
  assert.equal(await popup2.eval("document.getElementById('ruleBadge').textContent"), '专属规则');
  await clickIn(popup2, '#btnUnlock');
  await waitForCondition(
    () => popup2.eval("!document.getElementById('notice').hidden && document.getElementById('notice').classList.contains('notice-success') && document.getElementById('notice').textContent.includes('已处理当前页面')"),
    '弹窗展开成功提示',
    { timeout: 8000 }
  );
  const unlockNotice = await popup2.eval("document.getElementById('notice').textContent");
  info(`弹窗提示：${unlockNotice}`);
  assert.ok(unlockNotice.includes('遮挡层'));
  await setColorScheme(popup2, 'light');
  await tryCaptureScreenshot(popup2, 'popup-unlock-success.png');

  await waitForCondition(
    () => unlockFlowPage.eval("!!document.getElementById('newsreader-toast-host') && getComputedStyle(document.getElementById('paywall-modal')).display === 'none'"),
    '页面遮罩隐藏并出现提示条',
    { timeout: 6000 }
  );
  const pageUnlocked = await unlockFlowPage.eval(`(() => {
    const grad = document.querySelector('.paywall-gradient');
    const epi = document.getElementById('hidden-epilogue');
    return {
      gradMaxHeight: getComputedStyle(grad).maxHeight,
      epiHidden: epi.hasAttribute('hidden'),
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      toastText: document.getElementById('newsreader-toast-host').shadowRoot.querySelector('.toast').textContent
    };
  })()`);
  info(`页面状态 => gradient.maxHeight=${pageUnlocked.gradMaxHeight}, body.overflowY=${pageUnlocked.bodyOverflowY}`);
  assert.equal(pageUnlocked.gradMaxHeight, 'none');
  assert.equal(pageUnlocked.epiHidden, false);
  assert.notEqual(pageUnlocked.bodyOverflowY, 'hidden');
  assert.ok(pageUnlocked.toastText.includes('已展开页面正文'));

  const beforeToastReader = new Set((await getTargets()).map((t) => t.targetId));
  await unlockFlowPage.eval("document.getElementById('newsreader-toast-host').shadowRoot.querySelector('.primary').click(); true");
  const reader2 = await waitForNewReader(beforeToastReader);
  info('提示条按钮已打开阅读视图');
  assert.equal(await reader2.eval("document.getElementById('title').textContent"), 'Why the world is rereading the news');
  assert.ok((await reader2.eval("document.getElementById('body').textContent")).includes('The hidden epilogue adds one more quiet observation'));
  assert.equal(await reader2.eval("document.getElementById('warningBox').hidden"), true);
  assert.equal(await reader2.eval("document.documentElement.dataset.theme"), 'paper');
  await closeTarget(reader2.targetId);
  await waitForCondition(
    () => unlockFlowPage.eval("!document.getElementById('newsreader-toast-host')"),
    '提示条在打开阅读视图后消失'
  ).catch(() => {});
  await closeTarget(popup2.targetId);
  await closeTarget(unlockFlowPage.targetId);

  step('B3 · 真实弹窗：复制正文（纯文本）');
  const copyPage = await openPage(`${baseUrl}/jsonld`, { label: 'jsonld-popup-copy' });
  await activateTarget(copyPage.targetId);
  const popup3 = await openPopupForActiveTab();
  assert.equal(await popup3.eval("document.getElementById('ruleBadge').textContent"), '通用引擎');
  assert.equal(await popup3.eval("document.getElementById('siteName').textContent"), '127.0.0.1');
  assert.equal(await popup3.eval("document.getElementById('pageTitle').textContent"), 'Daily Example');
  await clickIn(popup3, '#btnCopy');
  await waitForCondition(
    () => popup3.eval("!document.getElementById('notice').hidden && document.getElementById('notice').classList.contains('notice-success') && document.getElementById('notice').textContent.includes('已复制正文')"),
    '复制成功提示',
    { timeout: 8000 }
  );
  const copyNotice = await popup3.eval("document.getElementById('notice').textContent");
  info(`弹窗提示：${copyNotice}`);
  assert.ok(copyNotice.includes('词'));
  const popupClipboard = (await popup3.eval('navigator.clipboard.readText()')).replace(/\r\n/g, '\n');
  assert.ok(popupClipboard.startsWith('The quiet economics of reading\n\nElena Marsh · December 20, 2026 · 127.0.0.1'), '剪贴板应为纯文本');
  assert.ok(popupClipboard.includes('A good paywall should feel like a door held open'));
  assert.ok(!popupClipboard.startsWith('# '), '弹窗复制应为纯文本而非 Markdown');
  await closeTarget(popup3.targetId);
  await closeTarget(copyPage.targetId);

  step('B4 · 真实弹窗：硬付费墙文章 → 阅读视图显示不完整警告');
  const hardFlowPage = await openPage(`${baseUrl}/hard-paywall`, { label: 'hard-paywall-popup' });
  await activateTarget(hardFlowPage.targetId);
  const popup4 = await openPopupForActiveTab();
  assert.equal(await popup4.eval("document.getElementById('ruleBadge').textContent"), '通用引擎');
  const openedHardReader = await openReaderFromPopup(hardFlowPage, popup4);
  const hardReader = openedHardReader.reader;
  await waitForPopupClosed(openedHardReader.popup);
  assert.equal(await hardReader.eval("document.getElementById('warningBox').hidden"), false);
  const warningTexts = await hardReader.eval("Array.from(document.querySelectorAll('#warningList li')).map((li) => li.textContent)");
  info(`阅读提示：${warningTexts.join(' / ')}`);
  assert.ok(warningTexts.some((t) => t.includes('付费墙')));
  assert.ok(warningTexts.some((t) => t.includes('内容较短')));
  assert.equal(await hardReader.eval("document.getElementById('methodLabel').textContent"), '通用正文识别引擎');
  assert.equal(await hardReader.eval("document.querySelectorAll('#body > p').length"), 2);
  assert.equal(await hardReader.eval("document.getElementById('btnOriginal').href"), `${baseUrl}/hard-paywall`);
  await captureScreenshot(hardReader, 'reader-warning.png');
  await closeTarget(hardReader.targetId);
  await closeTarget(hardFlowPage.targetId);

  step('B5 · 弹窗：不支持的页面应禁用操作并给出说明');
  const unsupported = await openPage(`chrome-extension://${extensionId}/popup/popup.html`, { label: 'popup-unsupported', width: 376, height: 600 });
  await waitForCondition(
    () => unsupported.eval("document.getElementById('siteName').textContent === '当前页面不支持提取'"),
    '不支持页面状态渲染'
  );
  assert.equal(await unsupported.eval("document.getElementById('btnReader').disabled"), true);
  assert.equal(await unsupported.eval("document.getElementById('btnUnlock').disabled"), true);
  assert.equal(await unsupported.eval("document.getElementById('btnCopy').disabled"), true);
  assert.equal(await unsupported.eval("document.getElementById('ruleBadge').textContent"), '不可用');
  assert.equal(await unsupported.eval("document.getElementById('notice').hidden"), false);

  // 内置站点：先选国家，再选新闻平台
  assert.equal(await unsupported.eval("document.getElementById('siteSelect').disabled"), true);
  assert.equal(await unsupported.eval("document.getElementById('countryMenu').hidden"), true);
  assert.deepEqual(
    await unsupported.eval("Array.from(document.querySelectorAll('#countryMenu .site-option')).map((el) => el.querySelector('.site-option-name').textContent + ':' + el.querySelector('.site-option-count').textContent)"),
    ['美国:11 家', '英国:6 家', '加拿大:4 家', '澳大利亚:4 家', '中国:3 家', '中国香港:1 家', '日本:1 家', '法国:1 家', '卡塔尔:1 家']
  );
  await unsupported.eval("document.getElementById('countrySelect').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('countryMenu').hidden && document.getElementById('countrySelect').getAttribute('aria-expanded') === 'true' && document.getElementById('siteMenu').hidden"),
    '第一步展开国家菜单'
  );
  await unsupported.eval("document.querySelector('#countryMenu .site-option[data-id=\"ca\"]').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('siteMenu').hidden && document.getElementById('countryMenu').hidden && document.getElementById('siteSelect').getAttribute('aria-expanded') === 'true'"),
    '选择国家后展开对应新闻平台菜单'
  );
  assert.equal(await unsupported.eval("document.getElementById('countrySelectValue').textContent"), '加拿大');
  assert.equal(await unsupported.eval("document.getElementById('siteSelect').disabled"), false);
  assert.deepEqual(
    await unsupported.eval("Array.from(document.querySelectorAll('#siteMenu .site-option')).map((el) => el.dataset.id)"),
    ['cbc', 'globeandmail', 'nationalpost', 'thestar']
  );
  await unsupported.eval("document.getElementById('countrySelect').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('countryMenu').hidden && document.getElementById('siteMenu').hidden"),
    '重新展开国家菜单'
  );
  assert.equal(await unsupported.eval("document.querySelector('#countryMenu .site-option[data-id=\"ca\"]').getAttribute('aria-selected')"), 'true');
  await unsupported.eval("document.querySelector('#countryMenu .site-option[data-id=\"cn\"]').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('siteMenu').hidden && document.getElementById('countrySelectValue').textContent === '中国'"),
    '切换国家后更新新闻平台菜单'
  );
  assert.deepEqual(
    await unsupported.eval("Array.from(document.querySelectorAll('#siteMenu .site-option')).map((el) => el.dataset.id)"),
    ['cgtn', 'chinadaily', 'globaltimes']
  );
  await unsupported.eval("document.getElementById('countrySelect').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('countryMenu').hidden && document.getElementById('siteMenu').hidden"),
    '再次展开国家菜单'
  );
  await unsupported.eval("document.querySelector('#countryMenu .site-option[data-id=\"hk\"]').click()");
  await waitForCondition(
    () => unsupported.eval("!document.getElementById('siteMenu').hidden && document.getElementById('countrySelectValue').textContent === '中国香港'"),
    '中国香港单独分组并展示其新闻平台'
  );
  assert.deepEqual(
    await unsupported.eval("Array.from(document.querySelectorAll('#siteMenu .site-option')).map((el) => el.dataset.id)"),
    ['scmp']
  );
  await unsupported.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await waitForCondition(
    () => unsupported.eval("document.getElementById('siteMenu').hidden && document.getElementById('countryMenu').hidden && document.getElementById('siteSelect').getAttribute('aria-expanded') === 'false'"),
    'Esc 收起平台菜单'
  );
  await setColorScheme(unsupported, 'light');
  await tryCaptureScreenshot(unsupported, 'popup-unsupported.png');
  await closeTarget(unsupported.targetId);

  /* ================================================================ */
  /* C. 设置页                                                         */
  /* ================================================================ */

  step('C1 · 设置页：初始状态、实时预览与截图');
  const options = await openPage(`chrome-extension://${extensionId}/options/options.html`, { label: 'options', width: 1280, height: 1000 });
  await waitForCondition(
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 32 && document.getElementById('builtinSummary').textContent.includes('32 个') && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
    '设置页初始化',
    { timeout: 8000 }
  );
  assert.equal(await options.eval("document.querySelector('input[name=theme]:checked').value"), 'paper');
  assert.equal(await options.eval("document.getElementById('fontSize').value"), '19');
  assert.equal(await options.eval("document.querySelector('input[name=lineWidth]:checked').value"), 'standard');
  assert.equal(await options.eval("document.getElementById('showImages').checked"), true);
  assert.equal(await options.eval("document.getElementById('customRules').value"), '');
  assert.equal(await options.eval("document.getElementById('preview').dataset.theme"), 'paper');
  assert.equal(await options.eval("document.getElementById('ruleFeedback').textContent"), '未添加自定义规则，将使用内置规则与通用识别引擎。');
  assert.equal(await options.eval("document.querySelectorAll('input[name=lineWidth]').length"), 4);
  assert.equal(await options.eval("document.querySelector('input[name=lineWidth][value=ultrawide]').nextElementSibling.textContent"), '超宽');
  assert.equal(await options.eval("document.querySelectorAll('input[name=fontFamily]').length"), 10);
  assert.equal(await options.eval("document.querySelector('input[name=fontFamily]:checked').value"), 'georgia');
  const optionFontLabels = await options.eval("Array.from(document.querySelectorAll('input[name=fontFamily]')).map((input) => input.nextElementSibling.textContent)");
  for (const required of ['Calibri', 'Georgia', 'Helvetica', 'Times New Roman', 'Arial']) {
    assert.ok(optionFontLabels.includes(required), `设置页缺少字体：${required}`);
  }
  assert.ok(/Georgia/.test(await options.eval("document.getElementById('preview').style.getPropertyValue('--p-font-family')")));
  const optionsFonts = await options.eval(`({
    body: getComputedStyle(document.body).fontFamily,
    previewBody: getComputedStyle(document.querySelector('.preview-body')).fontFamily,
    previewTitle: getComputedStyle(document.querySelector('.preview-title')).fontFamily
  })`);
  ['body', 'previewBody', 'previewTitle'].forEach((key) => {
    assert.ok(/Georgia/.test(optionsFonts[key]) && /Microsoft YaHei/.test(optionsFonts[key]), `设置页 ${key} 字体栈应包含 Georgia 与微软雅黑：${optionsFonts[key]}`);
  });
  assert.equal(await options.eval("document.getElementById('btnSave').disabled"), false);
  assert.ok((await options.eval("document.querySelector('#siteGrid').textContent")).includes('经济学人'));
  assert.ok((await options.eval("document.querySelector('#siteGrid').textContent")).includes('scmp.com'));
  await setColorScheme(options, 'light');
  await captureScreenshot(options, 'options-light.png', { fullPage: true });
  await setColorScheme(options, 'dark');
  await captureScreenshot(options, 'options-dark.png', { fullPage: true });
  await setColorScheme(options, 'light');

  step('C2 · 设置页：表单校验、保存、持久化');
  await options.eval("(() => { document.querySelector('input[name=theme][value=sepia]').click(); return true; })()");
  assert.equal(await options.eval("document.getElementById('preview').dataset.theme"), 'sepia');
  assert.equal(await options.eval("document.getElementById('saveStateText').textContent"), '有未保存的更改');
  assert.equal(await options.eval("document.getElementById('savebar').classList.contains('is-dirty')"), true);

  await options.eval("(() => { const el = document.getElementById('fontSize'); el.value = '22'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
  assert.equal(await options.eval("document.getElementById('fontSizeOut').textContent"), '22 px');
  assert.equal(await options.eval("document.getElementById('preview').style.getPropertyValue('--p-font-size')"), '18px');

  await options.eval("(() => { document.querySelector('input[name=lineWidth][value=ultrawide]').click(); return true; })()");
  assert.equal(await options.eval("document.getElementById('preview').dataset.width"), 'ultrawide');
  await options.eval("(() => { document.querySelector('input[name=lineWidth][value=wide]').click(); return true; })()");
  assert.equal(await options.eval("document.getElementById('preview').dataset.width"), 'wide');

  await options.eval("(() => { document.querySelector('input[name=fontFamily][value=calibri]').click(); return true; })()");
  assert.ok(/Calibri/.test(await options.eval("document.getElementById('preview').style.getPropertyValue('--p-font-family')")));
  assert.equal(await options.eval("getComputedStyle(document.querySelector('.preview-body')).fontFamily").then((v) => /Calibri/.test(v)), true);

  await options.eval("(() => { document.getElementById('showImages').click(); return true; })()");
  assert.equal(await options.eval("document.getElementById('previewPhoto').hidden"), true);

  info('自定义规则：错误行应阻止保存');
  await options.eval(`(() => {
    const ta = document.getElementById('customRules');
    ta.value = 'example.com | .story-body, .post-content\\nbad line\\n';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => options.eval("document.getElementById('ruleFeedback').classList.contains('is-error')"), '规则错误提示');
  const ruleError = await options.eval("document.getElementById('ruleFeedback').textContent");
  info(`规则校验提示：${ruleError}`);
  assert.ok(ruleError.includes('1 处问题') && ruleError.includes('第 2 行'));
  await clickIn(options, '#btnSave');
  await waitForCondition(
    () => options.eval("document.getElementById('toast').classList.contains('is-visible') && document.getElementById('toast').classList.contains('is-error')"),
    '保存被阻止的提示'
  );
  assert.ok((await options.eval("document.getElementById('toast').textContent")).includes('请先修正'));
  let stored = await swEval('chrome.storage.sync.get(null)');
  assert.equal(stored.customRules || '', '', '存在错误时不应写入存储');

  info('修正规则并保存');
  await options.eval(`(() => {
    const ta = document.getElementById('customRules');
    ta.value = 'example.com | .story-body, .post-content\\n127.0.0.1 | .my-custom-body\\n';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => options.eval("document.getElementById('ruleFeedback').classList.contains('is-ok')"), '规则识别成功');
  assert.ok((await options.eval("document.getElementById('ruleFeedback').textContent")).includes('2 条规则'));
  await clickIn(options, '#btnSave');
  await waitForCondition(
    () => options.eval("document.getElementById('toast').classList.contains('is-visible') && !document.getElementById('toast').classList.contains('is-error') && document.getElementById('toast').textContent === '设置已保存'"),
    '保存成功提示'
  );
  assert.equal(await options.eval("document.getElementById('saveStateText').textContent"), '所有更改已保存');
  stored = await swEval('chrome.storage.sync.get(null)');
  info(`已保存设置 => ${JSON.stringify(stored)}`);
  assert.deepEqual(stored.settings, { theme: 'sepia', fontSize: 22, lineWidth: 'wide', showImages: false, fontFamily: 'calibri' });
  assert.equal(stored.customRules, 'example.com | .story-body, .post-content\n127.0.0.1 | .my-custom-body\n');

  info('刷新设置页，验证持久化');
  const reloaded = cdp.once('Page.loadEventFired', { sessionId: options.sessionId, timeout: 20000 });
  await options.send('Page.reload');
  await reloaded;
  await waitForCondition(
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 32 && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
    '设置页重新加载'
  );
  assert.equal(await options.eval("document.querySelector('input[name=theme]:checked').value"), 'sepia');
  assert.equal(await options.eval("document.getElementById('fontSize').value"), '22');
  assert.equal(await options.eval("document.querySelector('input[name=lineWidth]:checked').value"), 'wide');
  assert.equal(await options.eval("document.querySelector('input[name=fontFamily]:checked').value"), 'calibri');
  assert.ok(/Calibri/.test(await options.eval("document.getElementById('preview').style.getPropertyValue('--p-font-family')")));
  assert.equal(await options.eval("document.getElementById('showImages').checked"), false);
  assert.equal(await options.eval("document.getElementById('customRules').value"), 'example.com | .story-body, .post-content\n127.0.0.1 | .my-custom-body\n');
  assert.equal(await options.eval("document.getElementById('preview').dataset.theme"), 'sepia');
  assert.equal(await options.eval("document.getElementById('previewPhoto').hidden"), true);
  assert.equal(await options.eval("document.getElementById('ruleFeedback').classList.contains('is-ok')"), true);

  step('C3 · 已保存的偏好与自定义规则在弹窗 / 阅读视图中生效');
  const customFlowPage = await openPage(`${baseUrl}/custom-rule`, { label: 'custom-rule-popup' });
  await activateTarget(customFlowPage.targetId);
  const popup5 = await openPopupForActiveTab();
  assert.equal(await popup5.eval("document.getElementById('ruleBadge').textContent"), '自定义规则');
  assert.equal(await popup5.eval("document.getElementById('siteName').textContent"), '127.0.0.1');
  const openedCustomReader = await openReaderFromPopup(customFlowPage, popup5);
  const customReader = openedCustomReader.reader;
  await waitForPopupClosed(openedCustomReader.popup);
  assert.equal(await customReader.eval("document.getElementById('methodLabel').textContent"), '自定义站点规则');
  assert.equal(await customReader.eval("document.documentElement.dataset.theme"), 'sepia');
  assert.equal(await customReader.eval("document.documentElement.dataset.width"), 'wide');
  assert.equal(await customReader.eval("document.documentElement.style.getPropertyValue('--font-size')"), '22px');
  const customFonts = await customReader.eval(`({
    body: getComputedStyle(document.getElementById('body')).fontFamily,
    title: getComputedStyle(document.getElementById('title')).fontFamily,
    select: document.getElementById('fontSelect').value
  })`);
  assert.equal(customFonts.select, 'calibri');
  assert.ok(/Calibri/.test(customFonts.body) && /Microsoft YaHei/.test(customFonts.body), `阅读视图正文字体应使用已保存的 Calibri：${customFonts.body}`);
  assert.ok(/Calibri/.test(customFonts.title), `阅读视图标题字体应使用已保存的 Calibri：${customFonts.title}`);
  assert.equal(await customReader.eval("document.getElementById('hero').hidden"), true, '关闭显示图片后不应展示封面图');
  assert.equal(await customReader.eval("document.querySelectorAll('#body figure').length"), 0);
  assert.equal(await customReader.eval("document.getElementById('btnImages').getAttribute('aria-pressed')"), 'false');
  assert.equal(await customReader.eval("document.getElementById('imagesLabel').textContent"), '无图');
  assert.ok((await customReader.eval("document.getElementById('body').textContent")).includes('In a basement two streets behind the station'));
  assert.equal(await customReader.eval("document.getElementById('body').textContent.includes('reading survey was conducted')"), false);
  assert.equal(await customReader.eval("document.querySelectorAll('#body > p').length"), 5);
  await captureScreenshot(customReader, 'reader-custom-sepia.png');
  await closeTarget(customReader.targetId);
  await closeTarget(customFlowPage.targetId);

  step('C4 · 恢复默认设置');
  await activateTarget(options.targetId);
  await sleep(250);
  let dialogParams = null;
  cdp.on(
    'Page.javascriptDialogOpening',
    (params) => {
      dialogParams = params;
      cdp.send('Page.handleJavaScriptDialog', { accept: true }, options.sessionId).catch(() => {});
    },
    options.sessionId
  );
  await clickIn(options, '#btnReset');
  await waitForCondition(() => dialogParams !== null, '恢复默认确认框出现', { timeout: 5000 });
  assert.ok(dialogParams.message.includes('恢复默认设置'));
  await waitForCondition(
    () => options.eval("document.getElementById('toast').classList.contains('is-visible') && document.getElementById('toast').textContent === '已恢复默认设置'"),
    '恢复默认成功提示'
  );
  assert.equal(await options.eval("document.querySelector('input[name=theme]:checked').value"), 'paper');
  assert.equal(await options.eval("document.getElementById('fontSize').value"), '19');
  assert.equal(await options.eval("document.querySelector('input[name=lineWidth]:checked').value"), 'standard');
  assert.equal(await options.eval("document.querySelector('input[name=fontFamily]:checked').value"), 'georgia');
  assert.ok(/Georgia/.test(await options.eval("document.getElementById('preview').style.getPropertyValue('--p-font-family')")));
  assert.equal(await options.eval("document.getElementById('showImages').checked"), true);
  assert.equal(await options.eval("document.getElementById('customRules').value"), '');
  assert.equal(await options.eval("document.getElementById('preview').dataset.theme"), 'paper');
  assert.equal(await options.eval("document.getElementById('saveStateText').textContent"), '所有更改已保存');
  stored = await swEval('chrome.storage.sync.get(null)');
  assert.deepEqual(stored.settings, { theme: 'paper', fontSize: 19, lineWidth: 'standard', showImages: true, fontFamily: 'georgia' });
  assert.equal(stored.customRules || '', '');
  await closeTarget(options.targetId);

  /* ================================================================ */
  /* D. 本地知识库                                                     */
  /* ================================================================ */

  step('D1 · 自动保存：每次识别后的文章都进入本地知识库');
  let kbIndex = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  info(`知识库条目：${kbIndex.length} 篇 => ${kbIndex.map((m) => m.title).join(' | ')}`);
  assert.equal(kbIndex.length, 5, 'B1–B4 与 C3 识别过的 5 篇文章应自动保存');
  const kbTitles = kbIndex.map((m) => m.title);
  assert.ok(kbTitles.includes('Why the world is rereading the news'));
  assert.ok(kbTitles.includes('The quiet economics of reading'));
  assert.ok(kbTitles.includes('A hard paywall, in plain sight'));
  assert.ok(kbTitles.includes('The archive that keeps its own time'));
  const jsonldMeta = kbIndex.find((m) => m.title === 'The quiet economics of reading');
  assert.equal(jsonldMeta.favorite, false);
  assert.deepEqual(jsonldMeta.tags, []);
  assert.ok(jsonldMeta.savedAt > 0);
  assert.ok(jsonldMeta.excerpt.includes('Every morning'));
  assert.ok(jsonldMeta.stats.words > 100);
  const jsonldRecord = await swEval(
    `chrome.storage.local.get('kbArticle:' + ${JSON.stringify(jsonldMeta.id)}).then((r) => r['kbArticle:' + ${JSON.stringify(jsonldMeta.id)}])`
  );
  assert.equal(jsonldRecord.title, 'The quiet economics of reading');
  assert.ok(Array.isArray(jsonldRecord.blocks) && jsonldRecord.blocks.length >= 7);

  info('同一链接再次保存应更新原条目而不是重复新增');
  const dedupe = await swEval(`(async () => {
    const stored = await chrome.storage.local.get('kbIndex');
    const index = stored.kbIndex || [];
    const target = index.find((m) => m.title === 'The quiet economics of reading');
    const record = (await chrome.storage.local.get('kbArticle:' + target.id))['kbArticle:' + target.id];
    const result = await self.__yueye.kb.save(record);
    const after = (await chrome.storage.local.get('kbIndex')).kbIndex || [];
    return { id: result.id, created: result.created, sameId: result.id === target.id, before: index.length, after: after.length };
  })()`);
  info(`去重结果 => ${JSON.stringify(dedupe)}`);
  assert.equal(dedupe.created, false);
  assert.equal(dedupe.sameId, true);
  assert.equal(dedupe.before, 5);
  assert.equal(dedupe.after, 5);

  step('D2 · 阅读视图：清空临时缓存后仍从知识库打开，刷新页面不丢文章');
  await swEval('chrome.storage.session.clear().then(() => true)');
  const economistMeta = kbIndex.find((m) => m.title === 'Why the world is rereading the news');
  const readerFromKb = await openPage(
    `chrome-extension://${extensionId}/reader/reader.html?id=${encodeURIComponent(economistMeta.id)}`,
    { label: 'reader-kb', width: 1280, height: 1000 }
  );
  await waitForCondition(
    () => readerFromKb.eval(`(() => {
      const article = document.getElementById('article');
      const body = document.getElementById('body');
      return !!article && !article.hidden && !!body && body.children.length > 0;
    })()`),
    '知识库文章渲染',
    { timeout: 10000, interval: 100 }
  );
  assert.equal(await readerFromKb.eval("document.getElementById('title').textContent"), 'Why the world is rereading the news');
  assert.ok((await readerFromKb.eval("document.getElementById('body').textContent")).includes('The hidden epilogue adds one more quiet observation'));
  assert.equal(await readerFromKb.eval("document.getElementById('kbNote').hidden"), false);
  assert.ok((await readerFromKb.eval("document.getElementById('kbNote').textContent")).includes('已保存在本地知识库'));
  const readCountAfterOpen = await swEval(
    `chrome.storage.local.get('kbIndex').then((r) => (r.kbIndex || []).find((m) => m.id === ${JSON.stringify(economistMeta.id)}).readCount)`
  );
  assert.equal(readCountAfterOpen, (economistMeta.readCount || 0) + 1, '从知识库打开文章应增加阅读次数');
  const sessionEmpty = await swEval("chrome.storage.session.get('articleIndex').then((r) => r.articleIndex || [])");
  assert.equal(sessionEmpty.length, 0, '临时会话缓存为空');

  info('刷新阅读视图页面');
  const readerReload = cdp.once('Page.loadEventFired', { sessionId: readerFromKb.sessionId, timeout: 20000 });
  await readerFromKb.send('Page.reload');
  await readerReload;
  await waitForCondition(
    () => readerFromKb.eval("!document.getElementById('article').hidden && document.getElementById('body').children.length > 0"),
    '阅读视图刷新后从知识库恢复',
    { timeout: 10000, interval: 100 }
  );
  assert.equal(await readerFromKb.eval("document.getElementById('title').textContent"), 'Why the world is rereading the news');
  assert.ok((await readerFromKb.eval("document.getElementById('body').textContent")).includes('The reading room on Fleet Street opens before dawn'));

  info('从阅读视图顶栏进入知识库管理页面');
  const beforeLibrary = new Set((await getTargets()).map((t) => t.targetId));
  await clickIn(readerFromKb, '#btnLibrary');
  const libraryTarget = await waitForCondition(
    async () => {
      const list = await getTargets();
      return list.find((t) => !beforeLibrary.has(t.targetId) && t.url && t.url.includes('/library/library.html'));
    },
    '知识库管理页面标签出现',
    { timeout: 8000, interval: 150 }
  );
  const library = await attachExistingPage(libraryTarget.targetId, 'library', { width: 1280, height: 1000 });
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '5' && document.querySelectorAll('#kbList .kb-card').length === 5"),
    '知识库页面初始化',
    { timeout: 8000, interval: 100 }
  );
  await closeTarget(readerFromKb.targetId);

  step('D3 · 知识库管理页：概览、全文搜索、筛选、收藏、标签笔记与排序');
  assert.equal(await library.eval("document.getElementById('statCount').textContent"), '5');
  assert.equal(await library.eval("document.getElementById('statFavorites').textContent"), '0');
  assert.equal(await library.eval("document.getElementById('statSites').textContent"), '2');
  assert.ok(Number(await library.eval("document.getElementById('statReading').textContent")) > 0);
  const usageText = await library.eval("document.getElementById('usageText').textContent");
  info(`存储用量：${usageText}`);
  assert.ok(/KB|MB|B/.test(usageText) && usageText.includes('/'));
  assert.equal(await library.eval("document.getElementById('listSummary').textContent"), '显示 5 / 共 5 篇');
  assert.equal(await library.eval("document.getElementById('sortSelect').value"), 'recent');
  assert.ok((await library.eval("document.querySelector('#kbList .kb-title').textContent")) === 'The quiet economics of reading');

  info('全文搜索：命中只出现在正文里的关键词');
  await library.eval(`(() => {
    const input = document.getElementById('searchInput');
    input.value = 'held open';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 1"), '全文搜索命中 1 篇');
  assert.equal(await library.eval("document.querySelector('#kbList .kb-title').textContent"), 'The quiet economics of reading');
  await library.eval(`(() => {
    const input = document.getElementById('searchInput');
    input.value = 'zzz-no-such-keyword';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("!document.getElementById('emptyState').hidden && document.getElementById('emptyTitle').textContent === '没有符合条件的文章'"),
    '搜索无结果空状态'
  );
  await library.eval(`(() => {
    const input = document.getElementById('searchInput');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 5"), '清空搜索恢复列表');

  info('按站点筛选');
  await library.eval(`(() => {
    const sel = document.getElementById('filterSite');
    sel.value = '127.0.0.1';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 3"), '按站点筛选 3 篇');
  await library.eval(`(() => {
    const sel = document.getElementById('filterSite');
    sel.value = 'all';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 5"), '清除站点筛选');

  info('按最早保存排序');
  await library.eval(`(() => {
    const sel = document.getElementById('sortSelect');
    sel.value = 'saved-asc';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.querySelector('#kbList .kb-title').textContent === 'Why the world is rereading the news'"),
    '按最早保存排序'
  );
  await library.eval(`(() => {
    const sel = document.getElementById('sortSelect');
    sel.value = 'recent';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.querySelector('#kbList .kb-title').textContent === 'The quiet economics of reading'"),
    '恢复最近保存排序'
  );

  info('收藏与只看收藏');
  await library.eval(`(() => {
    const card = Array.from(document.querySelectorAll('#kbList .kb-card'))
      .find((item) => item.querySelector('.kb-title').textContent === 'The archive that keeps its own time');
    if (!card) throw new Error('missing archive card');
    card.querySelector('.kb-act-fav').click();
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.getElementById('statFavorites').textContent === '1'"), '收藏计数变为 1');
  let kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  assert.equal(kbNow.find((m) => m.title === 'The archive that keeps its own time').favorite, true);
  await library.eval(`(() => { document.getElementById('filterFav').click(); return true; })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 1"), '只看收藏筛选 1 篇');
  await library.eval(`(() => { document.getElementById('filterFav').click(); return true; })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 5"), '取消只看收藏恢复 5 篇');

  info('编辑标签与笔记');
  await library.eval(`(() => {
    const card = Array.from(document.querySelectorAll('#kbList .kb-card'))
      .find((item) => item.querySelector('.kb-title').textContent === 'The archive that keeps its own time');
    if (!card) throw new Error('missing archive card');
    card.querySelector('.kb-act-edit').click();
    return true;
  })()`);
  await waitForCondition(() => library.eval("!document.getElementById('modal').hidden"), '编辑弹窗出现');
  assert.equal(await library.eval("document.getElementById('modalTitle').textContent"), '编辑标签与笔记');
  assert.ok((await library.eval("document.getElementById('modalSub').textContent")).includes('The archive that keeps its own time'));
  await library.eval(`(() => {
    document.getElementById('modalTags').value = '长读, 测试';
    document.getElementById('modalNote').value = '这是一条测试笔记';
    document.getElementById('modalSave').click();
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.getElementById('modal').hidden && document.getElementById('toast').textContent.includes('已保存标签与笔记')"),
    '标签与笔记保存成功'
  );
  await waitForCondition(
    () => library.eval(`(() => {
      const card = Array.from(document.querySelectorAll('#kbList .kb-card'))
        .find((item) => item.querySelector('.kb-title').textContent === 'The archive that keeps its own time');
      if (!card) return false;
      const note = card.querySelector('.kb-note');
      return !!note && note.textContent.includes('这是一条测试笔记') && card.querySelectorAll('.kb-chip').length === 2;
    })()`),
    '卡片显示标签与笔记'
  );
  kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  const tagged = kbNow.find((m) => m.title === 'The archive that keeps its own time');
  assert.deepEqual(tagged.tags, ['长读', '测试']);
  assert.equal(tagged.note, '这是一条测试笔记');

  info('按标签筛选');
  await library.eval(`(() => {
    const sel = document.getElementById('filterTag');
    sel.value = '长读';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 1"), '按标签筛选 1 篇');
  await library.eval(`(() => {
    const sel = document.getElementById('filterTag');
    sel.value = 'all';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.querySelectorAll('#kbList .kb-card').length === 5"), '清除标签筛选');

  await setColorScheme(library, 'light');
  await tryCaptureScreenshot(library, 'library-light.png', { fullPage: true });
  await setColorScheme(library, 'dark');
  await tryCaptureScreenshot(library, 'library-dark.png', { fullPage: true });
  await setColorScheme(library, 'light');

  step('D4 · 知识库维护：导出备份、删除、批量操作、清空、导入恢复与清理无效数据');
  const libraryDialog = autoAcceptDialogs(library);
  const downloadsBefore = new Set(await readdir(DOWNLOADS));
  await clickIn(library, '#btnExport');
  const exportName = await waitForCondition(
    async () => {
      const files = await readdir(DOWNLOADS);
      const hit = files.find((name) => name.startsWith('yueye-kb-') && name.endsWith('.json') && !downloadsBefore.has(name));
      return hit || null;
    },
    '知识库备份文件下载完成',
    { timeout: 8000, interval: 150 }
  );
  const exportPath = path.join(DOWNLOADS, exportName);
  const exported = JSON.parse(await readFile(exportPath, 'utf8'));
  info(`已导出：${exportName}（${exported.articles.length} 篇）`);
  assert.equal(exported.format, 'yueye-kb');
  assert.equal(exported.version, 1);
  assert.equal(exported.articles.length, 5);
  const exportedCustom = exported.articles.find((item) => item.meta.title === 'The archive that keeps its own time');
  assert.equal(exportedCustom.meta.favorite, true);
  assert.deepEqual(exportedCustom.meta.tags, ['长读', '测试']);
  assert.equal(exportedCustom.meta.note, '这是一条测试笔记');
  assert.ok(Array.isArray(exportedCustom.article.blocks) && exportedCustom.article.blocks.length > 0);

  info('单篇删除');
  const unlockMeta = exported.articles
    .map((item) => item.meta)
    .find((m) => m.title === 'Why the world is rereading the news' && String(m.url).includes('unlock=1'));
  assert.ok(unlockMeta, '应能找到 ?unlock=1 的历史条目');
  await library.eval(`(() => {
    const card = document.querySelector('#kbList .kb-card[data-id="${unlockMeta.id}"]');
    if (!card) throw new Error('missing kb card');
    card.querySelector('.kb-act-danger').click();
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '4' && document.querySelectorAll('#kbList .kb-card').length === 4"),
    '单篇删除后剩 4 篇'
  );
  assert.ok(libraryDialog.lastMessage.includes('确定删除'));
  kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  assert.equal(kbNow.length, 4);
  assert.ok(!kbNow.some((m) => m.id === unlockMeta.id));

  info('批量选择、收藏与添加标签');
  await library.eval(`(() => {
    const checks = document.querySelectorAll('#kbList .kb-card .kb-check input');
    checks[0].click();
    checks[1].click();
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.getElementById('selectionCount').textContent === '已选 2 篇' && !document.getElementById('btnBatchDelete').disabled"),
    '批量选择 2 篇'
  );
  assert.equal(await library.eval("document.getElementById('selectAll').indeterminate"), true);
  await clickIn(library, '#btnBatchFav');
  await waitForCondition(() => library.eval("document.getElementById('statFavorites').textContent === '2'"), '批量收藏后收藏数 2');
  kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  assert.equal(kbNow.find((m) => m.title === 'The quiet economics of reading').favorite, true);
  assert.equal(kbNow.find((m) => m.title === 'A hard paywall, in plain sight').favorite, false);
  await waitForCondition(() => library.eval("!document.getElementById('btnBatchTag').disabled"), '批量标签按钮可用');
  await clickIn(library, '#btnBatchTag');
  await waitForCondition(
    () => library.eval("!document.getElementById('modal').hidden && document.getElementById('modalTitle').textContent === '批量添加标签'"),
    '批量标签弹窗出现'
  );
  assert.equal(await library.eval("document.getElementById('modalNoteField').hidden"), true);
  await library.eval(`(() => {
    document.getElementById('modalTags').value = '精选';
    document.getElementById('modalSave').click();
    return true;
  })()`);
  await waitForCondition(
    () => library.eval("document.getElementById('modal').hidden && document.getElementById('toast').textContent.includes('已为 2 篇文章添加标签')"),
    '批量标签保存'
  );
  kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  const customAfterBatch = kbNow.find((m) => m.title === 'The archive that keeps its own time');
  assert.deepEqual(customAfterBatch.tags, ['长读', '测试', '精选']);
  assert.deepEqual(kbNow.find((m) => m.title === 'The quiet economics of reading').tags, ['精选']);

  info('批量删除所选');
  await waitForCondition(() => library.eval("!document.getElementById('btnBatchDelete').disabled"), '批量删除按钮可用');
  await clickIn(library, '#btnBatchDelete');
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '2' && document.querySelectorAll('#kbList .kb-card').length === 2"),
    '批量删除后剩 2 篇'
  );
  assert.ok(libraryDialog.lastMessage.includes('所选的 2 篇'));
  assert.equal(await library.eval("document.getElementById('selectionCount').textContent"), '已选 0 篇');

  info('清空知识库');
  await clickIn(library, '#btnClear');
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '0' && !document.getElementById('emptyState').hidden && document.querySelectorAll('#kbList .kb-card').length === 0"),
    '清空知识库'
  );
  assert.ok(libraryDialog.lastMessage.includes('确定清空本地知识库'));
  const clearedStorage = await swEval('chrome.storage.local.get(null)');
  assert.equal((clearedStorage.kbIndex || []).length, 0);
  assert.ok(!Object.keys(clearedStorage).some((key) => key.startsWith('kbArticle:')));

  info('导入备份恢复知识库');
  await cdp.send('DOM.enable', {}, library.sessionId);
  const domDoc = await cdp.send('DOM.getDocument', {}, library.sessionId);
  const fileNode = await cdp.send('DOM.querySelector', { nodeId: domDoc.root.nodeId, selector: '#importFile' }, library.sessionId);
  assert.ok(fileNode.nodeId);
  await cdp.send('DOM.setFileInputFiles', { nodeId: fileNode.nodeId, files: [exportPath] }, library.sessionId);
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '5' && document.querySelectorAll('#kbList .kb-card').length === 5"),
    '导入备份恢复 5 篇',
    { timeout: 10000 }
  );
  const importToast = await library.eval("document.getElementById('toast').textContent");
  info(`导入结果：${importToast}`);
  assert.ok(importToast.includes('导入完成：新增 5 篇'), importToast);
  kbNow = await swEval("chrome.storage.local.get('kbIndex').then((r) => r.kbIndex || [])");
  const restoredCustom = kbNow.find((m) => m.title === 'The archive that keeps its own time');
  assert.equal(restoredCustom.favorite, true);
  assert.deepEqual(restoredCustom.tags, ['长读', '测试']);
  assert.equal(restoredCustom.note, '这是一条测试笔记');
  const restoredHard = kbNow.find((m) => m.title === 'A hard paywall, in plain sight');
  assert.equal(restoredHard.favorite, false, '备份中的收藏状态应被恢复');
  assert.deepEqual(restoredHard.tags, []);

  info('清理无效数据（孤立正文与失效索引）');
  await swEval(`(async () => {
    const stored = await chrome.storage.local.get('kbIndex');
    const index = stored.kbIndex || [];
    index.push({ id: 'kb-ghost-0001', title: '失效条目', savedAt: Date.now(), updatedAt: Date.now() });
    await chrome.storage.local.set({ kbIndex: index, 'kbArticle:kb-orphan-9999': { title: '孤立正文', blocks: [] } });
    return true;
  })()`);
  await waitForCondition(() => library.eval("document.getElementById('statCount').textContent === '6'"), '损坏数据出现在列表中');
  await clickIn(library, '#btnRepair');
  await waitForCondition(
    () => library.eval("document.getElementById('statCount').textContent === '5' && document.getElementById('toast').textContent.includes('已清理')"),
    '清理无效数据完成',
    { timeout: 8000 }
  );
  const repairToast = await library.eval("document.getElementById('toast').textContent");
  info(`清理结果：${repairToast}`);
  assert.ok(repairToast.includes('1 条孤立正文') && repairToast.includes('1 条失效索引'));
  const rawAfterRepair = await swEval('chrome.storage.local.get(null)');
  assert.equal(rawAfterRepair['kbArticle:kb-orphan-9999'], undefined);
  assert.equal((rawAfterRepair.kbIndex || []).length, 5);
  assert.ok(!(rawAfterRepair.kbIndex || []).some((m) => m.id === 'kb-ghost-0001'));

  info('从知识库卡片打开阅读视图');
  const openBefore = new Set((await getTargets()).map((t) => t.targetId));
  await library.eval(`(() => {
    const cards = Array.from(document.querySelectorAll('#kbList .kb-card'));
    const target = cards.find((card) => card.querySelector('.kb-title').textContent === 'The quiet economics of reading') || cards[0];
    target.querySelector('.kb-title').click();
    return true;
  })()`);
  const readerFromLibrary = await waitForNewReader(openBefore);
  assert.equal(await readerFromLibrary.eval("document.getElementById('title').textContent"), 'The quiet economics of reading');
  assert.equal(await readerFromLibrary.eval("document.getElementById('kbNote').hidden"), false);
  const sessionAfterLibrary = await swEval("chrome.storage.session.get('articleIndex').then((r) => r.articleIndex || [])");
  assert.equal(sessionAfterLibrary.length, 0, '从知识库打开文章不依赖临时会话缓存');
  await closeTarget(readerFromLibrary.targetId);

  step('D5 · 弹窗：选择历史文章直接进入阅读视图（不依赖当前页面）');
  const kbPopupPage = await openPage(economistUrl, { label: 'kb-popup-page' });
  await activateTarget(kbPopupPage.targetId);
  const kbPopup = await openPopupForActiveTab();
  await waitForCondition(
    () => kbPopup.eval("document.getElementById('kbCount').textContent === '5' && !document.getElementById('kbCount').hidden && document.getElementById('kbEntrySub').textContent.includes('已保存 5 篇')"),
    '弹窗显示知识库数量'
  );
  await setColorScheme(kbPopup, 'light');
  await tryCaptureScreenshot(kbPopup, 'popup-kb-entry.png');
  await clickIn(kbPopup, '#btnKB');
  await waitForCondition(
    () => kbPopup.eval("!document.getElementById('kbView').hidden && document.getElementById('mainView').hidden && document.querySelectorAll('#kbList .kb-item').length === 5"),
    '弹窗进入历史文章视图'
  );
  await tryCaptureScreenshot(kbPopup, 'popup-kb-list.png');
  await kbPopup.eval(`(() => {
    const input = document.getElementById('kbSearch');
    input.value = 'elena';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(
    () => kbPopup.eval("document.querySelectorAll('#kbList .kb-item').length === 1 && document.getElementById('kbViewSub').textContent.includes('找到 1 篇')"),
    '弹窗内搜索历史文章'
  );
  assert.equal(await kbPopup.eval("document.querySelector('#kbList .kb-item-title').textContent"), 'The quiet economics of reading');
  await clickIn(kbPopup, '.kb-item-star');
  await waitForCondition(
    () => kbPopup.eval("document.querySelector('#kbList .kb-item-star').classList.contains('is-fav')"),
    '弹窗内收藏历史文章'
  );
  const favNow = await swEval(
    "chrome.storage.local.get('kbIndex').then((r) => (r.kbIndex || []).find((m) => m.title === 'The quiet economics of reading').favorite)"
  );
  assert.equal(favNow, true);
  await kbPopup.eval(`(() => {
    const input = document.getElementById('kbSearch');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await waitForCondition(() => kbPopup.eval("document.querySelectorAll('#kbList .kb-item').length === 5"), '清空弹窗搜索恢复 5 篇');
  const beforePopupReader = new Set((await getTargets()).map((t) => t.targetId));
  try {
    await kbPopup.eval(`(() => {
      const item = Array.from(document.querySelectorAll('#kbList .kb-item'))
        .find((row) => row.querySelector('.kb-item-title').textContent === 'The quiet economics of reading');
      if (!item) throw new Error('missing kb item');
      item.querySelector('.kb-item-open').click();
      return true;
    })()`);
  } catch (err) {
    const message = String((err && err.message) || err);
    if (!/Session with given id not found|No session with given id|Target closed|Inspected target navigated or closed/i.test(message)) {
      throw err;
    }
  }
  const readerFromPopupKb = await waitForNewReader(beforePopupReader, { timeout: 12000 });
  await waitForPopupClosed(kbPopup);
  info('弹窗历史文章已打开阅读视图');
  assert.equal(await readerFromPopupKb.eval("document.getElementById('title').textContent"), 'The quiet economics of reading');
  assert.ok((await readerFromPopupKb.eval("document.getElementById('body').textContent")).includes('A good paywall should feel like a door held open'));
  assert.equal(await readerFromPopupKb.eval("document.getElementById('kbNote').hidden"), false);
  const sessionStillEmpty = await swEval("chrome.storage.session.get('articleIndex').then((r) => r.articleIndex || [])");
  assert.equal(sessionStillEmpty.length, 0, '弹窗打开历史文章不依赖临时缓存');
  await closeTarget(readerFromPopupKb.targetId);

  info('不支持的页面（chrome-extension://）上知识库入口仍然可用');
  const kbUnsupported = await openPage(`chrome-extension://${extensionId}/popup/popup.html`, {
    label: 'popup-kb-unsupported', width: 376, height: 600
  });
  await waitForCondition(
    () => kbUnsupported.eval("document.getElementById('siteName').textContent === '当前页面不支持提取' && document.getElementById('kbEntrySub').textContent.includes('已保存 5 篇')"),
    '不支持页面仍显示知识库入口'
  );
  assert.equal(await kbUnsupported.eval("document.getElementById('btnKB').disabled"), false);
  assert.equal(await kbUnsupported.eval("document.getElementById('btnReader').disabled"), true);
  await clickIn(kbUnsupported, '#btnKB');
  await waitForCondition(
    () => kbUnsupported.eval("!document.getElementById('kbView').hidden && document.querySelectorAll('#kbList .kb-item').length === 5"),
    '不支持页面可进入历史文章'
  );
  await closeTarget(kbUnsupported.targetId);

  await closeTarget(library.targetId);
  await closeTarget(kbPopupPage.targetId);

  /* ================================================================ */
  /* 收尾检查                                                          */
  /* ================================================================ */

  step('检查运行期错误');
  const relevantExceptions = exceptions.filter((e) => e.label !== 'service-worker');
  info(`未捕获异常：${relevantExceptions.length}，console.error：${consoleErrors.length}`);
  if (exceptions.length) console.log('  exceptions:', JSON.stringify(exceptions, null, 2));
  if (consoleErrors.length) console.log('  consoleErrors:', JSON.stringify(consoleErrors, null, 2));
  assert.equal(relevantExceptions.length, 0, '页面出现了未捕获异常');
  assert.equal(consoleErrors.length, 0, '控制台出现了 error 级日志');

  console.log('\n全部端到端检查通过 ✓');
  console.log(`截图输出目录：${ARTIFACTS}`);
}

let exitCode = 0;
try {
  await run();
} catch (err) {
  exitCode = 1;
  console.error('\n✗ 端到端测试失败：');
  console.error(err && err.stack ? err.stack : err);
  if (exceptions.length) console.error('未捕获异常：', JSON.stringify(exceptions, null, 2));
  if (consoleErrors.length) console.error('控制台错误：', JSON.stringify(consoleErrors, null, 2));
  if (browser && browser.getStderr) console.error('Edge stderr（末尾）：\n' + browser.getStderr().slice(-1200));
} finally {
  try { cdp && cdp.close(); } catch { /* 忽略 */ }
  killBrowser();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (profileDir) await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  if (extensionDir) await rm(extensionDir, { recursive: true, force: true }).catch(() => {});
}
process.exit(exitCode);
