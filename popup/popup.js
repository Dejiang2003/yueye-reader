/*
 * 阅页 · 弹窗逻辑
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

  const state = {
    tab: null,
    extractable: false,
    host: '',
    rule: null,
    customRulesText: '',
    busy: null,
    kbIndex: [],
    kbLoaded: false,
    kbOpen: false,
    kbQuery: ''
  };

  const els = {};

  const sitePicker = {
    menu: null,
    activeIndex: -1,
    countries: [],
    countryId: '',
    siteItems: []
  };

  function $(id) {
    return document.getElementById(id);
  }

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    [
      'popup', 'openOptions', 'siteAvatar', 'siteName', 'siteHost', 'ruleBadge', 'pageTitle',
      'btnReader', 'btnUnlock', 'btnCopy', 'copyLabel', 'notice', 'footerText',
      'mainView', 'btnKB', 'kbEntrySub', 'kbCount', 'kbView', 'kbBack', 'kbViewSub',
      'kbManage', 'kbSearch', 'kbList', 'kbEmpty', 'kbEmptyTitle', 'kbEmptyText', 'kbFootNote', 'kbManageFoot',
      'sitePicker', 'countrySelect', 'countrySelectValue', 'countryMenu',
      'siteSelect', 'siteSelectValue', 'siteMenu'
    ].forEach(function (id) { els[id] = $(id); });

    els.openOptions.addEventListener('click', function () {
      chrome.runtime.openOptionsPage();
      window.close();
    });
    els.btnReader.addEventListener('click', handleReader);
    els.btnUnlock.addEventListener('click', handleUnlock);
    els.btnCopy.addEventListener('click', handleCopy);
    els.btnKB.addEventListener('click', openKbView);
    buildSiteMenu();
    els.countrySelect.addEventListener('click', function () {
      toggleSiteMenu('country');
    });
    els.siteSelect.addEventListener('click', function () {
      toggleSiteMenu('site');
    });
    els.countrySelect.addEventListener('keydown', handleSiteTriggerKeydown);
    els.siteSelect.addEventListener('keydown', handleSiteTriggerKeydown);
    document.addEventListener('click', function (event) {
      if (!sitePicker.menu) return;
      if (els.sitePicker.contains(event.target)) return;
      closeSiteMenu();
    });
    els.kbBack.addEventListener('click', closeKbView);
    els.kbManage.addEventListener('click', openLibrary);
    els.kbManageFoot.addEventListener('click', openLibrary);
    els.kbSearch.addEventListener('input', function () {
      state.kbQuery = els.kbSearch.value;
      renderKbList();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (sitePicker.menu) {
          event.preventDefault();
          const trigger = sitePickerTrigger(sitePicker.menu);
          closeSiteMenu();
          trigger.focus();
        } else if (state.kbOpen) {
          event.preventDefault();
          closeKbView();
        } else {
          window.close();
        }
      }
    });

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local' || !changes.kbIndex) return;
        loadKbIndex();
      });
    } catch (err) {
      /* 忽略 */
    }

    els.footerText.textContent = '已内置 ' + Shared.SITE_RULES.length + ' 个站点规则';

    try {
      const stored = await chrome.storage.sync.get({ customRules: '' });
      state.customRulesText = typeof stored.customRules === 'string' ? stored.customRules : '';
    } catch (err) {
      state.customRulesText = '';
    }

    await loadKbIndex();

    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      state.tab = tabs && tabs[0] ? tabs[0] : null;
    } catch (err) {
      state.tab = null;
    }

    renderTab();
  }

  /* ---------------------------------------------------------------- */
  /* 内置站点主页（先选国家，再选新闻平台）                            */
  /* ---------------------------------------------------------------- */

  function createSiteLogo(rule) {
    const logo = document.createElement('span');
    logo.className = 'site-option-logo';
    logo.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.src = '../icons/sites/' + rule.id + '.png';
    img.alt = '';
    img.width = 18;
    img.height = 18;
    img.decoding = 'async';
    img.addEventListener('error', function () {
      logo.classList.add('is-fallback');
      logo.textContent = String(rule.name || '?').trim().charAt(0).toUpperCase();
    });
    logo.appendChild(img);
    return logo;
  }

  function sitePickerItems() {
    if (sitePicker.menu === 'country') return sitePicker.countries;
    if (sitePicker.menu === 'site') return sitePicker.siteItems;
    return [];
  }

  function sitePickerTrigger(menu) {
    return menu === 'country' ? els.countrySelect : els.siteSelect;
  }

  function sitePickerMenu(menu) {
    return menu === 'country' ? els.countryMenu : els.siteMenu;
  }

  function buildSiteMenu() {
    els.countryMenu.replaceChildren();
    els.siteMenu.replaceChildren();
    sitePicker.countries = [];
    sitePicker.siteItems = [];
    sitePicker.menu = null;
    sitePicker.activeIndex = -1;
    sitePicker.countryId = '';

    Shared.listSiteCountries().forEach(function (country, index) {
      const option = document.createElement('li');
      option.className = 'site-option country-option';
      option.id = 'countryOption-' + country.id;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.id = country.id;

      const text = document.createElement('span');
      text.className = 'site-option-text';
      const name = document.createElement('span');
      name.className = 'site-option-name';
      name.textContent = country.name;
      text.appendChild(name);
      const en = document.createElement('span');
      en.className = 'site-option-en';
      en.textContent = country.englishName;
      text.appendChild(en);

      const count = document.createElement('span');
      count.className = 'site-option-count';
      count.textContent = country.rules.length + ' 家';

      option.appendChild(text);
      option.appendChild(count);
      option.addEventListener('click', function () { selectCountry(country.id); });
      option.addEventListener('mouseenter', function () {
        if (sitePicker.menu === 'country') setActiveSite(index, false);
      });
      els.countryMenu.appendChild(option);
      sitePicker.countries.push({
        id: country.id,
        name: country.name,
        englishName: country.englishName,
        rules: country.rules,
        el: option
      });
    });
    els.countrySelect.setAttribute('aria-expanded', 'false');
    els.siteSelect.setAttribute('aria-expanded', 'false');
    els.countrySelect.removeAttribute('aria-activedescendant');
    els.siteSelect.removeAttribute('aria-activedescendant');
  }

  function renderSiteOptions(countryId) {
    els.siteMenu.replaceChildren();
    sitePicker.siteItems = [];
    const country = sitePicker.countries.find(function (item) { return item.id === countryId; });
    if (!country) return;
    country.rules.forEach(function (rule) {
      const index = sitePicker.siteItems.length;
      const option = document.createElement('li');
      option.className = 'site-option';
      option.id = 'siteOption-' + rule.id;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.id = rule.id;

      const text = document.createElement('span');
      text.className = 'site-option-text';
      const name = document.createElement('span');
      name.className = 'site-option-name';
      name.textContent = rule.name;
      text.appendChild(name);
      if (rule.englishName && rule.englishName !== rule.name) {
        const en = document.createElement('span');
        en.className = 'site-option-en';
        en.textContent = rule.englishName;
        text.appendChild(en);
      }

      option.appendChild(createSiteLogo(rule));
      option.appendChild(text);
      option.addEventListener('click', function () { selectSite(rule.id); });
      option.addEventListener('mouseenter', function () {
        if (sitePicker.menu === 'site') setActiveSite(index, false);
      });
      els.siteMenu.appendChild(option);
      sitePicker.siteItems.push({ rule: rule, el: option });
    });
  }

  const POPUP_MAX_HEIGHT = 600;

  function positionSiteMenu(menu) {
    const list = sitePickerMenu(menu);
    const trigger = sitePickerTrigger(menu);
    els.popup.classList.add('is-site-open');
    const rect = trigger.getBoundingClientRect();
    const viewportBottom = Math.max(window.innerHeight, POPUP_MAX_HEIGHT);
    const available = viewportBottom - rect.bottom - 10;
    list.style.maxHeight = Math.max(104, Math.min(252, available)) + 'px';
  }

  function setActiveSite(index, scrollIntoView) {
    const items = sitePickerItems();
    const trigger = sitePicker.menu ? sitePickerTrigger(sitePicker.menu) : null;
    if (index < 0 || index >= items.length) {
      sitePicker.activeIndex = -1;
      items.forEach(function (item) { item.el.classList.remove('is-active'); });
      if (trigger) trigger.removeAttribute('aria-activedescendant');
      return;
    }
    const shouldScroll = scrollIntoView !== false;
    items.forEach(function (item, i) {
      item.el.classList.toggle('is-active', i === index);
    });
    sitePicker.activeIndex = index;
    const option = items[index].el;
    if (trigger) trigger.setAttribute('aria-activedescendant', option.id);
    if (!shouldScroll) return;
    const list = sitePickerMenu(sitePicker.menu);
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    const viewTop = list.scrollTop;
    const viewBottom = viewTop + list.clientHeight;
    if (top < viewTop) list.scrollTop = Math.max(0, top - 4);
    else if (bottom > viewBottom) list.scrollTop = bottom - list.clientHeight + 4;
  }

  function moveActiveSite(delta) {
    const len = sitePickerItems().length;
    if (!len) return;
    let index = sitePicker.activeIndex;
    if (index < 0) index = delta > 0 ? 0 : len - 1;
    else index = (index + delta + len) % len;
    setActiveSite(index);
  }

  function initialSiteIndex(menu) {
    if (menu === 'country' && sitePicker.countryId) {
      const index = sitePicker.countries.findIndex(function (item) { return item.id === sitePicker.countryId; });
      if (index >= 0) return index;
    }
    return 0;
  }

  function hideSiteMenu(menu) {
    const trigger = sitePickerTrigger(menu);
    const list = sitePickerMenu(menu);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    list.hidden = true;
    list.style.maxHeight = '';
  }

  function openSiteMenu(menu) {
    if (menu === 'site' && !sitePicker.countryId) return;
    if (sitePicker.menu === menu) return;
    if (sitePicker.menu) {
      sitePickerItems().forEach(function (item) { item.el.classList.remove('is-active'); });
      hideSiteMenu(sitePicker.menu);
    }
    sitePicker.menu = menu;
    const trigger = sitePickerTrigger(menu);
    const list = sitePickerMenu(menu);
    trigger.setAttribute('aria-expanded', 'true');
    list.hidden = false;
    list.scrollTop = 0;
    positionSiteMenu(menu);
    setActiveSite(initialSiteIndex(menu));
  }

  function closeSiteMenu() {
    if (!sitePicker.menu) return;
    sitePickerItems().forEach(function (item) { item.el.classList.remove('is-active'); });
    hideSiteMenu(sitePicker.menu);
    sitePicker.menu = null;
    sitePicker.activeIndex = -1;
    els.popup.classList.remove('is-site-open');
  }

  function toggleSiteMenu(menu, force) {
    const same = sitePicker.menu === menu;
    const next = typeof force === 'boolean' ? force : !same;
    if (next) openSiteMenu(menu);
    else if (same) closeSiteMenu();
  }

  function handleSiteTriggerKeydown(event) {
    const trigger = event.currentTarget;
    const menu = trigger === els.countrySelect ? 'country' : 'site';
    const key = event.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (sitePicker.menu !== menu) {
        openSiteMenu(menu);
        if (key === 'ArrowUp') moveActiveSite(-1);
      } else {
        moveActiveSite(key === 'ArrowDown' ? 1 : -1);
      }
    } else if (key === 'Home' || key === 'End') {
      if (sitePicker.menu !== menu) return;
      event.preventDefault();
      setActiveSite(key === 'Home' ? 0 : sitePickerItems().length - 1);
    } else if (key === 'Enter' || key === ' ') {
      if (sitePicker.menu !== menu) return;
      event.preventDefault();
      const item = sitePickerItems()[sitePicker.activeIndex];
      if (!item) return;
      if (menu === 'country') selectCountry(item.id);
      else selectSite(item.rule.id);
    } else if (key === 'Tab') {
      closeSiteMenu();
    }
  }

  function selectCountry(id) {
    const country = sitePicker.countries.find(function (item) { return item.id === id; });
    if (!country) return;
    sitePicker.countryId = id;
    els.countrySelectValue.textContent = country.name;
    els.countrySelectValue.classList.remove('is-placeholder');
    sitePicker.countries.forEach(function (item) {
      item.el.setAttribute('aria-selected', item.id === id ? 'true' : 'false');
    });
    renderSiteOptions(id);
    els.siteSelect.disabled = false;
    els.siteSelectValue.textContent = '选择新闻平台';
    els.siteSelectValue.classList.add('is-placeholder');
    openSiteMenu('site');
    try { els.siteSelect.focus(); } catch (err) { /* 忽略 */ }
  }

  async function selectSite(id) {
    const rule = Shared.SITE_RULES.find(function (item) { return item.id === id; });
    closeSiteMenu();
    if (!rule || !rule.homepage) return;
    try {
      await chrome.tabs.create({ url: rule.homepage });
      window.close();
    } catch (err) {
      showNotice('error', friendlyError(err));
    }
  }

  /* ---------------------------------------------------------------- */
  /* 本地知识库（历史文章）                                            */
  /* ---------------------------------------------------------------- */

  async function loadKbIndex() {
    if (!kbStore) {
      state.kbLoaded = true;
      renderKbEntry();
      return;
    }
    try {
      state.kbIndex = await kbStore.list();
    } catch (err) {
      state.kbIndex = [];
    }
    state.kbLoaded = true;
    renderKbEntry();
    if (state.kbOpen) renderKbList();
  }

  function renderKbEntry() {
    const count = state.kbIndex.length;
    els.kbCount.textContent = String(count);
    els.kbCount.hidden = count === 0;
    if (!state.kbLoaded) {
      els.kbEntrySub.textContent = '知识库 · 正在读取…';
    } else if (count > 0) {
      els.kbEntrySub.textContent = '已保存 ' + count + ' 篇，点此选择历史文章继续阅读';
    } else {
      els.kbEntrySub.textContent = '还没有保存的文章，识别后自动存入';
    }
  }

  function openKbView() {
    closeSiteMenu();
    state.kbOpen = true;
    els.mainView.hidden = true;
    els.kbView.hidden = false;
    els.btnKB.setAttribute('aria-expanded', 'true');
    state.kbQuery = '';
    els.kbSearch.value = '';
    els.kbFootNote.textContent = '已保存的文章仅存储在本机浏览器';
    renderKbList();
    try { els.kbSearch.focus(); } catch (err) { /* 忽略 */ }
    loadKbIndex();
  }

  function closeKbView() {
    state.kbOpen = false;
    els.kbView.hidden = true;
    els.mainView.hidden = false;
    els.btnKB.setAttribute('aria-expanded', 'false');
    renderKbEntry();
  }

  function renderKbList() {
    const list = KB.filterAndSort(state.kbIndex, { query: state.kbQuery, sort: 'recent' });
    els.kbList.replaceChildren();
    const total = state.kbIndex.length;
    if (!list.length) {
      els.kbList.hidden = true;
      els.kbEmpty.hidden = false;
      if (total === 0) {
        els.kbEmptyTitle.textContent = '知识库还是空的';
        els.kbEmptyText.textContent = '在文章页面点击「阅读视图」或「复制正文」，识别后的文章会自动保存到这里。';
        els.kbViewSub.textContent = '历史文章';
      } else {
        els.kbEmptyTitle.textContent = '没有找到匹配的文章';
        els.kbEmptyText.textContent = '试试更换关键词，或到知识库管理页面按站点、标签筛选。';
        els.kbViewSub.textContent = '找到 0 篇';
      }
      return;
    }
    els.kbList.hidden = false;
    els.kbEmpty.hidden = true;
    els.kbViewSub.textContent = state.kbQuery.trim() ? '找到 ' + list.length + ' 篇' : '共 ' + list.length + ' 篇历史文章';

    list.forEach(function (meta) {
      const row = document.createElement('div');
      row.className = 'kb-item';
      row.setAttribute('role', 'listitem');
      row.dataset.id = meta.id;

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'kb-item-open';
      open.title = '打开阅读视图';
      const title = document.createElement('span');
      title.className = 'kb-item-title';
      title.textContent = meta.title;
      const metaLine = document.createElement('span');
      metaLine.className = 'kb-item-meta';
      const stats = Format.formatStats(meta.stats);
      const parts = [
        meta.siteName || meta.host || '未知来源',
        KB.formatRelativeTime(meta.savedAt),
        stats.size
      ].filter(Boolean);
      if (meta.tags && meta.tags.length) {
        parts.push(meta.tags.slice(0, 3).map(function (tag) { return '#' + tag; }).join(' '));
      }
      metaLine.textContent = parts.join(' · ');
      open.appendChild(title);
      open.appendChild(metaLine);
      open.addEventListener('click', function () { openKbArticle(meta.id); });

      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'kb-item-star' + (meta.favorite ? ' is-fav' : '');
      star.textContent = meta.favorite ? '★' : '☆';
      star.title = meta.favorite ? '取消收藏' : '收藏';
      star.setAttribute('aria-label', meta.favorite ? '取消收藏' : '收藏');
      star.setAttribute('aria-pressed', meta.favorite ? 'true' : 'false');
      star.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleKbFavorite(meta);
      });

      row.appendChild(open);
      row.appendChild(star);
      els.kbList.appendChild(row);
    });
  }

  async function openKbArticle(id) {
    try {
      await chrome.tabs.create({
        url: chrome.runtime.getURL('reader/reader.html') + '?id=' + encodeURIComponent(id)
      });
      window.close();
    } catch (err) {
      els.kbFootNote.textContent = '打开失败：' + String((err && err.message) || err);
    }
  }

  async function toggleKbFavorite(meta) {
    if (!kbStore) return;
    try {
      await kbStore.updateMeta(meta.id, { favorite: !meta.favorite });
      await loadKbIndex();
    } catch (err) {
      els.kbFootNote.textContent = '收藏失败：' + String((err && err.message) || err);
    }
  }

  function openLibrary() {
    try {
      chrome.tabs.create({ url: chrome.runtime.getURL('library/library.html') });
    } catch (err) {
      /* 忽略 */
    }
    window.close();
  }

  function renderTab() {
    const tab = state.tab;
    let url = null;
    try {
      url = tab && tab.url ? new URL(tab.url) : null;
    } catch (err) {
      url = null;
    }

    state.extractable = !!url && (url.protocol === 'http:' || url.protocol === 'https:');
    state.host = url ? url.hostname : '';
    state.rule = state.extractable ? Shared.getSiteRule(state.host, state.customRulesText) : null;

    if (!state.extractable) {
      els.siteAvatar.textContent = '—';
      els.siteName.textContent = '当前页面不支持提取';
      els.siteHost.textContent = '仅支持 http / https 网页';
      els.ruleBadge.textContent = '不可用';
      els.ruleBadge.className = 'rule-badge is-muted';
      els.pageTitle.textContent = '请先打开一篇新闻文章页面，再点击工具栏中的阅页图标。';
      setButtonsDisabled(true);
      els.btnCopy.disabled = true;
      showNotice('info', '浏览器内置页面、扩展商店、本地文件以及 PDF 阅读器不允许扩展读取内容。');
      return;
    }

    const rule = state.rule;
    const displayName = rule ? rule.name : state.host.replace(/^www\./i, '');
    els.siteAvatar.textContent = rule
      ? String(rule.name || state.host).trim().charAt(0).toUpperCase()
      : Shared.hostInitial(state.host);
    els.siteName.textContent = rule
      ? rule.name + (rule.englishName && rule.englishName !== rule.name ? ' · ' + rule.englishName : '')
      : state.host.replace(/^www\./i, '');
    els.siteHost.textContent = state.host + (rule && !rule.custom ? ' · 已适配站点' : '');
    els.ruleBadge.textContent = rule ? (rule.custom ? '自定义规则' : '专属规则') : '通用引擎';
    els.ruleBadge.className = 'rule-badge ' + (rule ? (rule.custom ? 'is-custom' : 'is-site') : 'is-generic');
    els.pageTitle.textContent = cleanPageTitle(tab && tab.title ? String(tab.title) : '', rule) || displayName + ' 页面';
    els.pageTitle.title = tab && tab.title ? String(tab.title).trim() : els.pageTitle.textContent;
  }

  function cleanPageTitle(raw, rule) {
    let t = String(raw || '').trim();
    if (!t || !rule) return t;
    const names = [rule.englishName, rule.name].filter(Boolean).map(function (n) { return String(n).toLowerCase(); });
    const separators = [' | ', ' - ', ' — ', ' – ', ' :: '];
    for (let i = 0; i < separators.length; i += 1) {
      const sep = separators[i];
      const idx = t.lastIndexOf(sep);
      if (idx <= 8) continue;
      const tail = t.slice(idx + sep.length).trim().toLowerCase();
      if (names.some(function (n) { return tail === n || tail.includes(n); })) {
        t = t.slice(0, idx).trim();
        break;
      }
    }
    return t;
  }

  function setButtonsDisabled(disabled) {
    els.btnReader.disabled = disabled;
    els.btnUnlock.disabled = disabled;
    if (disabled) els.btnCopy.disabled = true;
    else els.btnCopy.disabled = false;
  }

  function setBusy(kind) {
    state.busy = kind || null;
    const busy = !!state.busy;
    els.popup.classList.toggle('is-busy', busy);
    setButtonsDisabled(busy || !state.extractable);
    els.btnReader.classList.toggle('is-loading', state.busy === 'reader');
    els.btnUnlock.classList.toggle('is-loading', state.busy === 'unlock');
    els.btnCopy.classList.toggle('is-loading', state.busy === 'copy');
    els.copyLabel.textContent = state.busy === 'copy' ? '正在复制…' : '复制正文';
  }

  function showNotice(kind, text) {
    els.notice.className = 'notice notice-' + kind;
    els.notice.textContent = text;
    els.notice.hidden = false;
  }

  function hideNotice() {
    els.notice.hidden = true;
    els.notice.textContent = '';
  }

  function tabId() {
    if (!state.tab || state.tab.id == null) throw new Error('页面已关闭，请重新打开弹窗');
    return state.tab.id;
  }

  async function extractFromTab() {
    const id = tabId();
    await chrome.scripting.executeScript({
      target: { tabId: id },
      files: ['lib/sites.js', 'content/extract.js']
    });
    const results = await chrome.scripting.executeScript({
      target: { tabId: id },
      func: function (rulesText) {
        return typeof window.__newsReaderExtract === 'function' ? window.__newsReaderExtract(rulesText) : null;
      },
      args: [state.customRulesText]
    });
    const article = results && results[0] && results[0].result;
    if (!article) throw new Error('extractor-missing：提取脚本没有返回结果');
    return article;
  }

  function firstWarning(article) {
    const warnings = article && article.extraction && article.extraction.warnings;
    if (Array.isArray(warnings) && warnings.length && warnings[0].text) return warnings[0].text;
    return '没有从当前页面找到足够的正文内容。';
  }

  function failureHint(article) {
    const warnings = article && article.extraction && article.extraction.warnings;
    const firstCode = Array.isArray(warnings) && warnings[0] ? warnings[0].code : '';
    if (firstCode === 'summary-only') {
      return ' 请等页面完全加载后重试；如果仍无法识别，可以在设置页为该站点添加自定义正文规则。';
    }
    return ' 可以先点「展开页面正文」，或等页面完全加载后再试。';
  }

  async function handleReader() {
    if (state.busy || !state.extractable) return;
    setBusy('reader');
    hideNotice();
    try {
      const article = await extractFromTab();
      if (!article || !article.ok) {
        showNotice('warn', firstWarning(article) + failureHint(article));
        return;
      }
      const response = await chrome.runtime.sendMessage({ type: 'OPEN_READER', article: article });
      if (!response || !response.ok) throw new Error((response && response.error) || '后台没有响应');
      window.close();
    } catch (err) {
      showNotice('error', friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleUnlock() {
    if (state.busy || !state.extractable) return;
    setBusy('unlock');
    hideNotice();
    try {
      const id = tabId();
      await chrome.scripting.executeScript({
        target: { tabId: id },
        files: ['lib/sites.js', 'content/extract.js', 'content/unlock.js']
      });
      const results = await chrome.scripting.executeScript({
        target: { tabId: id },
        func: function (rulesText) {
          return typeof window.__newsReaderUnlock === 'function' ? window.__newsReaderUnlock(rulesText) : null;
        },
        args: [state.customRulesText]
      });
      const summary = results && results[0] && results[0].result;
      if (!summary) throw new Error('展开脚本没有返回结果');
      showNotice('success', '已处理当前页面：' + summary.summary + '。页面底部会出现阅页提示条，可直接打开阅读视图。');
    } catch (err) {
      showNotice('error', friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCopy() {
    if (state.busy || !state.extractable) return;
    setBusy('copy');
    hideNotice();
    try {
      const article = await extractFromTab();
      if (!article || !article.ok) {
        showNotice('warn', firstWarning(article) + ' 暂时没有可以复制的正文。');
        return;
      }
      const text = Format.articleToPlainText(article);
      await copyText(text);
      const stats = Format.formatStats(article.stats);
      const hasWarning = article.extraction.warnings && article.extraction.warnings.length > 0;
      let kbTip = '';
      let saveFailed = false;
      try {
        const saved = await chrome.runtime.sendMessage({ type: 'SAVE_TO_KB', article: article });
        if (saved && saved.ok) kbTip = saved.created ? '，并已存入知识库' : '，并已更新知识库';
        else {
          saveFailed = true;
          kbTip = '，但保存到知识库失败';
        }
      } catch (err) {
        saveFailed = true;
        kbTip = '，但保存到知识库失败';
      }
      showNotice(
        hasWarning || saveFailed ? 'warn' : 'success',
        '已复制正文（' + stats.size + (hasWarning ? '，可能不完整' : '') + '）' + kbTip + '。'
      );
    } catch (err) {
      showNotice('error', friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (err) {
      /* 某些环境下 Clipboard API 不可用，退回 execCommand */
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
    if (!ok) throw new Error('浏览器拒绝了剪贴板写入');
  }

  function friendlyError(err) {
    const msg = String((err && err.message) || err || '未知错误');
    if (/Cannot access|Missing host permission|chrome:\/\/|extensions gallery|The extensions gallery/i.test(msg)) {
      return '浏览器不允许扩展访问这个页面。请刷新页面后重试。';
    }
    if (/No tab with id|tab was closed|cannot be scripted|Frame with ID/i.test(msg)) {
      return '页面已关闭或正在跳转，请刷新后重试。';
    }
    if (/clipboard|剪贴板|Document is not focused/i.test(msg)) {
      return '无法写入剪贴板，请重新打开弹窗后重试。';
    }
    if (/Receiving end does not exist|message port closed|Could not establish connection/i.test(msg)) {
      return '扩展后台暂时不可用，请关闭弹窗后重新打开再试。';
    }
    if (/extractor-missing|没有返回结果/.test(msg)) {
      return '提取脚本未能运行，请刷新页面后重试。';
    }
    return '操作失败：' + msg;
  }
})();
