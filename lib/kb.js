/*
 * 阅页 · 本地知识库
 * 经典脚本（非 ES Module）：可被 popup / reader / library / options 页面加载，
 * 也可在 service worker 中 importScripts，或在 Node 单元测试中 require。
 *
 * 存储结构（chrome.storage.local，浏览器重启后仍然保留）：
 *   kbIndex              -> 元数据索引数组，按最近保存 / 更新排序（新的在前）
 *   kbArticle:<id>       -> 单篇文章的完整正文数据（与提取结果同构，阅读视图可直接渲染）
 */
(function (global) {
  'use strict';

  const INDEX_KEY = 'kbIndex';
  const ARTICLE_PREFIX = 'kbArticle:';
  const EXPORT_FORMAT = 'yueye-kb';
  const EXPORT_VERSION = 1;
  const DEFAULT_QUOTA_BYTES = 10 * 1024 * 1024;
  const MAX_TAGS = 12;
  const MAX_TAG_LENGTH = 24;
  const MAX_NOTE_LENGTH = 2000;
  const MAX_TITLE_LENGTH = 300;
  const MAX_BLOCKS = 4000;
  const EXCERPT_LENGTH = 180;

  const TRACKING_PARAM_RE = /^(?:utm_[a-z0-9_]*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|_ga|_gl|ref_src|ref_url|spm)$/i;
  const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function kbError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function sanitizeText(value, max) {
    if (typeof value !== 'string') return '';
    let text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
    if (max && text.length > max) text = text.slice(0, max).trim();
    return text;
  }

  function safeHttpUrl(value) {
    if (typeof value !== 'string') return '';
    const raw = value.trim();
    if (!raw || !/^https?:\/\//i.test(raw)) return '';
    try {
      const url = new URL(raw);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (err) {
      return '';
    }
  }

  function hostFromUrl(value) {
    const raw = safeHttpUrl(value);
    if (!raw) return '';
    try {
      return new URL(raw).hostname.toLowerCase();
    } catch (err) {
      return '';
    }
  }

  /** 小写、去掉协议 / 端口 / www 的域名，用于筛选与去重。 */
  function normalizeHostSimple(value) {
    let v = String(value || '').trim().toLowerCase();
    v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    v = v.replace(/^\/\//, '');
    v = v.split('/')[0].split('?')[0].split('#')[0];
    v = v.replace(/:\d+$/, '');
    v = v.replace(/^www\./, '');
    return v;
  }

  function normalizeLang(value) {
    const raw = sanitizeText(value, 20);
    if (!raw) return 'en';
    return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(raw) ? raw : 'en';
  }

  function nonNegInt(value, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return fallback === undefined ? 0 : fallback;
    return Math.floor(n);
  }

  function validTimestamp(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
  }

  function randomToken() {
    try {
      if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID().replace(/-/g, '').slice(0, 8);
      }
    } catch (err) {
      /* 退回 Math.random */
    }
    return Math.random().toString(36).slice(2, 10);
  }

  function generateId() {
    return 'kb-' + Date.now().toString(36) + '-' + randomToken();
  }

  /* ---------------------------------------------------------------- */
  /* 文章清洗与统计                                                    */
  /* ---------------------------------------------------------------- */

  function sanitizeBlock(block) {
    if (!isObject(block)) return null;
    const type = String(block.type || '');
    if (type === 'paragraph' || type === 'heading' || type === 'quote') {
      const text = sanitizeText(block.text, type === 'quote' ? 6000 : 20000);
      if (!text) return null;
      if (type === 'heading') return { type: 'heading', level: block.level === 3 ? 3 : 2, text: text };
      return { type: type, text: text };
    }
    if (type === 'list') {
      const items = [];
      const rawItems = Array.isArray(block.items) ? block.items.slice(0, 300) : [];
      rawItems.forEach(function (item) {
        const text = sanitizeText(item, 2000);
        if (text) items.push(text);
      });
      if (!items.length) return null;
      return { type: 'list', ordered: !!block.ordered, items: items };
    }
    if (type === 'image') {
      const src = safeHttpUrl(block.src);
      if (!src) return null;
      return {
        type: 'image',
        src: src,
        alt: sanitizeText(block.alt, 300),
        caption: sanitizeText(block.caption, 600)
      };
    }
    if (type === 'divider') return { type: 'divider' };
    return null;
  }

  function blocksToText(blocks) {
    const parts = [];
    (Array.isArray(blocks) ? blocks : []).forEach(function (block) {
      if (!block) return;
      if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote') {
        if (block.text) parts.push(block.text);
      } else if (block.type === 'list' && Array.isArray(block.items)) {
        parts.push(block.items.join(' '));
      } else if (block.type === 'image' && block.caption) {
        parts.push(block.caption);
      }
    });
    return parts.join(' ');
  }

  function computeStats(blocks) {
    const text = blocksToText(blocks);
    const plain = text.replace(/\s+/g, ' ').trim();
    const cjkRe = /[㐀-䶿一-鿿豈-﫿぀-ヿ가-힯]/g;
    const cjk = (plain.match(cjkRe) || []).length;
    const latinText = plain.replace(cjkRe, ' ');
    const words = (latinText.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
    const chars = plain.replace(/\s/g, '').length;
    const paragraphs = (Array.isArray(blocks) ? blocks : []).filter(function (b) { return b && b.type === 'paragraph'; }).length;
    const readingMinutes = Math.max(1, Math.round(cjk / 300 + words / 220));
    return { chars: chars, words: words, cjk: cjk, paragraphs: paragraphs, readingMinutes: readingMinutes };
  }

  function articlePlainText(article) {
    if (!isObject(article)) return '';
    const parts = [];
    const blocks = Array.isArray(article.blocks) ? article.blocks : [];
    blocks.forEach(function (block) {
      if (!block) return;
      if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote') {
        if (block.text) parts.push(block.text);
      } else if (block.type === 'list' && Array.isArray(block.items)) {
        block.items.forEach(function (item) { if (item) parts.push(item); });
      } else if (block.type === 'image' && block.caption) {
        parts.push(block.caption);
      }
    });
    return parts.join('\n');
  }

  function excerptFromBlocks(blocks) {
    const list = Array.isArray(blocks) ? blocks : [];
    let text = '';
    for (let i = 0; i < list.length; i += 1) {
      const block = list[i];
      if (!block) continue;
      if (block.type === 'paragraph' && block.text) { text = block.text; break; }
      if (!text && (block.type === 'heading' || block.type === 'quote') && block.text) text = block.text;
      if (!text && block.type === 'list' && Array.isArray(block.items) && block.items[0]) text = block.items[0];
    }
    if (!text) return '';
    const plain = text.replace(/\s+/g, ' ').trim();
    if (plain.length <= EXCERPT_LENGTH) return plain;
    return plain.slice(0, EXCERPT_LENGTH).trim() + '…';
  }

  /**
   * 把提取结果清洗为可安全存储 / 渲染的文章对象。
   * 不合法或没有正文时返回 null；ok === false 的结果不进入知识库。
   */
  function sanitizeArticle(raw) {
    if (!isObject(raw)) return null;
    if (raw.ok === false) return null;
    const blocks = [];
    const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks.slice(0, MAX_BLOCKS) : [];
    rawBlocks.forEach(function (block) {
      const clean = sanitizeBlock(block);
      if (clean) blocks.push(clean);
    });
    if (!blocks.length) return null;

    const title = sanitizeText(raw.title, MAX_TITLE_LENGTH) || '未命名文章';
    let heroImage = null;
    if (isObject(raw.heroImage)) {
      const heroSrc = safeHttpUrl(raw.heroImage.src);
      if (heroSrc) {
        heroImage = {
          src: heroSrc,
          alt: sanitizeText(raw.heroImage.alt, 300),
          caption: sanitizeText(raw.heroImage.caption, 600)
        };
      }
    }

    const extractionRaw = isObject(raw.extraction) ? raw.extraction : {};
    const warnings = [];
    if (Array.isArray(extractionRaw.warnings)) {
      extractionRaw.warnings.slice(0, 20).forEach(function (warning) {
        if (typeof warning === 'string') {
          const text = sanitizeText(warning, 400);
          if (text) warnings.push({ code: 'warning', text: text });
        } else if (isObject(warning)) {
          const text = sanitizeText(warning.text, 400);
          if (text) warnings.push({ code: sanitizeText(warning.code, 60) || 'warning', text: text });
        }
      });
    }

    const ruleIdRaw = extractionRaw.ruleId;
    const ruleNameRaw = extractionRaw.ruleName;

    return {
      version: 1,
      ok: true,
      url: safeHttpUrl(raw.url),
      canonicalUrl: safeHttpUrl(raw.canonicalUrl),
      host: sanitizeText(raw.host, 120),
      siteName: sanitizeText(raw.siteName, 120),
      title: title,
      description: sanitizeText(raw.description, 1200),
      byline: sanitizeText(raw.byline, 300),
      publishedAt: sanitizeText(raw.publishedAt, 60),
      updatedAt: sanitizeText(raw.updatedAt, 60),
      section: sanitizeText(raw.section, 160),
      lang: normalizeLang(raw.lang),
      heroImage: heroImage,
      blocks: blocks,
      stats: computeStats(blocks),
      extraction: {
        source: sanitizeText(extractionRaw.source, 40),
        methodLabel: sanitizeText(extractionRaw.methodLabel, 120),
        methodDetail: sanitizeText(extractionRaw.methodDetail, 300),
        ruleId: ruleIdRaw == null ? null : sanitizeText(ruleIdRaw, 120) || null,
        ruleName: ruleNameRaw == null ? null : sanitizeText(ruleNameRaw, 120) || null,
        confidence: sanitizeText(extractionRaw.confidence, 20),
        warnings: warnings
      },
      extractedAt: sanitizeText(raw.extractedAt, 60)
    };
  }

  /* ---------------------------------------------------------------- */
  /* 元数据                                                            */
  /* ---------------------------------------------------------------- */

  /** 用于去重的文章键：规范链接（去掉锚点与跟踪参数）优先，其次标题 + 域名。 */
  function urlKey(article) {
    if (!isObject(article)) return '';
    const raw = safeHttpUrl(article.canonicalUrl) || safeHttpUrl(article.url);
    if (raw) {
      try {
        const url = new URL(raw);
        url.hash = '';
        url.hostname = url.hostname.toLowerCase();
        const drop = [];
        url.searchParams.forEach(function (value, key) {
          if (TRACKING_PARAM_RE.test(key)) drop.push(key);
        });
        drop.forEach(function (key) { url.searchParams.delete(key); });
        url.searchParams.sort();
        let href = url.href;
        if (href.endsWith('?')) href = href.slice(0, -1);
        return 'url:' + href;
      } catch (err) {
        /* 退回标题键 */
      }
    }
    const title = sanitizeText(article.title, 300).toLowerCase().replace(/\s+/g, ' ');
    if (!title) return '';
    const host = normalizeHostSimple(article.host || hostFromUrl(article.url || article.canonicalUrl));
    return 'title:' + title + '|' + host;
  }

  function normalizeTags(input) {
    let parts = [];
    if (Array.isArray(input)) {
      input.forEach(function (item) {
        if (typeof item === 'string') parts = parts.concat(item.split(/[,，;；\n]+/));
      });
    } else if (typeof input === 'string') {
      parts = input.split(/[,，;；\n]+/);
    }
    const out = [];
    const seen = new Set();
    for (let i = 0; i < parts.length; i += 1) {
      let tag = String(parts[i] || '').trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim();
      if (!tag) continue;
      if (tag.length > MAX_TAG_LENGTH) tag = tag.slice(0, MAX_TAG_LENGTH).trim();
      const lower = tag.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(tag);
      if (out.length >= MAX_TAGS) break;
    }
    return out;
  }

  function sanitizeNote(value) {
    return sanitizeText(typeof value === 'string' ? value : '', MAX_NOTE_LENGTH);
  }

  function sanitizeMeta(raw) {
    if (!isObject(raw)) return null;
    const id = sanitizeText(raw.id, 80);
    if (!ID_RE.test(id)) return null;
    const statsRaw = isObject(raw.stats) ? raw.stats : {};
    const savedAt = validTimestamp(raw.savedAt);
    const updatedAt = validTimestamp(raw.updatedAt) || savedAt;
    return {
      id: id,
      urlKey: sanitizeText(raw.urlKey, 1000),
      title: sanitizeText(raw.title, MAX_TITLE_LENGTH) || '未命名文章',
      siteName: sanitizeText(raw.siteName, 120),
      host: sanitizeText(raw.host, 120),
      section: sanitizeText(raw.section, 160),
      byline: sanitizeText(raw.byline, 300),
      publishedAt: sanitizeText(raw.publishedAt, 60),
      lang: normalizeLang(raw.lang),
      url: safeHttpUrl(raw.url),
      excerpt: sanitizeText(raw.excerpt, 400),
      stats: {
        chars: nonNegInt(statsRaw.chars),
        words: nonNegInt(statsRaw.words),
        cjk: nonNegInt(statsRaw.cjk),
        paragraphs: nonNegInt(statsRaw.paragraphs),
        readingMinutes: Math.max(1, nonNegInt(statsRaw.readingMinutes, 1))
      },
      blockCount: nonNegInt(raw.blockCount),
      methodLabel: sanitizeText(raw.methodLabel, 120),
      savedAt: savedAt,
      updatedAt: updatedAt,
      favorite: !!raw.favorite,
      tags: normalizeTags(raw.tags),
      note: sanitizeNote(raw.note),
      readCount: nonNegInt(raw.readCount),
      lastReadAt: validTimestamp(raw.lastReadAt)
    };
  }

  function buildMeta(article, options) {
    const opts = isObject(options) ? options : {};
    const now = validTimestamp(opts.now) || Date.now();
    const existing = isObject(opts.existing) ? opts.existing : null;
    const cleanUrl = article.canonicalUrl || article.url || '';
    const meta = {
      id: opts.id,
      urlKey: opts.urlKey || urlKey(article),
      title: article.title,
      siteName: article.siteName || '',
      host: normalizeHostSimple(article.host || hostFromUrl(cleanUrl)),
      section: article.section || '',
      byline: article.byline || '',
      publishedAt: article.publishedAt || '',
      lang: article.lang || 'en',
      url: cleanUrl,
      excerpt: excerptFromBlocks(article.blocks),
      stats: article.stats,
      blockCount: article.blocks.length,
      methodLabel: (article.extraction && article.extraction.methodLabel) || '',
      savedAt: now,
      updatedAt: now,
      favorite: false,
      tags: [],
      note: '',
      readCount: 0,
      lastReadAt: 0
    };
    if (existing) {
      meta.savedAt = validTimestamp(existing.savedAt) || now;
      meta.favorite = !!existing.favorite;
      meta.tags = normalizeTags(existing.tags);
      meta.note = sanitizeNote(existing.note);
      meta.readCount = nonNegInt(existing.readCount);
      meta.lastReadAt = validTimestamp(existing.lastReadAt);
    } else {
      const importedSavedAt = validTimestamp(opts.savedAt);
      if (importedSavedAt) meta.savedAt = importedSavedAt;
      if (typeof opts.favorite === 'boolean') meta.favorite = opts.favorite;
      if (opts.tags !== undefined) meta.tags = normalizeTags(opts.tags);
      if (opts.note !== undefined) meta.note = sanitizeNote(opts.note);
    }
    return sanitizeMeta(meta);
  }

  /* ---------------------------------------------------------------- */
  /* 检索、排序与统计                                                  */
  /* ---------------------------------------------------------------- */

  function filterAndSort(index, options) {
    const opts = isObject(options) ? options : {};
    const source = Array.isArray(index) ? index.filter(isObject) : [];
    const query = String(opts.query || '').trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    const hostFilter = normalizeHostSimple(opts.host);
    const tagFilter = String(opts.tag || '').trim().toLowerCase();
    const haystacks = isObject(opts.haystacks) ? opts.haystacks : null;

    const out = source.filter(function (meta) {
      if (opts.favoriteOnly && !meta.favorite) return false;
      if (hostFilter && normalizeHostSimple(meta.host) !== hostFilter) return false;
      if (tagFilter) {
        const tags = Array.isArray(meta.tags) ? meta.tags : [];
        if (!tags.some(function (tag) { return String(tag).toLowerCase() === tagFilter; })) return false;
      }
      if (tokens.length) {
        let hay = [
          meta.title, meta.siteName, meta.host, meta.byline, meta.section,
          (Array.isArray(meta.tags) ? meta.tags.join(' ') : ''), meta.note, meta.excerpt
        ].join(' ').toLowerCase();
        if (haystacks && haystacks[meta.id]) hay += ' ' + String(haystacks[meta.id]).toLowerCase();
        for (let i = 0; i < tokens.length; i += 1) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });

    const sort = opts.sort || 'recent';
    if (sort === 'saved-asc') {
      out.sort(function (a, b) { return (a.savedAt || 0) - (b.savedAt || 0); });
    } else if (sort === 'updated-desc') {
      out.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    } else if (sort === 'title-asc') {
      out.sort(function (a, b) {
        return String(a.title || '').localeCompare(String(b.title || ''), 'zh-Hans-CN', { sensitivity: 'base', numeric: true });
      });
    } else if (sort === 'reading-desc') {
      out.sort(function (a, b) {
        const am = (a.stats && a.stats.readingMinutes) || 0;
        const bm = (b.stats && b.stats.readingMinutes) || 0;
        return bm - am;
      });
    }
    return out;
  }

  function allTags(index) {
    const map = new Map();
    (Array.isArray(index) ? index : []).forEach(function (meta) {
      if (!meta || !Array.isArray(meta.tags)) return;
      meta.tags.forEach(function (tag) {
        const key = String(tag).toLowerCase();
        if (!key) return;
        if (!map.has(key)) map.set(key, { tag: String(tag), count: 0 });
        map.get(key).count += 1;
      });
    });
    return Array.from(map.values()).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag, 'zh-Hans-CN', { sensitivity: 'base' });
    });
  }

  function summarizeIndex(index) {
    const summary = {
      count: 0,
      favorites: 0,
      words: 0,
      cjk: 0,
      chars: 0,
      readingMinutes: 0,
      sites: 0,
      tags: 0,
      latestSavedAt: 0,
      oldestSavedAt: 0
    };
    const sites = new Set();
    const tags = new Set();
    (Array.isArray(index) ? index : []).forEach(function (meta) {
      if (!meta) return;
      summary.count += 1;
      if (meta.favorite) summary.favorites += 1;
      const stats = isObject(meta.stats) ? meta.stats : {};
      summary.words += nonNegInt(stats.words);
      summary.cjk += nonNegInt(stats.cjk);
      summary.chars += nonNegInt(stats.chars);
      summary.readingMinutes += Math.max(1, nonNegInt(stats.readingMinutes, 1));
      const site = normalizeHostSimple(meta.host) || sanitizeText(meta.siteName, 120);
      if (site) sites.add(site);
      (Array.isArray(meta.tags) ? meta.tags : []).forEach(function (tag) {
        const key = String(tag).toLowerCase();
        if (key) tags.add(key);
      });
      const saved = validTimestamp(meta.savedAt);
      if (saved) {
        if (!summary.latestSavedAt || saved > summary.latestSavedAt) summary.latestSavedAt = saved;
        if (!summary.oldestSavedAt || saved < summary.oldestSavedAt) summary.oldestSavedAt = saved;
      }
    });
    summary.sites = sites.size;
    summary.tags = tags.size;
    return summary;
  }

  /* ---------------------------------------------------------------- */
  /* 展示辅助                                                          */
  /* ---------------------------------------------------------------- */

  function formatRelativeTime(timestamp, now) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || ts <= 0) return '';
    const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    const diff = current - ts;
    if (diff < 0) {
      return formatAbsoluteDate(ts, current);
    }
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 48 * 60 * 60 * 1000) return '昨天';
    if (diff < 7 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    return formatAbsoluteDate(ts, current);
  }

  function formatAbsoluteDate(ts, now) {
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const currentYear = new Date(now).getFullYear();
    return (year === currentYear ? '' : year + '年') + month + '月' + day + '日';
  }

  function formatBytes(bytes) {
    const value = Math.max(0, Number(bytes) || 0);
    if (value < 1024) return Math.round(value) + ' B';
    if (value < 1024 * 1024) return (value / 1024).toFixed(value < 10240 ? 1 : 0) + ' KB';
    return (value / (1024 * 1024)).toFixed(2) + ' MB';
  }

  /* ---------------------------------------------------------------- */
  /* 存储层                                                            */
  /* ---------------------------------------------------------------- */

  function toStorageError(err) {
    if (err && (err.code === 'QUOTA_EXCEEDED' || err.code === 'STORAGE_ERROR')) return err;
    const message = String((err && err.message) || err || '');
    if (/quota/i.test(message)) {
      return kbError('QUOTA_EXCEEDED', '知识库存储空间不足，请清理旧文章或导出备份后再试。');
    }
    return kbError('STORAGE_ERROR', '无法写入本地知识库：' + (message || '未知错误'));
  }

  function estimateBytes(value) {
    try {
      return JSON.stringify(value).length * 2;
    } catch (err) {
      return 0;
    }
  }

  function createKBStore(storage) {
    const backend = storage || (
      typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null
    );
    if (!backend) throw kbError('STORAGE_UNAVAILABLE', '当前环境不支持本地存储');

    async function readIndex() {
      let stored = null;
      try {
        stored = await backend.get(INDEX_KEY);
      } catch (err) {
        throw toStorageError(err);
      }
      const raw = stored && Array.isArray(stored[INDEX_KEY]) ? stored[INDEX_KEY] : [];
      const out = [];
      const seen = new Set();
      raw.forEach(function (item) {
        const meta = sanitizeMeta(item);
        if (!meta || seen.has(meta.id)) return;
        seen.add(meta.id);
        out.push(meta);
      });
      return out;
    }

    async function writeIndex(list) {
      const payload = {};
      payload[INDEX_KEY] = list;
      try {
        await backend.set(payload);
      } catch (err) {
        throw toStorageError(err);
      }
    }

    async function list() {
      return readIndex();
    }

    async function get(id) {
      const cleanId = typeof id === 'string' ? id : '';
      if (!cleanId) return null;
      const key = ARTICLE_PREFIX + cleanId;
      let stored = null;
      try {
        stored = await backend.get(key);
      } catch (err) {
        return null;
      }
      const record = stored ? stored[key] : null;
      return sanitizeArticle(record);
    }

    async function getMeta(id) {
      const cleanId = typeof id === 'string' ? id : '';
      if (!cleanId) return null;
      const index = await readIndex();
      return index.find(function (meta) { return meta.id === cleanId; }) || null;
    }

    async function loadAll() {
      let all = null;
      try {
        all = await backend.get(null);
      } catch (err) {
        throw toStorageError(err);
      }
      const raw = all && Array.isArray(all[INDEX_KEY]) ? all[INDEX_KEY] : [];
      const index = [];
      const seen = new Set();
      raw.forEach(function (item) {
        const meta = sanitizeMeta(item);
        if (!meta || seen.has(meta.id)) return;
        seen.add(meta.id);
        index.push(meta);
      });
      const records = {};
      Object.keys(all || {}).forEach(function (key) {
        if (key.indexOf(ARTICLE_PREFIX) !== 0) return;
        const id = key.slice(ARTICLE_PREFIX.length);
        const record = sanitizeArticle(all[key]);
        if (record) records[id] = record;
      });
      return { index: index, records: records };
    }

    async function save(rawArticle, options) {
      const article = sanitizeArticle(rawArticle);
      if (!article) throw kbError('EMPTY_ARTICLE', '提取结果中没有可保存的正文');
      const opts = isObject(options) ? options : {};
      const now = validTimestamp(opts.now) || Date.now();
      const index = await readIndex();
      const key = urlKey(article);
      let existingPos = -1;
      if (key) {
        for (let i = 0; i < index.length; i += 1) {
          if (index[i].urlKey === key) { existingPos = i; break; }
        }
      }
      const existing = existingPos >= 0 ? index[existingPos] : null;
      const id = existing ? existing.id : generateId();
      const meta = buildMeta(article, {
        id: id,
        urlKey: key,
        now: now,
        existing: existing,
        savedAt: opts.savedAt,
        favorite: opts.favorite,
        tags: opts.tags,
        note: opts.note
      });
      if (!meta) throw kbError('INVALID_META', '无法生成文章元数据');
      const rest = existingPos >= 0 ? index.filter(function (item, i) { return i !== existingPos; }) : index;
      const nextIndex = [meta].concat(rest);
      const recordKey = ARTICLE_PREFIX + id;
      const payload = {};
      payload[recordKey] = article;
      try {
        await backend.set(payload);
      } catch (err) {
        throw toStorageError(err);
      }
      try {
        await writeIndex(nextIndex);
      } catch (err) {
        if (!existing) {
          try { await backend.remove([recordKey]); } catch (cleanupErr) { /* 忽略 */ }
        }
        throw toStorageError(err);
      }
      return { id: id, created: !existing, meta: meta };
    }

    async function remove(ids) {
      const wanted = Array.from(new Set(
        (Array.isArray(ids) ? ids : [ids]).filter(function (id) { return typeof id === 'string' && id; })
      ));
      if (!wanted.length) return 0;
      const index = await readIndex();
      const wantedSet = new Set(wanted);
      const removedCount = index.filter(function (meta) { return wantedSet.has(meta.id); }).length;
      const nextIndex = index.filter(function (meta) { return !wantedSet.has(meta.id); });
      const keys = wanted.map(function (id) { return ARTICLE_PREFIX + id; });
      try {
        await backend.remove(keys);
      } catch (err) {
        throw toStorageError(err);
      }
      if (nextIndex.length !== index.length) await writeIndex(nextIndex);
      return removedCount;
    }

    async function clear() {
      let all = null;
      try {
        all = await backend.get(null);
      } catch (err) {
        throw toStorageError(err);
      }
      const articleKeys = Object.keys(all || {}).filter(function (key) {
        return key.indexOf(ARTICLE_PREFIX) === 0;
      });
      const keys = articleKeys.slice();
      if (all && Object.prototype.hasOwnProperty.call(all, INDEX_KEY)) keys.push(INDEX_KEY);
      if (keys.length) {
        try {
          await backend.remove(keys);
        } catch (err) {
          throw toStorageError(err);
        }
      }
      return articleKeys.length;
    }

    async function updateMeta(id, patch) {
      const cleanId = typeof id === 'string' ? id : '';
      if (!cleanId) throw kbError('NOT_FOUND', '缺少文章 ID');
      const index = await readIndex();
      const pos = index.findIndex(function (meta) { return meta.id === cleanId; });
      if (pos < 0) throw kbError('NOT_FOUND', '知识库中没有这篇文章，可能已被删除');
      const next = Object.assign({}, index[pos]);
      const p = isObject(patch) ? patch : {};
      if (typeof p.favorite === 'boolean') next.favorite = p.favorite;
      if (p.tags !== undefined) next.tags = normalizeTags(p.tags);
      if (p.note !== undefined) next.note = sanitizeNote(p.note);
      if (typeof p.readCount === 'number' && Number.isFinite(p.readCount)) {
        next.readCount = Math.max(0, Math.floor(p.readCount));
      }
      if (typeof p.lastReadAt === 'number' && Number.isFinite(p.lastReadAt)) {
        next.lastReadAt = Math.max(0, Math.floor(p.lastReadAt));
      }
      const normalized = sanitizeMeta(next);
      if (!normalized) throw kbError('INVALID_META', '文章元数据无效');
      index[pos] = normalized;
      await writeIndex(index);
      return normalized;
    }

    async function markRead(id) {
      try {
        const meta = await getMeta(id);
        if (!meta) return null;
        return await updateMeta(id, { readCount: meta.readCount + 1, lastReadAt: Date.now() });
      } catch (err) {
        return null;
      }
    }

    /** 清理没有索引的孤立正文、以及索引中正文缺失 / 损坏的条目。 */
    async function repair() {
      let all = null;
      try {
        all = await backend.get(null);
      } catch (err) {
        throw toStorageError(err);
      }
      const data = all || {};
      const rawIndex = Array.isArray(data[INDEX_KEY]) ? data[INDEX_KEY] : [];
      const validIndex = [];
      const keepIds = new Set();
      rawIndex.forEach(function (item) {
        const meta = sanitizeMeta(item);
        if (!meta || keepIds.has(meta.id)) return;
        const record = sanitizeArticle(data[ARTICLE_PREFIX + meta.id]);
        if (!record) return;
        keepIds.add(meta.id);
        validIndex.push(meta);
      });
      const orphanKeys = Object.keys(data).filter(function (key) {
        if (key.indexOf(ARTICLE_PREFIX) !== 0) return false;
        return !keepIds.has(key.slice(ARTICLE_PREFIX.length));
      });
      try {
        if (orphanKeys.length) await backend.remove(orphanKeys);
      } catch (err) {
        throw toStorageError(err);
      }
      if (validIndex.length !== rawIndex.length) await writeIndex(validIndex);
      return { removedOrphans: orphanKeys.length, removedIndex: rawIndex.length - validIndex.length };
    }

    async function usage() {
      let used = 0;
      try {
        if (typeof backend.getBytesInUse === 'function') {
          used = await backend.getBytesInUse(null);
        } else {
          const all = await backend.get(null);
          used = estimateBytes(all);
        }
      } catch (err) {
        used = 0;
      }
      let quota = Number(backend.QUOTA_BYTES);
      if (!Number.isFinite(quota) || quota <= 0) quota = DEFAULT_QUOTA_BYTES;
      const bytes = Math.max(0, Number(used) || 0);
      return { used: bytes, quota: quota, ratio: Math.min(1, bytes / quota) };
    }

    async function exportData(ids) {
      const all = await loadAll();
      const wanted = Array.isArray(ids) && ids.length ? new Set(ids) : null;
      const articles = [];
      all.index.forEach(function (meta) {
        if (wanted && !wanted.has(meta.id)) return;
        const record = all.records[meta.id];
        if (!record) return;
        articles.push({ meta: meta, article: record });
      });
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        app: '阅页',
        exportedAt: new Date().toISOString(),
        count: articles.length,
        articles: articles
      };
    }

    async function importData(payload) {
      let entries = null;
      if (Array.isArray(payload)) entries = payload;
      else if (isObject(payload)) {
        if (Array.isArray(payload.articles)) entries = payload.articles;
        else if (Array.isArray(payload.items)) entries = payload.items;
        else if (Array.isArray(payload.blocks)) entries = [payload];
        else if (isObject(payload.article)) entries = [payload];
      }
      if (!entries) throw kbError('INVALID_BACKUP', '备份文件格式不正确，无法识别其中的文章数据');
      if (entries.length > 5000) throw kbError('INVALID_BACKUP', '备份文件包含过多条目，已取消导入');

      const result = { imported: 0, updated: 0, skipped: 0, errors: [], quotaExceeded: false };
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        let rawArticle = entry;
        let rawMeta = null;
        if (isObject(entry) && isObject(entry.article)) {
          rawArticle = entry.article;
          rawMeta = isObject(entry.meta) ? entry.meta : null;
        }
        const clean = sanitizeArticle(rawArticle);
        if (!clean) {
          result.skipped += 1;
          continue;
        }
        try {
          const saved = await save(clean, rawMeta ? {
            savedAt: rawMeta.savedAt,
            favorite: rawMeta.favorite,
            tags: rawMeta.tags,
            note: rawMeta.note
          } : undefined);
          if (saved.created) {
            result.imported += 1;
          } else {
            result.updated += 1;
            if (rawMeta) {
              const patch = {};
              if (typeof rawMeta.favorite === 'boolean') patch.favorite = rawMeta.favorite;
              if (rawMeta.tags !== undefined) patch.tags = rawMeta.tags;
              if (rawMeta.note !== undefined) patch.note = rawMeta.note;
              if (Object.keys(patch).length) await updateMeta(saved.id, patch);
            }
          }
        } catch (err) {
          if (err && err.code === 'QUOTA_EXCEEDED') {
            result.quotaExceeded = true;
            result.errors.push('存储空间不足，已停止导入（第 ' + (i + 1) + ' 条）');
            break;
          }
          result.skipped += 1;
          result.errors.push(String((err && err.message) || err));
        }
      }
      return result;
    }

    return {
      list: list,
      get: get,
      getMeta: getMeta,
      loadAll: loadAll,
      save: save,
      remove: remove,
      clear: clear,
      updateMeta: updateMeta,
      markRead: markRead,
      repair: repair,
      usage: usage,
      exportData: exportData,
      importData: importData
    };
  }

  const API = {
    INDEX_KEY: INDEX_KEY,
    ARTICLE_PREFIX: ARTICLE_PREFIX,
    EXPORT_FORMAT: EXPORT_FORMAT,
    EXPORT_VERSION: EXPORT_VERSION,
    DEFAULT_QUOTA_BYTES: DEFAULT_QUOTA_BYTES,
    MAX_TAGS: MAX_TAGS,
    MAX_NOTE_LENGTH: MAX_NOTE_LENGTH,
    createKBStore: createKBStore,
    sanitizeArticle: sanitizeArticle,
    sanitizeBlock: sanitizeBlock,
    sanitizeMeta: sanitizeMeta,
    sanitizeText: sanitizeText,
    sanitizeNote: sanitizeNote,
    normalizeTags: normalizeTags,
    safeHttpUrl: safeHttpUrl,
    urlKey: urlKey,
    computeStats: computeStats,
    articlePlainText: articlePlainText,
    excerptFromBlocks: excerptFromBlocks,
    normalizeHostSimple: normalizeHostSimple,
    filterAndSort: filterAndSort,
    allTags: allTags,
    summarizeIndex: summarizeIndex,
    formatRelativeTime: formatRelativeTime,
    formatBytes: formatBytes
  };

  global.NewsReaderKB = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
