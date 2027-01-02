/*
 * 阅页 · 本地知识库管理页
 * 浏览、搜索、筛选、收藏、标签 / 笔记、批量操作、导出导入备份、清理与存储用量。
 */
(function () {
  'use strict';

  const Format = window.NewsReaderFormat;
  const KB = window.NewsReaderKB;
  const store = KB.createKBStore();

  const state = {
    index: [],
    records: {},
    searchTexts: {},
    filtered: [],
    selected: new Set(),
    query: '',
    site: 'all',
    tag: 'all',
    favoriteOnly: false,
    sort: 'recent',
    loading: false,
    pending: false,
    reloadTimer: 0,
    searchTimer: 0,
    modalMode: '',
    modalId: '',
    toastTimer: 0
  };

  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    [
      'btnOptions', 'btnExport', 'btnImport', 'btnClear', 'importFile',
      'statCount', 'statFavorites', 'statSites', 'statReading', 'usageText', 'usageFill',
      'searchInput', 'filterSite', 'filterTag', 'sortSelect', 'filterFav',
      'selectionBar', 'selectAll', 'selectionCount',
      'btnBatchFav', 'btnBatchUnfav', 'btnBatchTag', 'btnBatchExport', 'btnBatchDelete',
      'listSummary', 'kbList', 'emptyState', 'emptyTitle', 'emptyText',
      'btnRepair', 'modal', 'modalTitle', 'modalSub', 'modalTags', 'modalNoteField',
      'modalNote', 'modalCancel', 'modalSave', 'toast'
    ].forEach(function (id) { els[id] = document.getElementById(id); });

    bindEvents();
    await refresh();

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        const relevant = Object.keys(changes).some(function (key) {
          return key === KB.INDEX_KEY || key.indexOf(KB.ARTICLE_PREFIX) === 0;
        });
        if (relevant) scheduleRefresh();
      });
    } catch (err) {
      /* 忽略 */
    }
  }

  function bindEvents() {
    els.btnOptions.addEventListener('click', function () {
      try {
        chrome.runtime.openOptionsPage();
      } catch (err) {
        /* 忽略 */
      }
    });
    els.btnExport.addEventListener('click', function () { exportArticles(null); });
    els.btnImport.addEventListener('click', function () { els.importFile.click(); });
    els.importFile.addEventListener('change', function () {
      const file = els.importFile.files && els.importFile.files[0];
      if (file) handleImportFile(file);
      els.importFile.value = '';
    });
    els.btnClear.addEventListener('click', clearAll);
    els.btnRepair.addEventListener('click', repairData);

    els.searchInput.addEventListener('input', function () {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(function () {
        state.query = els.searchInput.value;
        state.selected.clear();
        render();
      }, 110);
    });
    els.filterSite.addEventListener('change', function () {
      state.site = els.filterSite.value;
      state.selected.clear();
      render();
    });
    els.filterTag.addEventListener('change', function () {
      state.tag = els.filterTag.value;
      state.selected.clear();
      render();
    });
    els.sortSelect.addEventListener('change', function () {
      state.sort = els.sortSelect.value;
      render();
    });
    els.filterFav.addEventListener('change', function () {
      state.favoriteOnly = els.filterFav.checked;
      state.selected.clear();
      render();
    });

    els.selectAll.addEventListener('change', function () {
      const ids = state.filtered.map(function (meta) { return meta.id; });
      if (els.selectAll.checked) ids.forEach(function (id) { state.selected.add(id); });
      else ids.forEach(function (id) { state.selected.delete(id); });
      renderList();
      renderSelection();
    });
    els.btnBatchFav.addEventListener('click', function () { batchSetFavorite(true); });
    els.btnBatchUnfav.addEventListener('click', function () { batchSetFavorite(false); });
    els.btnBatchTag.addEventListener('click', openBatchTagModal);
    els.btnBatchExport.addEventListener('click', function () { exportArticles(Array.from(state.selected)); });
    els.btnBatchDelete.addEventListener('click', batchDelete);

    els.modalCancel.addEventListener('click', closeModal);
    els.modalSave.addEventListener('click', saveModal);
    els.modal.addEventListener('click', function (event) {
      if (event.target === els.modal) closeModal();
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !els.modal.hidden) {
        event.preventDefault();
        closeModal();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 'f') {
        event.preventDefault();
        try { els.searchInput.focus(); } catch (err) { /* 忽略 */ }
        try { els.searchInput.select(); } catch (err) { /* 忽略 */ }
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* 读取与刷新                                                        */
  /* ---------------------------------------------------------------- */

  function scheduleRefresh() {
    window.clearTimeout(state.reloadTimer);
    state.reloadTimer = window.setTimeout(function () { refresh(); }, 120);
  }

  async function refresh() {
    if (state.loading) {
      state.pending = true;
      return;
    }
    state.loading = true;
    try {
      const all = await store.loadAll();
      state.index = all.index;
      state.records = all.records;
      const texts = {};
      all.index.forEach(function (meta) {
        const record = all.records[meta.id];
        texts[meta.id] = record ? KB.articlePlainText(record).toLowerCase() : '';
      });
      state.searchTexts = texts;
      const existing = new Set(all.index.map(function (meta) { return meta.id; }));
      Array.from(state.selected).forEach(function (id) {
        if (!existing.has(id)) state.selected.delete(id);
      });
      updateFilterOptions();
      render();
      await updateUsage();
    } catch (err) {
      showToast('读取知识库失败：' + String((err && err.message) || err), true);
    } finally {
      state.loading = false;
      if (state.pending) {
        state.pending = false;
        refresh();
      }
    }
  }

  function updateFilterOptions() {
    const sites = new Map();
    state.index.forEach(function (meta) {
      const key = KB.normalizeHostSimple(meta.host) || meta.siteName || '未知来源';
      if (!sites.has(key)) {
        sites.set(key, { label: meta.siteName || meta.host || '未知来源', count: 0 });
      }
      sites.get(key).count += 1;
    });
    els.filterSite.replaceChildren();
    addOption(els.filterSite, 'all', '全部站点（' + state.index.length + '）');
    sites.forEach(function (info, key) {
      addOption(els.filterSite, key, info.label + '（' + info.count + '）');
    });
    if (state.site !== 'all' && !sites.has(state.site)) state.site = 'all';
    els.filterSite.value = state.site;

    const tags = KB.allTags(state.index);
    const tagKeys = new Set();
    els.filterTag.replaceChildren();
    addOption(els.filterTag, 'all', '全部标签' + (tags.length ? '（' + tags.length + '）' : ''));
    tags.forEach(function (info) {
      const value = info.tag.toLowerCase();
      tagKeys.add(value);
      addOption(els.filterTag, value, '#' + info.tag + '（' + info.count + '）');
    });
    if (state.tag !== 'all' && !tagKeys.has(state.tag)) state.tag = 'all';
    els.filterTag.value = state.tag;
  }

  function addOption(select, value, label) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  }

  function render() {
    state.filtered = KB.filterAndSort(state.index, {
      query: state.query,
      favoriteOnly: state.favoriteOnly,
      host: state.site === 'all' ? '' : state.site,
      tag: state.tag === 'all' ? '' : state.tag,
      sort: state.sort,
      haystacks: state.searchTexts
    });
    renderStats();
    renderList();
    renderSelection();
  }

  function renderStats() {
    const summary = KB.summarizeIndex(state.index);
    els.statCount.textContent = summary.count.toLocaleString('en-US');
    els.statFavorites.textContent = summary.favorites.toLocaleString('en-US');
    els.statSites.textContent = summary.sites.toLocaleString('en-US');
    els.statReading.textContent = summary.readingMinutes.toLocaleString('en-US');
  }

  async function updateUsage() {
    let usage = { used: 0, quota: KB.DEFAULT_QUOTA_BYTES, ratio: 0 };
    try {
      usage = await store.usage();
    } catch (err) {
      /* 保持默认值 */
    }
    els.usageText.textContent = KB.formatBytes(usage.used) + ' / ' + KB.formatBytes(usage.quota);
    els.usageFill.style.width = Math.min(100, usage.ratio * 100).toFixed(1) + '%';
    els.usageFill.classList.toggle('is-warn', usage.ratio >= 0.8 && usage.ratio < 0.95);
    els.usageFill.classList.toggle('is-danger', usage.ratio >= 0.95);
  }

  function renderSelection() {
    const visibleIds = state.filtered.map(function (meta) { return meta.id; });
    const visibleSelected = visibleIds.filter(function (id) { return state.selected.has(id); }).length;
    els.selectAll.disabled = visibleIds.length === 0;
    els.selectAll.checked = visibleIds.length > 0 && visibleSelected === visibleIds.length;
    els.selectAll.indeterminate = visibleSelected > 0 && visibleSelected < visibleIds.length;

    const selectedCount = state.selected.size;
    els.selectionCount.textContent = '已选 ' + selectedCount + ' 篇';
    ['btnBatchFav', 'btnBatchUnfav', 'btnBatchTag', 'btnBatchExport', 'btnBatchDelete'].forEach(function (id) {
      els[id].disabled = selectedCount === 0;
    });
    els.listSummary.textContent = state.index.length
      ? '显示 ' + state.filtered.length + ' / 共 ' + state.index.length + ' 篇'
      : '';
  }

  /* ---------------------------------------------------------------- */
  /* 列表渲染                                                          */
  /* ---------------------------------------------------------------- */

  function makeButton(text, className, handler) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = text;
    btn.addEventListener('click', handler);
    return btn;
  }

  function renderList() {
    els.kbList.replaceChildren();
    if (!state.filtered.length) {
      els.kbList.hidden = true;
      els.emptyState.hidden = false;
      if (!state.index.length) {
        els.emptyTitle.textContent = '知识库还是空的';
        els.emptyText.textContent = '在文章页面点击浏览器工具栏中的「阅页」图标，选择「阅读视图」或「复制正文」，识别后的文章会自动保存到这里，之后随时可以回来继续阅读。';
      } else {
        els.emptyTitle.textContent = '没有符合条件的文章';
        els.emptyText.textContent = '试试更换搜索关键词，或清除站点、标签与收藏筛选条件。';
      }
      return;
    }
    els.kbList.hidden = false;
    els.emptyState.hidden = true;

    state.filtered.forEach(function (meta) {
      const card = document.createElement('article');
      card.className = 'kb-card' + (state.selected.has(meta.id) ? ' is-selected' : '');
      card.dataset.id = meta.id;

      const checkLabel = document.createElement('label');
      checkLabel.className = 'kb-check';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = state.selected.has(meta.id);
      check.setAttribute('aria-label', '选择《' + meta.title + '》');
      check.addEventListener('change', function () {
        if (check.checked) state.selected.add(meta.id);
        else state.selected.delete(meta.id);
        card.classList.toggle('is-selected', check.checked);
        renderSelection();
      });
      const checkText = document.createElement('span');
      checkText.className = 'sr-only';
      checkText.textContent = '选择文章';
      checkLabel.appendChild(check);
      checkLabel.appendChild(checkText);

      const main = document.createElement('div');
      main.className = 'kb-main';

      const top = document.createElement('div');
      top.className = 'kb-card-top';
      const pill = document.createElement('span');
      pill.className = 'kb-pill';
      pill.textContent = meta.siteName || meta.host || '未知来源';
      top.appendChild(pill);
      if (meta.favorite) {
        const favMark = document.createElement('span');
        favMark.className = 'kb-fav-mark';
        favMark.textContent = '★ 已收藏';
        top.appendChild(favMark);
      }
      (meta.tags || []).forEach(function (tag) {
        const chip = document.createElement('span');
        chip.className = 'kb-chip';
        chip.textContent = '#' + tag;
        top.appendChild(chip);
      });

      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'kb-title';
      title.textContent = meta.title;
      title.title = '打开阅读视图';
      title.addEventListener('click', function () { openArticle(meta.id); });

      const metaLine = document.createElement('p');
      metaLine.className = 'kb-meta';
      const metaParts = [];
      if (meta.byline) metaParts.push(meta.byline);
      const pubDate = Format.formatDate(meta.publishedAt, meta.lang);
      if (pubDate) metaParts.push(pubDate);
      if (meta.section) metaParts.push(meta.section);
      metaParts.push('保存于 ' + KB.formatRelativeTime(meta.savedAt));
      metaLine.textContent = metaParts.filter(Boolean).join(' · ');

      const excerpt = document.createElement('p');
      excerpt.className = 'kb-excerpt';
      excerpt.textContent = meta.excerpt;

      const foot = document.createElement('div');
      foot.className = 'kb-card-foot';
      const statsSpan = document.createElement('span');
      statsSpan.className = 'kb-foot-meta';
      const statBits = [Format.formatStats(meta.stats).combined];
      if (meta.readCount > 0) statBits.push('已读 ' + meta.readCount + ' 次');
      if (meta.methodLabel) statBits.push(meta.methodLabel);
      statsSpan.textContent = statBits.join(' · ');

      const actions = document.createElement('div');
      actions.className = 'kb-card-actions';
      actions.appendChild(makeButton('阅读', 'kb-act kb-act-primary', function () { openArticle(meta.id); }));
      if (meta.url) {
        const original = document.createElement('a');
        original.className = 'kb-act';
        original.href = meta.url;
        original.target = '_blank';
        original.rel = 'noopener noreferrer';
        original.textContent = '原文';
        actions.appendChild(original);
      }
      actions.appendChild(makeButton(
        meta.favorite ? '取消收藏' : '收藏',
        'kb-act kb-act-fav' + (meta.favorite ? ' is-fav' : ''),
        function () { toggleFavorite(meta); }
      ));
      actions.appendChild(makeButton('标签/笔记', 'kb-act kb-act-edit', function () { openEditModal(meta); }));
      actions.appendChild(makeButton('删除', 'kb-act kb-act-danger', function () { deleteOne(meta); }));

      foot.appendChild(statsSpan);
      foot.appendChild(actions);

      main.appendChild(top);
      main.appendChild(title);
      main.appendChild(metaLine);
      if (meta.excerpt) main.appendChild(excerpt);
      if (meta.note) {
        const note = document.createElement('p');
        note.className = 'kb-note';
        note.textContent = '笔记：' + meta.note;
        main.appendChild(note);
      }
      main.appendChild(foot);

      card.appendChild(checkLabel);
      card.appendChild(main);
      els.kbList.appendChild(card);
    });
  }

  /* ---------------------------------------------------------------- */
  /* 单篇操作                                                          */
  /* ---------------------------------------------------------------- */

  function openArticle(id) {
    try {
      chrome.tabs.create({
        url: chrome.runtime.getURL('reader/reader.html') + '?id=' + encodeURIComponent(id)
      });
    } catch (err) {
      showToast('无法打开阅读视图：' + String((err && err.message) || err), true);
    }
  }

  async function toggleFavorite(meta) {
    try {
      await store.updateMeta(meta.id, { favorite: !meta.favorite });
      showToast(meta.favorite ? '已取消收藏' : '已收藏');
      await refresh();
    } catch (err) {
      showToast('操作失败：' + String((err && err.message) || err), true);
    }
  }

  async function deleteOne(meta) {
    const confirmed = window.confirm('确定删除《' + meta.title + '》吗？删除后无法恢复。');
    if (!confirmed) return;
    try {
      await store.remove([meta.id]);
      state.selected.delete(meta.id);
      showToast('已删除 1 篇文章');
      await refresh();
    } catch (err) {
      showToast('删除失败：' + String((err && err.message) || err), true);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 标签与笔记弹窗                                                    */
  /* ---------------------------------------------------------------- */

  function openEditModal(meta) {
    state.modalMode = 'single';
    state.modalId = meta.id;
    els.modalTitle.textContent = '编辑标签与笔记';
    els.modalSub.textContent = '《' + meta.title + '》';
    els.modalNoteField.hidden = false;
    els.modalTags.value = (meta.tags || []).join(', ');
    els.modalNote.value = meta.note || '';
    els.modal.hidden = false;
    try { els.modalTags.focus(); } catch (err) { /* 忽略 */ }
  }

  function openBatchTagModal() {
    const ids = Array.from(state.selected);
    if (!ids.length) return;
    state.modalMode = 'batch';
    state.modalId = '';
    els.modalTitle.textContent = '批量添加标签';
    els.modalSub.textContent = '为所选 ' + ids.length + ' 篇文章添加标签，新标签会合并到每篇文章已有的标签中。';
    els.modalNoteField.hidden = true;
    els.modalTags.value = '';
    els.modalNote.value = '';
    els.modal.hidden = false;
    try { els.modalTags.focus(); } catch (err) { /* 忽略 */ }
  }

  function closeModal() {
    els.modal.hidden = true;
    state.modalMode = '';
    state.modalId = '';
  }

  async function saveModal() {
    const mode = state.modalMode;
    if (!mode) return;
    const tags = KB.normalizeTags(els.modalTags.value);
    if (mode === 'single') {
      try {
        await store.updateMeta(state.modalId, { tags: tags, note: els.modalNote.value });
        closeModal();
        showToast('已保存标签与笔记');
        await refresh();
      } catch (err) {
        showToast('保存失败：' + String((err && err.message) || err), true);
      }
      return;
    }
    const ids = Array.from(state.selected);
    if (!ids.length) {
      closeModal();
      return;
    }
    if (!tags.length) {
      showToast('请至少输入一个标签', true);
      return;
    }
    try {
      let changed = 0;
      for (let i = 0; i < ids.length; i += 1) {
        const meta = state.index.find(function (item) { return item.id === ids[i]; });
        if (!meta) continue;
        const merged = KB.normalizeTags(meta.tags.concat(tags));
        await store.updateMeta(meta.id, { tags: merged });
        changed += 1;
      }
      closeModal();
      showToast('已为 ' + changed + ' 篇文章添加标签');
      await refresh();
    } catch (err) {
      showToast('批量添加失败：' + String((err && err.message) || err), true);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 批量操作                                                          */
  /* ---------------------------------------------------------------- */

  async function batchSetFavorite(value) {
    const ids = Array.from(state.selected);
    if (!ids.length) return;
    try {
      let changed = 0;
      for (let i = 0; i < ids.length; i += 1) {
        const meta = state.index.find(function (item) { return item.id === ids[i]; });
        if (!meta) continue;
        if (meta.favorite === value) continue;
        await store.updateMeta(meta.id, { favorite: value });
        changed += 1;
      }
      showToast((value ? '已收藏所选 ' : '已取消收藏所选 ') + ids.length + ' 篇' + (changed ? '' : '（状态未变）'));
      await refresh();
    } catch (err) {
      showToast('批量操作失败：' + String((err && err.message) || err), true);
    }
  }

  async function batchDelete() {
    const ids = Array.from(state.selected);
    if (!ids.length) return;
    const confirmed = window.confirm('确定删除所选的 ' + ids.length + ' 篇文章吗？删除后无法恢复。');
    if (!confirmed) return;
    try {
      await store.remove(ids);
      state.selected.clear();
      showToast('已删除 ' + ids.length + ' 篇文章');
      await refresh();
    } catch (err) {
      showToast('批量删除失败：' + String((err && err.message) || err), true);
    }
  }

  /* ---------------------------------------------------------------- */
  /* 导出、导入、清空与修复                                            */
  /* ---------------------------------------------------------------- */

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  async function exportArticles(ids) {
    try {
      const data = await store.exportData(ids);
      if (!data.articles.length) {
        showToast('没有可导出的文章', true);
        return;
      }
      const now = new Date();
      const stamp = now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) +
        '-' + pad2(now.getHours()) + pad2(now.getMinutes());
      downloadJson('yueye-kb-' + stamp + '.json', data);
      showToast('已导出 ' + data.articles.length + ' 篇文章为 JSON 备份');
    } catch (err) {
      showToast('导出失败：' + String((err && err.message) || err), true);
    }
  }

  async function handleImportFile(file) {
    let payload = null;
    try {
      const text = await file.text();
      payload = JSON.parse(text);
    } catch (err) {
      showToast('导入失败：文件不是有效的 JSON 备份', true);
      return;
    }
    try {
      showToast('正在导入备份…');
      const result = await store.importData(payload);
      let message = '导入完成：新增 ' + result.imported + ' 篇，更新 ' + result.updated + ' 篇';
      if (result.skipped) message += '，跳过 ' + result.skipped + ' 条无效数据';
      if (result.quotaExceeded) {
        showToast(message + '；存储空间不足，导入已中止', true);
      } else {
        showToast(message);
      }
      await refresh();
    } catch (err) {
      showToast('导入失败：' + String((err && err.message) || err), true);
    }
  }

  async function clearAll() {
    if (!state.index.length) {
      showToast('知识库已经是空的');
      return;
    }
    const confirmed = window.confirm(
      '确定清空本地知识库吗？将删除全部 ' + state.index.length + ' 篇文章且无法恢复，建议先导出备份。'
    );
    if (!confirmed) return;
    try {
      const removed = await store.clear();
      state.selected.clear();
      showToast('已清空知识库（' + removed + ' 篇文章）');
      await refresh();
    } catch (err) {
      showToast('清空失败：' + String((err && err.message) || err), true);
    }
  }

  async function repairData() {
    try {
      const result = await store.repair();
      const total = result.removedOrphans + result.removedIndex;
      if (total) {
        showToast('已清理 ' + result.removedOrphans + ' 条孤立正文、' + result.removedIndex + ' 条失效索引');
      } else {
        showToast('知识库数据完好，无需清理');
      }
      await refresh();
    } catch (err) {
      showToast('清理失败：' + String((err && err.message) || err), true);
    }
  }

  function showToast(message, isError) {
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', !!isError);
    els.toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 2800);
  }
})();
