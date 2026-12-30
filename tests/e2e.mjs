/**
 * 端到端测试：用本机 Edge / Chrome 无头模式加载未打包扩展，配合本地 HTTPS 测试站点，
 * 覆盖：
 *   A. 提取引擎（经济学人、南华早报、JSON-LD、通用 DOM、Next.js flight、硬付费墙、无正文、自定义规则）
 *   B. 真实弹窗 → 阅读视图 / 展开页面 / 复制正文 / 提示条跳转
 *   C. 设置页交互、持久化、恢复默认，以及设置对弹窗与阅读视图的影响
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
    '/scmp-dom-only': ['text/html; charset=utf-8', Fixtures.SCMP_DOM_ONLY_HTML]
  };
  const server = https.createServer(
    {
      cert: await readFile(path.join(ROOT, 'tests', 'assets', 'cert.pem')),
      key: await readFile(path.join(ROOT, 'tests', 'assets', 'key.pem'))
    },
    (req, res) => {
      const pathname = new URL(req.url, 'https://localhost').pathname;
      if (pathname === '/img/photo.png' || pathname === '/img/hero.png' || pathname.endsWith('/hero.png')) {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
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
    '--host-resolver-rules=MAP www.economist.com 127.0.0.1, MAP www.scmp.com 127.0.0.1',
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
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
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
  assert.ok((await popup.eval("document.getElementById('footerText').textContent")).includes('16 个站点规则'));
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
  await reader.eval("document.getElementById('toast').classList.remove('is-visible'); true");
  await sleep(120);
  await captureScreenshot(reader, 'reader-night.png');
  await clickIn(reader, '#btnTheme');
  await sleep(320);
  assert.equal(await reader.eval("document.documentElement.dataset.theme"), 'paper');

  info('版心宽度：默认更宽，并可在 窄 / 标准 / 宽 之间循环切换');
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
  assert.ok(wideMetrics.sheet >= initialWidth.sheet + 130, '宽版心应明显更宽');
  assert.ok(wideMetrics.text >= initialWidth.text + 130, '宽版心正文行宽应明显增加');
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
  await setColorScheme(unsupported, 'light');
  await tryCaptureScreenshot(unsupported, 'popup-unsupported.png');
  await closeTarget(unsupported.targetId);

  /* ================================================================ */
  /* C. 设置页                                                         */
  /* ================================================================ */

  step('C1 · 设置页：初始状态、实时预览与截图');
  const options = await openPage(`chrome-extension://${extensionId}/options/options.html`, { label: 'options', width: 1280, height: 1000 });
  await waitForCondition(
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 16 && document.getElementById('builtinSummary').textContent.includes('16 个') && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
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

  await options.eval("(() => { document.querySelector('input[name=lineWidth][value=wide]').click(); return true; })()");
  assert.equal(await options.eval("document.getElementById('preview').dataset.width"), 'wide');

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
  assert.deepEqual(stored.settings, { theme: 'sepia', fontSize: 22, lineWidth: 'wide', showImages: false });
  assert.equal(stored.customRules, 'example.com | .story-body, .post-content\n127.0.0.1 | .my-custom-body\n');

  info('刷新设置页，验证持久化');
  const reloaded = cdp.once('Page.loadEventFired', { sessionId: options.sessionId, timeout: 20000 });
  await options.send('Page.reload');
  await reloaded;
  await waitForCondition(
    () => options.eval("document.querySelectorAll('#siteGrid .site-item').length === 16 && document.getElementById('saveStateText').textContent === '所有更改已保存'"),
    '设置页重新加载'
  );
  assert.equal(await options.eval("document.querySelector('input[name=theme]:checked').value"), 'sepia');
  assert.equal(await options.eval("document.getElementById('fontSize').value"), '22');
  assert.equal(await options.eval("document.querySelector('input[name=lineWidth]:checked').value"), 'wide');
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
  assert.equal(await customReader.eval("document.getElementById('hero').hidden"), true, '关闭显示图片后不应展示封面图');
  assert.equal(await customReader.eval("document.querySelectorAll('#body figure').length"), 0);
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
  assert.equal(await options.eval("document.getElementById('showImages').checked"), true);
  assert.equal(await options.eval("document.getElementById('customRules').value"), '');
  assert.equal(await options.eval("document.getElementById('preview').dataset.theme"), 'paper');
  assert.equal(await options.eval("document.getElementById('saveStateText').textContent"), '所有更改已保存');
  stored = await swEval('chrome.storage.sync.get(null)');
  assert.deepEqual(stored.settings, { theme: 'paper', fontSize: 19, lineWidth: 'standard', showImages: true });
  assert.equal(stored.customRules || '', '');
  await closeTarget(options.targetId);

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
