/*
 * 阅页 · Service Worker
 * 负责：自动把提取结果保存到本地知识库（chrome.storage.local），
 * 保存最近提取的文章（chrome.storage.session 兼容缓存）并打开阅读视图；
 * 以及右键菜单「用阅页提取本文正文」。
 */
importScripts('lib/sites.js');
importScripts('lib/kb.js');

const Shared = self.NewsReaderShared;
const KB = self.NewsReaderKB;
const kbStore = KB.createKBStore();
const ARTICLE_PREFIX = 'article:';
const INDEX_KEY = 'articleIndex';
const MENU_ID = 'yueye-extract';
const MAX_ARTICLES = 6;

function isValidArticle(article) {
  return !!(
    article &&
    typeof article === 'object' &&
    typeof article.title === 'string' &&
    Array.isArray(article.blocks) &&
    article.blocks.length > 0 &&
    article.ok !== false
  );
}

async function openReader(article) {
  if (!isValidArticle(article)) {
    throw new Error('提取结果为空，无法打开阅读视图');
  }

  // 每次识别成功后自动保存到本地知识库；同一篇文章（相同链接）会更新原条目
  let saved = null;
  let saveError = '';
  try {
    saved = await kbStore.save(article);
  } catch (err) {
    saveError = String((err && err.message) || err);
  }

  // 同时保留最近文章的会话缓存，作为知识库写入失败时的兜底与兼容
  const sessionId = Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 8);
  const stored = await chrome.storage.session.get(INDEX_KEY);
  let index = Array.isArray(stored[INDEX_KEY]) ? stored[INDEX_KEY] : [];
  index = [sessionId].concat(index.filter(function (item) { return item !== sessionId; }));
  const evicted = index.slice(MAX_ARTICLES);
  index = index.slice(0, MAX_ARTICLES);

  const payload = {};
  payload[ARTICLE_PREFIX + sessionId] = article;
  payload[INDEX_KEY] = index;
  await chrome.storage.session.set(payload);
  if (evicted.length) {
    await chrome.storage.session.remove(evicted.map(function (item) { return ARTICLE_PREFIX + item; }));
  }

  const readerId = saved ? saved.id : sessionId;
  await chrome.tabs.create({
    url: chrome.runtime.getURL('reader/reader.html') + '?id=' + encodeURIComponent(readerId)
  });
  return {
    id: readerId,
    sessionId: sessionId,
    kbId: saved ? saved.id : '',
    saved: !!saved,
    created: !!(saved && saved.created),
    saveError: saveError
  };
}

/** 在页面内显示一条轻量提示（失败时静默忽略）。 */
function pageNotice(text) {
  const old = document.getElementById('newsreader-page-notice');
  if (old) old.remove();
  const host = document.createElement('div');
  host.id = 'newsreader-page-notice';
  host.style.cssText = 'position:fixed;left:0;right:0;bottom:24px;z-index:2147483647;display:flex;justify-content:center;padding:0 14px;pointer-events:none;';
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.textContent = text;
  box.style.cssText = 'pointer-events:auto;max-width:520px;background:#141b29;color:#f6f1e6;font:13px/1.55 "Georgia","Microsoft YaHei","PingFang SC",sans-serif;padding:10px 16px;border-radius:12px;box-shadow:0 14px 36px rgba(8,12,20,.35);';
  host.appendChild(box);
  (document.body || document.documentElement).appendChild(host);
  setTimeout(function () { host.remove(); }, 5000);
}

async function showNotice(tabId, text) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: pageNotice,
      args: [text]
    });
  } catch (err) {
    /* 页面可能已关闭或不允许注入，忽略 */
  }
}

chrome.runtime.onInstalled.addListener(function () {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: '用阅页提取本文正文',
      contexts: ['page', 'selection']
    });
  });
});

chrome.contextMenus.onClicked.addListener(async function (info, tab) {
  if (info.menuItemId !== MENU_ID) return;
  if (!tab || tab.id == null) return;
  try {
    const stored = await chrome.storage.sync.get({ customRules: '' });
    const rulesText = typeof stored.customRules === 'string' ? stored.customRules : '';

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['lib/sites.js', 'content/extract.js']
    });
    const injection = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: function (rules) { return window.__newsReaderExtract(rules); },
      args: [rulesText]
    });
    const article = injection && injection[0] && injection[0].result;
    if (!article || !article.ok) {
      const warning = article && article.extraction && article.extraction.warnings && article.extraction.warnings[0];
      await showNotice(tab.id, (warning && warning.text) || '没有从当前页面提取到足够的正文。');
      return;
    }
    await openReader(article);
  } catch (err) {
    await showNotice(tab.id, '无法在这个页面提取正文，请确认这是 http/https 文章页面。');
  }
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || typeof message !== 'object') return undefined;

  if (message.type === 'OPEN_READER') {
    openReader(message.article)
      .then(function (result) {
        sendResponse({
          ok: true,
          id: result.id,
          kbId: result.kbId,
          saved: result.saved,
          created: result.created,
          saveError: result.saveError
        });
      })
      .catch(function (err) { sendResponse({ ok: false, error: String((err && err.message) || err) }); });
    return true;
  }

  if (message.type === 'SAVE_TO_KB') {
    kbStore.save(message.article)
      .then(function (result) {
        sendResponse({
          ok: true,
          id: result.id,
          created: result.created,
          meta: result.meta
        });
      })
      .catch(function (err) {
        sendResponse({
          ok: false,
          code: (err && err.code) || 'STORAGE_ERROR',
          error: String((err && err.message) || err)
        });
      });
    return true;
  }

  return undefined;
});

// 供调试与自动化测试使用
self.__yueye = {
  openReader: openReader,
  isValidArticle: isValidArticle,
  kb: kbStore,
  shared: Shared
};
