/*
 * 阅页 · 共享配置与工具
 * 经典脚本（非 ES Module）：可被 popup / options / reader 页面直接加载，
 * 也可通过 scripting.executeScript 注入内容脚本，或在 service worker 中 importScripts。
 */
(function (global) {
  'use strict';

  /**
   * 内置站点规则。
   * selectors 仅作为「高优先级候选」：即使站点改版导致选择器失效，
   * 通用正文识别引擎仍然会从语义标签、类名和 JSON 数据中寻找正文。
   */
  const SITE_RULES = [
    {
      id: 'economist',
      name: '经济学人',
      englishName: 'The Economist',
      hosts: ['economist.com'],
      selectors: [
        '[data-component="ArticleBody"]',
        'section[data-component="article-body"]',
        '[data-testid="ArticleBody"]',
        '[data-test-id="ArticleBody"]',
        '.article__body',
        '.article-body',
        '#article-body',
        '[class*="ArticleBody"]'
      ]
    },
    {
      id: 'scmp',
      name: '南华早报',
      englishName: 'South China Morning Post',
      hosts: ['scmp.com'],
      selectors: [
        '[data-qa="ContentBody-ContentBodyContainer"]',
        '[data-qa="ArticleBody"]',
        '[data-qa="article-body"]',
        '[data-testid="ArticleBody"]',
        '.article-body',
        '.article__body',
        '.articleBody',
        '.content-body',
        '.story-body',
        '.story-content',
        '.article-content',
        '.scmp-article-body',
        '[class*="articleBody"]',
        '[class*="ArticleBody"]'
      ]
    },
    {
      id: 'nytimes',
      name: '纽约时报',
      englishName: 'The New York Times',
      hosts: ['nytimes.com'],
      selectors: [
        'section[name="articleBody"]',
        '[data-testid="article-body"]',
        '[data-testid="ArticleBody"]',
        'article'
      ]
    },
    {
      id: 'ft',
      name: '金融时报',
      englishName: 'Financial Times',
      hosts: ['ft.com'],
      selectors: [
        '.article__body',
        '.article__content',
        '[data-component="article-body"]',
        '[data-component="ArticleBody"]',
        '#article-body'
      ]
    },
    {
      id: 'wsj',
      name: '华尔街日报',
      englishName: 'The Wall Street Journal',
      hosts: ['wsj.com'],
      selectors: [
        '.article-content',
        '.wsj-article-body',
        '[data-testid="article-content"]',
        '[data-testid="ArticleBody"]'
      ]
    },
    {
      id: 'bloomberg',
      name: '彭博社',
      englishName: 'Bloomberg',
      hosts: ['bloomberg.com'],
      selectors: [
        '.article-body',
        '[data-component="ArticleBody"]',
        '[class*="ArticleBody"]'
      ]
    },
    {
      id: 'guardian',
      name: '卫报',
      englishName: 'The Guardian',
      hosts: ['theguardian.com'],
      selectors: [
        '[data-gu-name="body"]',
        '[data-component="body"]',
        '.article-body-commercial-selector',
        '#maincontent'
      ]
    },
    {
      id: 'bbc',
      name: 'BBC',
      englishName: 'BBC News',
      hosts: ['bbc.com', 'bbc.co.uk'],
      selectors: ['article', '[data-component="text-block"]', 'main']
    },
    {
      id: 'reuters',
      name: '路透社',
      englishName: 'Reuters',
      hosts: ['reuters.com'],
      selectors: [
        '[data-testid="ArticleBody"]',
        '[data-testid="article-body"]',
        '.article-body',
        'article'
      ]
    },
    {
      id: 'apnews',
      name: '美联社',
      englishName: 'AP News',
      hosts: ['apnews.com'],
      selectors: ['.RichTextStoryBody', '[data-key="article"]', 'article']
    },
    {
      id: 'cnbc',
      name: 'CNBC',
      englishName: 'CNBC',
      hosts: ['cnbc.com'],
      selectors: [
        '.ArticleBody-articleBody',
        '[data-module="ArticleBody"]',
        '[data-testid="ArticleBody"]'
      ]
    },
    {
      id: 'washingtonpost',
      name: '华盛顿邮报',
      englishName: 'The Washington Post',
      hosts: ['washingtonpost.com'],
      selectors: ['[data-qa="article-body"]', '.article-body', 'article']
    },
    {
      id: 'theatlantic',
      name: '大西洋月刊',
      englishName: 'The Atlantic',
      hosts: ['theatlantic.com'],
      selectors: [
        '[data-component="ArticleBody"]',
        '.article-body',
        '#article-body'
      ]
    },
    {
      id: 'nikkei',
      name: '日经',
      englishName: 'Nikkei Asia',
      hosts: ['asia.nikkei.com', 'nikkei.com'],
      selectors: [
        '.article-body',
        '[class*="articleBody"]',
        '[data-testid="ArticleBody"]',
        'article'
      ]
    },
    {
      id: 'techcrunch',
      name: 'TechCrunch',
      englishName: 'TechCrunch',
      hosts: ['techcrunch.com'],
      selectors: ['.entry-content', '.article-content', 'article']
    },
    {
      id: 'thenewyorker',
      name: '纽约客',
      englishName: 'The New Yorker',
      hosts: ['newyorker.com'],
      selectors: [
        '[data-testid="BodyWrapper"]',
        '[data-component="Body"]',
        '.body__inner-container'
      ]
    }
  ];

  const THEMES = [
    { id: 'paper', label: '纸张' },
    { id: 'sepia', label: '护眼' },
    { id: 'night', label: '夜间' }
  ];

  const LINE_WIDTHS = [
    { id: 'narrow', label: '窄' },
    { id: 'standard', label: '标准' },
    { id: 'wide', label: '宽' }
  ];

  const DEFAULT_SETTINGS = Object.freeze({
    theme: 'paper',
    fontSize: 19,
    lineWidth: 'standard',
    showImages: true
  });

  const SETTING_LIMITS = Object.freeze({ minFont: 16, maxFont: 26 });

  /** 去掉协议、路径、www 前缀与端口，得到可比较的域名。 */
  function normalizeHost(value) {
    let v = String(value || '').trim().toLowerCase();
    v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    v = v.replace(/^\/\//, '');
    v = v.split('/')[0].split('?')[0].split('#')[0];
    v = v.replace(/:\d+$/, '');
    v = v.replace(/^\*\./, '').replace(/^www\./, '');
    v = v.replace(/\.+$/, '');
    // 国际化域名（如 中文域名.中国）转成 punycode，与 location.hostname 的格式一致
    if (/[^\x00-\x7F]/.test(v)) {
      try {
        v = new URL('http://' + v).hostname;
      } catch (err) {
        /* 保持原样，后续校验会判定为无效 */
      }
    }
    return v;
  }

  function isValidHost(host) {
    if (!host || host.length > 253) return false;
    if (host === 'localhost') return true;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return host.split('.').every(function (part) {
        return Number(part) <= 255;
      });
    }
    return /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host);
  }

  /** host 是否属于 domain（含子域名）。 */
  function matchHost(host, domain) {
    const h = normalizeHost(host);
    const d = normalizeHost(domain);
    if (!h || !d) return false;
    return h === d || h.endsWith('.' + d);
  }

  /** 按括号与引号深度拆分 CSS 选择器列表，避免拆坏 :is(a, b) 或属性值中的逗号。 */
  function splitSelectorList(text) {
    const parts = [];
    let buf = '';
    let paren = 0;
    let bracket = 0;
    let quote = '';
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        buf += ch;
        if (ch === '\\' && i + 1 < text.length) {
          i += 1;
          buf += text[i];
        } else if (ch === quote) {
          quote = '';
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
        continue;
      }
      if (ch === '(') paren += 1;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '[') bracket += 1;
      else if (ch === ']') bracket = Math.max(0, bracket - 1);
      if (ch === ',' && paren === 0 && bracket === 0) {
        if (buf.trim()) parts.push(buf.trim());
        buf = '';
        continue;
      }
      buf += ch;
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }

  /**
   * 解析自定义规则文本。每行一条：`example.com | .article-body, .post-content`
   * 以 # 或 // 开头的行为注释。
   */
  function parseCustomRulesDetailed(text) {
    const rules = [];
    const errors = [];
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    lines.forEach(function (line, index) {
      const raw = line.trim();
      if (!raw || raw.startsWith('#') || raw.startsWith('//')) return;
      const m = raw.match(/^(.+?)\s*(?:\||｜|=>)\s*(.+)$/);
      if (!m) {
        errors.push({ line: index + 1, message: '格式应为「域名 | CSS 选择器」' });
        return;
      }
      const host = normalizeHost(m[1]);
      if (!isValidHost(host)) {
        errors.push({ line: index + 1, message: '域名无效：' + m[1].trim() });
        return;
      }
      const selectors = splitSelectorList(m[2].trim());
      if (!selectors.length) {
        errors.push({ line: index + 1, message: '缺少 CSS 选择器' });
        return;
      }
      rules.push({
        id: 'custom:' + host,
        custom: true,
        name: host,
        englishName: host,
        hosts: [host],
        selectors: selectors
      });
    });
    return { rules: rules, errors: errors };
  }

  function parseCustomRules(text) {
    return parseCustomRulesDetailed(text).rules;
  }

  /**
   * 为指定 host 找到规则：自定义规则优先于内置规则。
   * @param {string} host
   * @param {Array|string} customRules 已解析的规则数组，或规则文本
   */
  function getSiteRule(host, customRules) {
    const h = normalizeHost(host);
    if (!h) return null;
    const list = typeof customRules === 'string' ? parseCustomRules(customRules) : (customRules || []);
    for (let i = 0; i < list.length; i += 1) {
      const rule = list[i];
      if (rule && Array.isArray(rule.hosts) && rule.hosts.some(function (d) { return matchHost(h, d); })) {
        return rule;
      }
    }
    for (let i = 0; i < SITE_RULES.length; i += 1) {
      const rule = SITE_RULES[i];
      if (rule.hosts.some(function (d) { return matchHost(h, d); })) {
        return Object.assign({ custom: false }, rule);
      }
    }
    return null;
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const themeIds = THEMES.map(function (t) { return t.id; });
    const widthIds = LINE_WIDTHS.map(function (w) { return w.id; });
    const theme = themeIds.includes(src.theme) ? src.theme : DEFAULT_SETTINGS.theme;
    const lineWidth = widthIds.includes(src.lineWidth) ? src.lineWidth : DEFAULT_SETTINGS.lineWidth;
    let fontSize = Number(src.fontSize);
    if (!Number.isFinite(fontSize)) fontSize = DEFAULT_SETTINGS.fontSize;
    fontSize = Math.min(SETTING_LIMITS.maxFont, Math.max(SETTING_LIMITS.minFont, Math.round(fontSize)));
    const showImages = typeof src.showImages === 'boolean' ? src.showImages : DEFAULT_SETTINGS.showImages;
    return { theme: theme, fontSize: fontSize, lineWidth: lineWidth, showImages: showImages };
  }

  function themeLabel(id) {
    const found = THEMES.find(function (t) { return t.id === id; });
    return found ? found.label : THEMES[0].label;
  }

  function hostInitial(host) {
    const h = normalizeHost(host);
    if (!h) return '?';
    return h.charAt(0).toUpperCase();
  }

  const API = {
    SITE_RULES: SITE_RULES,
    THEMES: THEMES,
    LINE_WIDTHS: LINE_WIDTHS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    SETTING_LIMITS: SETTING_LIMITS,
    normalizeHost: normalizeHost,
    isValidHost: isValidHost,
    matchHost: matchHost,
    splitSelectorList: splitSelectorList,
    parseCustomRulesDetailed: parseCustomRulesDetailed,
    parseCustomRules: parseCustomRules,
    getSiteRule: getSiteRule,
    normalizeSettings: normalizeSettings,
    themeLabel: themeLabel,
    hostInitial: hostInitial
  };

  global.NewsReaderShared = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
