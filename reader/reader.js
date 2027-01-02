/*
 * 阅页 · 阅读视图逻辑
 */
(function () {
  'use strict';

  const Shared = window.NewsReaderShared;
  const Format = window.NewsReaderFormat;
  const KB = window.NewsReaderKB;
  let kbStore = null;
  try {
    kbStore = KB ? KB.createKBStore() : null;
  } catch (err) {
    kbStore = null;
  }

  const els = {};
  let settings = Shared.normalizeSettings(Shared.DEFAULT_SETTINGS);
  let articleData = null;
  let articleSource = '';
  let articleKbMeta = null;
  let articleKbId = '';
  let toastTimer = 0;
  let scrollTicking = false;
  let pdfBusy = false;

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    [
      'progressBar', 'brandHome', 'btnTheme', 'themeLabel', 'btnFontDown', 'fontValue', 'btnFontUp',
      'btnWidth', 'widthLabel', 'fontSelect', 'btnImages', 'imagesLabel', 'btnCopy', 'btnDownload', 'btnPdf', 'btnPrint', 'btnOriginal', 'btnLibrary',
      'article', 'sourceBadge', 'section', 'title',
      'description', 'byline', 'pubdate', 'readtime', 'hero', 'heroImg', 'heroCaption', 'warningBox',
      'warningList', 'body', 'methodLabel', 'statsLine', 'kbNote', 'btnCopyFoot', 'btnDownloadFoot', 'btnPdfFoot', 'btnOriginalFoot',
      'emptyState', 'emptyTitle', 'emptyText', 'emptySteps', 'emptyLink', 'btnTop', 'toast'
    ].forEach(function (id) { els[id] = document.getElementById(id); });
    els.metaSeps = Array.from(document.querySelectorAll('.meta-sep'));

    populateFontSelect();
    bindEvents();
    settings = await loadSettings();
    applySettings();
    await loadArticle();
    updateProgress();

    try {
      chrome.storage.onChanged.addListener(onStorageChanged);
    } catch (err) {
      /* 忽略 */
    }
  }

  /* ---------------------------------------------------------------- */
  /* 设置                                                              */
  /* ---------------------------------------------------------------- */

  function populateFontSelect() {
    if (!els.fontSelect) return;
    els.fontSelect.replaceChildren();
    Shared.FONTS.forEach(function (font) {
      const option = document.createElement('option');
      option.value = font.id;
      option.textContent = font.label;
      els.fontSelect.appendChild(option);
    });
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.sync.get({ settings: Shared.DEFAULT_SETTINGS });
      return Shared.normalizeSettings(stored.settings);
    } catch (err) {
      return Shared.normalizeSettings(Shared.DEFAULT_SETTINGS);
    }
  }

  function persistSettings() {
    try {
      chrome.storage.sync.set({ settings: settings }).catch(function () { /* 忽略 */ });
    } catch (err) {
      /* 忽略 */
    }
  }

  function onStorageChanged(changes, area) {
    if (area !== 'sync' || !changes.settings) return;
    const next = Shared.normalizeSettings(changes.settings.newValue);
    const imagesChanged = next.showImages !== settings.showImages;
    settings = next;
    applySettings();
    if (imagesChanged && articleData) renderArticle(articleData);
  }

  function applySettings() {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.width = settings.lineWidth;
    root.style.setProperty('--font-size', settings.fontSize + 'px');
    root.style.setProperty('--font-read', Shared.fontStack(settings.fontFamily));
    els.fontValue.textContent = String(settings.fontSize);
    const widthItem = Shared.LINE_WIDTHS.find(function (w) { return w.id === settings.lineWidth; }) || Shared.LINE_WIDTHS[1];
    els.widthLabel.textContent = widthItem.label;
    els.themeLabel.textContent = Shared.themeLabel(settings.theme);
    if (els.fontSelect) els.fontSelect.value = settings.fontFamily;
    if (els.btnImages) {
      const imagesOn = !!settings.showImages;
      els.btnImages.classList.toggle('is-off', !imagesOn);
      els.btnImages.setAttribute('aria-pressed', imagesOn ? 'true' : 'false');
      els.btnImages.title = (imagesOn ? '隐藏图片' : '显示图片') + ' (I)';
      if (els.imagesLabel) els.imagesLabel.textContent = imagesOn ? '有图' : '无图';
    }
    els.btnFontDown.disabled = settings.fontSize <= Shared.SETTING_LIMITS.minFont;
    els.btnFontUp.disabled = settings.fontSize >= Shared.SETTING_LIMITS.maxFont;
  }

  function toggleImages() {
    settings.showImages = !settings.showImages;
    applySettings();
    persistSettings();
    if (articleData) renderArticle(articleData);
    showToast(settings.showImages ? '已显示图片' : '已隐藏图片');
  }

  function setFontFamily(id) {
    const next = Shared.normalizeSettings(Object.assign({}, settings, { fontFamily: id })).fontFamily;
    if (next === settings.fontFamily) return;
    settings.fontFamily = next;
    applySettings();
    persistSettings();
    showToast('已切换为 ' + Shared.fontLabel(next) + ' 字体');
  }

  function cycleFont() {
    const list = Shared.FONTS;
    let index = list.findIndex(function (f) { return f.id === settings.fontFamily; });
    if (index < 0) index = 0;
    const next = list[(index + 1) % list.length];
    setFontFamily(next.id);
  }

  function cycleTheme() {
    const list = Shared.THEMES;
    let index = list.findIndex(function (t) { return t.id === settings.theme; });
    if (index < 0) index = 0;
    const next = list[(index + 1) % list.length];
    settings.theme = next.id;
    applySettings();
    persistSettings();
    showToast('已切换为「' + next.label + '」主题');
  }

  function cycleWidth() {
    const list = Shared.LINE_WIDTHS;
    let index = list.findIndex(function (w) { return w.id === settings.lineWidth; });
    if (index < 0) index = 1;
    const next = list[(index + 1) % list.length];
    settings.lineWidth = next.id;
    applySettings();
    persistSettings();
    showToast('版心宽度已切换为「' + next.label + '」');
  }

  function changeFont(delta) {
    const next = Math.min(
      Shared.SETTING_LIMITS.maxFont,
      Math.max(Shared.SETTING_LIMITS.minFont, settings.fontSize + delta)
    );
    if (next === settings.fontSize) return;
    settings.fontSize = next;
    applySettings();
    persistSettings();
  }

  /* ---------------------------------------------------------------- */
  /* 载入文章                                                          */
  /* ---------------------------------------------------------------- */

  async function loadArticle() {
    const params = new URLSearchParams(location.search);
    const id = params.get('id');
    let record = null;
    let meta = null;
    let fromKb = false;
    let recordId = '';

    // 1. 优先从本地知识库读取（持久保存，刷新或重启浏览器后仍可直接打开）
    if (id && kbStore) {
      try {
        const kbRecord = await kbStore.get(id);
        if (isUsableRecord(kbRecord)) {
          record = kbRecord;
          fromKb = true;
          recordId = id;
          try {
            meta = await kbStore.getMeta(id);
          } catch (err) {
            meta = null;
          }
        }
      } catch (err) {
        record = null;
      }
    }

    // 2. 没有指定 id 时，默认打开知识库最近保存的一篇
    if (!record && !id && kbStore) {
      try {
        const list = await kbStore.list();
        if (list.length) {
          const latest = await kbStore.get(list[0].id);
          if (isUsableRecord(latest)) {
            record = latest;
            fromKb = true;
            recordId = list[0].id;
            meta = list[0];
          }
        }
      } catch (err) {
        record = null;
      }
    }

    // 3. 退回临时会话缓存（旧链接、知识库写入失败时的兜底）
    if (!record) {
      try {
        let key = id ? 'article:' + id : '';
        if (!key) {
          const storedIndex = await chrome.storage.session.get('articleIndex');
          const index = storedIndex && storedIndex.articleIndex;
          if (Array.isArray(index) && index.length) key = 'article:' + index[0];
        }
        if (key) {
          const stored = await chrome.storage.session.get(key);
          record = stored ? stored[key] : null;
          if (record) {
            fromKb = false;
            recordId = '';
          }
        }
      } catch (err) {
        record = null;
      }
    }

    if (isUsableRecord(record)) {
      articleData = record;
      articleSource = fromKb ? 'kb' : 'session';
      articleKbMeta = fromKb ? meta : null;
      articleKbId = fromKb ? recordId : '';
      if (fromKb && articleKbId) {
        try {
          if (kbStore) kbStore.markRead(articleKbId).catch(function () { /* 忽略 */ });
        } catch (err) {
          /* 忽略 */
        }
      }
      renderArticle(record);
      return;
    }
    if (record && typeof record === 'object') {
      renderEmpty('提取结果中没有可显示的正文，请回到原文页面重新提取。', record);
    } else {
      renderEmpty(
        id ? '这篇文章不在本地知识库或临时缓存中，可能已被删除。请从知识库或原文页面重新打开。' : '',
        null
      );
    }
  }

  function isUsableRecord(record) {
    return !!(
      record &&
      typeof record === 'object' &&
      typeof record.title === 'string' &&
      Array.isArray(record.blocks) &&
      record.blocks.length > 0
    );
  }

  function renderEmpty(message, record) {
    articleData = null;
    els.article.hidden = true;
    els.emptyState.hidden = false;
    document.title = '阅页 · 阅读视图';

    if (message) {
      els.emptyTitle.textContent = '这篇文章没能打开';
      els.emptyText.textContent = message;
      els.emptySteps.hidden = true;
    } else {
      els.emptyTitle.textContent = '还没有可阅读的文章';
      els.emptyText.textContent = '在新闻文章页面点击浏览器工具栏中的「阅页」图标，选择「阅读视图」，全文就会在这里以干净的排版打开。';
      els.emptySteps.hidden = false;
    }

    const original = record ? (safeHttpUrl(record.canonicalUrl) || safeHttpUrl(record.url)) : '';
    if (original) {
      els.emptyLink.href = original;
      els.emptyLink.hidden = false;
    } else {
      els.emptyLink.hidden = true;
      els.emptyLink.removeAttribute('href');
    }
    updateProgress();
  }

  /* ---------------------------------------------------------------- */
  /* 渲染                                                              */
  /* ---------------------------------------------------------------- */

  function renderArticle(article) {
    els.emptyState.hidden = true;
    els.emptyLink.hidden = true;
    els.article.hidden = false;

    const lang = normalizeLang(article.lang);
    els.article.lang = lang;
    document.title = (cleanStr(article.title) || '未命名文章') + ' · 阅页';

    // 来源与栏目
    els.sourceBadge.textContent = cleanStr(article.siteName) || cleanStr(article.host) || '来源';
    const section = cleanStr(article.section);
    els.section.hidden = !section;
    els.section.textContent = section;

    // 标题与导语
    els.title.textContent = cleanStr(article.title) || '未命名文章';
    const description = cleanStr(article.description);
    els.description.hidden = !description;
    els.description.textContent = description;

    // 作者、日期、阅读时长
    els.metaSeps.forEach(function (sep) { sep.hidden = true; });
    els.byline.hidden = true;
    els.pubdate.hidden = true;
    els.readtime.hidden = true;

    const metaEls = [];
    const byline = cleanStr(article.byline);
    if (byline) {
      els.byline.textContent = byline;
      metaEls.push(els.byline);
    }
    const dateText = Format.formatDate(article.publishedAt, lang);
    if (dateText) {
      els.pubdate.textContent = dateText;
      const rawDate = cleanStr(article.publishedAt);
      if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) els.pubdate.setAttribute('datetime', rawDate);
      else els.pubdate.removeAttribute('datetime');
      metaEls.push(els.pubdate);
    }
    els.readtime.textContent = Format.formatStats(article.stats).reading + '阅读';
    metaEls.push(els.readtime);
    metaEls.forEach(function (el, index) {
      el.hidden = false;
      if (index > 0 && els.metaSeps[index - 1]) els.metaSeps[index - 1].hidden = false;
    });

    // 封面图
    const blocks = Array.isArray(article.blocks) ? article.blocks : [];
    const firstImage = blocks.find(function (b) { return b && b.type === 'image' && typeof b.src === 'string'; });
    const hero = article.heroImage;
    const heroSrc = hero ? safeHttpUrl(hero.src) : '';
    if (settings.showImages && heroSrc && !(firstImage && firstImage.src === heroSrc)) {
      els.hero.hidden = false;
      els.heroImg.src = heroSrc;
      els.heroImg.alt = cleanStr(hero.alt) || cleanStr(article.title);
      const heroCaption = cleanStr(hero.caption);
      els.heroCaption.hidden = !heroCaption;
      els.heroCaption.textContent = heroCaption;
    } else {
      els.hero.hidden = true;
      els.heroImg.removeAttribute('src');
      els.heroCaption.hidden = true;
      els.heroCaption.textContent = '';
    }

    // 阅读提示
    const extraction = article.extraction && typeof article.extraction === 'object' ? article.extraction : {};
    const warnings = Array.isArray(extraction.warnings) ? extraction.warnings : [];
    els.warningList.replaceChildren();
    warnings.forEach(function (warning) {
      const text = typeof warning === 'string' ? warning : cleanStr(warning && warning.text);
      if (!text) return;
      const li = document.createElement('li');
      li.textContent = text;
      els.warningList.appendChild(li);
    });
    els.warningBox.hidden = els.warningList.children.length === 0;

    // 正文
    renderBlocks(blocks, lang);
    if (els.body.children.length === 0) {
      renderEmpty('提取结果中没有可显示的正文，请回到原文页面重新提取。', article);
      return;
    }

    // 文末信息
    els.methodLabel.textContent = cleanStr(extraction.methodLabel) || '通用正文识别引擎';
    els.methodLabel.title = cleanStr(extraction.methodDetail);
    els.statsLine.textContent = Format.formatStats(article.stats).combined;
    renderKbNote();

    const originalUrl = safeHttpUrl(article.canonicalUrl) || safeHttpUrl(article.url);
    [els.btnOriginal, els.btnOriginalFoot].forEach(function (a) {
      if (originalUrl) {
        a.href = originalUrl;
        a.hidden = false;
      } else {
        a.hidden = true;
        a.removeAttribute('href');
      }
    });

    updateProgress();
  }

  function renderKbNote() {
    if (!els.kbNote) return;
    if (articleSource === 'kb') {
      const saved = articleKbMeta && articleKbMeta.savedAt
        ? KB.formatRelativeTime(articleKbMeta.savedAt)
        : '';
      const fav = articleKbMeta && articleKbMeta.favorite ? ' · 已收藏' : '';
      els.kbNote.hidden = false;
      els.kbNote.textContent = '已保存在本地知识库' + (saved ? '（' + saved + '）' : '') + fav;
    } else if (articleSource === 'session') {
      els.kbNote.hidden = false;
      els.kbNote.textContent = '临时缓存文章，尚未保存到本地知识库';
    } else {
      els.kbNote.hidden = true;
      els.kbNote.textContent = '';
    }
  }

  function renderBlocks(blocks, lang) {
    els.body.replaceChildren();
    const isCjkLang = /^(zh|ja|ko)/i.test(lang);
    let dropCapDone = false;

    blocks.forEach(function (block) {
      if (!block || typeof block !== 'object') return;

      if (block.type === 'paragraph') {
        const text = cleanStr(block.text);
        if (!text) return;
        const p = document.createElement('p');
        p.textContent = text;
        if (!dropCapDone) {
          dropCapDone = true;
          if (!isCjkLang && text.length >= 80 && /^[A-Za-z]/.test(text)) p.classList.add('drop-cap');
        }
        els.body.appendChild(p);
        return;
      }

      if (block.type === 'heading') {
        const text = cleanStr(block.text);
        if (!text) return;
        const h = document.createElement(block.level === 3 ? 'h3' : 'h2');
        h.textContent = text;
        els.body.appendChild(h);
        return;
      }

      if (block.type === 'quote') {
        const text = cleanStr(block.text);
        if (!text) return;
        const quote = document.createElement('blockquote');
        text.split(/\n+/).forEach(function (line) {
          const part = line.trim();
          if (!part) return;
          const p = document.createElement('p');
          p.textContent = part;
          quote.appendChild(p);
        });
        if (quote.children.length) els.body.appendChild(quote);
        return;
      }

      if (block.type === 'list') {
        const items = Array.isArray(block.items) ? block.items : [];
        const list = document.createElement(block.ordered ? 'ol' : 'ul');
        items.forEach(function (item) {
          const text = cleanStr(item);
          if (!text) return;
          const li = document.createElement('li');
          li.textContent = text;
          list.appendChild(li);
        });
        if (list.children.length) els.body.appendChild(list);
        return;
      }

      if (block.type === 'image') {
        if (!settings.showImages) return;
        const src = safeHttpUrl(block.src);
        if (!src) return;
        const figure = document.createElement('figure');
        const img = document.createElement('img');
        img.src = src;
        img.alt = cleanStr(block.alt);
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', function () { figure.remove(); }, { once: true });
        figure.appendChild(img);
        const caption = cleanStr(block.caption);
        if (caption) {
          const figcaption = document.createElement('figcaption');
          figcaption.textContent = caption;
          figure.appendChild(figcaption);
        }
        els.body.appendChild(figure);
        return;
      }

      if (block.type === 'divider') {
        if (els.body.children.length) els.body.appendChild(document.createElement('hr'));
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* 工具                                                              */
  /* ---------------------------------------------------------------- */

  function cleanStr(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function normalizeLang(value) {
    const raw = cleanStr(value);
    if (!raw) return 'en';
    return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(raw) ? raw : 'en';
  }

  function safeHttpUrl(value) {
    const raw = cleanStr(value);
    if (!raw || !/^https?:\/\//i.test(raw)) return '';
    try {
      const url = new URL(raw);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (err) {
      return '';
    }
  }

  function showToast(message, duration) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, duration || 2400);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      /* 退回 execCommand */
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  /* ---------------------------------------------------------------- */
  /* 操作                                                              */
  /* ---------------------------------------------------------------- */

  async function handleCopy() {
    if (!articleData) return;
    const markdown = Format.articleToMarkdown(articleData);
    const ok = await copyText(markdown);
    showToast(ok ? '已复制全文（Markdown 格式）' : '复制失败，请检查剪贴板权限');
  }

  function handleDownload() {
    if (!articleData) return;
    const markdown = Format.articleToMarkdown(articleData);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = Format.slugifyFilename(articleData.title) + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    showToast('已开始下载 Markdown 文件');
  }

  function setPdfBusy(busy) {
    pdfBusy = busy;
    [els.btnPdf, els.btnPdfFoot].forEach(function (btn) {
      if (!btn) return;
      btn.disabled = busy;
      btn.classList.toggle('is-loading', busy);
    });
    if (els.btnPdf) {
      const label = els.btnPdf.querySelector('.tool-label');
      if (label) label.textContent = busy ? '生成中' : 'PDF';
    }
    if (els.btnPdfFoot) {
      const footLabel = els.btnPdfFoot.lastChild;
      if (footLabel && footLabel.nodeType === 3) {
        footLabel.nodeValue = busy ? ' 生成中…' : ' 导出 PDF';
      }
    }
  }

  async function handleExportPdf() {
    if (!articleData || pdfBusy) return;
    const PDF = window.NewsReaderPDF;
    if (!PDF || typeof PDF.generatePdf !== 'function') {
      showToast('PDF 组件未加载，请刷新页面后重试', 3600);
      return;
    }
    setPdfBusy(true);
    showToast('正在生成 PDF，请稍候…', 60000);
    try {
      const result = await PDF.generatePdf(articleData, {
        showImages: !!settings.showImages,
        fontFamily: settings.fontFamily
      });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = Format.slugifyFilename(articleData.title) + '.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      let message = '已导出 PDF（' + result.pageCount + ' 页）';
      if (result.skippedImages > 0) {
        message += '，' + result.skippedImages + ' 张图片无法嵌入已跳过';
      }
      showToast(message, 3600);
    } catch (err) {
      showToast('导出 PDF 失败：' + String((err && err.message) || err), 4500);
    } finally {
      setPdfBusy(false);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 滚动进度与回到顶部                                                */
  /* ---------------------------------------------------------------- */

  function updateProgress() {
    if (!els.progressBar) return;
    if (els.article.hidden) {
      els.progressBar.style.width = '0%';
      els.btnTop.hidden = true;
      return;
    }
    const doc = document.documentElement;
    const max = Math.max(0, doc.scrollHeight - window.innerHeight);
    const y = window.scrollY || doc.scrollTop || 0;
    const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    els.progressBar.style.width = (ratio * 100).toFixed(2) + '%';
    els.btnTop.hidden = y < 520;
  }

  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      scrollTicking = false;
      updateProgress();
    });
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------------------------------------------------------- */
  /* 事件绑定                                                          */
  /* ---------------------------------------------------------------- */

  function bindEvents() {
    els.brandHome.addEventListener('click', function (event) {
      event.preventDefault();
      scrollToTop();
    });
    els.btnTheme.addEventListener('click', cycleTheme);
    els.btnFontDown.addEventListener('click', function () { changeFont(-1); });
    els.btnFontUp.addEventListener('click', function () { changeFont(1); });
    els.btnWidth.addEventListener('click', cycleWidth);
    if (els.fontSelect) {
      els.fontSelect.addEventListener('change', function () {
        setFontFamily(els.fontSelect.value);
      });
    }
    if (els.btnImages) els.btnImages.addEventListener('click', toggleImages);
    els.btnCopy.addEventListener('click', handleCopy);
    els.btnCopyFoot.addEventListener('click', handleCopy);
    els.btnDownload.addEventListener('click', handleDownload);
    els.btnDownloadFoot.addEventListener('click', handleDownload);
    if (els.btnPdf) els.btnPdf.addEventListener('click', handleExportPdf);
    if (els.btnPdfFoot) els.btnPdfFoot.addEventListener('click', handleExportPdf);
    els.btnPrint.addEventListener('click', function () { window.print(); });
    if (els.btnLibrary) {
      els.btnLibrary.addEventListener('click', function () {
        try {
          chrome.tabs.create({ url: chrome.runtime.getURL('library/library.html') });
        } catch (err) {
          /* 忽略 */
        }
      });
    }
    els.btnTop.addEventListener('click', scrollToTop);
    els.heroImg.addEventListener('error', function () {
      if (els.heroImg.getAttribute('src')) {
        els.hero.hidden = true;
        els.heroCaption.hidden = true;
      }
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const tag = target && target.tagName ? String(target.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;

      if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        cycleTheme();
      } else if (event.key === 'w' || event.key === 'W') {
        event.preventDefault();
        cycleWidth();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        cycleFont();
      } else if (event.key === 'i' || event.key === 'I') {
        event.preventDefault();
        toggleImages();
      } else if (event.key === 'p' || event.key === 'P') {
        event.preventDefault();
        handleExportPdf();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        changeFont(1);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        changeFont(-1);
      }
    });
  }
})();
