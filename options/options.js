/*
 * 阅页 · 设置页逻辑
 */
(function () {
  'use strict';

  const Shared = window.NewsReaderShared;
  const els = {};
  let saved = {
    settings: Shared.normalizeSettings(Shared.DEFAULT_SETTINGS),
    customRules: ''
  };
  let toastTimer = 0;

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    [
      'fontSize', 'fontSizeOut', 'showImages', 'customRules', 'ruleFeedback', 'builtinSummary', 'siteGrid',
      'preview', 'previewPhoto', 'savebar', 'saveStateText', 'btnSave', 'btnReset', 'toast', 'btnOpenKb'
    ].forEach(function (id) { els[id] = document.getElementById(id); });
    els.themeInputs = Array.from(document.querySelectorAll('input[name="theme"]'));
    els.widthInputs = Array.from(document.querySelectorAll('input[name="lineWidth"]'));
    els.fontInputs = Array.from(document.querySelectorAll('input[name="fontFamily"]'));

    buildSiteGrid();
    bindEvents();
    await loadFromStorage();
    updateAll();
  }

  /* ---------------------------------------------------------------- */
  /* 站点列表                                                          */
  /* ---------------------------------------------------------------- */

  function createExternalIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'site-go');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const shaft = document.createElementNS(ns, 'path');
    shaft.setAttribute('d', 'M7 17 17 7');
    const head = document.createElementNS(ns, 'path');
    head.setAttribute('d', 'M9 7h8v8');
    svg.appendChild(shaft);
    svg.appendChild(head);
    return svg;
  }

  function buildSiteGrid() {
    els.siteGrid.replaceChildren();
    Shared.SITE_RULES.forEach(function (rule, index) {
      const li = document.createElement('li');
      li.className = 'site-item';
      li.title = rule.englishName + ' · ' + rule.hosts.join(' / ');

      const link = document.createElement('a');
      link.className = 'site-link';
      link.href = rule.homepage;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.title = '打开' + rule.name + '主页：' + rule.homepage;
      link.setAttribute('aria-label', '打开' + rule.name + '主页（' + rule.hosts.join(' / ') + '）');

      const mark = document.createElement('span');
      mark.className = 'site-mark tone-' + (index % 6);
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = String(rule.name || '?').trim().charAt(0);

      const text = document.createElement('span');
      text.className = 'site-text';
      const name = document.createElement('strong');
      name.textContent = rule.name;
      const host = document.createElement('small');
      host.textContent = rule.hosts.join(' / ');
      text.appendChild(name);
      text.appendChild(host);

      link.appendChild(mark);
      link.appendChild(text);
      link.appendChild(createExternalIcon());
      li.appendChild(link);
      els.siteGrid.appendChild(li);
    });
    els.builtinSummary.textContent = '已内置 ' + Shared.SITE_RULES.length + ' 个常见新闻站点规则，点击站点可前往对应新闻媒体主页，打开文章时弹窗会自动匹配。';
  }

  /* ---------------------------------------------------------------- */
  /* 载入、读取、写入                                                  */
  /* ---------------------------------------------------------------- */

  async function loadFromStorage() {
    let raw = {};
    try {
      raw = await chrome.storage.sync.get({ settings: Shared.DEFAULT_SETTINGS, customRules: '' });
    } catch (err) {
      raw = {};
    }
    saved = {
      settings: Shared.normalizeSettings(raw.settings),
      customRules: typeof raw.customRules === 'string' ? raw.customRules.replace(/\r\n?/g, '\n') : ''
    };
    applyToForm(saved);
  }

  function applyToForm(state) {
    const settings = Shared.normalizeSettings(state.settings);
    els.themeInputs.forEach(function (input) { input.checked = input.value === settings.theme; });
    els.widthInputs.forEach(function (input) { input.checked = input.value === settings.lineWidth; });
    els.fontInputs.forEach(function (input) { input.checked = input.value === settings.fontFamily; });
    els.fontSize.value = String(settings.fontSize);
    els.showImages.checked = settings.showImages;
    els.customRules.value = state.customRules || '';
  }

  function readForm() {
    const themeInput = els.themeInputs.find(function (input) { return input.checked; });
    const widthInput = els.widthInputs.find(function (input) { return input.checked; });
    const fontInput = els.fontInputs.find(function (input) { return input.checked; });
    return {
      settings: Shared.normalizeSettings({
        theme: themeInput ? themeInput.value : Shared.DEFAULT_SETTINGS.theme,
        fontSize: Number(els.fontSize.value),
        lineWidth: widthInput ? widthInput.value : Shared.DEFAULT_SETTINGS.lineWidth,
        showImages: els.showImages.checked,
        fontFamily: fontInput ? fontInput.value : Shared.DEFAULT_SETTINGS.fontFamily
      }),
      customRules: els.customRules.value.replace(/\r\n?/g, '\n')
    };
  }

  function validateRules() {
    const parsed = Shared.parseCustomRulesDetailed(els.customRules.value);
    const errors = parsed.errors.slice();
    const rules = [];
    parsed.rules.forEach(function (rule) {
      const good = [];
      rule.selectors.forEach(function (selector) {
        try {
          document.querySelector(selector);
          good.push(selector);
        } catch (err) {
          errors.push({ line: null, message: '「' + rule.hosts[0] + '」的选择器语法无效：' + selector });
        }
      });
      if (good.length) rules.push(Object.assign({}, rule, { selectors: good }));
    });
    return { rules: rules, errors: errors };
  }

  function updateRuleFeedback() {
    const state = validateRules();
    els.ruleFeedback.classList.remove('is-ok', 'is-error');
    if (state.errors.length) {
      els.ruleFeedback.classList.add('is-error');
      const first = state.errors.slice(0, 2).map(function (item) {
        return (item.line ? '第 ' + item.line + ' 行：' : '') + item.message;
      }).join('；');
      els.ruleFeedback.textContent = '发现 ' + state.errors.length + ' 处问题：' + first + (state.errors.length > 2 ? ' 等' : '');
    } else if (state.rules.length) {
      els.ruleFeedback.classList.add('is-ok');
      els.ruleFeedback.textContent = '已识别 ' + state.rules.length + ' 条规则，将优先用于：' + state.rules.map(function (rule) {
        return rule.hosts.join(' / ');
      }).join('、');
    } else {
      els.ruleFeedback.textContent = '未添加自定义规则，将使用内置规则与通用识别引擎。';
    }
    return state;
  }

  /* ---------------------------------------------------------------- */
  /* 预览与保存状态                                                    */
  /* ---------------------------------------------------------------- */

  function updatePreview() {
    const settings = readForm().settings;
    els.preview.dataset.theme = settings.theme;
    els.preview.dataset.width = settings.lineWidth;
    els.preview.style.setProperty('--p-font-size', Math.round(settings.fontSize * 0.8) + 'px');
    els.preview.style.setProperty('--p-font-family', Shared.fontStack(settings.fontFamily));
    els.fontSizeOut.textContent = settings.fontSize + ' px';
    els.previewPhoto.hidden = !settings.showImages;
  }

  function isDirty() {
    const form = readForm();
    const current = JSON.stringify({ settings: form.settings, customRules: form.customRules });
    const original = JSON.stringify({
      settings: Shared.normalizeSettings(saved.settings),
      customRules: saved.customRules
    });
    return current !== original;
  }

  function updateDirtyState() {
    const dirty = isDirty();
    els.savebar.classList.toggle('is-dirty', dirty);
    els.saveStateText.textContent = dirty ? '有未保存的更改' : '所有更改已保存';
  }

  function updateAll() {
    updatePreview();
    updateRuleFeedback();
    updateDirtyState();
  }

  async function save() {
    const ruleState = updateRuleFeedback();
    if (ruleState.errors.length) {
      showToast('请先修正自定义规则中的格式问题', true);
      els.customRules.focus();
      return false;
    }
    const form = readForm();
    const next = { settings: form.settings, customRules: form.customRules };
    try {
      await chrome.storage.sync.set(next);
    } catch (err) {
      showToast('保存失败：' + String((err && err.message) || '未知错误'), true);
      return false;
    }
    saved = {
      settings: Shared.normalizeSettings(next.settings),
      customRules: next.customRules
    };
    updateDirtyState();
    showToast('设置已保存');
    return true;
  }

  async function resetDefaults() {
    const confirmed = window.confirm('确定恢复默认设置吗？自定义站点规则也会被清空。');
    if (!confirmed) return;
    const defaults = {
      settings: Shared.normalizeSettings(Shared.DEFAULT_SETTINGS),
      customRules: ''
    };
    applyToForm(defaults);
    try {
      await chrome.storage.sync.set(defaults);
      saved = { settings: defaults.settings, customRules: '' };
      showToast('已恢复默认设置');
    } catch (err) {
      showToast('恢复默认失败：' + String((err && err.message) || '未知错误'), true);
    }
    updateAll();
  }

  function showToast(message, isError) {
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', !!isError);
    els.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 2600);
  }

  function onFormChanged() {
    updatePreview();
    updateRuleFeedback();
    updateDirtyState();
  }

  function bindEvents() {
    els.themeInputs.forEach(function (input) { input.addEventListener('change', onFormChanged); });
    els.widthInputs.forEach(function (input) { input.addEventListener('change', onFormChanged); });
    els.fontInputs.forEach(function (input) { input.addEventListener('change', onFormChanged); });
    els.fontSize.addEventListener('input', onFormChanged);
    els.showImages.addEventListener('change', onFormChanged);
    els.customRules.addEventListener('input', onFormChanged);
    els.btnSave.addEventListener('click', function () { save(); });
    els.btnReset.addEventListener('click', function () { resetDefaults(); });
    els.btnOpenKb.addEventListener('click', function () {
      try {
        chrome.tabs.create({ url: chrome.runtime.getURL('library/library.html') });
      } catch (err) {
        /* 忽略 */
      }
    });

    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
        event.preventDefault();
        save();
      }
    });
  }
})();
