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
    '/cgtn': ['text/html; charset=utf-8', Fixtures.CGTN_HTML],
    '/chinadaily': ['text/html; charset=utf-8', Fixtures.CHINADAILY_HTML],
    '/globaltimes': ['text/html; charset=utf-8', Fixtures.GLOBALTIMES_HTML]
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
    '--host-resolver-rules=MAP www.economist.com 127.0.0.1, MAP www.scmp.com 127.0.0.1, MAP www.cgtn.com 127.0.0.1, MAP www.chinadaily.com.cn 127.0.0.1, MAP www.globaltimes.cn 127.0.0.1',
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
  baseUrl = `https://127.0.0.1:${port}`;
  economistUrl = `https://www.economist.com:${port}/economist`;
  scmpUrl = `https://www.scmp.com:${port}/scmp`;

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
  assert.equal(fullArticle.stats.paragraphs, 6);
  assert.ok(fullArticle.stats.chars > 1600, `全文应超过 1600 字符，实际 ${fullArticle.stats.chars}`);
  const fullTypes = fullArticle.blocks.map((b) => b.type);
  assert.deepEqual(fullTypes, ['paragraph', 'paragraph', 'heading', 'paragraph', 'image', 'quote', 'paragraph', 'list', 'heading', 'paragraph', 'paragraph']);
  const fullH2 = fullArticle.blocks.find((b) => b.type === 'heading' && b.level === 2);
  const fullH3 = fullArticle.blocks.find((b) => b.type === 'heading' && b.level === 3);
  assert.equal(fullH2.text, 'A tangled tax base');
  assert.equal(fullH3.text, 'The long unwinding');
  const fullImg = fullArticle.blocks.find((b) => b.type === 'image');
  assert.ok(fullImg.src.endsWith('/20261219_IRD000.jpg'));
  assert.ok(fullImg.caption.includes('Where the money no longer comes from'));
  assert.ok(fullImg.caption.includes('Chloe Cushman'));
  assert.ok(fullArticle.blocks.find((b) => b.type === 'quote').text.includes('arithmetic better than their public statements'));
  assert.deepEqual(fullArticle.blocks.find((b) => b.type === 'list').items, [
    'Land sales have collapsed.', 'Consumption tax remains low.', 'Property tax is still postponed.'
  ]);
  assert.ok(hasText(fullArticle, 'before the next downturn arrives'));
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
  await closeTarget(globalTimesPage.targetId);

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
  assert.ok((await popup.eval("document.getElementById('footerText').textContent")).includes('31 个站点规则'));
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
    ['美国:10 家', '英国:6 家', '加拿大:4 家', '澳大利亚:4 家', '中国:3 家', '中国香港:1 家', '日本:1 家', '法国:1 家', '卡塔尔:1 家']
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
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 31 && document.getElementById('builtinSummary').textContent.includes('31 个') && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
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
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 31 && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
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
