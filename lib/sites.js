/*
 * 阅页 · 共享配置与工具
 * 经典脚本（非 ES Module）：可被 popup / options / reader 页面直接加载，
 * 也可通过 scripting.executeScript 注入内容脚本，或在 service worker 中 importScripts。
 */
(function (global) {
  'use strict';

  /**
   * 内置站点规则。
   * 全部内置站点都由 content/extract.js 中的专属提取器处理，不再进入统一提取引擎；
   * selectors 仅用于站点识别、跳转与专属提取器内部的兜底定位。
   */
  const SITE_RULES = [
    {
      id: 'economist',
      name: '经济学人',
      englishName: 'The Economist',
      country: 'uk',
      hosts: ['economist.com'],
      homepage: 'https://www.economist.com/',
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
      country: 'hk',
      hosts: ['scmp.com'],
      homepage: 'https://www.scmp.com/',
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
      country: 'us',
      hosts: ['nytimes.com'],
      homepage: 'https://www.nytimes.com/',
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
      country: 'uk',
      hosts: ['ft.com'],
      homepage: 'https://www.ft.com/',
      selectors: [
        '.article__content-body',
        'article#article-body',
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
      country: 'us',
      hosts: ['wsj.com'],
      homepage: 'https://www.wsj.com/',
      selectors: [
        'article#article-contents',
        'article section:has(p[data-type="paragraph"])',
        '[itemprop="articleBody"]',
        '.article-content',
        '.wsj-article-body',
        '#article_story_body',
        '[data-testid="article-content"]',
        '[data-testid="ArticleBody"]'
      ]
    },
    {
      id: 'bloomberg',
      name: '彭博社',
      englishName: 'Bloomberg',
      country: 'us',
      hosts: ['bloomberg.com'],
      homepage: 'https://www.bloomberg.com/',
      selectors: [
        '.article-body',
        '.article-body__content',
        '.body-copy-v2',
        '.body-copy',
        '.body-content',
        '[data-component="ArticleBody"]',
        '[class*="ArticleBody"]'
      ]
    },
    {
      id: 'guardian',
      name: '卫报',
      englishName: 'The Guardian',
      country: 'uk',
      hosts: ['theguardian.com'],
      homepage: 'https://www.theguardian.com/',
      selectors: [
        '[data-gu-name="body"]',
        '[data-component="body"]',
        '.article-body-viewer-selector',
        '.article-body-commercial-selector',
        '.article-body',
        '#maincontent'
      ]
    },
    {
      id: 'bbc',
      name: 'BBC',
      englishName: 'BBC News',
      country: 'uk',
      hosts: ['bbc.com', 'bbc.co.uk'],
      homepage: 'https://www.bbc.com/news',
      selectors: ['article', '[data-component="text-block"]', 'main']
    },
    {
      id: 'reuters',
      name: '路透社',
      englishName: 'Reuters',
      country: 'uk',
      hosts: ['reuters.com'],
      homepage: 'https://www.reuters.com/',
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
      country: 'us',
      hosts: ['apnews.com'],
      homepage: 'https://apnews.com/',
      selectors: ['[data-key="article"]', '.RichTextStoryBody', '.Page-lead', 'article']
    },
    {
      id: 'cnbc',
      name: 'CNBC',
      englishName: 'CNBC',
      country: 'us',
      hosts: ['cnbc.com'],
      homepage: 'https://www.cnbc.com/',
      selectors: [
        '.ArticleBody-articleBody',
        '.LiveBlogBody-postContainer',
        '[data-module="ArticleBody"]',
        '[data-testid="ArticleBody"]'
      ]
    },
    {
      id: 'washingtonpost',
      name: '华盛顿邮报',
      englishName: 'The Washington Post',
      country: 'us',
      hosts: ['washingtonpost.com'],
      homepage: 'https://www.washingtonpost.com/',
      selectors: [
        '[data-qa="article-body"]',
        '[data-testid="article-body"]',
        '[data-article-body]',
        '[data-article-content]',
        'article[data-wapo-article-id]',
        '.article-body',
        'article'
      ]
    },
    {
      id: 'theatlantic',
      name: '大西洋月刊',
      englishName: 'The Atlantic',
      country: 'us',
      hosts: ['theatlantic.com'],
      homepage: 'https://www.theatlantic.com/',
      selectors: [
        '[itemprop="articleBody"]',
        '[class*="ArticleBody_root__"]',
        '[data-component="ArticleBody"]',
        'article[id="main-article"]',
        '[class*="ArticleLayout_article"]',
        '.article-body',
        '#article-body'
      ]
    },
    {
      id: 'nikkei',
      name: '日经',
      englishName: 'Nikkei Asia',
      country: 'jp',
      hosts: ['asia.nikkei.com', 'nikkei.com'],
      homepage: 'https://asia.nikkei.com/',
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
      country: 'us',
      hosts: ['techcrunch.com'],
      homepage: 'https://techcrunch.com/',
      selectors: ['.entry-content', '.wp-block-post-content', '.article-content', 'article']
    },
    {
      id: 'thenewyorker',
      name: '纽约客',
      englishName: 'The New Yorker',
      country: 'us',
      hosts: ['newyorker.com'],
      homepage: 'https://www.newyorker.com/',
      selectors: [
        '[data-testid="BodyWrapper"]',
        '[data-component="Body"]',
        '.body__inner-container'
      ]
    },
    {
      id: 'afp',
      name: '法新社',
      englishName: 'AFP',
      country: 'fr',
      hosts: ['afp.com'],
      homepage: 'https://www.afp.com/en',
      selectors: [
        '.article__body',
        '.article-body',
        '.article__content',
        '.article-content',
        '.story-body',
        '[data-component="article-body"]',
        '[data-component="ArticleBody"]',
        '[data-testid="article-body"]',
        '[data-testid="ArticleBody"]',
        'article'
      ]
    },
    {
      id: 'cgtn',
      name: 'CGTN',
      englishName: 'CGTN',
      country: 'cn',
      hosts: ['cgtn.com'],
      homepage: 'https://www.cgtn.com/',
      selectors: [
        '#cmsMainContent',
        '#cmsMainContent .text',
        '.m-content .text',
        '.m-content',
        '.new-detailWrap-v3 .text.en',
        '.article-content',
        '.article__content',
        '.article-body',
        '.articleBody',
        '#article-content',
        '[class*="articleContent"]',
        '.story-content',
        'article'
      ]
    },
    {
      id: 'chinadaily',
      name: '中国日报',
      englishName: 'China Daily',
      country: 'cn',
      hosts: ['chinadaily.com.cn'],
      homepage: 'https://www.chinadaily.com.cn/',
      selectors: [
        '#Content',
        '.Artical_Content',
        '.Artical_Left_Article',
        '.article-content',
        'article'
      ]
    },
    {
      id: 'globaltimes',
      name: '环球时报',
      englishName: 'Global Times',
      country: 'cn',
      hosts: ['globaltimes.cn'],
      homepage: 'https://www.globaltimes.cn/',
      selectors: [
        '.article_content',
        '.article .article_content',
        '.article_page .article_content',
        'article'
      ]
    },
    {
      id: 'aljazeera',
      name: '半岛电视台',
      englishName: 'Al Jazeera English',
      country: 'qa',
      hosts: ['aljazeera.com'],
      homepage: 'https://www.aljazeera.com/',
      selectors: [
        '.wysiwyg--all-content',
        '.wysiwyg',
        '[class*="wysiwyg"]',
        '.article-p-wrapper',
        '.article-body',
        '.article__body',
        '[data-testid="article-body"]',
        '#main-content-area',
        'article'
      ]
    },
    {
      id: 'csmonitor',
      name: '基督教科学箴言报',
      englishName: 'The Christian Science Monitor',
      country: 'us',
      hosts: ['csmonitor.com'],
      homepage: 'https://www.csmonitor.com/',
      selectors: [
        '[data-field="body"]',
        'div[data-field="body"]',
        'article',
        '[itemprop="articleBody"]',
        '.list-article-full',
        '.article-body',
        '.article__body',
        '.articleBody',
        '[class*="article-body"]',
        '[class*="articleBody"]',
        '.story-body',
        '.content-body',
        '#article-body'
      ]
    },
    {
      id: 'foxnews',
      name: '福克斯新闻',
      englishName: 'Fox News',
      country: 'us',
      hosts: ['foxnews.com'],
      homepage: 'https://www.foxnews.com/',
      selectors: [
        '.article-body',
        '.article-content .article-body',
        '[data-testid="article-body"]',
        'article'
      ]
    },
    {
      id: 'cbc',
      name: '加拿大广播公司',
      englishName: 'CBC News',
      country: 'ca',
      hosts: ['cbc.ca'],
      homepage: 'https://www.cbc.ca/news',
      selectors: [
        '.story',
        '.story-content',
        '[data-cy="story"]',
        '[data-cy="storyWrapper"]',
        '.article-body',
        '.article__body',
        '[data-testid="article-body"]',
        'article'
      ]
    },
    {
      id: 'globeandmail',
      name: '环球邮报',
      englishName: 'The Globe and Mail',
      country: 'ca',
      hosts: ['theglobeandmail.com'],
      homepage: 'https://www.theglobeandmail.com/',
      selectors: [
        'article#content-gate',
        '#content-gate',
        '.article__body',
        '.article-body',
        '[data-testid="article-body"]',
        '.story-body',
        '.entry-content',
        'article'
      ]
    },
    {
      id: 'nationalpost',
      name: '国家邮报',
      englishName: 'National Post',
      country: 'ca',
      hosts: ['nationalpost.com'],
      homepage: 'https://nationalpost.com/',
      selectors: [
        '.article-content__content-group',
        '.article-content',
        '.article__content',
        '.story-v2-content-element-inline',
        '.story-v2-article-container',
        '.post-content',
        '[data-testid="article-body"]',
        'article'
      ]
    },
    {
      id: 'thestar',
      name: '多伦多星报',
      englishName: 'Toronto Star',
      country: 'ca',
      hosts: ['thestar.com'],
      homepage: 'https://www.thestar.com/',
      selectors: [
        '#asset-content',
        '[data-asset-uuid]',
        '.article-body',
        '.article__body',
        '[data-testid="article-body"]',
        '.story-body',
        '.entry-content',
        'article'
      ]
    },
    {
      id: 'abcnewsau',
      name: '澳大利亚广播公司',
      englishName: 'ABC News (Australia)',
      country: 'au',
      hosts: ['abc.net.au'],
      homepage: 'https://www.abc.net.au/news',
      selectors: [
        '[data-component="ArticleWeb"]',
        '.article-body',
        '.article__body',
        '.ArticleBody',
        '[class*="ArticleBody"]',
        '.story-body',
        '.content-body',
        '[data-testid="article-body"]',
        'article'
      ]
    },
    {
      id: 'smh',
      name: '悉尼先驱晨报',
      englishName: 'The Sydney Morning Herald',
      country: 'au',
      hosts: ['smh.com.au'],
      homepage: 'https://www.smh.com.au/',
      selectors: [
        '.article__body',
        '.article-body',
        '[data-testid="article-body"]',
        '[data-testid="ArticleBody"]',
        '.story-body',
        '.entry-content',
        'article'
      ]
    },
    {
      id: 'theage',
      name: '时代报',
      englishName: 'The Age',
      country: 'au',
      hosts: ['theage.com.au'],
      homepage: 'https://www.theage.com.au/',
      selectors: [
        '.article__body',
        '.article-body',
        '[data-testid="article-body"]',
        '[data-testid="ArticleBody"]',
        '.story-body',
        '.entry-content',
        'article'
      ]
    },
    {
      id: 'theaustralian',
      name: '澳大利亚人报',
      englishName: 'The Australian',
      country: 'au',
      hosts: ['theaustralian.com.au'],
      homepage: 'https://www.theaustralian.com.au/',
      selectors: [
        '#story-primary',
        '.story-body-nodes',
        '.article-body',
        '.article__body',
        '.story-content',
        '.story-body',
        '[data-testid="article-body"]',
        'article'
      ]
    },
    {
      id: 'skynewsuk',
      name: '英国天空新闻',
      englishName: 'Sky News',
      country: 'uk',
      hosts: ['news.sky.com'],
      homepage: 'https://news.sky.com/',
      selectors: [
        '.article-body',
        '.article__body',
        '.sdc-article-body',
        '[class*="sdc-article-body"]',
        '[data-component="article-body"]',
        '.story-body',
        '[data-testid="article-body"]',
        'article'
      ]
    }
  ];

  /**
   * 内置站点所属国家（弹窗中先选国家，再选新闻平台）。
   * 顺序即展示顺序：先按站点数量较多的国家，再列出其余国家。
   */
  const SITE_COUNTRIES = [
    { id: 'us', name: '美国', englishName: 'United States' },
    { id: 'uk', name: '英国', englishName: 'United Kingdom' },
    { id: 'ca', name: '加拿大', englishName: 'Canada' },
    { id: 'au', name: '澳大利亚', englishName: 'Australia' },
    { id: 'cn', name: '中国', englishName: 'China' },
    { id: 'hk', name: '中国香港', englishName: 'Hong Kong, China' },
    { id: 'jp', name: '日本', englishName: 'Japan' },
    { id: 'fr', name: '法国', englishName: 'France' },
    { id: 'qa', name: '卡塔尔', englishName: 'Qatar' }
  ];

  /** 返回有内置站点的国家，每个国家附带其名下的站点规则列表。 */
  function listSiteCountries() {
    return SITE_COUNTRIES.map(function (country) {
      const rules = SITE_RULES.filter(function (rule) {
        return rule.country === country.id && rule.homepage;
      });
      return {
        id: country.id,
        name: country.name,
        englishName: country.englishName,
        rules: rules
      };
    }).filter(function (country) {
      return country.rules.length > 0;
    });
  }

  const THEMES = [
    { id: 'paper', label: '纸张' },
    { id: 'sepia', label: '护眼' },
    { id: 'night', label: '夜间' }
  ];

  const LINE_WIDTHS = [
    { id: 'narrow', label: '窄' },
    { id: 'standard', label: '标准' },
    { id: 'wide', label: '宽' },
    { id: 'ultrawide', label: '超宽' }
  ];

  /**
   * 阅读字体（10 种）。均调用系统自带字体，不加载网络字体；
   * 每种字体栈都附带中文回退，保证中英文混排都能正常显示。
   */
  const FONTS = [
    {
      id: 'calibri',
      label: 'Calibri',
      stack: '"Calibri", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    },
    {
      id: 'georgia',
      label: 'Georgia',
      stack: '"Georgia", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", SimSun, serif'
    },
    {
      id: 'helvetica',
      label: 'Helvetica',
      stack: '"Helvetica", "Helvetica Neue", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", Arial, sans-serif'
    },
    {
      id: 'times-new-roman',
      label: 'Times New Roman',
      stack: '"Times New Roman", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", SimSun, serif'
    },
    {
      id: 'arial',
      label: 'Arial',
      stack: '"Arial", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    },
    {
      id: 'cambria',
      label: 'Cambria',
      stack: '"Cambria", "Georgia", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", SimSun, serif'
    },
    {
      id: 'verdana',
      label: 'Verdana',
      stack: '"Verdana", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    },
    {
      id: 'tahoma',
      label: 'Tahoma',
      stack: '"Tahoma", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    },
    {
      id: 'trebuchet-ms',
      label: 'Trebuchet MS',
      stack: '"Trebuchet MS", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    },
    {
      id: 'palatino',
      label: 'Palatino',
      stack: '"Palatino Linotype", "Palatino", "Book Antiqua", "Georgia", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", SimSun, serif'
    }
  ];

  const DEFAULT_SETTINGS = Object.freeze({
    theme: 'paper',
    fontSize: 19,
    lineWidth: 'standard',
    showImages: true,
    fontFamily: 'georgia'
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
    const fontIds = FONTS.map(function (f) { return f.id; });
    const theme = themeIds.includes(src.theme) ? src.theme : DEFAULT_SETTINGS.theme;
    const lineWidth = widthIds.includes(src.lineWidth) ? src.lineWidth : DEFAULT_SETTINGS.lineWidth;
    let fontSize = Number(src.fontSize);
    if (!Number.isFinite(fontSize)) fontSize = DEFAULT_SETTINGS.fontSize;
    fontSize = Math.min(SETTING_LIMITS.maxFont, Math.max(SETTING_LIMITS.minFont, Math.round(fontSize)));
    const showImages = typeof src.showImages === 'boolean' ? src.showImages : DEFAULT_SETTINGS.showImages;
    const fontFamily = fontIds.includes(src.fontFamily) ? src.fontFamily : DEFAULT_SETTINGS.fontFamily;
    return {
      theme: theme,
      fontSize: fontSize,
      lineWidth: lineWidth,
      showImages: showImages,
      fontFamily: fontFamily
    };
  }

  function themeLabel(id) {
    const found = THEMES.find(function (t) { return t.id === id; });
    return found ? found.label : THEMES[0].label;
  }

  function fontLabel(id) {
    const found = FONTS.find(function (f) { return f.id === id; }) ||
      FONTS.find(function (f) { return f.id === DEFAULT_SETTINGS.fontFamily; });
    return found ? found.label : FONTS[0].label;
  }

  function fontStack(id) {
    const found = FONTS.find(function (f) { return f.id === id; }) ||
      FONTS.find(function (f) { return f.id === DEFAULT_SETTINGS.fontFamily; });
    return found ? found.stack : FONTS[0].stack;
  }

  function hostInitial(host) {
    const h = normalizeHost(host);
    if (!h) return '?';
    return h.charAt(0).toUpperCase();
  }

  const API = {
    SITE_RULES: SITE_RULES,
    SITE_COUNTRIES: SITE_COUNTRIES,
    listSiteCountries: listSiteCountries,
    THEMES: THEMES,
    LINE_WIDTHS: LINE_WIDTHS,
    FONTS: FONTS,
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
    fontLabel: fontLabel,
    fontStack: fontStack,
    hostInitial: hostInitial
  };

  global.NewsReaderShared = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
