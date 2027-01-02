/*
 * 阅页 · 正文提取引擎
 *
 * 只读取「当前页面已经加载到浏览器里的内容」，按可靠性依次尝试：
 *   1. JSON-LD（schema.org Article / NewsArticle 的 articleBody）
 *   2. 页面内嵌数据（__NEXT_DATA__、__INITIAL_STATE__、Next.js flight 数据等）
 *   3. 站点专属 CSS 选择器（内置规则 + 用户自定义规则）
 *   4. 通用正文识别（语义标签、类名、文本密度、链接密度）
 *   5. 页面摘要（仅作兜底）
 *
 * 注意：本脚本不会发起任何网络请求，也不会执行页面里的脚本或 HTML。
 */
(function () {
  'use strict';

  const MAX_TOTAL_CHARS = 160000;
  const MAX_BLOCKS = 900;

  /* ================================================================ */
  /* 基础工具                                                          */
  /* ================================================================ */

  function cleanInline(input) {
    return String(input == null ? '' : input)
      .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function safeQueryAll(selector, root) {
    try {
      return Array.from((root || document).querySelectorAll(selector));
    } catch (err) {
      return [];
    }
  }

  function firstString(value) {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const s = firstString(value[i]);
        if (s) return s;
      }
    }
    return '';
  }

  function metaContent(doc, selectors) {
    for (let i = 0; i < selectors.length; i += 1) {
      const el = safeQueryAll(selectors[i], doc)[0];
      if (!el) continue;
      const value = el.getAttribute('content') || el.getAttribute('value');
      if (value && value.trim()) return value.trim();
    }
    return '';
  }

  /* ================================================================ */
  /* 文本提取与块模型                                                  */
  /* ================================================================ */

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED',
    'FORM', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'NAV', 'ASIDE', 'FOOTER', 'HEADER',
    'DIALOG', 'MENU', 'TABLE', 'PRE', 'AUDIO', 'VIDEO', 'MAP'
  ]);

  const SKIP_ROLES = new Set([
    'navigation', 'complementary', 'contentinfo', 'banner', 'search', 'dialog',
    'alertdialog', 'menu', 'menubar', 'toolbar', 'tablist'
  ]);

  const BLOCK_TAGS = new Set([
    'P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'BODY', 'CENTER', 'ADDRESS', 'DETAILS', 'DL', 'DT', 'DD',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'FIGURE', 'FIGCAPTION',
    'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'CAPTION', 'PRE', 'HR', 'HEADER', 'FOOTER',
    'ASIDE', 'NAV', 'FORM', 'FIELDSET', 'DIALOG'
  ]);

  const CONTAINER_TAGS = new Set([
    'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'BODY', 'CENTER', 'ADDRESS', 'DETAILS', 'DL', 'DD', 'DT',
    'FIGCAPTION', 'SUMMARY'
  ]);

  const BLOCK_LIKE_TAGS = new Set([
    'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'BODY', 'CENTER', 'ADDRESS', 'DETAILS', 'DL', 'DD', 'DT',
    'FIGCAPTION', 'SUMMARY', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI',
    'BLOCKQUOTE', 'FIGURE', 'HR', 'TABLE', 'PRE'
  ]);

  const BLOCK_SELECTOR = [
    'p', 'div', 'section', 'article', 'main', 'ul', 'ol', 'blockquote', 'figure', 'table', 'pre', 'hr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'footer', 'aside', 'nav', 'dl', 'form'
  ].join(',');

  /** 与浏览器渲染无关的原始文本读取：不执行脚本，保留 <br> 为换行。 */
  function rawText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = node.tagName;
    if (tag === 'BR') return '\n';
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'SVG' || tag === 'CANVAS') {
      return '';
    }
    let out = '';
    for (let child = node.firstChild; child; child = child.nextSibling) {
      const part = rawText(child);
      if (!part) continue;
      out += part;
      if (child.nodeType === 1 && BLOCK_TAGS.has(child.tagName)) out += '\n';
    }
    return out;
  }

  /** 把类名/ID 等属性整理成可做词边界匹配的普通单词串。 */
  function attrWords(el) {
    const parts = [
      el.getAttribute('class'),
      el.id,
      el.getAttribute('data-testid'),
      el.getAttribute('data-test'),
      el.getAttribute('data-component'),
      el.getAttribute('data-qa'),
      el.getAttribute('data-module')
    ];
    return parts
      .filter(Boolean)
      .join(' ')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const SKIP_WORD_RE = /\b(newsletter|newsletters|subscribe|subscription|subscriptions|signup|sign up|promo|promotion|promotional|advert|advertisement|advertising|ads|ad|sponsor|sponsored|related|recommended|recommendation|recommendations|share|sharing|social|comment|comments|outbrain|taboola|popular|trending|breadcrumb|breadcrumbs|cookie|cookies|consent|modal|popup|login|signin|sign in|log in|register|registration|regwall|meter|toolbar|skip|byline|author bio|dialog|paywall overlay|paywall cta|paywall modal|paywall prompt|paywall banner|paywall gate)\b/i;

  function isSkippedElement(el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    const role = (el.getAttribute('role') || '').toLowerCase();
    if (role && SKIP_ROLES.has(role)) return true;
    if (el.hasAttribute('data-newsreader-hidden')) return true;
    const words = attrWords(el);
    if (words && SKIP_WORD_RE.test(words)) return true;
    return false;
  }

  const CTA_PATTERNS = [
    /^(advertisement|ad|sponsored( content)?|广告|推广|赞助内容)$/i,
    /^(read|see)\s+(more|also|next|this next)\b[\s:：—-]/i,
    /^(related|recommended|more from|more on|more in|more stories|top stories|most read|most popular|editor'?s picks|you may also like|don'?t miss|also read)\b[:\s]/i,
    /^(相关阅读|延伸阅读|推荐阅读|猜你喜欢|更多精彩|热门推荐|点击查看更多|往期回顾)[:：\s]?/,
    /\b(subscribe|sign up|register|log ?in|sign ?in|become a (subscriber|member)|upgrade (now|today|to))\b[^.!?]{0,90}\b(to (continue|keep|read|unlock|access)|continue reading|read the full|full (article|story)|free trial|for (just|only)|a (week|month)|per (week|month)|today|now)\b/i,
    /\b(already a (subscriber|member)|subscriber[- ]only|exclusive to subscribers|for subscribers only|this (article|story|content|piece|feature) is (for|exclusive to|available (only )?to|reserved for) (subscribers|members)|to continue reading|continue reading (your|this|the)|to read (the )?(full|rest of)|unlock (this|the|full) (article|story)|start your free trial|get (unlimited|full) access|create a free account to|sign in to (read|continue|access)|log in to (read|continue|access))\b/i,
    /\b(enjoying this (article|story|piece)|want to read more|this is your (last|final) free|you('ve| have) (reached|used) your (free )?(article )?limit)\b/i,
    /\b(download (our|the) (app|newsletter)|follow us on|sign up (for|to) (our|the) newsletter|get the (newsletter|morning briefing)|listen to this article|share this (article|story)|comments? \(\d+\)|subscribe to our)\b/i,
    /^(copyright ©|©|all rights reserved|terms of (service|use|sale)|privacy (policy|notice)|cookie (policy|settings))/i,
    /(订阅|登录|注册|开通会员|付费).{0,20}(继续阅读|阅读全文|查看全文|解锁|畅读|后阅读|后查看|即可阅读)|(扫码|长按识别).{0,12}(关注|下载)|关注(我们|公众号)|下载.{0,8}客户端|未经(授权|许可).{0,10}(转载|使用)|版权所有|会员专享|付费阅读|继续阅读全文|阅读全文$/
  ];

  function isBoilerplate(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (t.length > 320) return false;
    for (let i = 0; i < CTA_PATTERNS.length; i += 1) {
      if (CTA_PATTERNS[i].test(t)) return true;
    }
    return false;
  }

  function pushParagraph(blocks, text) {
    const t = cleanInline(text);
    if (!t || t.length < 2) return;
    if (!/[\p{L}\p{N}]/u.test(t)) return;
    if (isBoilerplate(t)) return;
    const last = blocks[blocks.length - 1];
    if (last && last.type === 'paragraph' && last.text === t) return;
    blocks.push({ type: 'paragraph', text: t });
  }

  function pushHeading(blocks, text, level) {
    const t = cleanInline(text);
    if (!t) return;
    if (t.length > 240) {
      pushParagraph(blocks, t);
      return;
    }
    if (isBoilerplate(t)) return;
    if (!/[\p{L}\p{N}]/u.test(t)) return;
    blocks.push({ type: 'heading', level: level === 3 ? 3 : 2, text: t });
  }

  /* ================================================================ */
  /* DOM 正文提取                                                      */
  /* ================================================================ */

  function hasBlockDescendant(el) {
    try {
      return el.querySelector(BLOCK_SELECTOR) !== null;
    } catch (err) {
      return false;
    }
  }

  function pickImageSrc(img, baseUrl) {
    const candidates = [];
    // 懒加载站点常把真实地址放在 data-* 属性里，原 src 可能只是占位图
    ['data-src', 'data-original', 'data-lazy-src', 'data-hi-res-src', 'data-url', 'data-actualsrc'].forEach(function (name) {
      const v = img.getAttribute(name);
      if (v) candidates.push(v);
    });
    if (img.currentSrc) candidates.push(img.currentSrc);
    ['src', 'data-srcset', 'srcset'].forEach(function (name) {
      const v = img.getAttribute(name);
      if (!v) return;
      if (name === 'src') {
        candidates.push(v);
        return;
      }
      const first = v.split(',')[0].trim().split(/\s+/)[0];
      if (first) candidates.push(first);
    });
    let raw = '';
    for (let i = 0; i < candidates.length; i += 1) {
      const c = String(candidates[i] || '').trim();
      if (!c) continue;
      if (/^(data:|blob:|javascript:|about:)/i.test(c)) continue;
      raw = c;
      break;
    }
    if (!raw) return '';
    if (/\.svg(\?|#|$)/i.test(raw)) return '';
    if (/(^|[\/_.-])(sprite|spacer|pixel|blank|transparent|1x1|tracking)([\/_.-]|$)/i.test(raw)) return '';

    const w = Number(img.getAttribute('width') || 0);
    const h = Number(img.getAttribute('height') || 0);
    if ((w && w <= 2) || (h && h <= 2)) return '';

    const idText = [img.getAttribute('class'), img.id, img.getAttribute('alt')].filter(Boolean).join(' ');
    if (/\b(avatar|logo|icon|emoji|badge|sprite|qrcode|qr-code|headshot)\b/i.test(idText)) return '';

    try {
      const url = new URL(raw, baseUrl || location.href);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      return url.href;
    } catch (err) {
      return '';
    }
  }

  function addImage(blocks, src, alt, caption) {
    if (!src) return;
    for (let i = 0; i < blocks.length; i += 1) {
      if (blocks[i].type === 'image' && blocks[i].src === src) return;
    }
    const cleanCaption = cleanInline(caption);
    blocks.push({
      type: 'image',
      src: src,
      alt: cleanInline(alt).slice(0, 300),
      caption: cleanCaption && !isBoilerplate(cleanCaption) ? cleanCaption.slice(0, 600) : ''
    });
  }

  function handleFigure(fig, blocks, state) {
    const captionEl = fig.querySelector('figcaption');
    const caption = captionEl ? cleanInline(rawText(captionEl)) : '';
    const imgs = Array.from(fig.querySelectorAll('img')).slice(0, 2);
    let added = false;
    for (let i = 0; i < imgs.length; i += 1) {
      const src = pickImageSrc(imgs[i], state.baseUrl);
      if (!src) continue;
      addImage(blocks, src, imgs[i].getAttribute('alt') || '', i === 0 ? caption : '');
      added = true;
    }
    if (!added && caption && caption.length >= 30) pushParagraph(blocks, caption);
  }

  function handleStandaloneImage(img, blocks, state) {
    const w = Number(img.getAttribute('width') || 0);
    if (w && w < 100) return;
    const src = pickImageSrc(img, state.baseUrl);
    if (!src) return;
    addImage(blocks, src, img.getAttribute('alt') || '', img.getAttribute('title') || '');
  }

  /**
   * 一些站点（如 CGTN 的 .cmsImage）不用 <figure>，而是用 div 包住图片与图注，
   * 并把同一段图注同时放在隐藏层与可见层里；这里去掉重复的图注文本。
   */
  function normalizeCaptionText(value) {
    const text = cleanInline(value);
    if (!text) return '';
    const words = text.split(' ');
    if (words.length >= 6 && words.length % 2 === 0) {
      const half = words.length / 2;
      if (words.slice(0, half).join(' ') === words.slice(half).join(' ')) {
        return words.slice(0, half).join(' ');
      }
    }
    return text;
  }

  /** 判断一个容器是否是「图片 + 短图注」块，而不是包含图片的正文容器。 */
  function looksLikeImageBlock(el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.querySelector('img')) return false;
    const words = attrWords(el);
    const imageish = /\b(image|images|img|photo|photos|picture|pic|figure|media|caption)\b/i.test(words) ||
      !!el.querySelector('figcaption');
    if (!imageish) return false;
    const text = cleanInline(rawText(el));
    if (!text || text.length > 700) return false;
    const paragraphs = el.querySelectorAll('p');
    for (let i = 0; i < paragraphs.length && i < 20; i += 1) {
      if (cleanInline(rawText(paragraphs[i])).length > 180) return false;
    }
    return true;
  }

  function handleImageBlock(el, blocks, state) {
    let caption = '';
    const captionEl = el.querySelector(
      'figcaption, .imageCaption .wrapper-visible, .imageCaption, [class*="caption"], [class*="Caption"]'
    );
    if (captionEl) caption = normalizeCaptionText(rawText(captionEl));
    if (!caption) {
      const text = normalizeCaptionText(rawText(el));
      if (text && text.length <= 300) caption = text;
    }
    const imgs = Array.from(el.querySelectorAll('img')).slice(0, 2);
    let added = false;
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      const src = pickImageSrc(img, state.baseUrl);
      if (!src) continue;
      addImage(blocks, src, img.getAttribute('alt') || '', i === 0 ? caption : '');
      added = true;
    }
    if (!added && caption && caption.length >= 30) pushParagraph(blocks, caption);
  }

  function handleList(el, blocks, ordered) {
    const direct = Array.from(el.children).filter(function (c) { return c.tagName === 'LI'; });
    const lis = direct.length ? direct : Array.from(el.querySelectorAll('li'));
    const items = [];
    for (let i = 0; i < lis.length && items.length < 200; i += 1) {
      const li = lis[i];
      if (isSkippedElement(li)) continue;
      const t = cleanInline(rawText(li));
      if (!t || t.length < 1) continue;
      if (isBoilerplate(t)) continue;
      if (!items.includes(t)) items.push(t.slice(0, 2000));
    }
    if (!items.length) return;
    if (items.length === 1 && items[0].length > 400) {
      pushParagraph(blocks, items[0]);
      return;
    }
    blocks.push({ type: 'list', ordered: !!ordered, items: items });
  }

  function handleQuote(el, blocks) {
    const lines = rawText(el)
      .replace(/\r/g, '')
      .split(/\n+/)
      .map(cleanInline)
      .filter(Boolean);
    const text = lines.join('\n');
    if (!text || text.length < 2) return;
    if (isBoilerplate(text)) return;
    if (text.length > 3000) {
      pushParagraph(blocks, cleanInline(text).slice(0, 3000));
      return;
    }
    blocks.push({ type: 'quote', text: text });
  }

  function walkChildren(el, blocks, state) {
    let buf = '';
    function flush() {
      const t = cleanInline(buf);
      buf = '';
      if (t.length >= 30) pushParagraph(blocks, t);
    }
    for (let child = el.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        const v = child.nodeValue || '';
        if (v.trim()) buf += ' ' + v;
        continue;
      }
      if (child.nodeType !== 1) continue;
      const ctag = child.tagName;
      if (ctag === 'BR') {
        // 连续 <br> 表示段落分隔（部分站点用 <br><br> 分段），单个 <br> 仍视为行内换行
        let next = child.nextSibling;
        while (next && next.nodeType === 3 && !(next.nodeValue || '').trim()) next = next.nextSibling;
        if (next && next.nodeType === 1 && next.tagName === 'BR') flush();
        else buf += ' ';
        continue;
      }
      if (SKIP_TAGS.has(ctag) || isSkippedElement(child)) continue;
      if (BLOCK_LIKE_TAGS.has(ctag)) {
        flush();
        walkElement(child, blocks, state, false);
      } else if (hasBlockDescendant(child)) {
        flush();
        walkChildren(child, blocks, state);
      } else {
        buf += ' ' + rawText(child);
      }
    }
    flush();
  }

  function walkElement(el, blocks, state, isRoot) {
    const tag = el.tagName;
    if (!isRoot && isSkippedElement(el)) return;

    if (tag === 'FIGURE') {
      handleFigure(el, blocks, state);
      return;
    }
    if ((tag === 'DIV' || tag === 'SECTION') && looksLikeImageBlock(el)) {
      handleImageBlock(el, blocks, state);
      return;
    }
    if (tag === 'HR') {
      if (blocks.length) blocks.push({ type: 'divider' });
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      handleList(el, blocks, tag === 'OL');
      return;
    }
    if (tag === 'BLOCKQUOTE') {
      handleQuote(el, blocks);
      return;
    }
    if (tag === 'H1') {
      // 标题由元数据单独提供，避免与正文标题重复
      return;
    }
    if (tag === 'H2' || tag === 'H3') {
      pushHeading(blocks, cleanInline(rawText(el)), 2);
      return;
    }
    if (tag === 'H4' || tag === 'H5' || tag === 'H6') {
      pushHeading(blocks, cleanInline(rawText(el)), 3);
      return;
    }
    if (tag === 'P') {
      const t = cleanInline(rawText(el));
      if (t) pushParagraph(blocks, t);
      return;
    }
    if (tag === 'IMG') {
      handleStandaloneImage(el, blocks, state);
      return;
    }
    if (tag === 'BR') return;

    if (!CONTAINER_TAGS.has(tag)) {
      // 非容器标签（如被误当作块级元素的外层 span）：按整段处理
      if (!hasBlockDescendant(el)) {
        const t = cleanInline(rawText(el));
        if (t.length >= 30) pushParagraph(blocks, t);
      } else {
        walkChildren(el, blocks, state);
      }
      return;
    }

    if (!hasBlockDescendant(el)) {
      // 叶子容器：一些站点用 <div> 充当段落
      const t = cleanInline(rawText(el));
      if (t.length >= 2) {
        pushParagraph(blocks, t);
      }
      if (t.length < 80) {
        const img = el.querySelector('img');
        if (img) handleStandaloneImage(img, blocks, state);
      }
      return;
    }

    walkChildren(el, blocks, state);
  }

  function finalizeBlocks(blocks) {
    const out = [];
    const seenText = new Set();
    const seenImages = new Set();
    let totalChars = 0;

    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (!b || typeof b !== 'object') continue;

      if (b.type === 'divider') {
        if (out.length && out[out.length - 1].type !== 'divider') out.push(b);
        continue;
      }

      if (b.type === 'image') {
        if (!b.src || seenImages.has(b.src) || !/^https?:\/\//i.test(b.src)) continue;
        if (totalChars + 40 > MAX_TOTAL_CHARS) break;
        seenImages.add(b.src);
        out.push({ type: 'image', src: b.src, alt: b.alt || '', caption: b.caption || '' });
        totalChars += 40;
        continue;
      }

      if (b.type === 'list') {
        const items = (Array.isArray(b.items) ? b.items : [])
          .map(function (item) { return cleanInline(item); })
          .filter(function (item) { return item && !isBoilerplate(item); })
          .slice(0, 200);
        if (!items.length) continue;
        const key = (b.ordered ? 'o:' : 'u:') + items.join('\n');
        if (items.every(function (item) { return item.length > 25; }) && seenText.has(key)) continue;
        const len = items.join('').length;
        if (totalChars + len > MAX_TOTAL_CHARS) break;
        seenText.add(key);
        totalChars += len;
        out.push({ type: 'list', ordered: !!b.ordered, items: items });
        if (out.length >= MAX_BLOCKS) break;
        continue;
      }

      if (b.type !== 'heading' && b.type !== 'paragraph' && b.type !== 'quote') continue;

      let t = cleanInline(b.text || '');
      if (!t) continue;
      if (b.type !== 'heading' && isBoilerplate(t)) continue;
      if (t.length > 8000) t = t.slice(0, 8000).replace(/\s+\S*$/, '') + '…';

      if (t.length > 30 || b.type === 'heading') {
        if (seenText.has(t)) continue;
        seenText.add(t);
      }
      if (totalChars + t.length > MAX_TOTAL_CHARS) break;
      totalChars += t.length;

      if (b.type === 'heading') {
        if (t.length > 240) {
          out.push({ type: 'paragraph', text: t });
        } else {
          out.push({ type: 'heading', level: b.level === 3 ? 3 : 2, text: t });
        }
      } else if (b.type === 'quote') {
        out.push({ type: 'quote', text: t });
      } else {
        out.push({ type: 'paragraph', text: t });
      }
      if (out.length >= MAX_BLOCKS) break;
    }

    while (out.length && out[out.length - 1].type === 'divider') out.pop();
    while (out.length && out[0].type === 'divider') out.shift();
    return out;
  }

  function extractBlocksFromRoot(root, baseUrl) {
    const state = { baseUrl: baseUrl || location.href };
    const blocks = [];
    walkElement(root, blocks, state, true);
    return finalizeBlocks(blocks);
  }

  /* ================================================================ */
  /* 从任意文本 / HTML 生成块                                          */
  /* ================================================================ */

  function isSentenceEnding(text) {
    return /[.!?\u2026\u3002\uFF01\uFF1F]["'\u201D\u2019)\]]*$/.test(text);
  }

  function isLikelyHeadingLine(text) {
    const t = cleanInline(text);
    if (!t || t.length < 2 || t.length > 110) return false;
    if (isSentenceEnding(t) || /[,\uFF0C;\uFF1B:\uFF1A\u3001]$/.test(t)) return false;
    if (/^["\u201C\u201D'\u2018\u2019]/.test(t)) return false;
    return true;
  }

  function linesLookLikeParagraphs(lines) {
    const substantive = lines.filter(function (line) { return line.length >= 50; });
    if (!substantive.length) return false;
    const paragraphLike = substantive.filter(function (line) {
      return line.length >= 80 || isSentenceEnding(line);
    });
    return paragraphLike.length / substantive.length >= 0.6;
  }

  function blocksFromPlainText(text) {
    const normalized = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00A0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!normalized) return [];

    const chunks = normalized.split(/\n\s*\n/).map(function (c) { return c.trim(); }).filter(Boolean);
    const blocks = [];

    chunks.forEach(function (chunk, chunkIndex) {
      const lines = chunk.split('\n').map(cleanInline).filter(Boolean);
      if (!lines.length) return;

      if (lines.length === 1) {
        const t = lines[0];
        const standaloneHeading = t.length <= 110 && isLikelyHeadingLine(t) &&
          blocks.length > 0 && chunkIndex < chunks.length - 1;
        if (standaloneHeading) pushHeading(blocks, t, 2);
        else pushParagraph(blocks, t);
        return;
      }

      // \u7EAF\u6587\u672C\u6B63\u6587\u5E38\u6709\u4E24\u79CD\u683C\u5F0F\uFF1A\u4E00\u884C\u4E00\u6BB5\uFF08\u5982 SCMP \u7684 body.text\uFF09\uFF0C\u6216\u628A\u4E00\u6BB5\u786C\u6298\u6210\u591A\u884C\u3002
      let start = 0;
      if (isLikelyHeadingLine(lines[0]) && lines[0].length <= 100 && lines[1].length >= 80) {
        pushHeading(blocks, lines[0], 2);
        start = 1;
      }
      const rest = lines.slice(start);
      if (!rest.length) return;
      if (linesLookLikeParagraphs(rest)) {
        rest.forEach(function (line) { pushParagraph(blocks, line); });
      } else {
        pushParagraph(blocks, rest.join(' '));
      }
    });

    return finalizeBlocks(blocks);
  }

  function blocksFromLooseText(raw, baseUrl) {
    if (typeof raw !== 'string') return [];
    const text = raw.replace(/^\uFEFF/, '').trim();
    if (!text) return [];

    const looksHtml = /<\/?(p|div|br|h[1-6]|ul|ol|li|blockquote|figure|figcaption|img|section|article|strong|em|b|i|a|span)\b[^>]*>/i.test(text);
    if (looksHtml) {
      try {
        const doc = new DOMParser().parseFromString('<!doctype html><html><body><div id="__nr_root"></div></body></html>', 'text/html');
        const root = doc.getElementById('__nr_root');
        root.innerHTML = text;
        const blocks = extractBlocksFromRoot(root, baseUrl || location.href);
        if (blocks.length) return blocks;
      } catch (err) {
        /* 退回纯文本处理 */
      }
    }

    // 纯文本：解析 HTML 实体、去掉偶发标签
    let plain = text;
    try {
      const doc = new DOMParser().parseFromString('<!doctype html><html><body>' + text + '</body></html>', 'text/html');
      if (doc.body) plain = doc.body.textContent || text;
    } catch (err) {
      /* 保留原文 */
    }
    return blocksFromPlainText(plain);
  }

  function blocksToText(blocks) {
    const parts = [];
    (blocks || []).forEach(function (b) {
      if (!b) return;
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
        if (b.text) parts.push(b.text);
      } else if (b.type === 'list' && Array.isArray(b.items)) {
        parts.push(b.items.join(' '));
      } else if (b.type === 'image' && b.caption) {
        parts.push(b.caption);
      }
    });
    return parts.join(' ');
  }

  function charsOfBlocks(blocks) {
    let n = 0;
    (blocks || []).forEach(function (b) {
      if (!b) return;
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') n += (b.text || '').length;
      else if (b.type === 'list' && Array.isArray(b.items)) n += b.items.join('').length;
      else if (b.type === 'image' && b.caption) n += b.caption.length;
    });
    return n;
  }

  function computeStats(blocks) {
    const text = blocksToText(blocks);
    const plain = text.replace(/\s+/g, ' ').trim();
    const cjkRe = /[㐀-䶿一-鿿豈-﫿぀-ヿ가-힯]/g;
    const cjk = (plain.match(cjkRe) || []).length;
    const latinText = plain.replace(cjkRe, ' ');
    const words = (latinText.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
    const chars = plain.replace(/\s/g, '').length;
    const paragraphs = (blocks || []).filter(function (b) { return b.type === 'paragraph'; }).length;
    const readingMinutes = Math.max(1, Math.round(cjk / 300 + words / 220));
    return { chars: chars, words: words, cjk: cjk, paragraphs: paragraphs, readingMinutes: readingMinutes };
  }

  function isProseLike(text) {
    const plain = cleanInline(String(text || '').replace(/<[^>]*>/g, ' '));
    if (plain.length < 40) return false;
    if (/^(https?:)?\/\//i.test(plain)) return false;
    if (/^(function|const|let|var|import|export|class)\b/.test(plain) && plain.length < 300) return false;
    if (/[{};]\s*[a-z-]+\s*:/i.test(plain) && plain.length < 500) return false;
    const letters = (plain.match(/[A-Za-zÀ-ɏ㐀-鿿぀-ヿ가-힯]/g) || []).length;
    if (letters / plain.length < 0.55) return false;
    const words = (plain.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).length;
    const cjk = (plain.match(/[㐀-鿿]/g) || []).length;
    if (words < 7 && cjk < 16) return false;
    return true;
  }

  /* ================================================================ */
  /* JSON-LD                                                           */
  /* ================================================================ */

  function parseJsonLoose(text) {
    let t = String(text || '').trim();
    if (!t) return null;
    t = t
      .replace(/^\uFEFF/, '')
      .replace(/^<!--/, '')
      .replace(/-->$/, '')
      .replace(/^\/\*<!\[CDATA\[\*\//, '')
      .replace(/\/\*\]\]>\*\/$/, '')
      .trim();
    try {
      return JSON.parse(t);
    } catch (err) {
      /* 尝试容错 */
    }
    try {
      return JSON.parse(t.replace(/,\s*([}\]])/g, '$1'));
    } catch (err) {
      return null;
    }
  }

  function collectLdNodes(value, out, depth) {
    if (!value || depth > 8) return;
    if (Array.isArray(value)) {
      value.forEach(function (v) { collectLdNodes(v, out, depth + 1); });
      return;
    }
    if (typeof value !== 'object') return;
    out.push(value);
    if (value['@graph']) collectLdNodes(value['@graph'], out, depth + 1);
  }

  function ldAuthorName(value, depth) {
    if (!value || depth > 5) return '';
    if (typeof value === 'string') return cleanInline(value);
    if (Array.isArray(value)) {
      return value
        .map(function (v) { return ldAuthorName(v, depth + 1); })
        .filter(Boolean)
        .join(', ');
    }
    if (typeof value === 'object') {
      const rawType = value['@type'];
      const types = Array.isArray(rawType) ? rawType : [rawType];
      if (types.some(function (t) { return typeof t === 'string' && /NewsMediaOrganization|Corporation/i.test(t); })) {
        return '';
      }
      return ldAuthorName(value.name || value.alternateName || '', depth + 1);
    }
    return '';
  }

  function ldImageUrl(value, depth) {
    if (!value || depth > 5) return '';
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const u = ldImageUrl(value[i], depth + 1);
        if (u) return u;
      }
      return '';
    }
    if (typeof value === 'object') {
      return ldImageUrl(value.url || value.contentUrl || value['@id'] || value.thumbnailUrl || '', depth + 1);
    }
    return '';
  }

  function extractJsonLd(doc) {
    const scripts = safeQueryAll('script[type="application/ld+json"]', doc);
    const nodes = [];
    scripts.slice(0, 30).forEach(function (s) {
      const parsed = parseJsonLoose(s.textContent || '');
      if (parsed) collectLdNodes(parsed, nodes, 0);
    });

    const articleNodes = nodes.filter(function (node) {
      const t = node['@type'];
      const types = Array.isArray(t) ? t : [t];
      return types.some(function (x) { return typeof x === 'string' && /article|blogposting/i.test(x); });
    });

    let best = null;
    articleNodes.forEach(function (node) {
      const body = typeof node.articleBody === 'string' ? node.articleBody.trim() : '';
      if (!best || body.length > best.body.length) {
        best = { node: node, body: body };
      }
    });

    if (!best) return { node: null, body: '', accessibleForFree: null };

    const node = best.node;
    const hasPart = Array.isArray(node.hasPart) ? node.hasPart : [];
    const partPaywalled = hasPart.some(function (p) {
      return p && (p.isAccessibleForFree === false || p.isAccessibleForFree === 'false');
    });
    const accessibleForFree = node.isAccessibleForFree === false || node.isAccessibleForFree === 'false' || partPaywalled ? false : null;
    return { node: node, body: best.body, accessibleForFree: accessibleForFree };
  }

  /* ================================================================ */
  /* 页面内嵌数据（__NEXT_DATA__ / __INITIAL_STATE__ / flight 等）     */
  /* ================================================================ */

  function readBalanced(text, start) {
    const open = text[start];
    if (open !== '{' && open !== '[') return '';
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let quote = '';
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === quote) quote = '';
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
    return '';
  }

  function collectStateRoots(doc) {
    const roots = [];
    const scripts = safeQueryAll('script', doc);
    const assignRe = /(?:window|self|globalThis)\s*\.\s*([A-Za-z_$][\w$]*(?:STATE|State|DATA|Data|ARTICLE|Article|STORY|Story|INITIAL|Initial|PRELOADED|Preloaded|APOLLO|Apollo)[\w$]*)\s*=\s*/g;
    const varRe = /(?:var|let|const)\s+([A-Za-z_$][\w$]*(?:STATE|State|DATA|Data|ARTICLE|Article|STORY|Story|INITIAL|Initial|PRELOADED|Preloaded|APOLLO|Apollo)[\w$]*)\s*=\s*/g;

    for (let i = 0; i < scripts.length && roots.length < 24; i += 1) {
      const s = scripts[i];
      if (s.src) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > 3000000) continue;
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (type.includes('ld+json')) continue;
      const id = s.id || '';
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if ((type.includes('json') || id === '__NEXT_DATA__') && (trimmed[0] === '{' || trimmed[0] === '[')) {
        const parsed = parseJsonLoose(trimmed);
        if (parsed) {
          roots.push({ name: id || type || 'json-script', value: parsed });
          continue;
        }
      }

      [assignRe, varRe].forEach(function (re) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(raw)) && roots.length < 24) {
          let start = m.index + m[0].length;
          while (start < raw.length && /\s/.test(raw[start])) start += 1;
          const first = raw[start];
          if (first !== '{' && first !== '[') continue;
          const slice = readBalanced(raw, start);
          if (!slice || slice.length > 3000000) continue;
          const parsed = parseJsonLoose(slice);
          if (parsed) roots.push({ name: m[1], value: parsed });
        }
      });
    }
    return roots;
  }

  function normKey(key) {
    return String(key || '')
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/[-\s]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase();
  }

  const STRONG_KEY_RE = /^(article_body|article_body_html|article_body_text|body_html|body_text|body_markup|body_content|content_html|content_body|content_text|story_body|story_content|story_text|post_body|entry_body|article_content|article_text|article_html|article_markup|articlebody|bodyhtml|bodytext|storybody|full_text|fulltext)$/;
  const WEAK_KEYS = new Set(['body', 'content', 'html', 'text', 'copy', 'markup', 'paragraphs', 'blocks', 'sections', 'richtext', 'rich_text', 'value']);
  const ARTICLE_CONTEXT_RE = /(article|story|post|entry|news|blog|column|opinion|feature|detail|content|pageprops|page_props)/;

  function isStrongKey(key) {
    return STRONG_KEY_RE.test(key);
  }

  function hasArticleContext(ancestors) {
    for (let i = ancestors.length - 1; i >= 0 && i >= ancestors.length - 4; i -= 1) {
      if (ARTICLE_CONTEXT_RE.test(ancestors[i])) return true;
    }
    return false;
  }

  function richValueToText(value, depth) {
    if (value == null || depth > 6) return '';
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      return value
        .slice(0, 400)
        .map(function (v) { return richValueToText(v, depth + 1); })
        .filter(Boolean)
        .join('\n\n');
    }
    if (typeof value === 'object') {
      const directKeys = ['text', 'value', 'content', 'html', 'body', 'markup'];
      for (let i = 0; i < directKeys.length; i += 1) {
        const v = value[directKeys[i]];
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
      const listKeys = ['children', 'content', 'paragraphs', 'blocks', 'spans', 'items', 'sections'];
      for (let i = 0; i < listKeys.length; i += 1) {
        const v = value[listKeys[i]];
        if (Array.isArray(v)) {
          const parts = v
            .slice(0, 400)
            .map(function (item) { return richValueToText(item, depth + 1); })
            .filter(Boolean);
          if (parts.length) {
            const hasBlockChildren = v.some(function (item) {
              return item && typeof item === 'object' && typeof item.type === 'string' &&
                /paragraph|heading|list|quote|block|code|title/i.test(item.type);
            });
            const inline = listKeys[i] === 'spans' || (listKeys[i] === 'children' && !hasBlockChildren);
            return inline ? parts.join('') : parts.join('\n\n');
          }
        }
      }
    }
    return '';
  }

  function looksLikeNonProse(raw) {
    const text = String(raw || '').trim();
    if (!text) return true;
    const head = text.slice(0, 100);
    if (/^[{\[]/.test(head)) return true;
    if (/<!doctype|<html[\s>]|<body[\s>]|<nav[\s>]/i.test(text.slice(0, 5000)) && text.length > 3000) return true;
    if (/^\s*(?:function\b|!function|\(function|var\s+\w+\s*=|const\s+\w+\s*=|let\s+\w+\s*=|import\s)/.test(head)) return true;
    if (/<script[\s>]/i.test(text.slice(0, 10000))) return true;

    const isHtml = /<[a-z][\s\S]*>/i.test(text);
    const plain = cleanInline(isHtml ? text.replace(/<[^>]*>/g, ' ') : text);
    if (plain.length < 30) return true;
    const human = (plain.match(/[A-Za-zÀ-ɏ㐀-鿿぀-ヿ가-힯0-9\s.,;:!?'"“”‘’()\[\]—–\-&%$€£¥/@#]/g) || []).length;
    if (human / plain.length < 0.82) return true;
    const words = (plain.match(/[A-Za-z0-9]+/g) || []).length;
    const cjk = (plain.match(/[㐀-鿿]/g) || []).length;
    if (words < 8 && cjk < 16) return true;
    return false;
  }

  function findBodyCandidatesInRoot(rootValue, rootName) {
    const candidates = [];
    const seenFingerprints = new Set();
    let budget = 30000;

    function fingerprint(raw) {
      const s = raw.slice(0, 160) + '|' + raw.length;
      let hash = 5381;
      for (let i = 0; i < s.length; i += 1) hash = ((hash << 5) + hash + s.charCodeAt(i)) >>> 0;
      return hash.toString(36) + ':' + raw.length;
    }

    function addCandidate(raw, keyPath, weight) {
      const text = String(raw || '').trim();
      if (!text) return;
      if (looksLikeNonProse(text)) return;
      if (/(nav|menu|footer|sidebar|related|recommend|cookie|consent|newsletter|promo|advert|breadcrumb)/i.test(keyPath)) return;
      const fp = fingerprint(text);
      if (seenFingerprints.has(fp)) return;
      seenFingerprints.add(fp);
      candidates.push({
        raw: text,
        name: rootName + ' · ' + keyPath,
        approxLen: text.length,
        weight: weight || 1.1
      });
    }

    function handleString(value, key, ancestors, path) {
      if (!key) return;
      const strong = isStrongKey(key);
      const weak = WEAK_KEYS.has(key) && hasArticleContext(ancestors);
      if (!strong && !weak) return;
      const text = value.trim();
      const minLen = strong ? 40 : 120;
      const maxLen = strong ? 250000 : 120000;
      if (text.length < minLen || text.length > maxLen) return;
      if (looksLikeNonProse(text)) return;
      addCandidate(text, path.join('.'), 1.1);
    }

    function visit(node, path, depth) {
      if (budget <= 0 || depth > 16 || node == null) return;
      budget -= 1;

      if (typeof node === 'string') {
        const key = path.length ? path[path.length - 1] : '';
        const ancestors = path.slice(0, -1);
        handleString(node, key, ancestors, path);
        return;
      }

      if (Array.isArray(node)) {
        const key = path.length ? path[path.length - 1] : '';
        const ancestors = path.slice(0, -1);
        if (key && (isStrongKey(key) || (WEAK_KEYS.has(key) && hasArticleContext(ancestors)))) {
          const rich = richValueToText(node, 0);
          if (rich && !looksLikeNonProse(rich)) addCandidate(rich, path.join('.'), 1.1);
        }
        const limit = Math.min(node.length, 400);
        for (let i = 0; i < limit && budget > 0; i += 1) {
          const item = node[i];
          if (item && (typeof item === 'object')) visit(item, path, depth + 1);
        }
        return;
      }

      if (typeof node === 'object') {
        const keys = Object.keys(node);
        const priority = function (k) {
          const nk = normKey(k);
          if (isStrongKey(nk) || nk === 'article' || nk === 'story' || nk === 'post' || nk === 'pageprops' || nk === 'page_props' || nk === 'props') return 3;
          if (nk === 'body' || nk === 'content' || nk === 'paragraphs' || nk === 'blocks' || nk === 'data' || nk === 'page') return 2;
          return 1;
        };
        keys.sort(function (a, b) { return priority(b) - priority(a); });

        const limit = Math.min(keys.length, 600);
        for (let i = 0; i < limit && budget > 0; i += 1) {
          const childKey = keys[i];
          const nk = normKey(childKey);
          if (!nk) continue;
          const value = node[childKey];
          const childPath = path.concat(nk);

          if (typeof value === 'string') {
            budget -= 1;
            handleString(value, nk, path, childPath);
          } else if (value && typeof value === 'object') {
            const containerKey = isStrongKey(nk) || (WEAK_KEYS.has(nk) && hasArticleContext(path));
            if (containerKey) {
              const rich = richValueToText(value, 0);
              if (rich && !looksLikeNonProse(rich)) addCandidate(rich, childPath.join('.'), 1.1);
            }
            visit(value, childPath, depth + 1);
          }
        }
      }
    }

    visit(rootValue, [], 0);
    candidates.sort(function (a, b) { return b.approxLen - a.approxLen; });
    return candidates.slice(0, 4);
  }

  function extractFlightTexts(doc) {
    const chunks = [];
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw.includes('__next_f.push')) continue;
      let searchFrom = 0;
      let guard = 0;
      while (guard < 500) {
        guard += 1;
        const idx = raw.indexOf('__next_f.push(', searchFrom);
        if (idx === -1) break;
        const start = raw.indexOf('[', idx);
        if (start === -1) break;
        const slice = readBalanced(raw, start);
        if (!slice) break;
        searchFrom = start + slice.length;
        const parsed = parseJsonLoose(slice);
        if (Array.isArray(parsed) && typeof parsed[1] === 'string') chunks.push(parsed[1]);
      }
    }
    if (!chunks.length) return [];
    const flight = chunks.join('');
    if (flight.length < 120) return [];

    const texts = [];
    const seen = new Set();
    const re = /"((?:[^"\\]|\\.){40,12000})"/g;
    let m;
    let count = 0;
    while ((m = re.exec(flight)) && count < 250) {
      count += 1;
      let decoded;
      try {
        decoded = JSON.parse('"' + m[1] + '"');
      } catch (err) {
        continue;
      }
      if (typeof decoded !== 'string') continue;
      if (decoded.length < 40) continue;
      if (!isProseLike(decoded)) continue;
      const plain = cleanInline(decoded.replace(/<[^>]*>/g, ' '));
      if (plain.length < 40) continue;
      const fp = plain.slice(0, 100) + '|' + plain.length;
      if (seen.has(fp)) continue;
      seen.add(fp);
      texts.push(decoded);
      if (texts.join('\n\n').length > 80000) break;
    }
    return texts;
  }

  function extractEmbeddedStateCandidates(doc, baseUrl) {
    const results = [];
    const roots = collectStateRoots(doc);
    const rawCandidates = [];
    roots.forEach(function (root) {
      const found = findBodyCandidatesInRoot(root.value, root.name);
      found.forEach(function (c) { rawCandidates.push(c); });
    });

    const seen = new Set();
    rawCandidates.sort(function (a, b) { return b.approxLen - a.approxLen; });
    rawCandidates.forEach(function (c) {
      if (seen.size >= 4) return;
      const key = c.raw.slice(0, 140) + '|' + c.raw.length;
      if (seen.has(key)) return;
      seen.add(key);
      const blocks = blocksFromLooseText(c.raw, baseUrl);
      const chars = charsOfBlocks(blocks);
      if (chars < 120) return;
      results.push({
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        name: c.name,
        blocks: blocks,
        chars: chars,
        weight: c.weight || 1.1
      });
    });

    const flightTexts = extractFlightTexts(doc);
    if (flightTexts.length) {
      const blocks = blocksFromLooseText(flightTexts.join('\n\n'), baseUrl);
      const chars = charsOfBlocks(blocks);
      if (chars >= 160) {
        results.push({
          source: 'embedded-state',
          methodLabel: '页面内嵌数据',
          name: 'Next.js flight 数据',
          blocks: blocks,
          chars: chars,
          weight: 1.04
        });
      }
    }
    return results;
  }

  /* ================================================================ */
  /* DOM 候选评分                                                      */
  /* ================================================================ */

  const GENERIC_CANDIDATE_SELECTORS = [
    ['[itemprop="articleBody"]', 1.3],
    ['article', 1.15],
    ['[role="main"]', 0.95],
    ['main', 0.95],
    ['[class*="article-body"]', 1.05],
    ['[class*="article__body"]', 1.05],
    ['[class*="articleBody"]', 1.05],
    ['[class*="ArticleBody"]', 1.05],
    ['[class*="story-body"]', 1.05],
    ['[class*="story-content"]', 1.05],
    ['[class*="content-body"]', 1.02],
    ['[class*="article-content"]', 1.02],
    ['[class*="article__content"]', 1.02],
    ['[class*="post-content"]', 1.0],
    ['[class*="entry-content"]', 1.0],
    ['[class*="rich-text"]', 1.0],
    ['[class*="RichText"]', 1.0],
    ['[data-testid*="article-body"]', 1.08],
    ['[data-testid*="ArticleBody"]', 1.08],
    ['[data-qa*="article-body"]', 1.08],
    ['[data-qa*="ArticleBody"]', 1.08],
    ['[data-component*="ArticleBody"]', 1.08],
    ['[data-component*="article-body"]', 1.08]
  ];

  function computeLinkDensity(el, textChars) {
    let linkLen = 0;
    let count = 0;
    const anchors = el.querySelectorAll('a');
    for (let i = 0; i < anchors.length && count < 600; i += 1) {
      const a = anchors[i];
      count += 1;
      linkLen += cleanInline(rawText(a)).length;
    }
    return Math.max(0, Math.min(1, linkLen / Math.max(textChars, 1)));
  }

  function collectDomResults(rule, baseUrl) {
    const map = new Map();
    function add(el, weight, isSite) {
      if (!el || el.nodeType !== 1) return;
      const existing = map.get(el);
      if (existing) {
        if (weight > existing.weight) existing.weight = weight;
        if (isSite) existing.site = true;
        return;
      }
      map.set(el, { el: el, weight: weight, site: !!isSite });
    }

    if (rule && Array.isArray(rule.selectors)) {
      rule.selectors.forEach(function (sel) {
        safeQueryAll(sel, document).slice(0, 5).forEach(function (el) {
          add(el, 1.36, true);
        });
      });
    }
    GENERIC_CANDIDATE_SELECTORS.forEach(function (pair) {
      safeQueryAll(pair[0], document).slice(0, 10).forEach(function (el) {
        add(el, pair[1], false);
      });
    });

    const infos = [];
    map.forEach(function (info) {
      const approx = (info.el.textContent || '').trim().length;
      if (approx < 60) return;
      info.approx = approx;
      infos.push(info);
    });

    const siteInfos = infos.filter(function (i) { return i.site; }).sort(function (a, b) { return b.approx - a.approx; }).slice(0, 6);
    const genericInfos = infos.filter(function (i) { return !i.site; }).sort(function (a, b) { return b.approx - a.approx; }).slice(0, 8);
    const chosen = siteInfos.concat(genericInfos);

    const results = [];
    chosen.forEach(function (info) {
      const blocks = extractBlocksFromRoot(info.el, baseUrl);
      if (!blocks.length) return;
      const chars = charsOfBlocks(blocks);
      if (chars < 60) return;
      const linkDensity = computeLinkDensity(info.el, chars);
      const paragraphs = blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
      const headings = blocks.filter(function (b) { return b.type === 'heading'; }).length;
      let score = chars * (1 - 0.75 * Math.min(linkDensity, 0.9));
      score += Math.min(paragraphs, 80) * 35 + headings * 15;
      score *= info.weight;
      results.push({
        site: info.site,
        blocks: blocks,
        chars: chars,
        paragraphs: paragraphs,
        headings: headings,
        linkDensity: linkDensity,
        score: score
      });
    });
    return results;
  }

  /* ================================================================ */
  /* 元数据                                                            */
  /* ================================================================ */

  function resolveHttpUrl(raw, base) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      const u = new URL(s, base || location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch (err) {
      return '';
    }
  }

  function looksLikePlaceholderImage(url) {
    try {
      const pathname = new URL(url).pathname;
      const file = (pathname.split('/').pop() || '').toLowerCase();
      return /(^|[-_.])(logo|icon|sprite|avatar|placeholder|fallback|default|blank|spacer|pixel)([-_.]|$)/.test(file);
    } catch (err) {
      return false;
    }
  }

  function normalizeDate(value) {
    const raw = cleanInline(value);
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime()) && raw.length >= 8) {
      const year = d.getFullYear();
      if (year >= 1900 && year <= 2200) return d.toISOString();
    }
    return raw.slice(0, 40);
  }

  function pickDomText(doc, selectors, maxLen) {
    for (let i = 0; i < selectors.length; i += 1) {
      const els = safeQueryAll(selectors[i], doc).slice(0, 6);
      for (let j = 0; j < els.length; j += 1) {
        const el = els[j];
        try {
          if (el.closest && el.closest('nav, footer, aside')) continue;
        } catch (err) { /* 忽略 */ }
        const t = cleanInline(rawText(el));
        if (!t || t.length < 2 || t.length > maxLen) continue;
        return t;
      }
    }
    return '';
  }

  function cleanDocTitle(raw, names) {
    let t = cleanInline(raw);
    const seps = [' | ', ' - ', ' — ', ' – ', ' :: ', ' · '];
    for (let i = 0; i < seps.length; i += 1) {
      const sep = seps[i];
      const idx = t.lastIndexOf(sep);
      if (idx <= 8) continue;
      const tail = t.slice(idx + sep.length).trim().toLowerCase();
      if (!tail) continue;
      const hit = names.some(function (n) {
        if (!n) return false;
        const name = n.toLowerCase();
        return tail === name || tail.includes(name) || name.includes(tail);
      });
      if (hit) {
        t = t.slice(0, idx).trim();
        break;
      }
    }
    return t;
  }

  function extractMetadata(doc, rule, ldNode) {
    const host = location.hostname;
    const hostBase = host.replace(/^www\./i, '');
    const lang = (doc.documentElement.getAttribute('lang') || '').trim() || 'en';

    const metaSiteName = metaContent(doc, ['meta[property="og:site_name"]', 'meta[name="application-name"]']);
    const siteName = cleanInline(metaSiteName || (rule && rule.englishName) || hostBase).slice(0, 80);

    const ldTitle = ldNode ? cleanInline(firstString(ldNode.headline) || firstString(ldNode.name)) : '';
    const ogTitle = metaContent(doc, ['meta[property="og:title"]', 'meta[name="twitter:title"]', 'meta[name="title"]']);
    const domTitle = pickDomText(doc, [
      '[data-component="ArticleHeadline"]',
      '[data-testid="ArticleHeadline"]',
      '[data-testid="headline"]',
      '[data-qa="ArticleHeadline"]',
      'article h1',
      'main h1',
      'h1'
    ], 400);
    const titleNames = [rule && rule.englishName, rule && rule.name, metaSiteName, siteName, hostBase, hostBase.split('.')[0]].filter(Boolean);

    // 页面可见的 H1 通常是最准确的标题；og:title 有时是面向社交媒体的改写版本
    let title = cleanInline(domTitle || ogTitle || ldTitle);
    if (!title) title = cleanDocTitle(doc.title, titleNames);
    if (!title) title = cleanInline(domTitle);
    if (!title) title = hostBase || '未命名文章';
    if (title.length > 320) title = title.slice(0, 320);

    const ldDescription = ldNode ? cleanInline(firstString(ldNode.description)) : '';
    const metaDescription = metaContent(doc, ['meta[property="og:description"]', 'meta[name="description"]', 'meta[name="twitter:description"]']);
    const domDescription = pickDomText(doc, [
      '[data-component="ArticleStandfirst"]',
      '[data-testid="standfirst"]',
      '[data-testid="ArticleStandfirst"]',
      '[data-qa="ArticleSummary"]',
      '[data-qa="article-summary"]',
      '.article__standfirst',
      '.article__description',
      '.article-summary',
      '.story-summary',
      '.standfirst',
      '.deck',
      '.subtitle'
    ], 600);
    let description = cleanInline(metaDescription || ldDescription || domDescription);
    if (description && description.toLowerCase() === title.toLowerCase()) description = '';
    if (description.length > 700) description = description.slice(0, 700);

    const metaAuthor = metaContent(doc, [
      'meta[name="author"]',
      'meta[name="byl"]',
      'meta[name="parsely-author"]',
      'meta[property="article:author"]',
      'meta[property="og:article:author"]'
    ]);
    const ldAuthor = ldNode ? ldAuthorName(ldNode.author, 0) : '';
    const domByline = pickDomText(doc, [
      '[data-component="Byline"]',
      '[data-testid="Byline"]',
      '[data-testid="byline"]',
      '[data-qa="Byline"]',
      '.article__byline',
      '.article-byline',
      '.byline',
      '.article-author',
      '[rel="author"]',
      '.author'
    ], 140);
    let byline = cleanInline(ldAuthor || metaAuthor || domByline);
    if (/^https?:\/\//i.test(byline)) byline = '';
    // 有些站点把出版机构写在 author 字段里，不应显示为作者署名
    if (byline && siteName && byline.toLowerCase() === siteName.toLowerCase()) byline = '';
    if (byline.length > 180) byline = byline.slice(0, 180);

    const ldDate = ldNode ? (firstString(ldNode.datePublished) || '') : '';
    const metaDate = metaContent(doc, [
      'meta[property="article:published_time"]',
      'meta[property="og:published_time"]',
      'meta[name="pubdate"]',
      'meta[name="publish-date"]',
      'meta[name="parsely-pub-date"]',
      'meta[itemprop="datePublished"]',
      'meta[name="date"]'
    ]);
    let domDate = '';
    const timeEls = safeQueryAll('article time[datetime], main time[datetime], time[datetime]', doc).slice(0, 6);
    for (let i = 0; i < timeEls.length; i += 1) {
      const dt = timeEls[i].getAttribute('datetime');
      if (dt) { domDate = dt; break; }
    }
    const publishedAt = normalizeDate(ldDate || metaDate || domDate);

    const ldModified = ldNode ? firstString(ldNode.dateModified) : '';
    const metaModified = metaContent(doc, ['meta[property="article:modified_time"]', 'meta[name="last-modified"]']);
    const updatedAt = normalizeDate(ldModified || metaModified);

    const ldSection = ldNode ? cleanInline(firstString(ldNode.articleSection)) : '';
    const metaSection = metaContent(doc, ['meta[property="article:section"]', 'meta[name="section"]', 'meta[name="parsely-section"]']);
    const domSection = pickDomText(doc, [
      '[data-component="ArticleSection"]',
      '[data-testid="ArticleSection"]',
      '.article__section',
      '.article-section',
      '.story-section',
      '.section-name',
      '.eyebrow',
      '.kicker'
    ], 70);
    let section = cleanInline(ldSection || metaSection || domSection);
    if (section && section.length > 80) section = section.slice(0, 80);

    const canonicalEl = safeQueryAll('link[rel="canonical"]', doc)[0];
    const canonicalUrl = resolveHttpUrl(canonicalEl ? canonicalEl.getAttribute('href') : '', location.href) || location.href;

    const ldImage = ldNode ? ldImageUrl(ldNode.image, 0) : '';
    const metaImage = metaContent(doc, [
      'meta[property="og:image"]',
      'meta[property="og:image:secure_url"]',
      'meta[name="twitter:image"]',
      'meta[name="twitter:image:src"]'
    ]);
    const heroSrc = resolveHttpUrl(ldImage || metaImage, location.href);
    const heroImage = heroSrc && !looksLikePlaceholderImage(heroSrc)
      ? { src: heroSrc, alt: title }
      : null;

    return {
      title: title,
      description: description,
      byline: byline,
      publishedAt: publishedAt,
      updatedAt: updatedAt,
      section: section,
      siteName: siteName,
      lang: lang,
      canonicalUrl: canonicalUrl,
      heroImage: heroImage
    };
  }

  /* ================================================================ */
  /* 付费墙提示检测                                                    */
  /* ================================================================ */

  const PAYWALL_SIGNAL_RE = /(subscribe (now )?to continue|already a subscriber|to continue reading|this (article|story|content) is (for|exclusive to) (subscribers|members)|subscriber[- ]only|sign in to (continue|read)|log in to (continue|read)|register to (continue|read)|start your free trial|become a (subscriber|member)|unlock (this|the) (article|story)|create a free account|继续阅读全文|订阅后(继续)?阅读|登录后(继续)?阅读|开通会员|会员专享|付费阅读)/i;

  function detectPaywallHints(doc, accessibleForFree) {
    const hints = [];
    if (accessibleForFree === false) hints.push('structured-data');
    let sample = '';
    try {
      sample = (doc.body && (doc.body.innerText || doc.body.textContent)) || '';
    } catch (err) {
      sample = '';
    }
    if (sample && PAYWALL_SIGNAL_RE.test(sample.slice(0, 200000))) hints.push('page-copy');
    const overlaySelectors = [
      '[class*="paywall" i]', '[id*="paywall" i]', '[class*="regwall" i]', '[id*="regwall" i]',
      '[class*="piano" i]', '[id*="piano" i]', '[class*="tp-modal" i]', '[class*="poool" i]'
    ];
    if (overlaySelectors.some(function (sel) { return safeQueryAll(sel, doc).length > 0; })) {
      hints.push('paywall-element');
    }
    return hints;
  }

  /* ================================================================ */
  /* 经济学人：__NEXT_DATA__ 中的结构化正文                             */
  /* ================================================================ */

  function plainFromHtml(value) {
    return cleanInline(String(value || '').replace(/<[^>]*>/g, ' '));
  }

  function getEconomistPage(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const s = scripts[i];
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (s.id !== '__NEXT_DATA__' && !type.includes('json')) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > 5000000) continue;
      const parsed = parseJsonLoose(raw);
      const pageProps = parsed && parsed.props && parsed.props.pageProps;
      const content = pageProps && pageProps.content;
      if (content && typeof content === 'object' && Array.isArray(content.body)) {
        return { content: content, walled: pageProps.walled === true };
      }
    }
    return null;
  }

  function economistCaption(item, forLead) {
    const imageType = String(item.imageType || '').toUpperCase();
    const credit = cleanInline(item.credit || '');
    if (forLead && imageType === 'ILLUSTRATION' && credit) return 'Illustration: ' + credit;
    let caption = '';
    if (typeof item.caption === 'string') caption = item.caption;
    else if (item.caption && typeof item.caption === 'object') caption = item.caption.text || plainFromHtml(item.caption.textHtml);
    if (!caption) caption = item.description || '';
    caption = plainFromHtml(caption);
    if (credit && !caption.toLowerCase().includes(credit.toLowerCase())) {
      caption = caption ? caption + ' · ' + credit : credit;
    }
    return caption;
  }

  function economistBlocks(body, baseUrl) {
    const blocks = [];
    body.slice(0, 600).forEach(function (item) {
      if (item == null) return;
      if (typeof item === 'string') {
        pushParagraph(blocks, item);
        return;
      }
      if (typeof item !== 'object') return;

      const type = String(item.type || '').toUpperCase();
      const text = typeof item.text === 'string' ? item.text : '';
      const textHtml = typeof item.textHtml === 'string' ? item.textHtml : '';

      if (/QUOTE/.test(type)) {
        const quoteText = cleanInline(text || plainFromHtml(textHtml));
        if (quoteText) blocks.push({ type: 'quote', text: quoteText });
        return;
      }

      if (/IMAGE|ILLUSTRATION|PHOTO|CHART|INFOGRAPHIC|GRAPHIC|VIDEO|EMBED|GALLERY|MAP/.test(type)) {
        const img = item.url || item.src || item.imageUrl || (item.image && (item.image.url || item.image.src)) || '';
        const src = resolveHttpUrl(img, baseUrl);
        if (src && !looksLikePlaceholderImage(src)) {
          addImage(blocks, src, item.altText || item.alt || '', economistCaption(item, false));
        }
        return;
      }

      if (/SUBHEAD|CROSSHEAD/.test(type)) {
        if (text) pushHeading(blocks, text, 3);
        return;
      }
      if (/HEADING|TITLE/.test(type)) {
        if (text) pushHeading(blocks, text, 2);
        return;
      }

      if (/LIST/.test(type)) {
        const rawItems = Array.isArray(item.items) ? item.items : (Array.isArray(item.list) ? item.list : []);
        const listItems = rawItems.map(function (entry) {
          if (typeof entry === 'string') return entry;
          if (entry && typeof entry === 'object') return entry.text || entry.value || entry.title || '';
          return '';
        }).map(cleanInline).filter(Boolean);
        if (listItems.length) {
          blocks.push({ type: 'list', ordered: /NUMBER|ORDER/.test(type), items: listItems.slice(0, 200) });
        } else if (text) {
          pushParagraph(blocks, text);
        }
        return;
      }

      if (text) {
        pushParagraph(blocks, text);
        return;
      }
      if (textHtml) {
        blocksFromLooseText(textHtml, baseUrl).forEach(function (b) { blocks.push(b); });
        return;
      }
      if (Array.isArray(item.items)) {
        item.items.forEach(function (entry) {
          if (typeof entry === 'string') pushParagraph(blocks, entry);
          else if (entry && typeof entry === 'object' && typeof entry.text === 'string') pushParagraph(blocks, entry.text);
        });
      }
    });
    return finalizeBlocks(blocks);
  }

  /**
   * 经济学人把文章正文放在 __NEXT_DATA__.props.pageProps.content.body 中：
   * 未登录且未订阅时服务器只下发第一段（walled=true）；有权限时则是完整正文。
   * 优先使用这份结构化数据，避免把页面尾部的分享按钮、相关推荐混进正文。
   */
  function extractEconomistStructured(doc, baseUrl) {
    const page = getEconomistPage(doc);
    if (!page) return null;
    const content = page.content;
    const blocks = economistBlocks(content.body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 40) return null;

    const overrides = {};
    const headline = cleanInline(content.headline || '');
    if (headline) overrides.title = headline;

    const rubric = cleanInline(content.rubric || '');
    if (rubric) overrides.description = rubric;

    const sectionName = cleanInline(content.section && content.section.name);
    const flyTitle = cleanInline(content.flyTitle || '');
    if (sectionName) overrides.section = sectionName + (flyTitle ? ' · ' + flyTitle : '');
    else if (flyTitle) overrides.section = flyTitle;

    const published = normalizeDate(content.datePublished || content.dateFirstPublished || '');
    if (published) overrides.publishedAt = published;

    const authors = ldAuthorName(content.authors, 0);
    const byline = cleanInline(content.byline || '') || authors;
    if (byline) overrides.byline = byline;

    const lead = content.leadComponent;
    if (lead && typeof lead === 'object') {
      const src = resolveHttpUrl(lead.url || lead.src || '', baseUrl);
      if (src && !looksLikePlaceholderImage(src)) {
        overrides.heroImage = {
          src: src,
          alt: cleanInline(lead.altText || '') || headline,
          caption: economistCaption(lead, true)
        };
      }
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: page.walled,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'The Economist · __NEXT_DATA__ content.body',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 南华早报：__NEXT_DATA__ payload 中的结构化正文                     */
  /* ================================================================ */

  function isScmpArticleNode(value) {
    return !!(
      value && typeof value === 'object' &&
      typeof value.headline === 'string' &&
      value.body && typeof value.body === 'object' &&
      (Array.isArray(value.body.json) || typeof value.body.text === 'string')
    );
  }

  function findScmpArticleNode(pageProps) {
    if (!pageProps || typeof pageProps !== 'object') return null;
    const holders = [];
    const payload = pageProps.payload;
    if (payload && typeof payload === 'object') {
      if (payload.json && typeof payload.json === 'object' && payload.json.data) holders.push(payload.json.data);
      if (payload.data) holders.push(payload.data);
    }
    holders.push(pageProps);
    for (let i = 0; i < holders.length; i += 1) {
      const holder = holders[i];
      if (!holder || typeof holder !== 'object') continue;
      if (isScmpArticleNode(holder.article)) return holder.article;
      if (isScmpArticleNode(holder.node)) return holder.node;
    }
    return null;
  }

  function getScmpArticle(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const s = scripts[i];
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (s.id !== '__NEXT_DATA__' && !type.includes('json')) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > 5000000) continue;
      const parsed = parseJsonLoose(raw);
      const pageProps = parsed && parsed.props && parsed.props.pageProps;
      if (!pageProps) continue;
      const article = findScmpArticleNode(pageProps);
      if (article) return article;
    }
    return null;
  }

  /** 提取 SCMP 富文本节点（text/a/em/strong 等）中的纯文字。 */
  function scmpNodeText(node) {
    if (node == null) return '';
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) {
      return node.map(scmpNodeText).join('');
    }
    if (typeof node !== 'object') return '';
    const type = String(node.type || '').toLowerCase();
    if (type === 'text') {
      return typeof node.data === 'string' ? node.data : (typeof node.text === 'string' ? node.text : '');
    }
    if (type === 'br') return ' ';
    if (type === 'img' || type === 'iframe' || type === 'script' || type === 'style') return '';
    let out = '';
    if (Array.isArray(node.children)) out = node.children.map(scmpNodeText).join('');
    if (!out && typeof node.data === 'string') out = node.data;
    return out;
  }

  function scmpBlockHasIframe(node, depth) {
    if (!node || typeof node !== 'object' || depth > 8) return false;
    if (Array.isArray(node)) return node.some(function (item) { return scmpBlockHasIframe(item, depth + 1); });
    if (String(node.type || '').toLowerCase() === 'iframe') return true;
    return Array.isArray(node.children) && node.children.some(function (item) { return scmpBlockHasIframe(item, depth + 1); });
  }

  function collectScmpImages(node, out, depth) {
    if (!node || typeof node !== 'object' || depth > 8) return;
    if (Array.isArray(node)) {
      node.forEach(function (item) { collectScmpImages(item, out, depth + 1); });
      return;
    }
    const type = String(node.type || '').toLowerCase();
    if (type === 'img') {
      if (node.attribs && typeof node.attribs === 'object') out.push(node.attribs);
      return;
    }
    if (type === 'iframe') return;
    if (Array.isArray(node.children)) {
      node.children.forEach(function (item) { collectScmpImages(item, out, depth + 1); });
    }
  }

  /**
   * 只从 article.body.json 生成正文块：
   *   p / h3 / blockquote-quote / 图片容器 → 段落、标题、引用、图片
   *   inline-ad-slot、inline-plus-widget、track-viewed-percentage、oembed/iframe → 一律跳过
   * 侧边栏、相关推荐、热门文章等不在 body.json 中，因此不会进入阅读视图。
   */
  function scmpBlocksFromBody(body, baseUrl) {
    const blocks = [];
    const richBlocks = Array.isArray(body.json) ? body.json : [];

    richBlocks.slice(0, 800).forEach(function (block) {
      if (!block || typeof block !== 'object') return;
      const type = String(block.type || '').toLowerCase();

      // 广告、PLUS 推广挂件、阅读进度埋点：全部跳过
      if (type === 'inline-ad-slot' || type === 'inline-plus-widget' || type === 'track-viewed-percentage' ||
          type === 'newsletter' || type === 'inline-newsletter' || type === 'related' || type === 'related-articles' || type === 'read-more') {
        return;
      }

      if (type === 'p' || type === 'paragraph') {
        pushParagraph(blocks, scmpNodeText(block));
        return;
      }

      if (/^h[1-6]$/.test(type) || type === 'heading' || type === 'subheading') {
        const level = type === 'h2' || type === 'heading' ? 2 : 3;
        pushHeading(blocks, cleanInline(scmpNodeText(block)), level);
        return;
      }

      if (type === 'blockquote-quote' || type === 'blockquote' || type === 'quote' || type === 'pull-quote') {
        const text = cleanInline(scmpNodeText(block));
        if (text) blocks.push({ type: 'quote', text: text });
        return;
      }

      if (type === 'ul' || type === 'ol' || type === 'list' || type === 'bullet-list' || type === 'numbered-list') {
        const items = [];
        (Array.isArray(block.children) ? block.children : []).forEach(function (child) {
          if (typeof child === 'string') items.push(cleanInline(child));
          else if (child && typeof child === 'object' && String(child.type || '').toLowerCase() === 'li') {
            const t = cleanInline(scmpNodeText(child));
            if (t) items.push(t);
          }
        });
        if (items.length) blocks.push({ type: 'list', ordered: type === 'ol' || type === 'numbered-list', items: items });
        return;
      }

      if (type === 'div' || type === 'figure') {
        const images = [];
        collectScmpImages(block, images, 0);
        images.forEach(function (attrs) {
          const src = resolveHttpUrl(attrs.src || attrs['data-src'] || '', baseUrl);
          if (!src || looksLikePlaceholderImage(src)) return;
          const caption = cleanInline(attrs.title || '');
          addImage(blocks, src, attrs.alt || '', caption);
        });
        if (!images.length && !scmpBlockHasIframe(block, 0)) {
          const text = cleanInline(scmpNodeText(block));
          if (text) pushParagraph(blocks, text);
        }
        return;
      }

      // 其他未知块：仅当包含明确文字且不是嵌入内容时才收为段落
      if (!scmpBlockHasIframe(block, 0)) {
        const text = cleanInline(scmpNodeText(block));
        if (text) pushParagraph(blocks, text);
      }
    });

    let result = finalizeBlocks(blocks);

    // 退化路径：没有结构化 json 时使用 body.text（一行一段），过滤 PLUS 占位符
    if (!result.length) {
      const raw = typeof body.text === 'string' ? body.text.trim() : '';
      if (raw.length >= 80 && !/^[–—-]\s*$/.test(raw)) {
        result = blocksFromPlainText(raw);
      }
    }
    return result;
  }

  function extractScmpStructured(doc, baseUrl) {
    const article = getScmpArticle(doc);
    if (!article) return null;
    const body = article.body && typeof article.body === 'object' ? article.body : {};
    const blocks = scmpBlocksFromBody(body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = cleanInline(article.headline || '');
    if (headline) overrides.title = headline;

    const subHeadline = article.subHeadline && typeof article.subHeadline === 'object'
      ? (article.subHeadline.text || scmpNodeText(article.subHeadline.json))
      : '';
    const summary = article.summary && typeof article.summary === 'object'
      ? (article.summary.text || scmpNodeText(article.summary.json))
      : '';
    const description = cleanInline(subHeadline || summary);
    if (description) overrides.description = description.slice(0, 700);

    const sections = article.sectionsV2 && Array.isArray(article.sectionsV2) &&
      article.sectionsV2[0] && Array.isArray(article.sectionsV2[0].value)
      ? article.sectionsV2[0].value.map(function (s) { return cleanInline(s && s.name || ''); }).filter(Boolean)
      : [];
    let sectionName = sections.length ? sections[sections.length - 1] : '';
    if (!sectionName && Array.isArray(article.topics) && article.topics[0]) sectionName = cleanInline(article.topics[0].name || '');
    if (sectionName) overrides.section = sectionName.slice(0, 80);

    const authors = Array.isArray(article.authors)
      ? article.authors.map(function (a) { return cleanInline(a && a.name || ''); }).filter(Boolean).join(', ')
      : '';
    if (authors) overrides.byline = authors.slice(0, 180);

    if (typeof article.publishedDate === 'number' && Number.isFinite(article.publishedDate)) {
      const d = new Date(article.publishedDate);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 1990 && d.getFullYear() <= 2200) {
        overrides.publishedAt = d.toISOString();
      }
    } else if (typeof article.publishedDate === 'string' && article.publishedDate.trim()) {
      overrides.publishedAt = normalizeDate(article.publishedDate);
    }

    const images = Array.isArray(article.images) ? article.images : [];
    let hero = null;
    if (images.length && images[0] && typeof images[0] === 'object') {
      const img = images[0];
      const candidates = [
        img.landscape && img.landscape.url,
        img.cropped && img.cropped.url,
        img.generic_og && img.generic_og.url,
        typeof img.url === 'string' ? img.url : (img.url && img.url.url)
      ];
      for (let i = 0; i < candidates.length; i += 1) {
        const src = resolveHttpUrl(candidates[i] || '', baseUrl);
        if (src && !looksLikePlaceholderImage(src)) {
          hero = { src: src, alt: cleanInline(img.title || '') || headline, caption: cleanInline(img.title || '') };
          break;
        }
      }
    }
    if (hero) overrides.heroImage = hero;

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'South China Morning Post · __NEXT_DATA__ article.body',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 主流程                                                            */
  /* ================================================================ */

  function extractArticle(customRulesText) {
    const doc = document;
    const url = location.href;
    const host = location.hostname;
    const Shared = window.NewsReaderShared;
    const rule = Shared ? Shared.getSiteRule(host, customRulesText || '') : null;

    const ldInfo = extractJsonLd(doc);
    const meta = extractMetadata(doc, rule, ldInfo.node);
    const economist = rule && rule.id === 'economist' ? extractEconomistStructured(doc, url) : null;
    const scmp = rule && rule.id === 'scmp' ? extractScmpStructured(doc, url) : null;
    [economist, scmp].forEach(function (structured) {
      if (!structured) return;
      const overrides = structured.overrides;
      if (overrides.title) meta.title = overrides.title;
      if (overrides.description) meta.description = overrides.description;
      if (overrides.section) meta.section = overrides.section;
      if (overrides.publishedAt) meta.publishedAt = overrides.publishedAt;
      if (overrides.byline) meta.byline = overrides.byline;
      if (overrides.heroImage) meta.heroImage = overrides.heroImage;
      if (meta.byline && meta.siteName && meta.byline.toLowerCase() === meta.siteName.toLowerCase()) meta.byline = '';
    });
    const paywallHints = detectPaywallHints(doc, ldInfo.accessibleForFree);

    const sourceCandidates = [];

    // 1. JSON-LD articleBody
    if (ldInfo.body) {
      const blocks = blocksFromLooseText(ldInfo.body, url);
      const chars = charsOfBlocks(blocks);
      if (blocks.length && chars >= 80) {
        sourceCandidates.push({
          source: 'jsonld',
          methodLabel: 'JSON-LD 结构化数据',
          methodDetail: 'schema.org articleBody',
          blocks: blocks,
          chars: chars,
          weight: 1.3
        });
      }
    }

    // 2. 页面内嵌数据
    extractEmbeddedStateCandidates(doc, url).forEach(function (c) {
      c.methodDetail = c.name || '页面内嵌 JSON';
      sourceCandidates.push(c);
    });

    // 3. DOM
    const domResults = collectDomResults(rule, url);
    const bestSite = domResults.filter(function (r) { return r.site; }).sort(function (a, b) { return b.score - a.score; })[0];
    const bestGeneric = domResults.filter(function (r) { return !r.site; }).sort(function (a, b) { return b.score - a.score; })[0];
    let scmpSiteCandidate = null;
    if (bestSite) {
      const siteSource = {
        source: 'site-dom',
        methodLabel: rule && rule.custom ? '自定义站点规则' : '站点专属规则',
        methodDetail: rule ? (rule.custom ? rule.selectors.join(', ') : rule.englishName + ' 正文容器') : '站点选择器',
        blocks: bestSite.blocks,
        chars: bestSite.chars,
        weight: 1.22
      };
      sourceCandidates.push(siteSource);
      if (rule && rule.id === 'scmp') scmpSiteCandidate = siteSource;
    }
    if (bestGeneric) {
      sourceCandidates.push({
        source: 'generic-dom',
        methodLabel: '通用正文识别引擎',
        methodDetail: '语义标签、类名与文本密度分析',
        blocks: bestGeneric.blocks,
        chars: bestGeneric.chars,
        weight: 1.0
      });
    }

    // 4. 页面摘要兜底
    if (meta.description && meta.description.length >= 60) {
      const blocks = blocksFromPlainText(meta.description);
      const chars = charsOfBlocks(blocks);
      if (chars >= 60) {
        sourceCandidates.push({
          source: 'meta',
          methodLabel: '页面摘要（兜底）',
          methodDetail: 'meta description',
          blocks: blocks,
          chars: chars,
          weight: 0.45
        });
      }
    }

    let best = null;
    sourceCandidates.forEach(function (c) {
      const paragraphs = c.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
      const headings = c.blocks.filter(function (b) { return b.type === 'heading'; }).length;
      c.paragraphs = paragraphs;
      c.score = c.chars * c.weight + Math.min(paragraphs, 60) * 18 + headings * 8;
      if (!best || c.score > best.score) best = c;
    });
    // 站点结构化数据是权威正文：经济学人 content.body（未登录时可能只有首段）、
    // 南华早报 article.body（只含正文，不含侧边栏与相关推荐），优先采用
    const preferredStructured = economist || scmp;
    if (preferredStructured) {
      const c = preferredStructured.candidate;
      c.paragraphs = c.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
      c.score = Infinity;
      best = c;
    } else if (scmpSiteCandidate && scmpSiteCandidate.blocks.length && scmpSiteCandidate.chars >= 120 &&
               !sourceCandidates.some(function (c) {
                 return (c.source === 'embedded-state' || c.source === 'jsonld') && c.chars > scmpSiteCandidate.chars * 1.15;
               })) {
      // 南华早报没有更完整的内嵌/JSON-LD 正文时，只信任专属正文容器，避免把右栏/相关推荐所在的大容器当成正文
      scmpSiteCandidate.paragraphs = scmpSiteCandidate.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
      scmpSiteCandidate.score = Infinity;
      best = scmpSiteCandidate;
    }

    const warnings = [];
    const blocks = best ? best.blocks : [];
    const chars = best ? best.chars : 0;
    const stats = computeStats(blocks);
    const usable = !!best && best.source !== 'meta' && chars >= 120 && blocks.length > 0;

    if (!best || chars < 60) {
      warnings.push({ code: 'no-content', text: '未能在此页面定位到文章正文，可能不是文章页，或正文尚未加载完成。' });
    } else if (!usable) {
      warnings.push({ code: 'summary-only', text: '未能定位正文，仅找到页面摘要，内容可能不完整。' });
    }
    // 站点结构化正文（南华早报 article.body）未被付费墙截断时，不应因页面上的 Piano 遮罩
    // 或短文章而误报“可能不完整”；经济学人未登录（walled）时则照常提示。
    const economistWalled = !!(economist && economist.walled);
    const trustedComplete = !!preferredStructured && !economistWalled;
    if (usable) {
      if (paywallHints.length && chars < 1600 && !trustedComplete) {
        warnings.push({ code: 'paywall-hint', text: '页面检测到付费墙或订阅提示，提取到的正文可能不完整。' });
      }
      if ((chars < 280 || stats.paragraphs < 2) && !(trustedComplete && chars >= 120)) {
        warnings.push({ code: 'short-content', text: '正文内容较短，可能只提取到了导语或摘要。' });
      }
    }

    let confidence = 'low';
    if (usable) {
      if (economistWalled) confidence = 'low';
      else if (trustedComplete) confidence = chars >= 700 ? 'high' : 'medium';
      else if (best.source !== 'generic-dom' && chars >= 700 && !(paywallHints.length && chars < 1600)) confidence = 'high';
      else if (chars >= 320) confidence = 'medium';
      else confidence = 'low';
    }

    return {
      version: 1,
      ok: usable,
      url: url,
      canonicalUrl: meta.canonicalUrl,
      host: host,
      siteName: meta.siteName,
      title: meta.title,
      description: meta.description,
      byline: meta.byline,
      publishedAt: meta.publishedAt,
      updatedAt: meta.updatedAt,
      section: meta.section,
      lang: meta.lang,
      heroImage: meta.heroImage,
      blocks: blocks,
      stats: stats,
      extraction: {
        source: best ? best.source : 'none',
        methodLabel: best ? best.methodLabel : '未提取到正文',
        methodDetail: best ? best.methodDetail || '' : '',
        ruleId: rule ? (rule.custom ? 'custom' : rule.id) : null,
        ruleName: rule ? rule.name : null,
        paywallHints: paywallHints,
        confidence: confidence,
        warnings: warnings
      },
      extractedAt: new Date().toISOString()
    };
  }

  window.__newsReaderExtract = extractArticle;
})();
