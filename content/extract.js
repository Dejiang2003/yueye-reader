/*
 * 阅页 · 正文提取引擎
 *
 * 只读取「当前页面已经加载到浏览器里的内容」：
 *   - 32 个内置新闻站点全部使用各自的专属提取器（结构化数据解析、专属 DOM 清理或 DOM 合并），
 *     不再经过统一提取引擎，也不会回退到 JSON-LD / 通用 DOM / 摘要兜底；
 *   - 未知网站与用户自定义规则站点使用统一提取流程：
 *     JSON-LD → 页面内嵌数据 → 站点选择器 → 通用正文识别 → 页面摘要兜底。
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

  const SKIP_WORD_RE = /\b(newsletter|newsletters|subscribe|subscription|subscriptions|signup|sign up|promo|promotion|promotional|advert|advertisement|advertising|ads|ad|sponsor|sponsored|related|recommended|recommendation|recommendations|recirc|recirculation|share|sharing|social|comment|comments|outbrain|taboola|popular|trending|breadcrumb|breadcrumbs|cookie|cookies|consent|modal|popup|login|signin|sign in|log in|register|registration|regwall|meter|toolbar|skip|byline|author bio|dialog|paywall overlay|paywall cta|paywall modal|paywall prompt|paywall banner|paywall gate)\b/i;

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
    if (!isRoot && (tag === 'DIV' || tag === 'SECTION') && looksLikeImageBlock(el)) {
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
    // 加密密文 / 长 base64 串（几乎没有空白，只含字母数字与 +/=_-）不是正文
    const compact = text.replace(/\s+/g, '');
    const tokens = text.trim().split(/\s+/);
    if (compact.length >= 200 && tokens.length <= 3 && /^[A-Za-z0-9+/=_-]+$/.test(compact)) return true;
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
      if (/(encrypt|cipher|document_key|documentkey)/i.test(keyPath)) return;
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
      const content = pageProps && (pageProps.cp2Content || pageProps.content);
      if (content && typeof content === 'object' && Array.isArray(content.body)) {
        return { content: content, walled: pageProps.walled === true };
      }
    }
    return null;
  }

  /** 把经济学人的行内 HTML（textHtml）转成纯文本；不执行脚本，也不给 <small>/<span> 之间插入多余空格。 */
  function economistHtmlText(value) {
    const raw = String(value == null ? '' : value);
    if (!raw) return '';
    if (!/<[a-z][^>]*>|&[a-zA-Z#0-9]+;/.test(raw)) return cleanInline(raw);
    try {
      const parsed = new DOMParser().parseFromString('<!doctype html><html><body>' + raw + '</body></html>', 'text/html');
      if (parsed && parsed.body) return cleanInline(parsed.body.textContent || '');
    } catch (err) { /* 回退为普通清理 */ }
    return plainFromHtml(raw);
  }

  function economistCaption(item, forLead) {
    const imageType = String(item.imageType || '').toUpperCase();
    const credit = cleanInline(item.credit || '');
    if (forLead && imageType === 'ILLUSTRATION' && credit) return 'Illustration: ' + credit;
    let caption = '';
    if (typeof item.caption === 'string') caption = item.caption;
    else if (item.caption && typeof item.caption === 'object') {
      caption = item.caption.text || economistHtmlText(item.caption.textHtml) || economistHtmlText(item.caption.html);
    }
    if (!caption) caption = item.description || '';
    caption = economistHtmlText(caption);
    if (credit && !caption.toLowerCase().includes(credit.toLowerCase())) {
      caption = caption ? caption + ' · ' + credit : credit;
    }
    return caption;
  }

  function economistImageSrc(item) {
    let raw = item.url || item.src || item.imageUrl || (item.image && (item.image.url || item.image.src)) || '';
    if (!raw && item.fallback) {
      raw = typeof item.fallback === 'string' ? item.fallback : (item.fallback.url || item.fallback.src || '');
    }
    if (!raw && item.chart && typeof item.chart === 'object') {
      raw = item.chart.fallback || item.chart.url || item.chart.src || '';
    }
    return raw;
  }

  /**
   * 经济学人正文块类型（与官网前端渲染代码一致）：
   * PARAGRAPH / CROSSHEAD / IMAGE / PULL_QUOTE / BLOCK_QUOTE / UNORDERED_LIST /
   * ORDERED_LIST / INFOBOX（components 嵌套块）/ BOOK_INFO / DIVIDER / AD 等。
   */
  function economistBlocks(body, baseUrl) {
    const blocks = [];

    function addItems(items, depth) {
      if (!Array.isArray(items) || depth > 4) return;
      items.slice(0, 600).forEach(function (item) {
        if (item == null) return;
        if (typeof item === 'string') {
          pushParagraph(blocks, item);
          return;
        }
        if (typeof item !== 'object') return;

        const type = String(item.type || '').toUpperCase();
        const text = typeof item.text === 'string' ? item.text : '';
        const textHtml = typeof item.textHtml === 'string' ? item.textHtml : '';

        if (/^AD(S|VERT|VERTISEMENT)?$/.test(type)) return;
        if (/^(VIDEO|GENERIC_EMBED|EMBED|INTERACTIVE)$/.test(type)) return;

        if (/QUOTE/.test(type)) {
          const quoteText = cleanInline(text || economistHtmlText(textHtml));
          if (quoteText) blocks.push({ type: 'quote', text: quoteText });
          return;
        }

        if (/DIVIDER/.test(type)) {
          if (blocks.length) blocks.push({ type: 'divider' });
          return;
        }

        if (/INFOBOX/.test(type)) {
          if (Array.isArray(item.components)) addItems(item.components, depth + 1);
          else if (text || textHtml) pushParagraph(blocks, cleanInline(text || economistHtmlText(textHtml)));
          return;
        }

        if (/IMAGE|ILLUSTRATION|PHOTO|CHART|INFOGRAPHIC|GRAPHIC|GALLERY|MAP/.test(type)) {
          let rawSrc = '';
          if (/INFOGRAPHIC|GALLERY/.test(type)) {
            rawSrc = (item.fallback && (typeof item.fallback === 'string' ? item.fallback : (item.fallback.url || item.fallback.src))) ||
              (item.chart && typeof item.chart === 'object' && (item.chart.fallback || item.chart.url || item.chart.src)) || '';
            if (!rawSrc && /\.(?:jpe?g|png|webp|gif|svg)(?:[?#]|$)/i.test(String(item.url || ''))) rawSrc = item.url;
          } else {
            rawSrc = economistImageSrc(item);
          }
          const src = resolveHttpUrl(rawSrc, baseUrl);
          if (src && !looksLikePlaceholderImage(src)) {
            addImage(blocks, src, item.altText || item.alt || '', economistCaption(item, false));
          }
          return;
        }

        if (/SUBHEAD/.test(type)) {
          const headingText = cleanInline(text || economistHtmlText(textHtml));
          if (headingText) pushHeading(blocks, headingText, 3);
          return;
        }
        if (/CROSSHEAD|HEADING|TITLE/.test(type)) {
          const headingText = cleanInline(text || economistHtmlText(textHtml));
          if (headingText) pushHeading(blocks, headingText, 2);
          return;
        }

        if (/LIST/.test(type)) {
          const rawItems = Array.isArray(item.items) ? item.items : (Array.isArray(item.list) ? item.list : []);
          const listItems = rawItems.map(function (entry) {
            if (typeof entry === 'string') return entry;
            if (entry && typeof entry === 'object') {
              return entry.text || economistHtmlText(entry.textHtml) || entry.value || entry.title || '';
            }
            return '';
          }).map(cleanInline).filter(Boolean);
          if (listItems.length) {
            blocks.push({ type: 'list', ordered: /NUMBER|ORDER/.test(type), items: listItems.slice(0, 200) });
          } else if (text || textHtml) {
            pushParagraph(blocks, cleanInline(text || economistHtmlText(textHtml)));
          }
          return;
        }

        if (Array.isArray(item.components)) {
          addItems(item.components, depth + 1);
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
            else if (entry && typeof entry === 'object') {
              const entryText = entry.text || economistHtmlText(entry.textHtml);
              if (entryText) pushParagraph(blocks, entryText);
            }
          });
        }
      });
    }

    addItems(body, 0);
    return finalizeBlocks(blocks);
  }

  /** 如果页面 DOM 里确实带有完整的正文容器（部分软墙变体会下发全文 DOM），作为补充来源。 */
  function economistDomBodyBlocks(doc, baseUrl) {
    const paragraphs = safeQueryAll('[data-component="paragraph"]', doc);
    if (!paragraphs.length) return [];
    const containers = ['[data-component="ArticleBody"]', '.article-body', '.article__body', '#article-body'];
    for (let i = 0; i < paragraphs.length; i += 1) {
      const p = paragraphs[i];
      if (!p.closest) continue;
      let root = null;
      for (let j = 0; j < containers.length && !root; j += 1) {
        const c = p.closest(containers[j]);
        if (c && !c.closest('nav, footer, aside')) root = c;
      }
      // 官网真实 DOM 的正文段落位于一个没有语义 class 的 section 内
      if (!root) {
        const section = p.closest('section');
        if (section && !section.closest('nav, footer, aside') &&
            section.querySelectorAll('[data-component="paragraph"]').length >= paragraphs.length) {
          root = section;
        }
      }
      if (!root) continue;
      const blocks = extractBlocksFromRoot(root, baseUrl);
      if (charsOfBlocks(blocks) >= 60) return blocks;
    }
    return [];
  }

  /**
   * 经济学人把文章正文放在 __NEXT_DATA__.props.pageProps.content.body（或 cp2Content.body）中：
   * 未登录且未订阅时服务器只下发第一段（walled=true，注册墙），页面 DOM 也只有这一段；
   * 有权限时则是完整正文。优先使用这份结构化数据，避免把页面尾部的分享按钮、相关推荐混进正文。
   */
  function extractEconomistStructured(doc, baseUrl) {
    const page = getEconomistPage(doc);
    if (!page) {
      // 没有 __NEXT_DATA__ 状态时，只读取经济学人专属 DOM 正文容器（不进入统一引擎）。
      const picked = pickFirstRoot(doc, [
        '[data-component="ArticleBody"]',
        'section[data-component="article-body"]',
        '[data-testid="ArticleBody"]',
        '[data-test-id="ArticleBody"]',
        '.article__body',
        '.article-body',
        '#article-body'
      ], 60);
      if (!picked) return null;
      const clone = picked.el.cloneNode(true);
      removeMatched(clone, [
        'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
        'input', 'select', 'textarea',
        '.newsletter-promo', '[class*="newsletter"]', '[class*="Newsletter"]',
        '.related-content', '[class*="related"]', '[class*="Related"]',
        '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad', '[class*="tags"]',
        '[class*="promo"]', '[class*="subscribe"]'
      ].join(', '));
      const blocks = extractBlocksFromRoot(clone, baseUrl);
      return makeDedicatedResult('The Economist', '[data-component="ArticleBody"] 正文块', blocks, {});
    }
    const content = page.content;
    let blocks = economistBlocks(content.body, baseUrl);
    const structuredChars = charsOfBlocks(blocks);
    let usedDomBody = false;
    if (page.walled) {
      const domBlocks = economistDomBodyBlocks(doc, baseUrl);
      if (charsOfBlocks(domBlocks) > structuredChars + 200) {
        blocks = domBlocks;
        usedDomBody = true;
      }
    }
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 40) return null;
    const walled = page.walled && !usedDomBody;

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
      walled: walled,
      walledMessage: walled ? '经济学人未登录或未订阅时，服务器只下发首段（注册墙），当前页面不含其余正文；登录或订阅后重新提取可获得全文。' : '',
      candidate: {
        source: usedDomBody ? 'site-dom' : 'embedded-state',
        methodLabel: usedDomBody ? '站点专属规则' : '页面内嵌数据',
        methodDetail: usedDomBody ? 'The Economist · 页面正文容器' : 'The Economist · __NEXT_DATA__ content.body',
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
      value.body && (typeof value.body === 'object' || typeof value.body === 'string') &&
      (Array.isArray(value.body) || Array.isArray(value.body.json) || typeof value.body.text === 'string' || typeof value.body === 'string')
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
    if (!article) {
      // 没有内嵌文章数据时，只读取南华早报专属 DOM 正文容器，不进入通用引擎。
      const picked = pickFirstRoot(doc, [
        '[data-qa="ContentBody-ContentBodyContainer"]',
        '[data-qa="ArticleBody"]',
        '[data-qa="article-body"]',
        '[data-testid="ArticleBody"]',
        '.article-body',
        '.content-body'
      ], 60);
      if (!picked) return null;
      const clone = picked.el.cloneNode(true);
      removeMatched(clone, [
        'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
        'input', 'select', 'textarea',
        '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
        '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad', '[class*="tags"]',
        '[class*="recommend"]', '[class*="sidebar"]',
        '[data-qa*="RightRail"]', '[data-qa*="Related"]', '[data-qa*="MostPopular"]'
      ].join(', '));
      const blocks = extractBlocksFromRoot(clone, baseUrl);
      const overrides = {};
      const headline = pickDomText(doc, ['h1'], 400);
      if (headline) overrides.title = headline;
      return makeDedicatedResult('South China Morning Post', 'ContentBody 正文块', blocks, { overrides: overrides });
    }
    const body = article.body && typeof article.body === 'object' ? article.body : {};
    let blocks = scmpBlocksFromBody(body, baseUrl);
    if (!blocks.length) {
      const rawBody = typeof article.body === 'string'
        ? article.body
        : Array.isArray(article.body)
          ? article.body.map(function (item) { return typeof item === 'string' ? item : scmpNodeText(item); }).filter(Boolean).join('\n\n')
          : '';
      if (rawBody) blocks = blocksFromLooseText(rawBody, baseUrl);
    }
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = cleanInline(article.headline || '');
    if (headline) overrides.title = headline;

    const subHeadline = article.subHeadline && typeof article.subHeadline === 'object'
      ? (article.subHeadline.text || scmpNodeText(article.subHeadline.json))
      : '';
    const summary = typeof article.summary === 'string'
      ? article.summary
      : (article.summary && typeof article.summary === 'object'
        ? (article.summary.text || scmpNodeText(article.summary.json))
        : '');
    const description = cleanInline(subHeadline || summary);
    if (description) overrides.description = description.slice(0, 700);

    const sections = article.sectionsV2 && Array.isArray(article.sectionsV2) &&
      article.sectionsV2[0] && Array.isArray(article.sectionsV2[0].value)
      ? article.sectionsV2[0].value.map(function (s) { return cleanInline(s && s.name || ''); }).filter(Boolean)
      : [];
    let sectionName = sections.length ? sections[sections.length - 1] : '';
    if (!sectionName && Array.isArray(article.topics) && article.topics[0]) sectionName = cleanInline(article.topics[0].name || '');
    if (!sectionName && typeof article.section === 'string') sectionName = cleanInline(article.section);
    if (sectionName) overrides.section = sectionName.slice(0, 80);

    let authors = Array.isArray(article.authors)
      ? article.authors.map(function (a) { return cleanInline(a && a.name || ''); }).filter(Boolean).join(', ')
      : '';
    if (!authors && article.author && typeof article.author === 'object') {
      authors = cleanInline(article.author.name || '');
    }
    if (authors) overrides.byline = authors.slice(0, 180);

    const publishedRaw = article.publishedDate != null ? article.publishedDate : article.publishedAt;
    if (typeof publishedRaw === 'number' && Number.isFinite(publishedRaw)) {
      const d = new Date(publishedRaw);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 1990 && d.getFullYear() <= 2200) {
        overrides.publishedAt = d.toISOString();
      }
    } else if (typeof publishedRaw === 'string' && publishedRaw.trim()) {
      overrides.publishedAt = normalizeDate(publishedRaw);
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
  /* 大西洋月刊：__NEXT_DATA__ urqlState 中的结构化正文                  */
  /* ================================================================ */

  /**
   * 大西洋月刊的文章页是 Next.js + urql：完整正文作为 GraphQL 查询结果保存在
   * __NEXT_DATA__.props.pageProps.urqlState 的某个缓存项里，且该项的 data 字段本身是一段
   * JSON 字符串：
   *   data → { article: { title, dek, authors, datePublished, leadArt, content: [...] } }
   * 页面渲染后，站点脚本会把 DOM 截断成试读段落并画上订阅条，但 urql 缓存里的
   * article.content 仍然保留全部内容块：
   *   { __typename: 'ArticleParagraphContent', innerHtml: '...', tagName: 'P' }
   *   { __typename: '...Image', url, captionText, attributionText }
   * 这里只解析缓存中的 article.content 重建正文，不依赖页面上被截断的 DOM。
   */

  const ATLANTIC_SKIP_TYPE_RE = /(related|recirc|recommend|newsletter|promo|sponsor|advert|paywall|signup|sign up|share|embed|social|comment|outbrain|taboola|author|byline)/i;

  const ATLANTIC_BLOCK_TAG_RE = /^\s*<(?:p|ul|ol|h[1-6]|blockquote|figure|div|section|article)[\s>]/i;

  const ATLANTIC_ALLOWED_TAGS = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'DIV', 'SECTION',
    'FIGURE', 'DL', 'DT', 'DD', 'CENTER', 'ADDRESS'
  ]);

  function escapeHtmlText(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeHtmlAttr(value) {
    return escapeHtmlText(value).replace(/"/g, '&quot;');
  }

  function getAtlanticUrqlState(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const s = scripts[i];
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (s.id !== '__NEXT_DATA__' && !type.includes('json')) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > 8000000) continue;
      const parsed = parseJsonLoose(raw);
      const pageProps = parsed && parsed.props && parsed.props.pageProps;
      const urqlState = pageProps && pageProps.urqlState;
      if (urqlState && typeof urqlState === 'object') return urqlState;
    }
    return null;
  }

  /** 在 urqlState 各项中寻找 article.content 最长的那份文章数据（data 可能是 JSON 字符串）。 */
  function findAtlanticArticle(urqlState) {
    let best = null;
    let bestLength = -1;
    let budget = 12000000;
    const keys = Object.keys(urqlState);
    for (let i = 0; i < keys.length && i < 100; i += 1) {
      const entry = urqlState[keys[i]];
      if (!entry || typeof entry !== 'object') continue;
      let data = entry.data;
      if (typeof data === 'string') {
        if (data.length < 40 || data.length > budget) continue;
        budget -= data.length;
        data = parseJsonLoose(data);
      }
      if (!data || typeof data !== 'object') continue;
      const article = data.article;
      if (!article || typeof article !== 'object' || !Array.isArray(article.content)) continue;
      let len = 0;
      for (let j = 0; j < article.content.length && j < 400; j += 1) {
        const item = article.content[j];
        if (!item || typeof item !== 'object') continue;
        if (typeof item.innerHtml === 'string') len += item.innerHtml.length;
        else if (typeof item.html === 'string') len += item.html.length;
        else if (typeof item.text === 'string') len += item.text.length;
        else if (typeof item.url === 'string') len += 100;
      }
      if (len > bestLength) {
        best = article;
        bestLength = len;
      }
    }
    return best;
  }

  function atlanticCaption(item) {
    let caption = plainFromHtml(item.captionText || item.caption || '');
    const attribution = plainFromHtml(item.attributionText || item.attribution || item.credit || '');
    if (attribution) {
      if (!caption) caption = attribution;
      else if (caption.toLowerCase().indexOf(attribution.toLowerCase()) === -1) {
        caption += ' (' + attribution + ')';
      }
    }
    return cleanInline(caption);
  }

  function atlanticImageOf(item, baseUrl) {
    const rawUrl = item.url || item.src || item.imageUrl ||
      (item.image && (item.image.url || item.image.src)) || '';
    const src = resolveHttpUrl(rawUrl, baseUrl);
    if (!src || looksLikePlaceholderImage(src)) return null;
    return {
      src: src,
      alt: cleanInline(item.alt || item.altText || item.description || ''),
      caption: atlanticCaption(item)
    };
  }

  function atlanticBlocks(article, baseUrl) {
    const items = Array.isArray(article.content) ? article.content.slice(0, 800) : [];
    const htmlParts = [];
    let listItems = [];

    function flushListItems() {
      if (!listItems.length) return;
      htmlParts.push('<ul>' + listItems.join('') + '</ul>');
      listItems = [];
    }

    items.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      const typename = typeof item.__typename === 'string' ? item.__typename : '';

      if (/image/i.test(typename)) {
        const image = atlanticImageOf(item, baseUrl);
        if (image) {
          flushListItems();
          htmlParts.push(
            '<figure><img src="' + escapeHtmlAttr(image.src) + '" alt="' + escapeHtmlAttr(image.alt) + '">' +
            (image.caption ? '<figcaption>' + escapeHtmlText(image.caption) + '</figcaption>' : '') +
            '</figure>'
          );
          return;
        }
        if (!item.innerHtml && !item.html && !item.text) return;
      }

      if (typename && ATLANTIC_SKIP_TYPE_RE.test(typename)) return;

      let html = '';
      if (typeof item.innerHtml === 'string') html = item.innerHtml;
      else if (typeof item.html === 'string') html = item.html;
      else if (typeof item.text === 'string') html = escapeHtmlText(item.text);
      html = html.trim();
      if (!html) return;
      if (/<iframe\b/i.test(html) || /<\/iframe>/i.test(html)) return;

      // innerHtml 本身已是块级标签时直接使用（Calibre 等同样兼容这种结构）
      if (ATLANTIC_BLOCK_TAG_RE.test(html)) {
        flushListItems();
        htmlParts.push(html);
        return;
      }
      if (/^<img\b/i.test(html)) {
        flushListItems();
        htmlParts.push('<figure>' + html + '</figure>');
        return;
      }

      let tag = String(item.tagName || '').trim().toUpperCase();
      if (tag === 'LI') {
        listItems.push('<li>' + html + '</li>');
        return;
      }
      flushListItems();
      if (tag === 'PRE') {
        html = escapeHtmlText(plainFromHtml(html));
        tag = 'P';
      }
      if (!ATLANTIC_ALLOWED_TAGS.has(tag)) tag = 'P';
      // 文章标题由元数据单独提供，正文块里的 H1 当作小标题保留
      if (tag === 'H1') tag = 'H2';
      const lower = tag.toLowerCase();
      htmlParts.push('<' + lower + '>' + html + '</' + lower + '>');
    });
    flushListItems();

    if (!htmlParts.length) return [];
    return blocksFromLooseText(htmlParts.join('\n'), baseUrl);
  }

  function extractAtlanticStructured(doc, baseUrl) {
    const urqlState = getAtlanticUrqlState(doc);
    if (!urqlState) return null;
    const article = findAtlanticArticle(urqlState);
    if (!article) return null;
    const blocks = atlanticBlocks(article, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = cleanInline(firstString(article.title) || firstString(article.headline));
    if (headline) overrides.title = headline.slice(0, 320);

    const dek = cleanInline(plainFromHtml(firstString(article.dek) || firstString(article.description)));
    if (dek) overrides.description = dek.slice(0, 700);

    const authors = Array.isArray(article.authors) ? article.authors : [];
    const byline = cleanInline(authors.map(function (author) {
      if (typeof author === 'string') return author;
      if (author && typeof author === 'object') {
        return firstString(author.displayName) || firstString(author.name) || '';
      }
      return '';
    }).filter(Boolean).join(', '));
    if (byline) overrides.byline = byline.slice(0, 180);

    const published = article.datePublished ? normalizeDate(String(article.datePublished)) : '';
    if (published) overrides.publishedAt = published;

    const leadImage = article.leadArt && typeof article.leadArt === 'object' ? article.leadArt.image : null;
    if (leadImage && typeof leadImage === 'object') {
      const hero = atlanticImageOf(leadImage, baseUrl);
      if (hero) {
        overrides.heroImage = { src: hero.src, alt: hero.alt || headline || cleanInline(article.title), caption: hero.caption };
      }
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'The Atlantic · __NEXT_DATA__ urqlState article.content',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 共享：脚本内嵌对象与 JSON 解析                                    */
  /* ================================================================ */

  function getNextDataJson(doc, maxLen) {
    const limit = maxLen || 8000000;
    const scripts = safeQueryAll('script', doc);
    let fallback = null;
    for (let i = 0; i < scripts.length; i += 1) {
      const s = scripts[i];
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (type.includes('ld+json')) continue;
      const isNext = s.id === '__NEXT_DATA__';
      if (!isNext && !type.includes('json')) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > limit) continue;
      const parsed = parseJsonLoose(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      if (isNext || (parsed.props && parsed.props.pageProps)) return parsed;
      if (!fallback) fallback = parsed;
    }
    return fallback;
  }

  function findScriptContaining(marker, doc, maxLen) {
    const limit = maxLen || 12000000;
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw || raw.length > limit) continue;
      if (raw.indexOf(marker) !== -1) return raw;
    }
    return '';
  }

  /** 读取从 start 处引号开始的 JSON 字符串字面量，返回解码后的字符串。 */
  function readJsonStringAt(text, start) {
    if (text[start] !== '"') return '';
    let escaped = false;
    for (let i = start + 1; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') {
        try {
          const parsed = JSON.parse(text.slice(start, i + 1));
          return typeof parsed === 'string' ? parsed : '';
        } catch (err) {
          return '';
        }
      }
    }
    return '';
  }

  /** 把 JSON 文本中字符串外的裸 undefined 替换为 null（部分站点内嵌 JS 对象使用）。 */
  function replaceBareUndefined(text) {
    let out = '';
    let i = 0;
    let quote = '';
    while (i < text.length) {
      const ch = text[i];
      if (quote) {
        out += ch;
        if (ch === '\\' && i + 1 < text.length) {
          out += text[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = '';
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (text.startsWith('undefined', i) &&
          !/[\w$]/.test(text[i - 1] || '') && !/[\w$]/.test(text[i + 9] || '')) {
        out += 'null';
        i += 9;
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  /** 解析 start 处开始的 JS/JSON 对象（容忍裸 undefined、void 0 与尾部脚本代码）。 */
  function parseJsObjectAt(text, start) {
    const slice = readBalanced(text, start);
    if (!slice) return null;
    let parsed = parseJsonLoose(slice);
    if (parsed) return parsed;
    const cleaned = replaceBareUndefined(slice).replace(/:\s*void\s+0\b/g, ':null');
    parsed = parseJsonLoose(cleaned);
    if (parsed) return parsed;
    // 个别 NYT 页面在 checkGate 字段中包含非 JSON 的 JS 表达式，截断后重试
    const cut = cleaned.indexOf('"checkGate"');
    if (cut > 0) {
      const head = cleaned.slice(0, cut).replace(/,\s*$/, '');
      for (let i = 0; i < 4; i += 1) {
        const attempt = head + (i === 0 ? '' : '}') + '}';
        parsed = parseJsonLoose(attempt);
        if (parsed) return parsed;
      }
    }
    return null;
  }

  /* ================================================================ */
  /* 日经亚洲：__NEXT_DATA__ pageProps.data.body                       */
  /* ================================================================ */

  /**
   * 日经亚洲（asia.nikkei.com）把正文 HTML 放在 __NEXT_DATA__.props.pageProps.data.body，
   * 同层还有 headline / subhead / byline / primaryTag / image / fullCaption / datePublished。
   */
  function extractNikkeiStructured(doc, baseUrl) {
    const nextData = getNextDataJson(doc, 8000000);
    const pageProps = nextData && nextData.props && nextData.props.pageProps;
    const data = pageProps && pageProps.data;
    if (!data || typeof data !== 'object' || typeof data.body !== 'string') return null;
    const body = data.body.trim();
    if (body.length < 40) return null;
    const blocks = blocksFromLooseText(body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = cleanInline(firstString(data.headline));
    if (headline) overrides.title = headline.slice(0, 320);
    const subhead = cleanInline(plainFromHtml(firstString(data.subhead)));
    if (subhead) overrides.description = subhead.slice(0, 700);
    const byline = cleanInline(firstString(data.byline));
    if (byline) overrides.byline = byline.slice(0, 180);
    const section = cleanInline(firstString(data.primaryTag && data.primaryTag.name));
    if (section) overrides.section = section.slice(0, 80);
    const publishedRaw = data.datePublished || data.publishedAt || data.dateModified;
    if (publishedRaw) {
      const published = normalizeDate(String(publishedRaw));
      if (published) overrides.publishedAt = published;
    }
    const image = data.image && typeof data.image === 'object' ? data.image : null;
    if (image && typeof image.imageUrl === 'string') {
      const src = resolveHttpUrl(image.imageUrl, baseUrl);
      if (src && !looksLikePlaceholderImage(src)) {
        overrides.heroImage = {
          src: src,
          alt: headline,
          caption: cleanInline(plainFromHtml(firstString(data.fullCaption)))
        };
      }
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'Nikkei Asia · __NEXT_DATA__ pageProps.data.body',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 纽约时报：window.__preloadedData 中的 sprinkledBody 内容块          */
  /* ================================================================ */

  /**
   * 纽约时报在 window.__preloadedData（一段 JS 对象字面量，可能含裸 undefined）中下发
   * loaderData / initialData → data.article.sprinkledBody.content。未订阅时 DOM 只渲染前几段，
   * 但预加载数据里保留完整内容块：
   *   ParagraphBlock / HeadingNBlock / BlockquoteBlock / ListBlock + ListItemBlock /
   *   Image（crops[].renditions[].url、caption、credit）/ GridBlock / LineBreakInline 等。
   */

  const NYT_SKIP_BLOCKS = new Set([
    'RelatedLinksBlock', 'EmailSignupBlock', 'Dropzone', 'AudioBlock', 'CommentsBlock',
    'Video', 'EmbeddedInteractive', 'BylineBlock', 'LabelBlock', 'TimestampBlock'
  ]);

  function nytInlineText(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map(nytInlineText).join('');
    if (!content || typeof content !== 'object') return '';
    let out = '';
    if (typeof content.text === 'string') out += content.text;
    if (Array.isArray(content.content)) out += content.content.map(nytInlineText).join('');
    return out;
  }

  function nytInlineHtml(content) {
    if (typeof content === 'string') return escapeHtmlText(content);
    if (!Array.isArray(content)) {
      if (content && typeof content === 'object') return nytInlineHtml([content]);
      return '';
    }
    let out = '';
    content.forEach(function (node) {
      if (node == null) return;
      if (typeof node === 'string') {
        out += escapeHtmlText(node);
        return;
      }
      if (typeof node !== 'object') return;
      const typename = String(node.__typename || '');
      if (typename === 'LineBreakInline') {
        out += '<br>';
        return;
      }
      if (typeof node.text === 'string') {
        let text = escapeHtmlText(node.text);
        const formats = Array.isArray(node.formats) ? node.formats : [];
        let linkUrl = '';
        let bold = false;
        let italic = false;
        formats.forEach(function (f) {
          if (!f || typeof f !== 'object') return;
          const t = String(f.__typename || f.type || '');
          if (/LinkFormat/i.test(t) && (f.url || f.href)) linkUrl = String(f.url || f.href);
          if (/BoldFormat/i.test(t)) bold = true;
          if (/ItalicFormat/i.test(t)) italic = true;
        });
        if (linkUrl) {
          const href = resolveHttpUrl(linkUrl, location.href);
          if (href) text = '<a href="' + escapeHtmlAttr(href) + '">' + text + '</a>';
        }
        if (bold) text = '<strong>' + text + '</strong>';
        if (italic) text = '<em>' + text + '</em>';
        out += text;
      } else if (Array.isArray(node.content)) {
        out += nytInlineHtml(node.content);
      }
    });
    return out;
  }

  function nytImageFromBlock(block, baseUrl) {
    const crops = Array.isArray(block.crops) ? block.crops :
      (Array.isArray(block.spanImageCrops) ? block.spanImageCrops : []);
    let rawUrl = '';
    for (let i = 0; i < crops.length && !rawUrl; i += 1) {
      const renditions = crops[i] && Array.isArray(crops[i].renditions) ? crops[i].renditions : [];
      for (let j = 0; j < renditions.length; j += 1) {
        if (renditions[j] && typeof renditions[j].url === 'string') {
          rawUrl = renditions[j].url;
          break;
        }
      }
    }
    if (!rawUrl && typeof block.url === 'string') rawUrl = block.url;
    const src = resolveHttpUrl(rawUrl, baseUrl);
    if (!src || looksLikePlaceholderImage(src)) return null;
    let caption = '';
    if (block.caption) caption = cleanInline(nytInlineText(block.caption));
    else if (typeof block.legacyHtmlCaption === 'string') caption = cleanInline(plainFromHtml(block.legacyHtmlCaption));
    const credit = cleanInline(firstString(block.credit));
    if (credit && caption.toLowerCase().indexOf(credit.toLowerCase()) === -1) {
      caption = caption ? caption + ' (' + credit + ')' : credit;
    }
    return {
      src: src,
      alt: cleanInline(firstString(block.altText) || caption),
      caption: caption
    };
  }

  function nytBlockHtml(block, baseUrl, depth) {
    if (!block || typeof block !== 'object' || depth > 4) return '';
    const type = String(block.__typename || '');
    if (!type || /Header/i.test(type)) return '';
    if (NYT_SKIP_BLOCKS.has(type)) return '';
    if (type === 'LineBreakInline') return '<br>';
    if (type === 'RuleBlock') return '<hr>';
    if (type === 'ParagraphBlock' || type === 'DetailBlock' || type === 'TextRunKV') {
      const inner = nytInlineHtml(block.content);
      return inner ? '<p>' + inner + '</p>' : '';
    }
    const heading = type.match(/^Heading([1-6])Block$/);
    if (heading) {
      const level = Math.min(6, Math.max(2, Number(heading[1]) || 2));
      const inner = nytInlineHtml(block.content);
      return inner ? '<h' + level + '>' + inner + '</h' + level + '>' : '';
    }
    if (type === 'BlockquoteBlock') {
      let inner = '';
      const children = Array.isArray(block.content) ? block.content : [];
      const hasBlocks = children.some(function (c) {
        return c && typeof c === 'object' && /Block$/.test(String(c.__typename || ''));
      });
      if (hasBlocks) {
        inner = children.map(function (c) { return nytBlockHtml(c, baseUrl, depth + 1); }).join('');
      } else {
        const inline = nytInlineHtml(children);
        inner = inline ? '<p>' + inline + '</p>' : '';
      }
      return inner ? '<blockquote>' + inner + '</blockquote>' : '';
    }
    if (type === 'ListBlock') {
      const items = Array.isArray(block.content) ? block.content : [];
      let html = '';
      items.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        const itype = String(item.__typename || '');
        if (itype && itype !== 'ListItemBlock') return;
        const parts = Array.isArray(item.content) ? item.content : [];
        let inner = '';
        parts.forEach(function (part) {
          if (!part) return;
          if (typeof part === 'string') inner += escapeHtmlText(part);
          else if (String(part.__typename || '') === 'ParagraphBlock') inner += nytInlineHtml(part.content);
          else if (typeof part.text === 'string') inner += nytInlineHtml([part]);
          else if (Array.isArray(part.content)) inner += nytInlineHtml(part.content);
        });
        if (inner) html += '<li>' + inner + '</li>';
      });
      return html ? '<ul>' + html + '</ul>' : '';
    }
    if (type === 'Image') {
      const img = nytImageFromBlock(block, baseUrl);
      if (!img) return '';
      return '<figure><img src="' + escapeHtmlAttr(img.src) + '" alt="' + escapeHtmlAttr(img.alt) + '">' +
        (img.caption ? '<figcaption>' + escapeHtmlText(img.caption) + '</figcaption>' : '') + '</figure>';
    }
    if (type === 'GridBlock') {
      const media = Array.isArray(block.gridMedia) ? block.gridMedia : [];
      let html = '';
      media.forEach(function (m) {
        if (!m || typeof m !== 'object') return;
        html += nytBlockHtml(Object.assign({}, m, { __typename: 'Image' }), baseUrl, depth + 1);
      });
      if (block.caption) {
        const cap = cleanInline(nytInlineText(block.caption));
        const credit = cleanInline(firstString(block.credit));
        const text = credit && cap.toLowerCase().indexOf(credit.toLowerCase()) === -1
          ? (cap ? cap + ' (' + credit + ')' : credit)
          : cap;
        if (text) html += '<p>' + escapeHtmlText(text) + '</p>';
      }
      return html;
    }
    if (Array.isArray(block.content)) {
      const hasBlocks = block.content.some(function (c) {
        return c && typeof c === 'object' && typeof c.__typename === 'string' && /Block$/.test(c.__typename);
      });
      if (hasBlocks) {
        return block.content.map(function (c) {
          return nytBlockHtml(c, baseUrl, depth + 1);
        }).join('');
      }
      const inner = nytInlineHtml(block.content);
      return inner ? '<p>' + inner + '</p>' : '';
    }
    return '';
  }

  function nytHeaderInfo(blocks) {
    const info = {};
    let header = null;
    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (b && typeof b === 'object' && /Header/i.test(String(b.__typename || ''))) {
        header = b;
        break;
      }
    }
    if (!header) return info;
    if (header.headline) {
      const title = cleanInline(nytInlineText(header.headline));
      if (title) info.title = title;
    }
    if (header.summary) {
      const description = cleanInline(nytInlineText(header.summary));
      if (description) info.description = description;
    }
    if (header.byline && Array.isArray(header.byline.bylines)) {
      const names = header.byline.bylines.map(function (b) {
        return cleanInline(firstString(b && b.renderedRepresentation) || firstString(b && b.name));
      }).filter(Boolean);
      if (names.length) info.byline = names.join(', ');
    }
    if (header.timestampBlock && header.timestampBlock.timestamp) {
      info.timestamp = header.timestampBlock.timestamp;
    }
    if (header.ledeMedia) {
      const media = Array.isArray(header.ledeMedia) ? header.ledeMedia : [header.ledeMedia];
      for (let i = 0; i < media.length; i += 1) {
        const m = media[i];
        if (m && typeof m === 'object' && /Image/i.test(String(m.__typename || ''))) {
          info.ledeMedia = m;
          break;
        }
      }
    }
    return info;
  }

  function extractNytStructured(doc, baseUrl) {
    const raw = findScriptContaining('window.__preloadedData', doc, 20000000);
    if (!raw) return null;
    const marker = raw.indexOf('window.__preloadedData');
    const brace = raw.indexOf('{', marker);
    if (brace === -1) return null;
    const data = parseJsObjectAt(raw, brace);
    if (!data) return null;
    const loaderArticle = data.loaderData && data.loaderData.data && data.loaderData.data.article;
    const initialArticle = data.initialData && data.initialData.data && data.initialData.data.article;
    const article = (loaderArticle && loaderArticle.sprinkledBody) ? loaderArticle :
      ((initialArticle && initialArticle.sprinkledBody) ? initialArticle : null);
    if (!article) return null;
    const contentBlocks = article.sprinkledBody && Array.isArray(article.sprinkledBody.content)
      ? article.sprinkledBody.content : null;
    if (!contentBlocks) return null;

    const parts = [];
    contentBlocks.slice(0, 900).forEach(function (block) {
      const html = nytBlockHtml(block, baseUrl, 0);
      if (html) parts.push(html);
    });
    if (!parts.length) return null;
    const blocks = blocksFromLooseText(parts.join('\n'), baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const header = nytHeaderInfo(contentBlocks);
    const overrides = {};
    if (header.title) overrides.title = header.title.slice(0, 320);
    if (header.description) overrides.description = header.description.slice(0, 700);
    if (header.byline) overrides.byline = header.byline.slice(0, 180);
    const publishedRaw = article.firstPublished || article.datePublished || header.timestamp;
    if (publishedRaw) {
      const published = normalizeDate(String(publishedRaw));
      if (published) overrides.publishedAt = published;
    }
    if (header.ledeMedia) {
      const hero = nytImageFromBlock(header.ledeMedia, baseUrl);
      if (hero) {
        overrides.heroImage = { src: hero.src, alt: hero.alt || header.title || '', caption: hero.caption };
      }
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'The New York Times · __preloadedData sprinkledBody.content',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* BBC：window.__INITIAL_DATA__ 中的结构化内容块                         */
  /* ================================================================ */

  /**
   * BBC 文章页在 <script>window.__INITIAL_DATA__="…";</script> 中下发双重编码的 JSON：
   * 解码后为 { data: { "article?…": { data: article } } }，正文位于
   * article.content.model.blocks：text（paragraph / unorderedList / orderedList）、
   * subheadline、image（originalSrc / src、alt、caption）等。
   */

  function bbcPlainText(node) {
    if (!node || typeof node !== 'object') return '';
    if (typeof node.text === 'string') return node.text;
    if (node.model) {
      if (typeof node.model.text === 'string' && node.model.text) return node.model.text;
      if (Array.isArray(node.model.blocks)) return node.model.blocks.map(bbcPlainText).join('');
    }
    if (Array.isArray(node.blocks)) return node.blocks.map(bbcPlainText).join('');
    return '';
  }

  function bbcInlineHtml(paragraph) {
    const nodes = paragraph && paragraph.model && Array.isArray(paragraph.model.blocks)
      ? paragraph.model.blocks : [];
    let out = '';
    nodes.forEach(function (node) {
      if (!node || typeof node !== 'object') return;
      const model = node.model || {};
      if (node.type === 'fragment') {
        let text = escapeHtmlText(model.text || '');
        const attrs = Array.isArray(model.attributes) ? model.attributes : [];
        if (attrs.indexOf('italic') !== -1 || attrs.indexOf('italics') !== -1) text = '<em>' + text + '</em>';
        if (attrs.indexOf('bold') !== -1) text = '<strong>' + text + '</strong>';
        out += text;
      } else if (node.type === 'urlLink') {
        const label = escapeHtmlText(model.text || '');
        const href = resolveHttpUrl(model.locator || '', location.href);
        out += href ? '<a href="' + escapeHtmlAttr(href) + '">' + label + '</a>' : label;
      } else if (typeof model.text === 'string') {
        out += escapeHtmlText(model.text);
      } else if (Array.isArray(model.blocks)) {
        out += bbcInlineHtml(node);
      }
    });
    return out;
  }

  function bbcTextBlockHtml(block) {
    const items = block && block.model && Array.isArray(block.model.blocks) ? block.model.blocks : [];
    const parts = [];
    let inlineBuf = '';
    function flushInline() {
      if (!inlineBuf) return;
      parts.push('<p>' + inlineBuf + '</p>');
      inlineBuf = '';
    }
    items.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      if (item.type === 'paragraph') {
        flushInline();
        const inner = bbcInlineHtml(item);
        if (inner) parts.push('<p>' + inner + '</p>');
      } else if (item.type === 'unorderedList' || item.type === 'orderedList') {
        flushInline();
        const listItems = item.model && Array.isArray(item.model.blocks) ? item.model.blocks : [];
        let lis = '';
        listItems.forEach(function (li) {
          if (!li || li.type !== 'listItem') return;
          const inner = bbcInlineHtml(li);
          if (inner) lis += '<li>' + inner + '</li>';
        });
        if (lis) {
          const tag = item.type === 'orderedList' ? 'ol' : 'ul';
          parts.push('<' + tag + '>' + lis + '</' + tag + '>');
        }
      } else if (item.type === 'fragment' || item.type === 'urlLink') {
        inlineBuf += bbcInlineHtml({ model: { blocks: [item] } });
      } else {
        flushInline();
        const text = cleanInline(bbcPlainText(item));
        if (text) parts.push('<p>' + escapeHtmlText(text) + '</p>');
      }
    });
    flushInline();
    return parts.join('');
  }

  function bbcImageHtml(block, baseUrl) {
    const model = block && block.model;
    if (!model || !model.image || typeof model.image !== 'object') return '';
    const img = model.image;
    const src = resolveHttpUrl(img.originalSrc || img.src || '', baseUrl);
    if (!src || looksLikePlaceholderImage(src)) return '';
    let caption = '';
    if (model.caption && typeof model.caption === 'object') {
      if (model.caption.type === 'text') {
        caption = cleanInline(plainFromHtml(bbcTextBlockHtml(model.caption) || bbcPlainText(model.caption)));
      } else {
        caption = cleanInline(bbcPlainText(model.caption));
      }
    } else if (typeof model.caption === 'string') {
      caption = cleanInline(model.caption);
    }
    return '<figure><img src="' + escapeHtmlAttr(src) + '" alt="' + escapeHtmlAttr(cleanInline(img.alt || '')) + '">' +
      (caption ? '<figcaption>' + escapeHtmlText(caption) + '</figcaption>' : '') + '</figure>';
  }

  function findBbcInitialData(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw || raw.length > 12000000) continue;
      const idx = raw.indexOf('window.__INITIAL_DATA__');
      if (idx === -1) continue;
      let pos = idx + 'window.__INITIAL_DATA__'.length;
      while (pos < raw.length && /[\s=]/.test(raw[pos])) pos += 1;
      if (raw[pos] === '"') {
        const inner = readJsonStringAt(raw, pos);
        const parsed = inner ? parseJsonLoose(inner) : null;
        if (parsed) return parsed;
      } else if (raw[pos] === '{' || raw[pos] === '[') {
        const parsed = parseJsObjectAt(raw, pos);
        if (parsed) return parsed;
      }
    }
    return null;
  }

  function findBbcArticle(root) {
    const data = root && root.data;
    if (!data || typeof data !== 'object') return null;
    const keys = Object.keys(data);
    let fallback = null;
    for (let i = 0; i < keys.length; i += 1) {
      const entry = data[keys[i]];
      const article = entry && typeof entry === 'object' ? entry.data : null;
      if (!article || typeof article !== 'object') continue;
      const blocks = article.content && article.content.model && article.content.model.blocks;
      if (!Array.isArray(blocks)) continue;
      if (/^article\?/i.test(keys[i]) || /article/i.test(keys[i])) return article;
      if (!fallback) fallback = article;
    }
    return fallback;
  }

  function extractBbcStructured(doc, baseUrl) {
    const root = findBbcInitialData(doc);
    if (!root) return null;
    const article = findBbcArticle(root);
    if (!article) return null;
    const content = article.content && article.content.model && Array.isArray(article.content.model.blocks)
      ? article.content.model.blocks : [];
    const parts = [];
    content.slice(0, 800).forEach(function (block) {
      if (!block || typeof block !== 'object') return;
      const type = String(block.type || '').toLowerCase();
      if (type === 'image') {
        const html = bbcImageHtml(block, baseUrl);
        if (html) parts.push(html);
      } else if (type === 'text') {
        const html = bbcTextBlockHtml(block);
        if (html) parts.push(html);
      } else if (type === 'subheadline' || type === 'crosshead' || type === 'subheading') {
        const text = cleanInline(bbcPlainText(block));
        if (text) parts.push('<h2>' + escapeHtmlText(text) + '</h2>');
      }
      // headline / topper / byline / timestamp / links / topicList / video / media / embed / ad 等不属于正文
    });
    if (!parts.length) return null;
    const blocks = blocksFromLooseText(parts.join('\n'), baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const metadata = article.metadata && typeof article.metadata === 'object' ? article.metadata : {};
    const headline = cleanInline(firstString(article.headline) || firstString(metadata.seoHeadline));
    if (headline) overrides.title = headline.slice(0, 320);
    const description = cleanInline(firstString(metadata.description) || firstString(article.summary));
    if (description) overrides.description = description.slice(0, 700);
    const contributor = article.contributor && typeof article.contributor === 'object' ? article.contributor : null;
    if (contributor) {
      const title = cleanInline(firstString(contributor.title));
      const subtitle = cleanInline(firstString(contributor.subtitle));
      const byline = [title, subtitle].filter(Boolean).join(', ');
      if (byline) overrides.byline = byline.slice(0, 180);
    }
    const publishedRaw = article.firstPublished || article.datePublished ||
      metadata.firstPublished || metadata.datePublished;
    if (publishedRaw) {
      const published = normalizeDate(String(publishedRaw));
      if (published) overrides.publishedAt = published;
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'BBC · __INITIAL_DATA__ article content blocks',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* Arc XP（华盛顿邮报 / 环球邮报）：globalContent.content_elements     */
  /* ================================================================ */

  /**
   * Arc XP（ANS）站点把文章结构放在 globalContent.content_elements 中：
   * 华盛顿邮报位于 __NEXT_DATA__.props.pageProps.globalContent；
   * 环球邮报位于内联脚本 Fusion.globalContent = { … }（服务端 HTML 里的正文会被
   * Zephr 脚本在 hydration 时移除，因此必须直接读这份数据）。
   */

  function findArcGlobalContent(doc, maxLen) {
    const limit = maxLen || 16000000;
    const nextData = getNextDataJson(doc, limit);
    const pageProps = nextData && nextData.props && nextData.props.pageProps;
    const fromNext = pageProps && pageProps.globalContent;
    if (fromNext && typeof fromNext === 'object' && Array.isArray(fromNext.content_elements)) {
      return fromNext;
    }
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw || raw.length > limit) continue;
      const m = /Fusion\.globalContent\s*=\s*/.exec(raw);
      if (!m) continue;
      let pos = m.index + m[0].length;
      while (pos < raw.length && /\s/.test(raw[pos])) pos += 1;
      if (raw[pos] !== '{') continue;
      const parsed = parseJsObjectAt(raw, pos);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.content_elements)) {
        return parsed;
      }
    }
    return null;
  }

  function arcWrapFragment(fragment, tag) {
    if (!fragment) return '';
    const trimmed = String(fragment).trim();
    if (!trimmed) return '';
    if (/<(?:p|div|h[1-6]|ul|ol|li|figure|blockquote|pre|table|img)\b/i.test(trimmed)) return trimmed;
    return '<' + tag + '>' + trimmed + '</' + tag + '>';
  }

  function arcElementsHtml(elements, baseUrl, depth) {
    if (!Array.isArray(elements) || depth > 3) return '';
    const parts = [];
    elements.slice(0, 800).forEach(function (el) {
      if (!el || typeof el !== 'object') return;
      const type = String(el.type || '').toLowerCase();
      if (type === 'text') {
        const content = typeof el.content === 'string' ? el.content.trim() : '';
        if (content) parts.push(arcWrapFragment(content, 'p'));
      } else if (type === 'header') {
        const content = typeof el.content === 'string' ? el.content.trim() : '';
        if (content) {
          const level = Math.min(6, Math.max(2, Number(el.level) || 2));
          parts.push('<h' + level + '>' + content + '</h' + level + '>');
        }
      } else if (type === 'list') {
        const items = Array.isArray(el.items) ? el.items : [];
        const tag = /ordered/i.test(String(el.list_type || '')) ? 'ol' : 'ul';
        const lis = items.map(function (item) {
          if (!item || typeof item !== 'object') return '';
          const content = typeof item.content === 'string' ? item.content.trim() : '';
          return content ? '<li>' + content + '</li>' : '';
        }).filter(Boolean).join('');
        if (lis) parts.push('<' + tag + '>' + lis + '</' + tag + '>');
      } else if (type === 'image') {
        const src = resolveHttpUrl(typeof el.url === 'string' ? el.url : '', baseUrl);
        if (src && !looksLikePlaceholderImage(src)) {
          const captionRaw = (typeof el.credits_caption_display === 'string' && el.credits_caption_display) ||
            (typeof el.caption === 'string' ? el.caption : '');
          const caption = cleanInline(plainFromHtml(captionRaw));
          const alt = cleanInline(plainFromHtml(typeof el.alt_text === 'string' ? el.alt_text :
            (typeof el.caption === 'string' ? el.caption : '')));
          parts.push('<figure><img src="' + escapeHtmlAttr(src) + '" alt="' + escapeHtmlAttr(alt || caption) + '">' +
            (caption ? '<figcaption>' + escapeHtmlText(caption) + '</figcaption>' : '') + '</figure>');
        }
      } else if (type === 'quote') {
        let inner = '';
        if (Array.isArray(el.content_elements)) inner = arcElementsHtml(el.content_elements, baseUrl, depth + 1);
        else if (typeof el.content === 'string' && el.content.trim()) inner = arcWrapFragment(el.content, 'p');
        if (inner) parts.push('<blockquote>' + inner + '</blockquote>');
      } else if (type === 'divider') {
        parts.push('<hr>');
      } else if (type === 'correction') {
        const content = typeof el.content === 'string' ? el.content.trim() : '';
        if (content) parts.push(arcWrapFragment(content, 'p'));
      }
      // interstitial_link / oembed / video / gallery / table / raw_html / ad / newsletter / related 等跳过
    });
    return parts.join('\n');
  }

  /** 华盛顿邮报新版页面（Astro / Offwhite，无 __NEXT_DATA__）：正文在 DOM 的 [data-article-body] 内。 */
  function wapoModernBodyBlocks(doc, baseUrl) {
    const bodyEl = safeQueryAll('[data-article-body]', doc)[0];
    if (!bodyEl) return [];
    const wrappers = safeQueryAll('[data-article-content]', bodyEl);
    const blocks = [];
    if (wrappers.length) {
      wrappers.forEach(function (wrap) {
        if (wrap.closest && wrap.closest('nav, aside, footer, [data-article-preview], [data-continuous-article-previews]')) return;
        extractBlocksFromRoot(wrap, baseUrl).forEach(function (b) { blocks.push(b); });
      });
    } else {
      extractBlocksFromRoot(bodyEl, baseUrl).forEach(function (b) { blocks.push(b); });
    }
    return finalizeBlocks(blocks);
  }

  function extractWapoModernStructured(doc, baseUrl, rule) {
    const bodyEl = safeQueryAll('[data-article-body]', doc)[0];
    if (!bodyEl) return null;
    const blocks = wapoModernBodyBlocks(doc, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const articleEl = (bodyEl.closest && bodyEl.closest('article[data-wapo-article-id]')) ||
      (bodyEl.closest && bodyEl.closest('article')) || null;
    const overrides = {};
    let h1 = articleEl ? safeQueryAll('h1', articleEl)[0] : null;
    if (!h1) h1 = safeQueryAll('[data-article-topper] h1', doc)[0] || safeQueryAll('h1', doc)[0];
    const headline = h1 ? cleanInline(rawText(h1)) : '';
    if (headline) overrides.title = headline.slice(0, 320);

    const siteLabel = rule && rule.englishName ? rule.englishName : 'The Washington Post';
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: siteLabel + ' · 新版模板 data-article-content 正文块',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  function extractWashingtonPostStructured(doc, baseUrl, rule) {
    const modern = extractWapoModernStructured(doc, baseUrl, rule);
    if (modern) return modern;
    return extractArcStructured(doc, baseUrl, rule);
  }

  function extractArcStructured(doc, baseUrl, rule) {
    const content = findArcGlobalContent(doc);
    if (!content) return null;
    const html = arcElementsHtml(content.content_elements, baseUrl, 0);
    if (!html) return null;
    const blocks = blocksFromLooseText(html, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = cleanInline(firstString(content.headlines && content.headlines.basic) || firstString(content.headline));
    if (headline) overrides.title = headline.slice(0, 320);
    const description = cleanInline(plainFromHtml(firstString(content.description && content.description.basic) ||
      firstString(content.description)));
    if (description) overrides.description = description.slice(0, 700);

    const credits = content.credits && Array.isArray(content.credits.by) ? content.credits.by : [];
    const byline = cleanInline(credits.map(function (c) {
      if (typeof c === 'string') return c;
      if (c && typeof c === 'object') return firstString(c.name) || firstString(c.byline) || '';
      return '';
    }).filter(Boolean).join(', '));
    if (byline) overrides.byline = byline.slice(0, 180);

    const publishedRaw = content.publish_date || content.first_publish_date || content.display_date;
    if (publishedRaw) {
      const published = normalizeDate(String(publishedRaw));
      if (published) overrides.publishedAt = published;
    }
    const section = cleanInline(
      firstString(content.taxonomy && content.taxonomy.primary_section && content.taxonomy.primary_section.name) ||
      firstString(content.primary_section && content.primary_section.name) ||
      firstString(content.section && content.section.name));
    if (section) overrides.section = section.slice(0, 80);

    const promo = content.promo_items && content.promo_items.basic;
    if (promo && typeof promo === 'object' && promo.type === 'image') {
      const src = resolveHttpUrl(typeof promo.url === 'string' ? promo.url : '', baseUrl);
      if (src && !looksLikePlaceholderImage(src)) {
        const caption = cleanInline(plainFromHtml(firstString(promo.credits_caption_display) || firstString(promo.caption)));
        overrides.heroImage = { src: src, alt: caption || headline, caption: caption };
      }
    }

    const elementTypes = (content.content_elements || []).map(function (el) {
      return el && typeof el === 'object' ? String(el.type || '').toLowerCase() : '';
    });
    const restricted = content.restricted === true || elementTypes.indexOf('subscribe-cta') !== -1;

    const siteLabel = rule && rule.englishName ? rule.englishName : 'Arc XP';
    let walledMessage = '';
    if (restricted) {
      walledMessage = rule && rule.id === 'washingtonpost'
        ? '华盛顿邮报付费文章仅向订阅用户下发全文，当前页面只有开头试读内容（subscribe-cta）；登录或订阅后重新提取可获得全文。'
        : '当前页面只下发了试读内容；登录或订阅后重新提取可获得全文。';
    }
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: restricted,
      walledMessage: walledMessage,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: siteLabel + ' · Arc XP globalContent.content_elements',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 彭博社：__NEXT_DATA__ 中的 story.body 结构化文档                    */
  /* ================================================================ */

  /**
   * 彭博社文章页是 Next.js：完整正文位于
   * __NEXT_DATA__.props.pageProps.story.body（文档 AST：{ type: 'document', content: [...] }）。
   * 未订阅时 DOM 只渲染前两段，后面用占位骨架代替，但内嵌数据里保留全文。
   *   - 块类型：paragraph / heading / list / blockquote / media（photo、chart）/
   *     tabularData（相关阅读表，跳过）等；
   *   - 行内节点：text / link / entity（story、person、security 等，可见文本在 content 中）；
   *   - ad、inline-newsletter、inline-recirc 等挂件跳过。
   */
  function bloombergCleanText(value) {
    const raw = String(value == null ? '' : value);
    if (!raw) return '';
    if (/<[a-z][^>]*>|&[a-zA-Z#0-9]+;/.test(raw)) {
      try {
        const parsed = new DOMParser().parseFromString('<!doctype html><html><body>' + raw + '</body></html>', 'text/html');
        if (parsed && parsed.body) return cleanInline(parsed.body.textContent || '');
      } catch (err) { /* 回退为普通清理 */ }
    }
    return cleanInline(raw);
  }

  /** 递归拼接 Bloomberg 行内节点（text / link / entity 等）的可见文本。 */
  function bloombergInlineText(node) {
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) {
      let out = '';
      for (let i = 0; i < node.length; i += 1) out += bloombergInlineText(node[i]);
      return out;
    }
    if (!node || typeof node !== 'object') return '';
    const type = String(node.type || '');
    if (type === 'text') {
      if (typeof node.value === 'string') return node.value;
      if (typeof node.text === 'string') return node.text;
      return '';
    }
    if (/^(?:linebreak|line-break|hard[_-]?break|br)$/i.test(type)) return ' ';
    if (Array.isArray(node.content)) return bloombergInlineText(node.content);
    if (Array.isArray(node.children)) return bloombergInlineText(node.children);
    if (typeof node.value === 'string') return node.value;
    if (typeof node.text === 'string') return node.text;
    return '';
  }

  function bloombergIsStoryEntity(node) {
    if (!node || typeof node !== 'object' || node.type !== 'entity') return false;
    return node.subType === 'story' || !!(node.meta && node.meta.type === 'StoryLink');
  }

  /** 递归判断节点子树中是否包含指向其他文章的 story entity 链接。 */
  function bloombergHasStoryEntity(node) {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) {
      return node.some(function (item) { return bloombergHasStoryEntity(item); });
    }
    if (bloombergIsStoryEntity(node)) return true;
    if (Array.isArray(node.content)) return bloombergHasStoryEntity(node.content);
    return false;
  }

  /**
   * 整段只有一个指向其他文章的 story entity（如正文中的直播推荐卡片）时跳过，
   * 避免把它当成小标题或正文段落；段落中夹在句子里的 story entity 仍按行内链接处理。
   */
  function bloombergIsStandaloneStoryLink(block) {
    const content = block && Array.isArray(block.content) ? block.content : [];
    let hasStory = false;
    const outside = [];
    (function scan(nodes) {
      (nodes || []).forEach(function (node) {
        if (node == null) return;
        if (typeof node === 'string') { outside.push(node); return; }
        if (typeof node !== 'object') return;
        if (bloombergIsStoryEntity(node)) { hasStory = true; return; }
        if (node.type === 'text') {
          if (typeof node.value === 'string') outside.push(node.value);
          else if (typeof node.text === 'string') outside.push(node.text);
          return;
        }
        if (Array.isArray(node.content)) scan(node.content);
        else if (Array.isArray(node.children)) scan(node.children);
      });
    })(content);
    if (!hasStory) return false;
    return !/[\p{L}\p{N}]/u.test(cleanInline(outside.join('')));
  }

  function bloombergTableTitle(block) {
    const content = block && Array.isArray(block.content) ? block.content : [];
    for (let i = 0; i < content.length; i += 1) {
      const col = content[i];
      if (!col || col.type !== 'columns') continue;
      const defs = col.data && Array.isArray(col.data.definitions) ? col.data.definitions : [];
      for (let j = 0; j < defs.length; j += 1) {
        const title = bloombergCleanText(firstString(defs[j] && (defs[j].title || defs[j].name)));
        if (title) return title;
      }
    }
    return '';
  }

  /** 把 media 块（photo / chart 等）还原为图片块的数据。 */
  function bloombergMediaImage(block, baseUrl) {
    const data = block && block.data && typeof block.data === 'object' ? block.data : {};
    const subType = String((block && block.subType) || '').toLowerCase();
    const photo = data.photo && typeof data.photo === 'object' ? data.photo : null;
    const chart = data.chart && typeof data.chart === 'object' ? data.chart : null;
    let srcRaw = '';
    let alt = '';
    let caption = '';

    if (subType === 'photo' && photo) {
      srcRaw = firstString(photo.src) || firstString(photo.url);
      alt = bloombergCleanText(firstString(photo.alt));
      caption = [bloombergCleanText(firstString(photo.caption)), bloombergCleanText(firstString(photo.credit))]
        .filter(Boolean).join(' ');
    } else if (subType === 'chart' && chart) {
      const attachment = data.attachment && typeof data.attachment === 'object' ? data.attachment : {};
      srcRaw = firstString(chart.fallback);
      const responsive = attachment.responsiveImages && typeof attachment.responsiveImages === 'object' ? attachment.responsiveImages : null;
      if (!srcRaw && responsive) {
        const pick = responsive.default || responsive.light || responsive.large || responsive.mobile || null;
        if (pick) srcRaw = firstString(pick.url);
      }
      alt = bloombergCleanText(firstString(chart.alt) || firstString(attachment.title) || firstString(chart.title));
      const title = bloombergCleanText(firstString(attachment.title) || firstString(chart.title));
      const subtitle = bloombergCleanText(firstString(attachment.subtitle) || firstString(chart.subtitle));
      const footnote = bloombergCleanText(firstString(attachment.footnote) || firstString(chart.footnote));
      let source = bloombergCleanText(firstString(attachment.source) || firstString(chart.source) || firstString(chart.credit));
      if (source && footnote && (footnote === source || footnote.indexOf(source) !== -1)) source = '';
      const head = title && subtitle ? title + '. ' + subtitle : (title || subtitle);
      caption = '';
      [head, footnote, source].filter(Boolean).forEach(function (part) {
        if (!caption) caption = part;
        else caption += (/[.!?]$/.test(caption) ? ' ' : '. ') + part;
      });
      caption = cleanInline(caption);
    } else {
      const holder = photo || (data.image && typeof data.image === 'object' ? data.image : null) ||
        (data.figure && typeof data.figure === 'object' ? data.figure : null) || chart;
      if (holder) {
        srcRaw = firstString(holder.src) || firstString(holder.url) || firstString(holder.fallback);
        alt = bloombergCleanText(firstString(holder.alt));
        caption = [bloombergCleanText(firstString(holder.caption)), bloombergCleanText(firstString(holder.credit))]
          .filter(Boolean).join(' ');
      }
    }

    if (!srcRaw && Array.isArray(data.remoteContent)) {
      for (let i = 0; i < data.remoteContent.length && !srcRaw; i += 1) {
        const item = data.remoteContent[i];
        const dest = item && item.link && item.link.destination;
        const web = dest ? firstString(dest.web) : '';
        if (web && /\.(?:jpe?g|png|webp|gif)(?:\?|#|$)/i.test(web)) srcRaw = web;
      }
    }
    if (!srcRaw && data.attachment && typeof data.attachment === 'object') {
      const ri = data.attachment.responsiveImages;
      if (ri && typeof ri === 'object') {
        const pick = ri.default || ri.light || ri.large || ri.mobile || null;
        if (pick) srcRaw = firstString(pick.url);
      }
    }

    const src = resolveHttpUrl(srcRaw, baseUrl);
    // /toaster/v2/charts/… 是交互式图表页面而不是图片文件，不能直接作为正文图片
    if (!src || /\/toaster\/v2\/charts\//i.test(src) || looksLikePlaceholderImage(src)) return null;
    return { src: src, alt: alt, caption: caption };
  }

  function bloombergBlocksFromBody(body, baseUrl) {
    if (typeof body === 'string') return blocksFromLooseText(body, baseUrl);
    let list = null;
    if (Array.isArray(body)) list = body;
    else if (body && typeof body === 'object' && Array.isArray(body.content)) list = body.content;
    if (!list || !list.length) return [];

    const blocks = [];
    const SKIP_BLOCK_RE = /^(?:ad|ads|advert|advertisement|inline-newsletter|newsletter|inline-recirc|recirc|recirculation|related|related-stories|promo|embed|iframe|widget|video|audio|social|share)$/i;

    function addList(block) {
      const ordered = /ordered|numbered/i.test(String(block.subType || ''));
      const items = [];
      (Array.isArray(block.content) ? block.content : []).forEach(function (li) {
        if (!li || typeof li !== 'object') return;
        const text = cleanInline(bloombergInlineText(li.content));
        if (!text || isBoilerplate(text)) return;
        if (!items.includes(text)) items.push(text.slice(0, 2000));
      });
      if (items.length) blocks.push({ type: 'list', ordered: ordered, items: items.slice(0, 200) });
    }

    function addBlocks(block) {
      if (!block || typeof block !== 'object') return;
      const lower = String(block.type || '').toLowerCase();
      if (!lower) return;
      if (SKIP_BLOCK_RE.test(lower)) return;

      if (lower === 'paragraph') {
        if (bloombergIsStandaloneStoryLink(block)) return;
        const text = bloombergInlineText(block.content);
        if (text) pushParagraph(blocks, text);
        return;
      }
      if (lower === 'heading' || lower === 'subhead' || lower === 'subheading' || lower === 'title') {
        const text = bloombergInlineText(block.content) || firstString(block.data && block.data.text);
        if (text) {
          const level = Number(block.data && (block.data.level || block.data.headingLevel)) || 2;
          pushHeading(blocks, text, level >= 3 ? 3 : 2);
        }
        return;
      }
      if (lower === 'list') {
        addList(block);
        return;
      }
      if (lower === 'blockquote' || lower === 'quote' || lower === 'pullquote' || lower === 'pull-quote') {
        let text = cleanInline(bloombergInlineText(block.content));
        if (!text) text = cleanInline(bloombergInlineText(block.data && (block.data.quote || block.data.text)));
        if (text) blocks.push({ type: 'quote', text: text });
        return;
      }
      if (lower === 'media' || lower === 'image' || lower === 'figure') {
        const image = bloombergMediaImage(block, baseUrl);
        if (image) addImage(blocks, image.src, image.alt, image.caption);
        return;
      }
      if (lower === 'divider' || lower === 'rule' || lower === 'hr' || lower === 'separator') {
        if (blocks.length) blocks.push({ type: 'divider' });
        return;
      }
      if (lower === 'tabulardata' || lower === 'table') {
        // 彭博社的 tabularData 常用来放「Read More About…」相关阅读链接表，不是正文
        const title = bloombergTableTitle(block);
        if (/^(?:read\s*more|related|more\s+(?:from|on|about)|相关|推荐)/i.test(title)) return;
        if (bloombergHasStoryEntity(block.content)) return;
        const text = cleanInline(bloombergInlineText(block.content));
        if (text) pushParagraph(blocks, text);
        return;
      }
      if (lower === 'document' || lower === 'section' || lower === 'container' || lower === 'group' || lower === 'fragment') {
        (Array.isArray(block.content) ? block.content : []).forEach(addBlocks);
        return;
      }
      if (lower === 'html' || lower === 'raw' || lower === 'raw-html') {
        const html = firstString(block.content);
        if (html) blocksFromLooseText(html, baseUrl).forEach(function (b) { blocks.push(b); });
        return;
      }
      if (/(?:ad|promo|newsletter|recirc|related|share|embed|video|audio|widget|banner|recommend)/i.test(lower)) return;
      const text = bloombergInlineText(block.content);
      if (text) pushParagraph(blocks, text);
    }

    list.forEach(addBlocks);
    return finalizeBlocks(blocks);
  }

  function extractBloombergStructured(doc, baseUrl) {
    const nextData = getNextDataJson(doc, 8000000);
    const pageProps = nextData && nextData.props && nextData.props.pageProps;
    const story = pageProps && pageProps.story;
    if (!story || typeof story !== 'object' || !story.body) return null;

    const blocks = bloombergBlocksFromBody(story.body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headline = bloombergCleanText(firstString(story.headline) || firstString(story.seoHeadline));
    if (headline) overrides.title = headline.slice(0, 320);
    const summaryRaw = firstString(story.summary) || firstString(story.summaryText) ||
      firstString(story.summaryHtml) || firstString(story.seoDescription) ||
      firstString(story.socialDescription);
    const description = bloombergCleanText(summaryRaw);
    if (description) overrides.description = description.slice(0, 700);
    let byline = bloombergCleanText(firstString(story.byline));
    if (!byline && Array.isArray(story.authors)) {
      byline = bloombergCleanText(story.authors.map(function (author) {
        if (typeof author === 'string') return author;
        return author && typeof author === 'object' ? firstString(author.name) : '';
      }).filter(Boolean).join(', '));
    }
    if (byline) overrides.byline = byline.slice(0, 180);
    const publishedRaw = firstString(story.publishedAt) || firstString(story.datePublished);
    if (publishedRaw) {
      const published = normalizeDate(publishedRaw);
      if (published) overrides.publishedAt = published;
    }
    const section = bloombergCleanText(firstString(story.label) || firstString(story.site));
    if (section) overrides.section = section.slice(0, 80);
    const heroRaw = firstString(story.socialImageUrl) || firstString(story.ledeImageUrl);
    const heroSrc = resolveHttpUrl(heroRaw, baseUrl);
    if (heroSrc && !looksLikePlaceholderImage(heroSrc)) {
      overrides.heroImage = { src: heroSrc, alt: headline, caption: '' };
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'Bloomberg · __NEXT_DATA__ pageProps.story.body',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 华尔街日报：__NEXT_DATA__ 中的 snippet / articleData 正文块          */
  /* ================================================================ */

  /**
   * 华尔街日报文章页是 Next.js，pageProps 里：
   *   - articleData：标题、导语、作者、时间、栏目等元数据；
   *   - snippet / articleData.flattenedBody：与页面已渲染内容一致的正文块数组
   *     （未订阅时是试读：题图 + 开头一两段；免费/已解锁文章为全文）；
   *   - encryptedDataHash：加密后的付费全文（只有登录订阅用户的前端能解密），
   *     绝不能当正文，否则阅读视图里会出现一整段 base64 乱码。
   * 块类型：paragraph / hed / list / blockquote / image / inset（pullquote、richtext）/
   * section / ad 等；行内节点通过 text 与 content/nested 子节点组合。
   */
  function wsjInlineText(node) {
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) {
      let out = '';
      for (let i = 0; i < node.length; i += 1) out += wsjInlineText(node[i]);
      return out;
    }
    if (!node || typeof node !== 'object') return '';
    let out = '';
    if (typeof node.text === 'string') out += node.text;
    if (node.content && typeof node.content === 'object') out += wsjInlineText(node.content);
    if (!out && node.nested && typeof node.nested === 'object') out += wsjInlineText(node.nested);
    if (!out && node.flattened && typeof node.flattened === 'object') out += wsjInlineText(node.flattened);
    return out;
  }

  function wsjCaption(block) {
    let caption = '';
    if (typeof block.caption === 'string') caption = block.caption;
    else if (block.caption && typeof block.caption === 'object') caption = wsjInlineText(block.caption);
    if (!cleanInline(caption) && block.richTextCaption) caption = wsjInlineText(block.richTextCaption);
    caption = cleanInline(caption);
    const credit = cleanInline(block.credit || '');
    if (credit && caption.toLowerCase().indexOf(credit.toLowerCase()) === -1) {
      caption = caption ? caption + ' · ' + credit : credit;
    }
    return caption;
  }

  function wsjImageSrc(block) {
    const props = block && block.properties && typeof block.properties === 'object' ? block.properties : {};
    if (typeof props.location === 'string' && props.location) return props.location;
    if (typeof block.src === 'string') return block.src;
    if (block.src && typeof block.src === 'object') {
      if (typeof block.src.url === 'string') return block.src.url;
      if (typeof block.src.baseUrl === 'string' && typeof block.src.path === 'string') {
        return block.src.baseUrl.replace(/\/+$/, '') + '/' + block.src.path.replace(/^\/+/, '') +
          (block.src.size ? '?size=' + encodeURIComponent(block.src.size) : '');
      }
    }
    if (typeof block.name === 'string' && /^https?:\/\//i.test(block.name)) return block.name;
    if (block.image && typeof block.image === 'object') {
      return firstString(block.image.url) || firstString(block.image.src);
    }
    return '';
  }

  function wsjBodyBlocks(items, baseUrl) {
    const blocks = [];

    function addItems(list, depth) {
      if (!Array.isArray(list) || depth > 4) return;
      list.slice(0, 800).forEach(function (block) {
        if (typeof block === 'string') {
          pushParagraph(blocks, block);
          return;
        }
        if (!block || typeof block !== 'object') return;
        let type = String(block.type || '').toLowerCase();
        const tn = String(block.__typename || '');
        if (!type) {
          if (/ParagraphArticleBody/i.test(tn)) type = 'paragraph';
          else if (/ImageArticleBody/i.test(tn)) type = 'image';
          else if (/VideoArticleBody/i.test(tn)) type = 'video';
          else if (/HedArticleBody/i.test(tn)) type = 'hed';
          else if (/ListArticleBody/i.test(tn)) type = 'list';
          else if (/QuoteArticleBody/i.test(tn)) type = 'blockquote';
        }
        const insetType = String(block.insetType || block.inset_type || '').toLowerCase();
        const mediaType = String(block.mediaType || block.media_type || '').toLowerCase();

        if (/^(?:ad|ads|advert|advertisement|embed|iframe|promo|newsletter|newsletterinset|related|recirc|recommend|share|live_coverage_highlights|pagebreak|puzzle|table_of_contents|seriesnav|marketdata|instagramphoto|datawrapper|dynamic|audio|video)$/.test(type)) return;

        if (type === 'inset') {
          if (insetType === 'pullquote') {
            const parts = block.data && Array.isArray(block.data.content) ? block.data.content : [];
            let quoteText = cleanInline(wsjInlineText(parts[0] && (parts[0].content || parts[0].text)));
            const authorText = cleanInline(wsjInlineText(parts[1] && (parts[1].content || parts[1].text)));
            if (!quoteText) {
              quoteText = cleanInline(wsjInlineText(block.content) || wsjInlineText(block.quote) || wsjInlineText(block.text) ||
                wsjInlineText(block.data && (block.data.quote || block.data.text)));
            }
            if (quoteText) blocks.push({ type: 'quote', text: authorText ? quoteText + ' — ' + authorText : quoteText });
            return;
          }
          if (insetType === 'richtext') {
            addItems(block.content, depth + 1);
            return;
          }
          return;
        }

        if (type === 'section') {
          addItems(block.content, depth + 1);
          return;
        }

        if (type === 'paragraph' || type === 'correction' || type === 'pre') {
          const t = wsjInlineText(block.content) || wsjInlineText(block.textAndDecorations) ||
            (typeof block.text === 'string' ? block.text : '');
          if (t && !wsjIsNoiseText(t)) pushParagraph(blocks, t);
          return;
        }

        if (type === 'hed' || type === 'subhed' || type === 'small-hed') {
          const t = cleanInline(wsjInlineText(block.content) || (typeof block.text === 'string' ? block.text : ''));
          if (t) {
            const hedType = String(block.hedType || block.hed_type || '').toLowerCase();
            const level = /^(?:h1|h2|subhed)$/.test(hedType) ? 2 : 3;
            pushHeading(blocks, t, level);
          }
          return;
        }

        if (type === 'list') {
          const rawItems = Array.isArray(block.content) ? block.content : (Array.isArray(block.items) ? block.items : []);
          const itemsOut = [];
          rawItems.forEach(function (li) {
            if (!li) return;
            const t = cleanInline(typeof li === 'string' ? li : (wsjInlineText(li.content) || wsjInlineText(li)));
            if (!t || isBoilerplate(t) || itemsOut.indexOf(t) !== -1) return;
            itemsOut.push(t.slice(0, 2000));
          });
          if (itemsOut.length) {
            blocks.push({
              type: 'list',
              ordered: !!(block.ordered || /ordered|number/i.test(String(block.listType || block.list_type || ''))),
              items: itemsOut.slice(0, 200)
            });
          }
          return;
        }

        if (type === 'blockquote' || type === 'quote') {
          const t = cleanInline(wsjInlineText(block.content) || (typeof block.text === 'string' ? block.text : ''));
          if (t) blocks.push({ type: 'quote', text: t });
          return;
        }

        if (type === 'image' || type === 'figure' || (type === 'media' && /^(?:photo|image|chart)$/.test(mediaType))) {
          const src = resolveHttpUrl(wsjImageSrc(block), baseUrl);
          if (src && !looksLikePlaceholderImage(src)) {
            addImage(blocks, src, cleanInline(block.altText || block.alt || ''), wsjCaption(block));
          }
          return;
        }

        if (Array.isArray(block.content) && /ArticleBody$/i.test(tn)) {
          addItems(block.content, depth + 1);
          return;
        }
        if (Array.isArray(block.content)) {
          const hasBlockChildren = block.content.some(function (child) {
            return child && typeof child === 'object' && child.type;
          });
          if (hasBlockChildren) {
            addItems(block.content, depth + 1);
            return;
          }
          const t = wsjInlineText(block.content);
          if (t) pushParagraph(blocks, t);
          return;
        }
        const fallback = wsjInlineText(block);
        if (fallback) pushParagraph(blocks, fallback);
      });
    }

    addItems(items, 0);
    return finalizeBlocks(blocks);
  }

  function wsjIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(?:Continue reading your article|Already a subscriber|Sign In|Log In|WSJ Membership|Subscribe(?: Now)?|Join WSJ|Customer Service|Privacy Notice|Terms of Use|Cookie Policy|Copyright\s*©|Dow Jones Reprints|Follow WSJ|More to Read|Read Next|Recommended|Related)\b/i.test(t)) return true;
    if (/\bContinue reading your article with a WSJ subscription\b/i.test(t)) return true;
    if (/\bAlready a subscriber\?\s*Sign In\b/i.test(t)) return true;
    if (/^Copyright\s*©\s*\d{4}\s+Dow Jones/i.test(t)) return true;
    return false;
  }

  function wsjSkipDomContainer(el) {
    if (!el || el.nodeType !== 1) return true;
    const tag = el.tagName;
    if (/^(ASIDE|NAV|FOOTER|HEADER|FORM|BUTTON|IFRAME|SVG|CANVAS|AUDIO|VIDEO)$/.test(tag)) return true;
    if (el.getAttribute('data-block') === 'doNotPrint' || el.getAttribute('aria-hidden') === 'true') return true;
    const dtype = String(el.getAttribute('data-type') || '').toLowerCase();
    if (/^(video|audio|ad|ads|advert|promo|related|recirc|newsletter|embed|podcast|live_coverage_highlights|marketdata|table_of_contents|seriesnav|puzzle|comment|share)$/.test(dtype)) return true;
    const words = [
      el.getAttribute('class') || '',
      el.id || '',
      el.getAttribute('data-testid') || '',
      el.getAttribute('data-component') || ''
    ].join(' ');
    if (!words) return false;
    return /(?:^|[-_\s])(?:article-comments?|comments?|related|recommend|recirc|newsletter|promo|advert|ads?|ad-container|ad-block|paywall|share|sharing|byline|author|podcast|video-wrapper|VideoWrapper|further-reading|read-next|most-popular|sidebar|login|signin|subscribe|tools|article-header|article-body-tools|video)(?:[-_\s]|$)/i.test(words);
  }

  /** 读取 WSJ 正文 DOM 文本，跳过股票行情芯片、隐藏无障碍标签与脚本/样式。 */
  function wsjDomText(node) {
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return '';
    if (node.getAttribute('aria-hidden') === 'true') return '';
    const cls = node.getAttribute('class') || '';
    if (/Chiclet|ArrowHiddenLabel|visually-?hidden|sr-only/i.test(cls)) return '';
    let out = '';
    for (let child = node.firstChild; child; child = child.nextSibling) out += wsjDomText(child);
    return out;
  }

  /** 页面 DOM 中真实渲染的正文（订阅用户/服务端解锁或没有 __NEXT_DATA__ 时使用）。 */
  function wsjDomBodyBlocks(doc, baseUrl) {
    const state = { baseUrl: baseUrl };
    function collectFromRoot(root) {
      const blocks = [];
      (function walk(el) {
        for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
          const tag = child.tagName;
          const dtype = String(child.getAttribute('data-type') || '').toLowerCase();
          if (tag === 'P' && dtype === 'paragraph') {
            const t = cleanInline(wsjDomText(child));
            if (t && !wsjIsNoiseText(t)) pushParagraph(blocks, t);
            continue;
          }
          if (tag === 'FIGURE') {
            // WSJ 视频/音频组件也使用 <figure> + <figcaption>，没有 img，不能把视频说明当正文。
            if (child.querySelector('video, iframe, audio, [class*="Video"], [class*="video"]')) continue;
            if (!child.querySelector('img')) continue;
            handleFigure(child, blocks, state);
            continue;
          }
          if (tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
            const t = cleanInline(wsjDomText(child));
            if (t && !wsjIsNoiseText(t)) pushHeading(blocks, t, tag === 'H2' ? 2 : 3);
            continue;
          }
          if (tag === 'BLOCKQUOTE') {
            if (wsjSkipDomContainer(child)) continue;
            handleQuote(child, blocks);
            continue;
          }
          if (tag === 'UL' || tag === 'OL') {
            if (wsjSkipDomContainer(child)) continue;
            handleList(child, blocks, tag === 'OL');
            continue;
          }
          if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
            if (wsjSkipDomContainer(child)) continue;
            walk(child);
          }
        }
      })(root);
      return finalizeBlocks(blocks);
    }

    // 路径 A：WSJ 标准 DOM 段落 p[data-type="paragraph"]。
    const paragraphs = safeQueryAll('p[data-type="paragraph"]', doc).filter(function (p) {
      if (p.closest && p.closest('nav, aside, footer, [data-block="doNotPrint"]')) return false;
      if (p.closest && p.closest('[data-type="video"], [data-type="audio"], [class*="article-comments"], [class*="related"], [class*="recommend"], [class*="newsletter"]')) return false;
      return true;
    });
    if (paragraphs.length) {
      const first = paragraphs[0];
      let root = null;
      if (first.closest) {
        root = first.closest('[data-testid="article-body"], [data-testid="ArticleBody"], [itemprop="articleBody"], [data-testid="article-content"]');
      }
      if (!root) {
        let node = first.parentElement;
        while (node && node.parentElement) {
          let containsAll = true;
          for (let i = 0; i < paragraphs.length; i += 1) {
            if (!node.contains(paragraphs[i])) { containsAll = false; break; }
          }
          if (containsAll) break;
          node = node.parentElement;
        }
        root = node || (first.closest && (first.closest('article') || first.closest('section')));
      }
      if (root) {
        const blocks = collectFromRoot(root);
        if (blocks.length) return blocks;
      }
    }

    // 路径 B：没有 p[data-type="paragraph"] 时，只解析 WSJ 专属正文容器（兼容页面改版/无 __NEXT_DATA__）。
    const picked = pickFirstRoot(doc, [
      '[data-testid="article-body"]',
      '[data-testid="ArticleBody"]',
      '[data-testid="article-content"]',
      '[itemprop="articleBody"]',
      'section[name="articleBody"]',
      '.wsj-article-body',
      '#article_story_body',
      '.article-content',
      'article#article-contents',
      '[class*="ArticleBody"]',
      'article section:has(p)'
    ], 80);
    if (!picked) return [];
    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '[class*="Chiclet"]', '[class*="ArrowHiddenLabel"]', '.visually-hidden', '[class*="visually-hidden"]', '[aria-hidden="true"]',
      '[class*="article-header"]', '[class*="article-body-tools"]', '[class*="article-comments"]',
      '[data-testid="ad-container"]', '[data-testid="ad-block"]', '[data-testid="byline"]',
      '[data-type="video"]', '[data-type="audio"]', '[data-type="ad"]', '[data-type="promo"]',
      '[data-type="related"]', '[data-type="newsletter"]', '[data-type="embed"]',
      '[class*="advert"]', '[class*="Advert"]', '[id^="ad-"]', '.ad',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="byline"]', '[class*="promo"]',
      '[class*="recommend"]', '[class*="recirc"]', '[class*="comment"]', '[class*="podcast"]',
      '[class*="paywall"]', 'aside', 'footer', 'nav'
    ].join(', '));
    safeQueryAll('figure', clone).forEach(function (fig) {
      if (!fig.querySelector('img') || fig.querySelector('video, iframe, audio')) {
        if (fig.parentNode) fig.parentNode.removeChild(fig);
      }
    });
    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, wsjIsNoiseText);
    return finalizeBlocks(blocks);
  }

  function wsjBlocksFromState(value, baseUrl) {
    if (!value) return [];
    if (typeof value === 'string') {
      const text = value.trim();
      if (text.length < 40) return [];
      if (/<(?:p|div|h[1-6]|ul|ol|blockquote|figure)\b/i.test(text)) return blocksFromLooseText(text, baseUrl);
      return blocksFromPlainText(text);
    }
    if (Array.isArray(value)) return wsjBodyBlocks(value, baseUrl);
    if (typeof value === 'object') {
      if (Array.isArray(value.flattenedBody)) return wsjBodyBlocks(value.flattenedBody, baseUrl);
      const list = value.content || value.blocks || value.body || value.items;
      if (Array.isArray(list)) return wsjBodyBlocks(list, baseUrl);
      if (list && typeof list === 'object') return wsjBlocksFromState(list, baseUrl);
      if (typeof value.html === 'string') return wsjBlocksFromState(value.html, baseUrl);
    }
    return [];
  }

  function wsjGetPageProps(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const s = scripts[i];
      const type = (s.getAttribute('type') || '').toLowerCase();
      if (type.includes('ld+json')) continue;
      const isNext = s.id === '__NEXT_DATA__';
      if (!isNext && !type.includes('json')) continue;
      const raw = s.textContent || '';
      if (!raw || raw.length > 20000000) continue;
      let parsed = parseJsonLoose(raw);
      if (!parsed) parsed = parseJsonLoose(replaceBareUndefined(raw));
      const pageProps = parsed && parsed.props && parsed.props.pageProps;
      if (pageProps && typeof pageProps === 'object') return pageProps;
    }
    return null;
  }

  function wsjLeadImage(article, blocks, baseUrl) {
    const firstImage = blocks.find(function (b) { return b && b.type === 'image'; });
    if (firstImage) return { src: firstImage.src, alt: firstImage.alt || '', caption: firstImage.caption || '' };
    const list = article && Array.isArray(article.articleBodyImages) ? article.articleBodyImages : [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i] || {};
      const src = resolveHttpUrl(wsjImageSrc(item), baseUrl);
      if (src && !looksLikePlaceholderImage(src)) {
        return { src: src, alt: cleanInline(item.altText || item.alt || ''), caption: wsjCaption(item) };
      }
    }
    return null;
  }

  function extractWsjStructured(doc, baseUrl, rule, ldInfo) {
    const pageProps = wsjGetPageProps(doc);
    let article = pageProps && pageProps.articleData && typeof pageProps.articleData === 'object' ? pageProps.articleData : null;
    if (!article && pageProps && pageProps.article && typeof pageProps.article === 'object') article = pageProps.article;
    if (!article && pageProps && pageProps.story && typeof pageProps.story === 'object' &&
        (pageProps.story.flattenedBody || pageProps.story.body || pageProps.story.articleBody)) {
      article = pageProps.story;
    }

    const rawSnippet = pageProps && pageProps.snippet != null ? pageProps.snippet : null;
    const rawFlat = article && (article.flattenedBody || article.body || article.articleBody || article.bodyContent);
    const snipBlocks = wsjBlocksFromState(rawSnippet, baseUrl);
    const flatBlocks = wsjBlocksFromState(rawFlat, baseUrl);
    const useFlat = charsOfBlocks(flatBlocks) > charsOfBlocks(snipBlocks);
    let blocks = useFlat ? flatBlocks : snipBlocks;
    let sourceName = useFlat ? 'articleData.flattenedBody' : 'snippet';
    const structuredChars = charsOfBlocks(blocks);

    const domBlocks = wsjDomBodyBlocks(doc, baseUrl);
    let usedDom = false;
    let usedLd = false;
    if (domBlocks.length && (!blocks.length || charsOfBlocks(domBlocks) > structuredChars + 300)) {
      blocks = domBlocks;
      usedDom = true;
    }
    if (!blocks.length && ldInfo && typeof ldInfo.body === 'string' && ldInfo.body.trim() &&
        !looksLikeNonProse(ldInfo.body)) {
      const ldBlocks = blocksFromLooseText(ldInfo.body, baseUrl);
      if (ldBlocks.length && charsOfBlocks(ldBlocks) >= 40) {
        blocks = ldBlocks;
        usedLd = true;
        sourceName = 'JSON-LD articleBody';
      }
    }
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 40) return null;

    const overrides = {};
    let headline = '';
    if (article) {
      headline = cleanInline(wsjInlineText(article.headline));
      if (headline) overrides.title = headline.slice(0, 320);
      const description = cleanInline(wsjInlineText(article.standFirst || article.standfirst || article.flattenedStandfirst));
      if (description) overrides.description = description.slice(0, 700);
      const authorNames = [];
      if (Array.isArray(article.authors)) {
        article.authors.forEach(function (author) {
          const name = cleanInline(typeof author === 'string' ? author : (author && (author.text || author.name)) || '');
          if (name && authorNames.indexOf(name) === -1) authorNames.push(name);
        });
      }
      let byline = authorNames.join(', ');
      if (!byline && Array.isArray(article.byline)) {
        byline = cleanInline(article.byline.map(function (b) {
          return typeof b === 'string' ? b : (b && b.text) || '';
        }).join('')).replace(/^By\s+/i, '');
      } else if (!byline && typeof article.byline === 'string') {
        byline = cleanInline(article.byline).replace(/^By\s+/i, '');
      }
      if (byline) overrides.byline = byline.slice(0, 180);
      const publishedRaw = firstString(article.publishedDateTimeUtc) || firstString(article.publishedDatetime) ||
        firstString(article.publishedDateTime);
      if (publishedRaw) {
        const published = normalizeDate(publishedRaw);
        if (published) overrides.publishedAt = published;
      }
      const sectionName = cleanInline(wsjInlineText(article.sectionName));
      const sectionType = cleanInline(wsjInlineText(article.sectionType));
      let section = sectionName;
      if (sectionName && sectionType && sectionType.toLowerCase() !== sectionName.toLowerCase()) {
        section = sectionName + ' · ' + sectionType;
      } else if (!section) {
        section = sectionType;
      }
      if (section) overrides.section = section.slice(0, 80);
    }
    if (!headline) {
      const domHeadline = pickDomText(doc, ['h1'], 320);
      if (domHeadline) {
        headline = domHeadline;
        overrides.title = domHeadline;
      }
    }
    const hero = wsjLeadImage(article, blocks, baseUrl);
    if (hero) overrides.heroImage = { src: hero.src, alt: hero.alt || headline, caption: hero.caption };

    const snippetView = !!(pageProps && pageProps.isSnippetView === true &&
      pageProps.isServerUnlockedContent !== true &&
      pageProps.isFreeArticle !== true &&
      pageProps.isPreviewArticle !== true);
    const walled = snippetView && !usedDom;

    const source = usedDom || usedLd ? 'site-dom' : 'embedded-state';
    const methodLabel = usedDom || usedLd ? '站点专属规则' : '页面内嵌数据';
    const methodDetail = usedDom
      ? 'The Wall Street Journal · 页面正文容器'
      : (usedLd ? 'The Wall Street Journal · JSON-LD articleBody' : 'The Wall Street Journal · __NEXT_DATA__ ' + sourceName);
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: walled,
      walledMessage: walled ? '华尔街日报付费文章仅向订阅用户下发全文，当前页面只有试读内容（图片与开头段落）；登录或订阅后重新提取可获得全文。' : '',
      candidate: {
        source: source,
        methodLabel: methodLabel,
        methodDetail: methodDetail,
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 金融时报：JSON-LD articleBody（段落 + 方括号图片标记）               */
  /* ================================================================ */

  function ftBodyBlocks(body, baseUrl) {
    const raw = String(body || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return [];
    if (/<(?:p|div|h[1-6]|ul|ol|blockquote|figure)\b/i.test(raw)) {
      return blocksFromLooseText(raw, baseUrl);
    }
    const parts = [];
    const imageRe = /\[(https?:\/\/[^\s\]]+)\]/g;
    raw.split(/\n{2,}/).forEach(function (paragraph) {
      const text = paragraph.trim();
      if (!text) return;
      let last = 0;
      let m;
      imageRe.lastIndex = 0;
      while ((m = imageRe.exec(text))) {
        const before = text.slice(last, m.index).trim();
        if (before) parts.push('<p>' + before.replace(/\n/g, '<br>') + '</p>');
        const src = resolveHttpUrl(m[1], baseUrl);
        if (src && !looksLikePlaceholderImage(src)) {
          parts.push('<figure><img src="' + escapeHtmlAttr(src) + '"></figure>');
        }
        last = imageRe.lastIndex;
      }
      const after = text.slice(last).trim();
      if (after) parts.push('<p>' + after.replace(/\n/g, '<br>') + '</p>');
    });
    if (!parts.length) return [];
    return blocksFromLooseText(parts.join('\n'), baseUrl);
  }

  function extractFtStructured(doc, baseUrl, rule, ldInfo) {
    if (!ldInfo || !ldInfo.body) return null;
    const blocks = ftBodyBlocks(ldInfo.body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const ldNode = ldInfo.node || {};
    const overrides = {};
    const headline = cleanInline(firstString(ldNode.headline) || firstString(ldNode.name));
    if (headline) overrides.title = headline.slice(0, 320);
    const description = cleanInline(plainFromHtml(firstString(ldNode.description)));
    if (description) overrides.description = description.slice(0, 700);
    const byline = ldAuthorName(ldNode.author, 0);
    if (byline) overrides.byline = byline.slice(0, 180);
    const publishedRaw = ldNode.datePublished ? String(ldNode.datePublished) : '';
    if (publishedRaw) {
      const published = normalizeDate(publishedRaw);
      if (published) overrides.publishedAt = published;
    }
    const section = cleanInline(firstString(ldNode.articleSection));
    if (section) overrides.section = section.slice(0, 80);

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      candidate: {
        source: 'jsonld',
        methodLabel: 'JSON-LD 结构化数据',
        methodDetail: 'Financial Times · JSON-LD articleBody',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* TechCrunch：WordPress 正文容器 .entry-content                      */
  /* ================================================================ */

  /**
   * TechCrunch 使用 WordPress 区块模板，正文在 .entry-content 内，
   * 而同一外层容器中还混有 Topics 标签、联盟营销声明、作者简介 / 头像、
   * 「Latest in ...」推荐列表等。TC+ 分析文章页面里，通用引擎常常选中
   * 包含侧栏内容的外层容器，导致结果混入作者简介与推荐列表，正文反而不够干净。
   * 这里直接以 .entry-content 为正文根节点，跳过广告、视频推广与 newsletter 挂件。
   */
  function extractTechCrunchStructured(doc, baseUrl) {
    const selectors = ['.entry-content', '.article-content', '.wp-block-post-content'];
    let root = null;
    let bestLen = 0;
    selectors.forEach(function (sel) {
      safeQueryAll(sel, doc).slice(0, 8).forEach(function (el) {
        const len = cleanInline(rawText(el)).length;
        if (len > bestLen) {
          bestLen = len;
          root = el;
        }
      });
    });
    if (!root || bestLen < 80) return null;

    const clone = root.cloneNode(true);
    safeQueryAll([
      'script', 'style', 'noscript', 'form', 'button',
      '.ad-unit', '.wp-block-tc-ads-ad-slot',
      '.jw-player-inline-promo', '.wp-block-techcrunch-jw-player-embed',
      '.wp-block-techcrunch-social-share', '.wp-block-tc23-post-relevant-terms',
      '.affiliate-disclaimer-text', '.newsletter-email-signup'
    ].join(', '), clone).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    const blocks = extractBlocksFromRoot(clone, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;
    return {
      blocks: blocks,
      chars: chars,
      overrides: {},
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: 'TechCrunch · .entry-content 正文块',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 基督教科学箴言报：data-field="body" 容器                            */
  /* ================================================================ */

  /**
   * CSMonitor 的正文位于 div[data-field="body"][data-field-type="ezxmltext"]。
   * 页面其他地方（以及正文容器内）还有音频播放按钮、付费/订阅摘要、署名与日期、
   * 「Recommended」推荐列表、inbody newsletter 表单、登录提示、订阅促销、
   * 「Why we wrote this」编辑注释以及广告位等大量非正文内容。
   * 另外，正文图片组件 div[data-view="embed"][data-type="image"] 带有
   * trinity-skip-it 类名（音频朗读版本会跳过它），但图片与图注本身属于文章内容，
   * 因此先把图片组件转换成 <figure>，再清理其余噪声节点后统一解析。
   */
  function extractCsMonitorStructured(doc, baseUrl, rule) {
    const candidates = safeQueryAll('[data-field="body"]', doc);
    let bodyEl = null;
    let bestLen = 0;
    candidates.forEach(function (el) {
      const len = cleanInline(rawText(el)).length;
      if (len > bestLen) {
        bestLen = len;
        bodyEl = el;
      }
    });
    if (!bodyEl || bestLen < 80) return null;

    const clone = bodyEl.cloneNode(true);

    safeQueryAll('[data-view="embed"][data-type="image"]', clone).forEach(function (embed) {
      const img = safeQueryAll('img', embed)[0];
      if (!img) {
        if (embed.parentNode) embed.parentNode.removeChild(embed);
        return;
      }
      let src = pickImageSrc(img, baseUrl);
      if (!src) {
        const sourceEl = safeQueryAll('source[srcset]', embed)[0];
        if (sourceEl) {
          const first = String(sourceEl.getAttribute('srcset') || '').split(',')[0].trim().split(/\s+/)[0];
          src = resolveHttpUrl(first, baseUrl);
        }
      }
      if (!src) {
        if (embed.parentNode) embed.parentNode.removeChild(embed);
        return;
      }
      const creditEl = safeQueryAll('[data-field="credit"]', embed)[0];
      const captionEl = safeQueryAll('[data-field="caption"]', embed)[0];
      const credit = creditEl ? cleanInline(rawText(creditEl)) : '';
      const caption = captionEl ? cleanInline(rawText(captionEl)) : '';
      const figure = doc.createElement('figure');
      const newImg = doc.createElement('img');
      newImg.setAttribute('src', src);
      const alt = img.getAttribute('alt');
      if (alt) newImg.setAttribute('alt', alt);
      figure.appendChild(newImg);
      const captionParts = [];
      if (caption) captionParts.push(caption);
      if (credit && captionParts.indexOf(credit) === -1) captionParts.push(credit);
      if (captionParts.length) {
        const figcaption = doc.createElement('figcaption');
        figcaption.textContent = captionParts.join(' · ');
        figure.appendChild(figcaption);
      }
      if (embed.parentNode) embed.parentNode.replaceChild(figure, embed);
    });

    safeQueryAll([
      '.editorComment', 'aside', '.injection',
      '[data-view-extra-identifier]', '.newsletter-email-signup',
      '.login-prompt', '.ad-login', '[data-ad]', '.lazyload',
      '.megawhy-block', '.story-half', 'form', 'button', 'script', 'style',
      '.trinity-skip-it'
    ].join(', '), clone).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    const blocks = extractBlocksFromRoot(clone, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;
    const siteLabel = rule && rule.englishName ? rule.englishName : 'The Christian Science Monitor';
    return {
      blocks: blocks,
      chars: chars,
      overrides: {},
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: siteLabel + ' · data-field="body" 正文块',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 纽约客：__PRELOADED_STATE__ 中的 transformed.article.body           */
  /* ================================================================ */

  /**
   * 纽约客文章页在 window.__PRELOADED_STATE__ 内嵌完整状态。站点脚本会在页面
   * 加载数秒后把 DOM 里的 .body__inner-container 裁剪到只剩试读段落，但内嵌
   * 状态里的 transformed.article.body 仍保留全文（含被 dropcap 包裹的首段）。
   * 内容脚本运行在隔离环境，读不到页面的 window.__PRELOADED_STATE__ 对象，
   * 因此直接从 <script> 原文中读取并解析 JSON。
   *
   * body 是嵌套数组（类 hiccup 结构）：["div", child1, child2, ...]，
   * 每个子节点为 [tag, props?, ...children]，文本直接是字符串。
   * 支持 p / h2-h6 / blockquote / ul / ol / br / inline-embed（dropcap、
   * feature-large/small、group-2、image、cartoon 等）；跳过 ad、cm-unit、
   * journey-inline-newsletter、inline-newsletter、cneinterlude、externallink 等挂件。
   */
  function getNewYorkerArticleState(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw || raw.indexOf('__PRELOADED_STATE__') === -1) continue;
      const re = /__PRELOADED_STATE__\s*=\s*/g;
      let m;
      while ((m = re.exec(raw))) {
        let start = m.index + m[0].length;
        while (start < raw.length && /\s/.test(raw[start])) start += 1;
        if (raw[start] !== '{') continue;
        const slice = readBalanced(raw, start);
        if (!slice || slice.length > 4000000) continue;
        const parsed = parseJsonLoose(slice);
        if (parsed && parsed.transformed && parsed.transformed.article) {
          return parsed.transformed.article;
        }
      }
    }
    return null;
  }

  function nyerPlainText(value) {
    const raw = String(value == null ? '' : value);
    if (!raw) return '';
    if (/<[a-z][^>]*>|&[a-zA-Z#0-9]+;/.test(raw)) {
      try {
        const parsed = new DOMParser().parseFromString('<!doctype html><html><body>' + raw + '</body></html>', 'text/html');
        if (parsed && parsed.body) return cleanInline(parsed.body.textContent || '');
      } catch (err) { /* 回退为普通清理 */ }
    }
    return cleanInline(raw);
  }

  function nyerNodeParts(node) {
    if (!Array.isArray(node) || !node.length) return null;
    if (typeof node[0] !== 'string') return { tag: '', props: null, children: node };
    const tag = node[0].toLowerCase();
    let idx = 1;
    let props = null;
    if (idx < node.length && node[idx] && typeof node[idx] === 'object' && !Array.isArray(node[idx])) {
      props = node[idx];
      idx += 1;
    }
    return { tag: tag, props: props, children: node.slice(idx) };
  }

  function nyerInlineText(node) {
    if (node == null) return '';
    if (typeof node === 'string') return node;
    if (typeof node === 'number') return String(node);
    if (Array.isArray(node)) {
      const parts = nyerNodeParts(node);
      if (!parts) return '';
      if (parts.tag === 'br') return '\n';
      let out = '';
      parts.children.forEach(function (child) { out += nyerInlineText(child); });
      return out;
    }
    if (typeof node === 'object') {
      if (typeof node.text === 'string') return node.text;
      if (typeof node.value === 'string') return node.value;
    }
    return '';
  }

  function nyerBlockText(node) {
    if (typeof node === 'string') return node;
    if (!Array.isArray(node)) return '';
    const parts = nyerNodeParts(node);
    if (!parts) return '';
    if (parts.tag === 'br') return '\n';
    if (parts.tag === 'p') return nyerInlineText(node);
    let out = '';
    parts.children.forEach(function (child) {
      const t = nyerBlockText(child);
      if (!t) return;
      out += t;
      if (t.slice(-1) !== '\n') out += '\n';
    });
    return out;
  }

  function nyerImageSrc(image, baseUrl) {
    if (!image) return '';
    if (typeof image === 'string') return resolveHttpUrl(image, baseUrl);
    if (typeof image !== 'object') return '';
    function fromSource(source) {
      if (!source) return '';
      if (typeof source === 'string') return resolveHttpUrl(source, baseUrl);
      if (typeof source !== 'object') return '';
      const url = firstString(source.url) || firstString(source.src);
      if (url) return resolveHttpUrl(url, baseUrl);
      const srcset = firstString(source.srcset);
      if (srcset) {
        const first = srcset.split(',')[0].trim().split(/\s+/)[0];
        if (first) return resolveHttpUrl(first, baseUrl);
      }
      return '';
    }
    const sources = image.sources && typeof image.sources === 'object' ? image.sources : null;
    if (sources) {
      const order = ['lg', 'xl', 'xxl', 'md', 'sm'];
      for (let i = 0; i < order.length; i += 1) {
        const u = fromSource(sources[order[i]]);
        if (u && !looksLikePlaceholderImage(u)) return u;
      }
      const keys = Object.keys(sources);
      for (let i = 0; i < keys.length; i += 1) {
        const u = fromSource(sources[keys[i]]);
        if (u && !looksLikePlaceholderImage(u)) return u;
      }
    }
    return fromSource(image);
  }

  function nyerEmbedImageData(props) {
    if (!props || typeof props !== 'object') return null;
    const inner = props.props && typeof props.props === 'object' && !Array.isArray(props.props) ? props.props : props;
    const image = inner.image && typeof inner.image === 'object' ? inner.image :
      (props.image && typeof props.image === 'object' ? props.image : null);
    if (!image) return null;
    const caption = firstString(inner.dangerousCaption) || firstString(inner.caption) ||
      firstString(image.dangerousCaption) || firstString(image.caption) || '';
    const credit = firstString(inner.dangerousCredit) || firstString(inner.credit) ||
      firstString(image.dangerousCredit) || firstString(image.credit) || '';
    return { image: image, caption: caption, credit: credit };
  }

  function nyerBodyBlocks(body, baseUrl) {
    const blocks = [];
    const skipTags = new Set([
      'ad', 'ads', 'cm-unit', 'journey-inline-newsletter', 'inline-newsletter',
      'script', 'style', 'noscript', 'iframe', 'form', 'button', 'svg'
    ]);

    function addFigureFromEmbed(props) {
      const data = nyerEmbedImageData(props);
      if (!data) return false;
      const src = nyerImageSrc(data.image, baseUrl);
      if (!src) return false;
      const captionParts = [];
      const caption = nyerPlainText(data.caption);
      const credit = nyerPlainText(data.credit);
      if (caption) captionParts.push(caption);
      if (credit && captionParts.indexOf(credit) === -1) captionParts.push(credit);
      const alt = nyerPlainText(data.image.altText || data.image.alt || '');
      addImage(blocks, src, alt, captionParts.join(' · '));
      return true;
    }

    function addList(parts, ordered) {
      const items = [];
      parts.children.forEach(function (child) {
        const li = nyerNodeParts(child);
        if (!li || li.tag !== 'li') return;
        const t = cleanInline(nyerInlineText(child));
        if (!t || isBoilerplate(t)) return;
        if (items.indexOf(t) === -1) items.push(t.slice(0, 2000));
      });
      if (!items.length) return;
      if (items.length === 1 && items[0].length > 400) pushParagraph(blocks, items[0]);
      else blocks.push({ type: 'list', ordered: !!ordered, items: items });
    }

    function addQuote(node) {
      const text = cleanInline(nyerBlockText(node));
      if (!text || text.length < 2 || isBoilerplate(text)) return;
      if (text.length > 3000) pushParagraph(blocks, text.slice(0, 3000));
      else blocks.push({ type: 'quote', text: text });
    }

    function hasBlockChild(node) {
      if (!Array.isArray(node)) return false;
      return node.some(function (child) {
        const cp = nyerNodeParts(child);
        if (!cp) return false;
        return ['p', 'div', 'section', 'blockquote', 'ul', 'ol', 'h2', 'h3', 'h4', 'h5', 'h6',
          'inline-embed', 'figure', 'image'].indexOf(cp.tag) !== -1;
      });
    }

    function walkNode(node) {
      if (node == null || typeof node === 'string') return;
      if (!Array.isArray(node)) return;
      const parts = nyerNodeParts(node);
      if (!parts) return;
      const tag = parts.tag;
      if (!tag) {
        parts.children.forEach(walkNode);
        return;
      }
      if (skipTags.has(tag)) return;

      if (tag === 'inline-embed') {
        if (parts.children.length) parts.children.forEach(walkNode);
        else addFigureFromEmbed(parts.props);
        return;
      }
      if (tag === 'p') {
        const t = cleanInline(nyerInlineText(node));
        if (t) pushParagraph(blocks, t);
        return;
      }
      if (tag === 'h1') return;
      if (tag === 'h2' || tag === 'h3') {
        pushHeading(blocks, cleanInline(nyerInlineText(node)), 2);
        return;
      }
      if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
        pushHeading(blocks, cleanInline(nyerInlineText(node)), 3);
        return;
      }
      if (tag === 'blockquote') {
        addQuote(node);
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        addList(parts, tag === 'ol');
        return;
      }
      if (tag === 'hr') {
        if (blocks.length) blocks.push({ type: 'divider' });
        return;
      }
      if (tag === 'br') return;
      if (tag === 'image' || tag === 'img' || tag === 'figure') {
        if (parts.props && (parts.props.image || (parts.props.props && parts.props.props.image))) {
          addFigureFromEmbed(parts.props);
          return;
        }
        if (parts.children.length) parts.children.forEach(walkNode);
        return;
      }
      if (['div', 'section', 'article', 'main', 'body', 'span'].indexOf(tag) !== -1) {
        if (hasBlockChild(node)) parts.children.forEach(walkNode);
        else {
          const t = cleanInline(nyerInlineText(node));
          if (t.length >= 30) pushParagraph(blocks, t);
        }
        return;
      }
      if (hasBlockChild(node)) {
        parts.children.forEach(walkNode);
        return;
      }
      const t = cleanInline(nyerInlineText(node));
      if (t.length >= 30) pushParagraph(blocks, t);
    }

    if (Array.isArray(body)) {
      const rootParts = typeof body[0] === 'string' ? nyerNodeParts(body) : null;
      if (rootParts && ['div', 'article', 'main', 'section', 'body'].indexOf(rootParts.tag) !== -1) {
        rootParts.children.forEach(walkNode);
      } else if (rootParts) {
        walkNode(body);
      } else {
        body.forEach(walkNode);
      }
    }
    return finalizeBlocks(blocks);
  }

  function extractNewYorkerStructured(doc, baseUrl) {
    const article = getNewYorkerArticleState(doc);
    if (!article || !article.body) return null;
    const blocks = nyerBodyBlocks(article.body, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const hp = article.headerProps && typeof article.headerProps === 'object' ? article.headerProps : {};
    const headline = nyerPlainText(hp.dangerousHed || hp.socialTitle || '');
    if (headline) overrides.title = headline.slice(0, 320);
    const description = nyerPlainText(hp.dangerousDek || hp.socialDescription || '');
    if (description) overrides.description = description.slice(0, 700);

    const names = [];
    const contrib = hp.contributors && typeof hp.contributors === 'object' ? hp.contributors : null;
    const authorGroup = contrib && contrib.author ? contrib.author : null;
    const authorItems = authorGroup && typeof authorGroup === 'object' && Array.isArray(authorGroup.items)
      ? authorGroup.items : [];
    authorItems.forEach(function (item) {
      const name = cleanInline(typeof item === 'string' ? item : (item && item.name) || '');
      if (name && names.indexOf(name) === -1) names.push(name);
    });
    if (names.length) overrides.byline = names.slice(0, 6).join(', ').slice(0, 180);

    const publishedRaw = firstString(hp.modifiedDate) || firstString(hp.publishDate);
    if (publishedRaw) {
      const published = normalizeDate(publishedRaw);
      if (published) overrides.publishedAt = published;
    }
    const rubric = hp.rubric && typeof hp.rubric === 'object' ? cleanInline(firstString(hp.rubric.name)) : '';
    if (rubric) overrides.section = rubric.slice(0, 80);

    if (hp.lede && typeof hp.lede === 'object') {
      const heroSrc = nyerImageSrc(hp.lede, baseUrl);
      if (heroSrc && !looksLikePlaceholderImage(heroSrc)) {
        const heroCaptionParts = [];
        const heroCaption = nyerPlainText(hp.lede.caption || '');
        const heroCredit = nyerPlainText(hp.lede.credit || '');
        if (heroCaption) heroCaptionParts.push(heroCaption);
        if (heroCredit && heroCaptionParts.indexOf(heroCredit) === -1) heroCaptionParts.push(heroCredit);
        overrides.heroImage = {
          src: heroSrc,
          alt: nyerPlainText(hp.lede.altText || '') || headline,
          caption: heroCaptionParts.join(' · ')
        };
      }
    }

    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: 'The New Yorker · __PRELOADED_STATE__ transformed.article.body',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* ABC News (Australia)：__NEXT_DATA__ articledetail.text 描述树       */
  /* ================================================================ */

  /**
   * ABC 文章页是 Next.js，完整正文位于
   * __NEXT_DATA__.props.pageProps.document.loaders.articledetail.text.descriptor。
   * descriptor 是嵌套描述树：{ type: 'tagname', key: 'p', props, children } 与
   * { type: 'text', content }；正文块包含 @@standfirst（导语）、p、h1（文内小标题）、
   * pullquote、blockquote、ImageProxy 图片等；Article（相关推荐卡片）、
   * @@embedblock（推荐列表 / newsletter 挂件）、Video 等不是正文。
   * DOM 的 ArticleWeb 容器里还混有署名、Topic、发布时间、推荐卡片等，这里只重建正文块。
   */
  function abcDescriptorText(node) {
    if (!node) return '';
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) return node.map(abcDescriptorText).join('');
    if (typeof node !== 'object') return '';
    if (node.type === 'text') return String(node.content == null ? '' : node.content);
    if (node.type === 'embed' && node.key === 'ImageProxy') return '';
    if (node.type === 'tagname' && String(node.key || '').toLowerCase() === 'br') return '\n';
    if (Array.isArray(node.children)) return node.children.map(abcDescriptorText).join('');
    if (node.descriptor) return abcDescriptorText(node.descriptor);
    return '';
  }

  function abcBodyBlocks(rootDescriptor, baseUrl) {
    const blocks = [];

    function addImageEmbed(node) {
      const props = node && node.props && typeof node.props === 'object' ? node.props : {};
      let srcRaw = firstString(props.imgSrc);
      if (!srcRaw && Array.isArray(props.completeSrc)) {
        for (let i = 0; i < props.completeSrc.length; i += 1) {
          const item = props.completeSrc[i];
          const u = firstString(item && (item.url || item.src));
          if (u) { srcRaw = u; break; }
        }
      }
      const src = resolveHttpUrl(srcRaw, baseUrl);
      if (!src || looksLikePlaceholderImage(src)) return;
      const alt = cleanInline(firstString(props.altText));
      const caption = cleanInline(firstString(props.caption));
      let credit = '';
      if (props.attribution) {
        const attr = props.attribution.descriptor || props.attribution;
        credit = cleanInline(abcDescriptorText(attr));
      }
      let cap = caption;
      if (credit) cap = caption ? caption + ' (' + credit + ')' : credit;
      addImage(blocks, src, alt, cap);
    }

    function addList(node, ordered) {
      const items = [];
      (node.children || []).forEach(function (child) {
        if (!child || child.type !== 'tagname' || String(child.key || '').toLowerCase() !== 'li') return;
        const t = cleanInline(abcDescriptorText(child));
        if (!t || isBoilerplate(t)) return;
        if (items.indexOf(t) === -1) items.push(t.slice(0, 2000));
      });
      if (!items.length) return;
      if (items.length === 1 && items[0].length > 400) pushParagraph(blocks, items[0]);
      else blocks.push({ type: 'list', ordered: !!ordered, items: items });
    }

    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'text') return;
      if (node.type === 'embed') {
        if (node.key === 'ImageProxy') addImageEmbed(node);
        return;
      }
      if (node.type !== 'tagname') {
        if (Array.isArray(node.children)) node.children.forEach(walk);
        return;
      }
      const tag = String(node.key || '').toLowerCase();
      if (!tag) {
        (node.children || []).forEach(walk);
        return;
      }
      if (tag === 'article' || tag === 'newsletter' || tag === 'video' || tag === 'audio' ||
          tag === '@@embedblock') return;

      if (tag === 'p' || tag === '@@standfirst') {
        const t = cleanInline(abcDescriptorText(node));
        if (t) pushParagraph(blocks, t);
        return;
      }
      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        const t = cleanInline(abcDescriptorText(node));
        if (t) pushHeading(blocks, t, 2);
        return;
      }
      if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
        const t = cleanInline(abcDescriptorText(node));
        if (t) pushHeading(blocks, t, 3);
        return;
      }
      if (tag === 'pullquote' || tag === 'blockquote') {
        const t = cleanInline(abcDescriptorText(node));
        if (t && t.length >= 2 && !isBoilerplate(t)) {
          if (t.length > 3000) pushParagraph(blocks, t.slice(0, 3000));
          else blocks.push({ type: 'quote', text: t });
        }
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        addList(node, tag === 'ol');
        return;
      }
      if (tag === 'hr') {
        if (blocks.length) blocks.push({ type: 'divider' });
        return;
      }
      if (tag === 'br' || tag === 'img' || tag === '@@embed-link' || tag === 'a' || tag === 'span' ||
          tag === 'strong' || tag === 'em' || tag === 'i' || tag === 'b') return;
      if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main') {
        (node.children || []).forEach(walk);
        return;
      }
      const hasBlockChild = (node.children || []).some(function (child) {
        if (!child || child.type !== 'tagname') return false;
        const k = String(child.key || '').toLowerCase();
        return ['p', 'div', 'section', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol',
          'blockquote', 'pullquote', '@@standfirst'].indexOf(k) !== -1;
      });
      if (hasBlockChild) {
        (node.children || []).forEach(walk);
        return;
      }
      const t = cleanInline(abcDescriptorText(node));
      if (t.length >= 30) pushParagraph(blocks, t);
    }

    if (rootDescriptor) {
      const rootTag = String(rootDescriptor.key || '').toLowerCase();
      if (rootDescriptor.type === 'tagname' &&
          (rootTag === 'div' || rootTag === 'section' || rootTag === 'article' || rootTag === 'main')) {
        (rootDescriptor.children || []).forEach(walk);
      } else {
        walk(rootDescriptor);
      }
    }
    return finalizeBlocks(blocks);
  }

  function extractAbcStructured(doc, baseUrl, rule) {
    const nextData = getNextDataJson(doc, 8000000);
    const pageProps = nextData && nextData.props && nextData.props.pageProps;
    const documentData = pageProps && pageProps.document;
    const loaders = documentData && documentData.loaders;
    const detail = loaders && loaders.articledetail;
    if (!detail || typeof detail !== 'object') return null;
    const descriptor = detail.text && detail.text.descriptor;
    if (!descriptor) return null;

    const blocks = abcBodyBlocks(descriptor, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const title = cleanInline(firstString(detail.title) ||
      firstString(detail.headlinePrepared && detail.headlinePrepared.title));
    if (title) overrides.title = title.slice(0, 320);
    const description = cleanInline(firstString(detail.synopsis) ||
      firstString(detail.headlinePrepared && detail.headlinePrepared.synopsis));
    if (description) overrides.description = description.slice(0, 700);
    const authors = [];
    const bylineAuthors = detail.newsBylinePrepared && Array.isArray(detail.newsBylinePrepared.authors)
      ? detail.newsBylinePrepared.authors : [];
    bylineAuthors.forEach(function (author) {
      const name = cleanInline(typeof author === 'string' ? author : (author && (author.name || author.title)) || '');
      if (name && authors.indexOf(name) === -1) authors.push(name);
    });
    if (authors.length) overrides.byline = authors.slice(0, 8).join(', ').slice(0, 180);
    const publishedRaw = firstString(detail.datelinePrepared && detail.datelinePrepared.publishedDate) ||
      firstString(detail.headlinePrepared && detail.headlinePrepared.datelinePrepared &&
        detail.headlinePrepared.datelinePrepared.publishedDate);
    if (publishedRaw) {
      const published = normalizeDate(publishedRaw);
      if (published) overrides.publishedAt = published;
    }
    const contextTo = detail.primaryContextPrepared && detail.primaryContextPrepared.to;
    const section = cleanInline(firstString(contextTo && (contextTo.title || contextTo.name)));
    if (section) overrides.section = section.slice(0, 80);

    const siteLabel = rule && rule.englishName ? rule.englishName : 'ABC News (Australia)';
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: siteLabel + ' · __NEXT_DATA__ articledetail.text',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 悉尼先驱晨报 / 时代报（Nine）：window.APOLLO_STATE 正文块            */
  /* ================================================================ */

  /**
   * SMH 与 The Age 共用 Nine 平台模板。页面把文章数据放在内联脚本
   * window.APOLLO_STATE 中：主文章为 ArticleAsset / FeatureArticleAsset，
   * 正文在 asset.body.blocks；直播博客为 LiveArticleAsset + 多条 Post，
   * 每条 Post 的 body.blocks 是一条更新。
   * 块类型：MARKUP（HTML，含 <p>/<h3>/<ul> 等与 <x-placeholder> 占位符）、
   * IMAGE（caption/credit/mediaId 等）、ASSET（相关文章卡片，跳过）、
   * IFRAME/VIDEO/YOU_TUBE/TWITTER 等挂件（跳过）。
   * 正文块末尾常附带 newsletter 订阅推广、相关阅读列表；这些都不是正文。
   */
  function getNineApolloState(doc) {
    const scripts = safeQueryAll('script', doc);
    for (let i = 0; i < scripts.length; i += 1) {
      const raw = scripts[i].textContent || '';
      if (!raw || raw.indexOf('window.APOLLO_STATE') === -1) continue;
      const re = /window\.APOLLO_STATE\s*=\s*/g;
      let m;
      while ((m = re.exec(raw))) {
        let start = m.index + m[0].length;
        while (start < raw.length && /\s/.test(raw[start])) start += 1;
        if (raw[start] !== '{') continue;
        const slice = readBalanced(raw, start);
        if (!slice || slice.length > 6000000) continue;
        const parsed = parseJsonLoose(slice);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
    return null;
  }

  function escapeRegExpLite(value) {
    return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function nineResolveMarkup(block) {
    let markup = String(block && block.markup || '');
    const placeholders = block && Array.isArray(block.placeholders) ? block.placeholders : [];
    placeholders.forEach(function (ph) {
      if (!ph || !ph.key) return;
      const text = typeof ph.text === 'string' ? ph.text : '';
      const re = new RegExp('<x-placeholder\\b[^>]*\\bid="' + escapeRegExpLite(ph.key) + '"[^>]*>(?:\\s*</x-placeholder>)?', 'g');
      markup = markup.replace(re, function () { return text; });
    });
    return markup;
  }

  function nineMarkupText(markup) {
    const raw = String(markup || '');
    if (!raw) return '';
    if (/<[a-z][^>]*>|&[a-zA-Z#0-9]+;/.test(raw)) {
      try {
        const parsed = new DOMParser().parseFromString('<!doctype html><html><body>' + raw + '</body></html>', 'text/html');
        if (parsed && parsed.body) return cleanInline(parsed.body.textContent || '');
      } catch (err) { /* 回退为普通清理 */ }
    }
    return cleanInline(raw);
  }

  function nineIsNewsletterPromo(markup, plain) {
    if (!/\bnewsletter\b/i.test(plain)) return false;
    if (plain.length > 420) return false;
    if (/newsletter-signup/i.test(markup)) return true;
    return /\b(sign up|signup|subscribe|subscribers?)\b/i.test(plain);
  }

  function nineFindDomImage(doc, mediaId, baseUrl) {
    if (!mediaId) return '';
    const imgs = safeQueryAll('img', doc);
    for (let i = 0; i < imgs.length && i < 200; i += 1) {
      const img = imgs[i];
      const src = img.getAttribute('src') || '';
      if (src.indexOf(mediaId) !== -1) {
        const u = resolveHttpUrl(src, baseUrl);
        if (u) return u;
      }
      const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
      if (srcset.indexOf(mediaId) !== -1) {
        const parts = srcset.split(',');
        for (let j = 0; j < parts.length; j += 1) {
          const first = parts[j].trim().split(/\s+/)[0];
          if (first && first.indexOf(mediaId) !== -1) {
            const u = resolveHttpUrl(first, baseUrl);
            if (u) return u;
          }
        }
      }
    }
    return '';
  }

  function nineFallbackImageUrl(image) {
    if (!image || typeof image !== 'object' || !image.mediaId) return '';
    if (typeof image.url === 'string') return image.url;
    const crop = image.crop && typeof image.crop === 'object' ? image.crop : {};
    const ratioMap = {
      LANDSCAPE_3_2: '1.5',
      LANDSCAPE_16_9: '1.777778',
      LANDSCAPE_4_3: '1.333333',
      SQUARE_1_1: '1',
      PORTRAIT_2_3: '0.666667'
    };
    const ratio = ratioMap[String(image.type || '')] || '1.5';
    const zoom = Number(crop.zoom);
    const width = Number(crop.width) || 756;
    const x = Number(crop.offsetX) || 0;
    const y = Number(crop.offsetY) || 0;
    const z = Number.isFinite(zoom) ? zoom : 0.5;
    return 'https://static.ffx.io/images/$zoom_' + z + '%2C$multiply_1%2C$ratio_' + ratio +
      '%2C$width_' + width + '%2C$x_' + x + '%2C$y_' + y +
      '/t_crop_custom/q_86%2Cf_auto/' + image.mediaId;
  }

  function nineAddImageBlock(blocks, image, doc, baseUrl) {
    if (!image || typeof image !== 'object') return;
    const mediaId = typeof image.mediaId === 'string' ? image.mediaId : '';
    let src = nineFindDomImage(doc, mediaId, baseUrl) || nineFallbackImageUrl(image);
    src = resolveHttpUrl(src, baseUrl);
    if (!src || looksLikePlaceholderImage(src)) return;
    const caption = cleanInline(firstString(image.caption));
    const credit = cleanInline(firstString(image.credit));
    const captionParts = [];
    if (caption) captionParts.push(caption);
    if (credit && captionParts.indexOf(credit) === -1) captionParts.push(credit);
    addImage(blocks, src, cleanInline(firstString(image.altText)), captionParts.join(' · '));
  }

  function nineApolloBlocks(rawBlocks, doc, baseUrl) {
    const blocks = [];
    if (!Array.isArray(rawBlocks)) return blocks;
    let skipRelated = false;
    rawBlocks.forEach(function (rawBlock) {
      if (!rawBlock || typeof rawBlock !== 'object') return;
      const type = String(rawBlock.type || '').toUpperCase();
      if (type === 'IMAGE') {
        nineAddImageBlock(blocks, rawBlock.image, doc, baseUrl);
        return;
      }
      if (type !== 'MARKUP') return; // ASSET 相关卡片、IFRAME/VIDEO/社交嵌入等非正文挂件
      const markup = nineResolveMarkup(rawBlock);
      const plain = nineMarkupText(markup);
      if (!plain) return;
      if (nineIsNewsletterPromo(markup, plain)) return;
      const trimmed = markup.trim();
      if (/^read more\b/i.test(plain) && (/^<h[1-6]\b/i.test(trimmed) || /^read more$/i.test(plain))) {
        skipRelated = true;
        return;
      }
      if (skipRelated) {
        if (/^<(?:ul|ol)\b/i.test(trimmed)) return;
        skipRelated = false;
      }
      blocksFromLooseText(markup, baseUrl).forEach(function (b) {
        if (!b) return;
        if (b.type === 'heading' && /^read more\b/i.test(cleanInline(b.text))) return;
        if (b.type === 'paragraph' && nineIsNewsletterPromo(markup, cleanInline(b.text))) return;
        blocks.push(b);
      });
    });
    return blocks;
  }

  function nineAssetOverrides(state, asset) {
    const overrides = {};
    const headline = cleanInline(firstString(asset && asset.headlines && asset.headlines.headline));
    if (headline) overrides.title = headline.slice(0, 320);
    const about = cleanInline(firstString(asset && asset.overview && asset.overview.about));
    if (about) overrides.description = about.slice(0, 700);
    const authors = [];
    if (asset && Array.isArray(asset.byline)) {
      asset.byline.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        let author = item.author;
        if (author && typeof author === 'object' && author.__ref) author = state[author.__ref];
        const name = cleanInline(typeof author === 'string' ? author : (author && author.name) || firstString(item.name));
        if (name && authors.indexOf(name) === -1) authors.push(name);
      });
    }
    if (authors.length) overrides.byline = authors.slice(0, 8).join(', ').slice(0, 180);
    const dates = asset && asset.dates && typeof asset.dates === 'object' ? asset.dates : {};
    const publishedRaw = firstString(dates.firstPublished) || firstString(dates.published);
    if (publishedRaw) {
      const published = normalizeDate(publishedRaw);
      if (published) overrides.publishedAt = published;
    }
    const tags = asset && asset.tags && typeof asset.tags === 'object' ? asset.tags : {};
    let primary = tags.primary;
    if (primary && primary.__ref) primary = state[primary.__ref];
    const section = cleanInline(firstString(primary && (primary.displayName || primary.name)));
    if (section) overrides.section = section.slice(0, 80);
    return overrides;
  }

  function extractNineStructured(doc, baseUrl, rule) {
    const state = getNineApolloState(doc);
    if (!state) return null;
    let pathname = '';
    try { pathname = new URL(baseUrl || location.href).pathname; } catch (err) { pathname = ''; }

    let mainArticle = null;
    let mainScore = -1;
    let liveAsset = null;
    Object.keys(state).forEach(function (key) {
      const value = state[key];
      if (!value || typeof value !== 'object') return;
      const typename = String(value.__typename || '');
      if (typename === 'LiveArticleAsset' && !liveAsset) liveAsset = value;
      if (typename !== 'ArticleAsset' && typename !== 'FeatureArticleAsset' &&
          !/^ArticleAsset:/.test(key) && !/^FeatureArticleAsset:/.test(key)) return;
      const body = value.body;
      if (!body || !Array.isArray(body.blocks) || !body.blocks.length) return;
      let score = body.blocks.length;
      const canonical = value.urls && value.urls.canonical && typeof value.urls.canonical.path === 'string'
        ? value.urls.canonical.path : '';
      if (canonical && pathname && canonical === pathname) score += 10000;
      else if (canonical && pathname && pathname.indexOf(canonical) !== -1) score += 5000;
      if (score > mainScore) {
        mainScore = score;
        mainArticle = value;
      }
    });

    let blocks = [];
    let asset = null;
    let isLive = false;
    if (mainArticle) {
      asset = mainArticle;
      blocks = finalizeBlocks(nineApolloBlocks(mainArticle.body.blocks, doc, baseUrl));
    } else if (liveAsset) {
      asset = liveAsset;
      isLive = true;
      const posts = [];
      Object.keys(state).forEach(function (key) {
        const value = state[key];
        if (!value || typeof value !== 'object') return;
        if (value.__typename !== 'Post' && !/^Post:/.test(key)) return;
        if (!value.body || !Array.isArray(value.body.blocks)) return;
        posts.push(value);
      });
      posts.sort(function (a, b) {
        const da = firstString(a.dates && (a.dates.published || a.dates.firstPublished));
        const db = firstString(b.dates && (b.dates.published || b.dates.firstPublished));
        if (da === db) return 0;
        return da < db ? -1 : 1;
      });
      posts.forEach(function (post) {
        const postHeadline = cleanInline(firstString(post.headlines && post.headlines.headline));
        if (postHeadline) pushHeading(blocks, postHeadline, 2);
        nineApolloBlocks(post.body.blocks, doc, baseUrl).forEach(function (b) { blocks.push(b); });
      });
      blocks = finalizeBlocks(blocks);
    }
    if (!asset || !blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = nineAssetOverrides(state, asset);
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Nine';
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'embedded-state',
        methodLabel: '页面内嵌数据',
        methodDetail: siteLabel + ' · APOLLO_STATE ' + (isLive ? 'LiveArticleAsset posts' : 'body.blocks'),
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 澳大利亚人报（News Corp / News DNA）：#story-primary 正文容器       */
  /* ================================================================ */

  /**
   * 澳大利亚人报与 News Corp Australia 其他站点共用 News DNA 模板：
   * 正文在 #story-primary（.story-body-nodes）里，包含段落、h3 小标题、
   * .media.image 图片与 figcaption、列表等；同一 #story-body 内及页面其他位置
   * 还有元数据栏、推荐 / More Coverage、广告、视频 / 音频播放器、newsletter 等。
   * 这里只克隆正文容器，清理挂件后按统一块模型提取；未登录访问付费文章时
   * 站点会跳转到 /subscribe/news/1/?dest=... 订阅页，此时明确提示没有正文，
   * 不再把订阅套餐价格当成文章内容。
   */
  function extractNewsCorpStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'The Australian';
    let pathname = '';
    let search = '';
    try {
      const u = new URL(baseUrl || location.href);
      pathname = u.pathname;
      search = u.search;
    } catch (err) { /* 忽略 */ }

    const selectors = [
      '#story-primary', '.story-body-nodes',
      '.article-body', '.article__body', '.story-content', '.story-body',
      '[data-testid="article-body"]'
    ];
    let root = null;
    let rootKind = '';
    for (let i = 0; i < selectors.length && !root; i += 1) {
      const els = safeQueryAll(selectors[i], doc);
      for (let j = 0; j < els.length; j += 1) {
        if (cleanInline(rawText(els[j])).length >= 120) {
          root = els[j];
          rootKind = selectors[i];
          break;
        }
      }
    }

    if (!root) {
      if (/^\/subscribe\b/i.test(pathname) || /[?&]dest=/i.test(search)) {
        return {
          blocks: [],
          chars: 0,
          overrides: {},
          walled: true,
          walledMessage: '澳大利亚人报付费文章在未登录或未订阅时会跳转到订阅页面，当前页面不含文章正文；登录或订阅后重新提取可获得全文。',
          candidate: {
            source: 'site-dom',
            methodLabel: '站点专属规则',
            methodDetail: siteLabel + ' · 订阅跳转页（无正文）',
            blocks: [],
            chars: 0,
            weight: 1.3
          }
        };
      }
      return null;
    }

    const clone = root.cloneNode(true);
    safeQueryAll([
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      '.ad', '.ad-block', '.advertisement', '[id^="ad-"]', '[class*="advert"]',
      '.more-coverage-v2', '[class*="more-coverage"]',
      '[data-personalisation-placement-header]', '[data-personalisation-placement-name]',
      '.related', '.related-content', '.related-story', '.inline-related',
      '.read-more', '[data-testid="related-story"]',
      '.newsletter', '[class*="newsletter"]', '[class*="subscribe"]',
      '.storyblock', '.op-embed-player', '.op-player', '.bw-audio-player', '.vms',
      '.media.video', '.media.audio', '.storybook-mock',
      '#story-metadata', '#story-secondary', '.byline', '.story-meta', '.share', '.social-share'
    ].join(', '), clone).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    const blocks = extractBlocksFromRoot(clone, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headlineEl = safeQueryAll('#story-headline', doc)[0] || safeQueryAll('h1', doc)[0];
    const headline = headlineEl ? cleanInline(rawText(headlineEl)) : '';
    if (headline) overrides.title = headline.slice(0, 320);
    const isPrimary = rootKind === '#story-primary' || rootKind === '.story-body-nodes';
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: siteLabel + (isPrimary ? ' · #story-primary 正文块' : ' · 正文容器'),
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* Fox News：.article-body 正文容器                                   */
  /* ================================================================ */

  /**
   * Fox News 文章页正文位于 .article-body 内，同时混有首屏视频推荐
   * （.featured-video）、BeyondWords 朗读提示（.beyondwords-wrapper）、
   * 广告位（.ad-container）、文末作者简介（.article-meta），以及整段只有
   * 链接的导流段落（“CLICK HERE TO DOWNLOAD THE FOX NEWS APP”、相关阅读
   * 标题链接等）。JSON-LD 的 articleBody 是一整段无分段文本且夹带导流文案，
   * 因此优先克隆 .article-body 清理后按统一块模型解析，只保留正文段落、
   * 小标题、图片与图注。
   */
  function foxNewsIsPromoParagraph(p) {
    const text = cleanInline(rawText(p));
    if (!text) return true;
    if (/^(?:click here|put your .+ to the test|read more|related|more from|watch:|video:)/i.test(text)) return true;
    const links = safeQueryAll('a', p);
    if (links.length) {
      const linkText = cleanInline(links.map(function (a) { return rawText(a); }).join(' '));
      if (linkText && linkText === text) return true;
    }
    return false;
  }

  function extractFoxNewsStructured(doc, baseUrl, rule) {
    const roots = safeQueryAll('.article-body', doc);
    let root = null;
    let bestLen = 0;
    roots.forEach(function (el) {
      const len = cleanInline(rawText(el)).length;
      if (len > bestLen) {
        bestLen = len;
        root = el;
      }
    });
    if (!root || bestLen < 80) return null;

    const clone = root.cloneNode(true);
    safeQueryAll([
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      '.featured-video', '.video-ct', '.video-container', '.video-player',
      '[class*="video-player"]', '[class*="op-embed-player"]',
      '.beyondwords-wrapper', '.ad-container', '.ad', '[class*="advert"]',
      '.article-meta', '.article-footer', '.article-gating',
      '.newsletter', '[class*="newsletter"]',
      '.related', '.related-content', '.read-more', '.more-on', '.recirc', '.tags', '.social-share'
    ].join(', '), clone).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    safeQueryAll('p', clone).forEach(function (p) {
      if (foxNewsIsPromoParagraph(p) && p.parentNode) p.parentNode.removeChild(p);
    });

    const blocks = extractBlocksFromRoot(clone, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 60) return null;

    const overrides = {};
    const headlineEl = safeQueryAll('h1', doc)[0];
    const headline = headlineEl ? cleanInline(rawText(headlineEl)) : '';
    if (headline) overrides.title = headline.slice(0, 320);
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Fox News';
    return {
      blocks: blocks,
      chars: chars,
      overrides: overrides,
      walled: false,
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: siteLabel + ' · .article-body 正文块',
        blocks: blocks,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ================================================================ */
  /* 其余内置站点的专属 DOM 提取                                        */
  /* ================================================================ */

  function removeMatched(root, selector) {
    safeQueryAll(selector, root).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function pickFirstRoot(doc, selectors, minChars) {
    const floor = minChars == null ? 60 : minChars;
    for (let i = 0; i < selectors.length; i += 1) {
      const els = safeQueryAll(selectors[i], doc).slice(0, 8);
      let best = null;
      let bestLen = 0;
      els.forEach(function (el) {
        const len = cleanInline(rawText(el)).length;
        if (len > bestLen) {
          best = el;
          bestLen = len;
        }
      });
      if (best && bestLen >= floor) return { el: best, selector: selectors[i], len: bestLen };
    }
    return null;
  }

  function normalizeAsideQuotes(root) {
    safeQueryAll('aside', root).forEach(function (aside) {
      const quote = aside.querySelector('blockquote');
      if (quote && !aside.querySelector('form')) {
        const repl = aside.ownerDocument.createElement('blockquote');
        while (quote.firstChild) repl.appendChild(quote.firstChild);
        if (aside.parentNode) aside.parentNode.replaceChild(repl, aside);
      } else if (aside.parentNode) {
        aside.parentNode.removeChild(aside);
      }
    });
  }

  /** 把只包含 <strong>/<b> 的短段落转为小标题（CBC、China Daily 等使用这种写法）。 */
  function convertStrongOnlyParagraphs(root) {
    safeQueryAll('p', root).forEach(function (p) {
      const text = cleanInline(rawText(p));
      if (!text || text.length > 120) return;
      let hasStrong = false;
      let onlyStrong = true;
      for (let child = p.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) {
          if (child.nodeValue && child.nodeValue.trim()) { onlyStrong = false; break; }
        } else if (child.nodeType === 1) {
          if (/^(STRONG|B)$/i.test(child.tagName)) {
            hasStrong = true;
          } else if (cleanInline(rawText(child))) {
            onlyStrong = false;
            break;
          }
        }
      }
      if (!hasStrong || !onlyStrong) return;
      const h = p.ownerDocument.createElement('h2');
      h.textContent = text;
      if (p.parentNode) p.parentNode.replaceChild(h, p);
    });
  }

  function filterBlocksByText(blocks, predicate) {
    const out = [];
    (blocks || []).forEach(function (b) {
      if (!b) return;
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
        if (predicate(b.text || '', b)) return;
        out.push(b);
      } else if (b.type === 'list' && Array.isArray(b.items)) {
        const items = b.items.filter(function (item) { return !predicate(item, b); });
        if (items.length) out.push(Object.assign({}, b, { items: items }));
      } else {
        out.push(b);
      }
    });
    return out;
  }

  function makeDedicatedResult(siteLabel, detail, blocks, options) {
    const opts = options || {};
    const list = finalizeBlocks(blocks || []);
    const chars = charsOfBlocks(list);
    if (!opts.allowEmpty && (!list.length || chars < (opts.minChars == null ? 60 : opts.minChars))) return null;
    return {
      blocks: list,
      chars: chars,
      overrides: opts.overrides || {},
      walled: !!opts.walled,
      walledMessage: opts.walledMessage || '',
      candidate: {
        source: 'site-dom',
        methodLabel: '站点专属规则',
        methodDetail: siteLabel + ' · ' + detail,
        blocks: list,
        chars: chars,
        weight: 1.3
      }
    };
  }

  /* ------------------------- 卫报 The Guardian ------------------------ */

  function guardianIsAuthorBio(text) {
    const t = cleanInline(text);
    if (!t || t.length > 420) return false;
    return /\bis (?:a|the) (?:Guardian|Observer)\b[^.]{0,100}\b(?:columnist|commentator|correspondent|journalist|reporter|editor|writer|critic)\b/i.test(t);
  }

  function extractGuardianStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'The Guardian';
    const picked = pickFirstRoot(doc, [
      '.article-body-commercial-selector',
      '.article-body-viewer-selector',
      '[data-gu-name="body"] .article-body-commercial-selector',
      '[data-gu-name="body"] .article-body-viewer-selector',
      '[data-gu-name="body"]'
    ], 80);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      'gu-island', '#sign-in-gate', '.dcr-swayiu',
      '[class*="newsletter"]', '[class*="Newsletter"]', '[id^="EmailSignup"]', '[class*="email-signup"]',
      '[class*="advert"]', '[data-component="ad-slot"]', '.ad-slot', '[class*="ad-slot"]',
      '[class*="share"]', '[class*="Share"]', '[class*="related"]', '[class*="Related"]',
      '.tags', '[class*="social"]', '[class*="follow"]', '[class*="support"]',
      '[data-component="support-banner"]'
    ].join(', '));
    normalizeAsideQuotes(clone);

    safeQueryAll('ul', clone).forEach(function (ul) {
      const t = cleanInline(rawText(ul));
      if (guardianIsAuthorBio(t) && safeQueryAll('li', ul).length <= 1 && ul.parentNode) {
        ul.parentNode.removeChild(ul);
      }
    });
    safeQueryAll('div', clone).forEach(function (el) {
      if (/^Explore more on these topics\b/i.test(cleanInline(rawText(el))) && safeQueryAll('p', el).length === 0 && el.parentNode) {
        el.parentNode.removeChild(el);
      }
    });
    safeQueryAll('figure', clone).forEach(function (fig) {
      if (!fig.querySelector('img') && !cleanInline(rawText(fig)) && fig.parentNode) fig.parentNode.removeChild(fig);
    });

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, function (text) { return guardianIsAuthorBio(text); });

    const overrides = {};
    const headline = pickDomText(doc, ['[data-gu-name="headline"] h1', 'h1'], 400);
    if (headline) overrides.title = headline;
    const detail = picked.selector === '[data-gu-name="body"]'
      ? '[data-gu-name="body"] 正文块'
      : '.article-body-commercial-selector 正文块';
    return makeDedicatedResult(siteLabel, detail, blocks, { overrides: overrides });
  }

  /* ------------------------- 路透社 Reuters -------------------------- */

  function reutersIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(Our Standards:|The Thomson Reuters Trust Principles|Read Next|More from Reuters|Related)\b/i.test(t)) return true;
    if (/^(Reporting|Additional reporting|Writing|Editing|Compiled|Translation) by\b/i.test(t)) return true;
    if (/\b(?:Reporting|Writing|Editing|Compiled) by\s+[^;]{2,100};\s*(?:Additional reporting|Editing|Writing|Reporting)\b/i.test(t)) return true;
    return false;
  }

  function extractReutersStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Reuters';
    const picked = pickFirstRoot(doc, [
      '[data-testid="ArticleBody"]',
      '[data-testid="article-body"]',
      '.article-body'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.visually-hidden', '[class*="visually-hidden"]', '[class*="sr-only"]',
      '.read-next', '.ReadNext', '[class*="read-next"]', '[class*="ReadNext"]',
      '[data-testid^="ReadNext"]', '[data-testid^="read-next"]',
      '[class*="related"]', '[class*="Related"]', '[data-testid*="related"]',
      '[class*="ourStandards"]', '[class*="trust-principles"]',
      '[class*="newsletter"]', '[class*="Newsletter"]', '[class*="share"]', '[class*="Share"]',
      '[class*="byline"]', '[class*="author"]', '[class*="advert"]', '.ad', '[class*="tags"]'
    ].join(', '));

    const skipList = { active: false };
    let blocks = extractBlocksFromRoot(clone, baseUrl);
    const filtered = [];
    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
        if (reutersIsNoiseText(b.text)) {
          if (/^(Read Next|Related|More from Reuters)\b/i.test(cleanInline(b.text))) skipList.active = true;
          continue;
        }
        skipList.active = false;
        filtered.push(b);
      } else if (b.type === 'list') {
        if (skipList.active) { skipList.active = false; continue; }
        const items = b.items.filter(function (item) { return !reutersIsNoiseText(item); });
        if (items.length) filtered.push(Object.assign({}, b, { items: items }));
      } else {
        filtered.push(b);
      }
    }

    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    const detail = picked.selector === '[data-testid="ArticleBody"]'
      ? '[data-testid="ArticleBody"] 正文块'
      : picked.selector + ' 正文块';
    return makeDedicatedResult(siteLabel, detail, filtered, { overrides: overrides });
  }

  /* ------------------------- 美联社 AP News -------------------------- */

  function apIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(?:▶\s*)?(?:Follow live updates|Related coverage|Related stories|Read more|More from AP|Follow AP)\b/i.test(t)) return true;
    if (/^Related coverage\b/i.test(t)) return true;
    if (t.length < 520 && /\b(?:AP|Associated Press)\b[^.]{0,120}\b(?:receives? support|is supported|was supported|is funded|was funded)\b/i.test(t)) return true;
    if (t.length < 520 && /\b(?:The )?Associated Press\b.*\b(?:Health and Science Department|coverage of .* is supported)\b/i.test(t)) return true;
    return false;
  }

  function extractApStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'AP News';
    const picked = pickFirstRoot(doc, [
      '.RichTextStoryBody',
      '[data-key="article"] .RichTextStoryBody',
      '[data-key="article"] .RichTextBody'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.Infobox', '[class*="Infobox"]',
      '[class*="Advertisement"]', '[class*="advertisement"]', '.FreeStar', '[class*="FreeStar"]',
      '[id^="ad-"]', '.ad', '[class*="advert"]',
      '.PageListEnhancementGeneric', '[class*="PageList"]', 'bsp-list-loadmore',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="byline"]', '[class*="author"]',
      '.tags', '[class*="tags"]'
    ].join(', '));

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, apIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    return makeDedicatedResult(siteLabel, '.RichTextStoryBody 正文块', blocks, { overrides: overrides });
  }

  /* ----------------------------- CNBC ------------------------------- */

  function cnbcConvertImageEmbeds(root) {
    safeQueryAll('.InlineImage-imageEmbed', root).forEach(function (embed) {
      const img = embed.querySelector('img');
      const capEl = embed.querySelector('.InlineImage-imageEmbedCaption, [class*="imageEmbedCaption"]');
      const creditEl = embed.querySelector('.InlineImage-imageEmbedCredit, [class*="imageEmbedCredit"]');
      if (!img) {
        if (embed.parentNode) embed.parentNode.removeChild(embed);
        return;
      }
      const fig = embed.ownerDocument.createElement('figure');
      fig.appendChild(img.cloneNode(true));
      const caption = normalizeCaptionText(capEl ? rawText(capEl) : '');
      const credit = cleanInline(creditEl ? rawText(creditEl) : '');
      let fullCaption = caption;
      if (credit && !fullCaption.toLowerCase().includes(credit.toLowerCase())) {
        fullCaption = fullCaption ? fullCaption + ' / ' + credit : credit;
      }
      if (fullCaption) {
        const fc = embed.ownerDocument.createElement('figcaption');
        fc.textContent = fullCaption;
        fig.appendChild(fc);
      }
      if (embed.parentNode) embed.parentNode.replaceChild(fig, embed);
    });
  }

  function cnbcIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^A version of this article first appeared in the CNBC\b/i.test(t)) return true;
    if (/^Choose CNBC as your preferred source\b/i.test(t)) return true;
    if (/^Get .+ directly to your inbox$/i.test(t)) return true;
    if (/^(CREATE FREE ACCOUNT|In this article|Follow your favorite stocks)$/i.test(t)) return true;
    return false;
  }

  function cnbcCleanClone(clone) {
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '[class*="HighlightShare"]', '.RelatedQuotes-relatedQuotes', '[id*="RelatedQuotes"]', '[class*="RelatedQuotes"]',
      '[class*="RelatedContent"]', '[class*="InlineRelated"]', '[class*="RelatedLinks"]',
      '[class*="MobileAdhesion"]', '[class*="GooglePreferredSource"]',
      '.PlaceHolder-wrapper', '[id^="Placeholder-ArticleBody-Video"]',
      '[class*="InteractiveChart"]',
      '[class*="VideoPlayer"]', '.InlineVideo', '[data-test="InlineVideo"]', '[class*="inline-video"]',
      '[class*="readMoreButton"]', '.lazyload-placeholder',
      '[class*="advert"]', '[id^="ad-"]', '.ad', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '.tags', '[class*="tags"]'
    ].join(', '));
    cnbcConvertImageEmbeds(clone);
  }

  function extractCnbcStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'CNBC';
    const picked = pickFirstRoot(doc, [
      '.ArticleBody-articleBody',
      '[data-module="ArticleBody"] .ArticleBody-articleBody'
    ], 60);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;

    if (picked) {
      const clone = picked.el.cloneNode(true);
      cnbcCleanClone(clone);
      let blocks = extractBlocksFromRoot(clone, baseUrl);
      blocks = filterBlocksByText(blocks, cnbcIsNoiseText);
      return makeDedicatedResult(siteLabel, '.ArticleBody-articleBody 正文块', blocks, { overrides: overrides });
    }

    const posts = safeQueryAll('.LiveBlogBody-postContainer', doc).slice(0, 80);
    if (!posts.length) return null;
    const combined = [];
    posts.forEach(function (post) {
      const clone = post.cloneNode(true);
      cnbcCleanClone(clone);
      extractBlocksFromRoot(clone, baseUrl).forEach(function (b) { combined.push(b); });
    });
    const blocks = filterBlocksByText(combined, cnbcIsNoiseText);
    return makeDedicatedResult(siteLabel, '直播博客正文块', blocks, { overrides: overrides });
  }

  /* ----------------------------- AFP -------------------------------- */

  function afpIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(©\s*AFP|AFP\b.*All rights|Read more|Related|Download the AFP)\b/i.test(t)) return true;
    return false;
  }

  function extractAfpStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'AFP';
    const picked = pickFirstRoot(doc, [
      '.afp-story-page__body',
      '.article__body',
      '.article-body',
      '.article__content',
      '.article-content',
      '.story-body'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.afp-story-page__latest', '.afp-story-page__header', '.afp-story-page__sidebar',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad', '[class*="tags"]',
      '[class*="byline"]', '[class*="author"]', '.afp-story-page__tags', '.afp-story-page__credits',
      'aside'
    ].join(', '));

    safeQueryAll('.afp-story-intertitle', clone).forEach(function (el) {
      const text = cleanInline(rawText(el)).replace(/^[-–—\s]+|[-–—\s]+$/g, '');
      if (!text) {
        if (el.parentNode) el.parentNode.removeChild(el);
        return;
      }
      const h = el.ownerDocument.createElement('h2');
      h.textContent = text;
      if (el.parentNode) el.parentNode.replaceChild(h, el);
    });

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, afpIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    const detail = picked.selector === '.afp-story-page__body'
      ? '.afp-story-page__body 正文块'
      : picked.selector + ' 正文块';
    return makeDedicatedResult(siteLabel, detail, blocks, { overrides: overrides });
  }

  /* ----------------------------- CGTN ------------------------------- */

  function cgtnConvertImages(root) {
    safeQueryAll('.cmsImage', root).forEach(function (box) {
      const img = box.querySelector('img');
      if (!img) {
        if (box.parentNode) box.parentNode.removeChild(box);
        return;
      }
      const capEl = box.querySelector('.imageCaption .wrapper-visible') || box.querySelector('.imageCaption');
      const caption = normalizeCaptionText(capEl ? rawText(capEl) : '');
      const fig = box.ownerDocument.createElement('figure');
      fig.appendChild(img.cloneNode(true));
      if (caption) {
        const fc = box.ownerDocument.createElement('figcaption');
        fc.textContent = caption;
        fig.appendChild(fc);
      }
      if (box.parentNode) box.parentNode.replaceChild(fig, box);
    });
  }

  function cgtnIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(Source\(s\):|Editor:|RELATED_NOISE|Read more:|Related:)/i.test(t)) return true;
    return false;
  }

  function extractCgtnStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'CGTN';
    const picked = pickFirstRoot(doc, [
      '#cmsMainContent',
      '.m-content',
      '.new-detailWrap-v3 .text.en',
      '.m-content .text'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.sourceTextDiv', '.comment_con', '.relatedStories',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad', '[class*="comment"]',
      '.tags', '[class*="tags"]', '.copyright', '[class*="editor"]',
      '.imageCaption .visibility-hide', '.imageCaption .title.visibility-hide'
    ].join(', '));
    cgtnConvertImages(clone);

    safeQueryAll('.paragraph-subtitle', clone).forEach(function (el) {
      const text = cleanInline(rawText(el));
      if (!text) {
        if (el.parentNode) el.parentNode.removeChild(el);
        return;
      }
      const h = el.ownerDocument.createElement('h2');
      h.textContent = text;
      if (el.parentNode) el.parentNode.replaceChild(h, el);
    });

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, cgtnIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['.news-title', 'h1'], 400);
    if (headline) overrides.title = headline;
    const detail = picked.selector === '#cmsMainContent' ? '#cmsMainContent 正文块' : picked.selector + ' 正文块';
    return makeDedicatedResult(siteLabel, detail, blocks, { overrides: overrides });
  }

  /* --------------------------- China Daily -------------------------- */

  function chinaDailyIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(\(?Web editor:|Editor:|RELATED_NOISE|Related:|Copyright\b)/i.test(t)) return true;
    return false;
  }

  function extractChinaDailyStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'China Daily';
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);

    const picked = pickFirstRoot(doc, ['#Content', '.Artical_Content', '.Artical_Left_Article'], 60);
    if (picked) {
      if (headline) overrides.title = headline;
      const clone = picked.el.cloneNode(true);
      removeMatched(clone, [
        'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
        'input', 'select', 'textarea',
        '.related', '[class*="related"]', '[class*="Related"]', '[class*="share"]', '[class*="Share"]',
        '[class*="editor"]', '[class*="Editor"]', '[class*="advert"]', '.ad',
        '[class*="newsletter"]', '[class*="Newsletter"]', '[class*="tags"]',
        '[class*="comment"]', '.pagination', '.prev', '.next', 'aside', '.copyright'
      ].join(', '));
      convertStrongOnlyParagraphs(clone);
      let blocks = extractBlocksFromRoot(clone, baseUrl);
      blocks = filterBlocksByText(blocks, chinaDailyIsNoiseText);
      return makeDedicatedResult(siteLabel, '#Content 正文块', blocks, { overrides: overrides });
    }

    const liveRoot = pickFirstRoot(doc, ['.all.show', '.content .all.show'], 60);
    if (!liveRoot) return null;
    const liveTitle = pickDomText(doc, ['h1'], 400);
    if (liveTitle) overrides.title = liveTitle;
    const blocks = [];
    safeQueryAll('.list', liveRoot.el).forEach(function (item) {
      const titleEl = item.querySelector('.title');
      const bodyEl = item.querySelector('.zhengwen');
      if (!bodyEl) return;
      const title = titleEl ? cleanInline(rawText(titleEl)) : '';
      const bodyClone = bodyEl.cloneNode(true);
      removeMatched(bodyClone, [
        'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
        '[class*="share"]', '[class*="Share"]', '[class*="related"]', '[class*="Related"]',
        '[class*="advert"]', '.ad', '[class*="tags"]'
      ].join(', '));
      let sub = extractBlocksFromRoot(bodyClone, baseUrl);
      sub = filterBlocksByText(sub, chinaDailyIsNoiseText);
      const firstText = sub.length && sub[0].type === 'paragraph' ? cleanInline(sub[0].text) : '';
      if (title && title !== firstText && !chinaDailyIsNoiseText(title)) {
        blocks.push({ type: 'heading', level: 2, text: title });
      }
      sub.forEach(function (b) { blocks.push(b); });
    });
    if (!blocks.length) return null;
    return makeDedicatedResult(siteLabel, '直播更新正文块', blocks, { overrides: overrides });
  }

  /* --------------------------- Global Times ------------------------- */

  function globalTimesIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^Global Times$/i.test(t)) return true;
    if (/^(RELATED_NOISE|Related:|Editor:|Copyright\b)/i.test(t)) return true;
    return false;
  }

  function extractGlobalTimesStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Global Times';
    const picked = pickFirstRoot(doc, [
      '.article_content',
      '.article .article_content',
      '.article_page .article_content'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.related_section', '.related_article', '[class*="related"]', '[class*="Related"]',
      '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad',
      '[class*="newsletter"]', '[class*="Newsletter"]', '[class*="editor"]', '.copyright',
      '[class*="tags"]', '[class*="comment"]', '.pagination', 'aside'
    ].join(', '));

    safeQueryAll('center', clone).forEach(function (center) {
      const img = center.querySelector('img');
      const next = center.nextElementSibling;
      let captionEl = null;
      if (next && /^P$/i.test(next.tagName) && /(?:^|\s)picture(?:\s|$)/i.test(next.className || '')) captionEl = next;
      if (!img) {
        if (captionEl && captionEl.parentNode) captionEl.parentNode.removeChild(captionEl);
        if (center.parentNode) center.parentNode.removeChild(center);
        return;
      }
      const fig = center.ownerDocument.createElement('figure');
      fig.appendChild(img.cloneNode(true));
      if (captionEl) {
        const cap = cleanInline(rawText(captionEl));
        if (cap) {
          const fc = center.ownerDocument.createElement('figcaption');
          fc.textContent = cap;
          fig.appendChild(fc);
        }
        if (captionEl.parentNode) captionEl.parentNode.removeChild(captionEl);
      }
      if (center.parentNode) center.parentNode.replaceChild(fig, center);
    });
    removeMatched(clone, 'p.picture');

    safeQueryAll('strong, b', clone).forEach(function (el) {
      const text = cleanInline(rawText(el));
      if (!text || text.length > 120 || /[.!?。！？]$/.test(text)) return;
      const parent = el.parentElement;
      if (!parent || /^(P|LI|A|H1|H2|H3|H4|H5|H6|BLOCKQUOTE|FIGCAPTION)$/i.test(parent.tagName)) return;
      const h = el.ownerDocument.createElement('h2');
      h.textContent = text;
      if (el.parentNode) el.parentNode.replaceChild(h, el);
    });

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, globalTimesIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['.article_title', 'h1'], 400);
    if (headline) overrides.title = headline;
    const byline = pickDomText(doc, ['.author_share .author_name', '.article_top .author_name', '.author_name'], 120);
    if (byline) overrides.byline = byline.replace(/^By\s+/i, '');
    return makeDedicatedResult(siteLabel, '.article_content 正文块', blocks, { overrides: overrides });
  }

  /* ----------------------------- CBC News --------------------------- */

  function cbcConvertImageBlocks(root) {
    safeQueryAll('div', root).forEach(function (div) {
      const cls = String(div.className || '');
      if (!/(imageFull|html-image)/i.test(cls)) return;
      const img = div.querySelector('img');
      if (!img) return;
      const capEl = div.querySelector('[class*="imageCaption"], figcaption');
      const caption = normalizeCaptionText(capEl ? rawText(capEl) : '');
      const fig = div.ownerDocument.createElement('figure');
      fig.appendChild(img.cloneNode(true));
      if (caption) {
        const fc = div.ownerDocument.createElement('figcaption');
        fc.textContent = caption;
        fig.appendChild(fc);
      }
      if (div.parentNode) div.parentNode.replaceChild(fig, div);
    });
  }

  function cbcIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(With files from|Have a news tip\?|Download the CBC News app|Subscribe to CBC News|RELATED_NOISE)\b/i.test(t)) return true;
    return false;
  }

  function extractCbcStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'CBC News';
    const picked = pickFirstRoot(doc, [
      '.detailMainCol .story',
      '[data-cy="storyWrapper"] .story',
      '.story',
      '.story-content'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '[class*="adContainer"]', '[class*="advertisement"]', '.storyAd', '[id^="ad-"]', '.ad', '[class*="advert"]',
      '[class*="similarLinks"]', '[class*="similarLink"]',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="authorprofile"]', '[class*="byline"]',
      '[class*="tags"]', '[class*="comment"]', '[class*="recommend"]'
    ].join(', '));
    cbcConvertImageBlocks(clone);
    convertStrongOnlyParagraphs(clone);

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, cbcIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    return makeDedicatedResult(siteLabel, '.story 正文块', blocks, { overrides: overrides });
  }

  /* --------------------------- National Post ------------------------ */

  function nationalPostIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(Recommended|Read Next|Related|More on this topic|More from)\b/i.test(t) && t.length < 90) return true;
    if (/^Take control of your search results\b/i.test(t)) return true;
    if (/preferred source on google\b/i.test(t) && t.length < 280) return true;
    if (/^With files from\b/i.test(t)) return true;
    if (/^Postmedia is committed\b/i.test(t)) return true;
    if (/^Comments\b/i.test(t) && t.length < 80) return true;
    if (/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/.test(t) && t.length < 120) return true;
    return false;
  }

  function nationalPostCleanClone(clone) {
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.pmd-paywall-trimmed-marker', '.pmd-paywall-full-text',
      '[class*="related"]', '[class*="Related"]', '[class*="recommend"]', '[class*="Recommend"]',
      '.pm-cards', '[class*="newsletter"]', '[class*="Newsletter"]', '[class*="share"]', '[class*="Share"]',
      '[class*="advert"]', '.ad', '[id^="ad-"]', '[class*="tags"]', '[class*="byline"]',
      '[class*="author"]', '[rel="author"]', '.post-credits', '[class*="comment"]'
    ].join(', '));
    removeMatched(clone, 'a[href^="mailto:"]');
    Array.from(clone.children || []).forEach(function (ch) {
      if (ch.tagName === 'A') clone.removeChild(ch);
    });
    // Postmedia 正文容器里夹带的图片说明、作者简介等文案是直接文本节点（不在段落内），一并清理。
    Array.from(clone.childNodes || []).forEach(function (node) {
      if (node.nodeType === 3 && node.nodeValue && node.nodeValue.trim()) clone.removeChild(node);
    });
    safeQueryAll('.nxt-preview-terminator', clone).forEach(function (el) {
      const p = el.closest ? el.closest('p, li') : null;
      if (p && p.parentNode) p.parentNode.removeChild(p);
      else if (el.parentNode) el.parentNode.removeChild(el);
    });
    safeQueryAll('h2, h3, h4', clone).forEach(function (h) {
      const text = cleanInline(rawText(h));
      if (!/^(Recommended|Read Next|Related|More On This Topic|More From|You May Also Like)$/i.test(text)) return;
      let next = h.nextElementSibling;
      while (next && /^(UL|OL)$/i.test(next.tagName)) {
        const rm = next;
        next = next.nextElementSibling;
        if (rm.parentNode) rm.parentNode.removeChild(rm);
      }
      if (h.parentNode) h.parentNode.removeChild(h);
    });
  }

  function extractNationalPostStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'National Post';
    const picked = pickFirstRoot(doc, ['.article-content__content-group'], 40);
    if (!picked) return null;

    const rootEl = picked.el;
    const fullEl = safeQueryAll('.pmd-paywall-full-text', rootEl)[0];
    const fullLen = fullEl ? cleanInline(rawText(fullEl)).length : 0;
    const fromFull = !!(fullEl && fullLen >= 120);
    const hadMarker = safeQueryAll('.pmd-paywall-trimmed-marker', rootEl).length > 0 ||
      /(^|\s)to-be-masked(\s|$)/.test(String(rootEl.className || '')) ||
      safeQueryAll('.nxt-preview-terminator', rootEl).length > 0;
    const trimmed = !fromFull && hadMarker;
    const sourceEl = fromFull ? fullEl : rootEl;

    const clone = sourceEl.cloneNode(true);
    nationalPostCleanClone(clone);
    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, nationalPostIsNoiseText);

    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    const detail = fromFull
      ? '.pmd-paywall-full-text 正文块'
      : trimmed ? '.article-content__content-group 试读片段' : '.article-content__content-group 正文块';
    return makeDedicatedResult(siteLabel, detail, blocks, {
      overrides: overrides,
      walled: trimmed,
      walledMessage: trimmed
        ? '当前页面仅包含国家邮报（Postmedia）付费文章的试读片段，完整正文未发送到浏览器；登录或订阅后重新提取可获得全文。'
        : '',
      allowEmpty: trimmed,
      minChars: trimmed ? 0 : 60
    });
  }

  /* --------------------------- Toronto Star ------------------------- */

  function torontoStarIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^With files from\b/i.test(t)) return true;
    if (/^ARTICLE CONTINUES BELOW$/i.test(t)) return true;
    if (/^Read more\b/i.test(t) && t.length < 160) return true;
    if (/^Related\b/i.test(t) && t.length < 120) return true;
    return false;
  }

  function extractTorontoStarStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Toronto Star';
    const picked = pickFirstRoot(doc, [
      '#article-body',
      '#asset-content #article-body',
      '#asset-content .asset-content',
      '#asset-content'
    ], 60);
    if (!picked) return null;

    const rootEl = picked.el;
    const previewCount = safeQueryAll('.subscriber-preview', rootEl).length;
    let subOnlyTextLen = 0;
    safeQueryAll('.subscriber-only', rootEl).forEach(function (box) {
      safeQueryAll('p', box).forEach(function (p) {
        try {
          if (p.closest && p.closest('.inline-asset, .inline-article, .tnt-inline-relcontent, .tncms-region')) return;
        } catch (err) { /* 忽略 */ }
        subOnlyTextLen += cleanInline(rawText(p)).length;
      });
    });
    const trimmed = previewCount > 0 && subOnlyTextLen < 120;

    const clone = rootEl.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '.article-pe-author-detail-container', '.article-pe-billboard-wrapper', '.article-pe-boxad-wrapper',
      '.adLabelWrapperManual', '.tncms-region', '.tncms-block',
      '.inline-article', '.tnt-inline-relcontent', '.tncms-inline-relcontent',
      '.related-sidebar', '.article-pe-video-wrapper', '[class*="video-wrapper"]',
      '.subscriber-hide',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="advert"]', '.ad',
      '[class*="tags"]', '[class*="comment"]', '[class*="byline"]', '[class*="author"]', '[rel="author"]'
    ].join(', '));
    normalizeAsideQuotes(clone);
    convertStrongOnlyParagraphs(clone);

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, torontoStarIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    const detail = trimmed ? '试读片段' : (picked.selector === '#article-body' ? '#article-body 正文块' : '#asset-content 正文块');
    return makeDedicatedResult(siteLabel, detail, blocks, {
      overrides: overrides,
      walled: trimmed,
      walledMessage: trimmed
        ? '当前页面仅包含多伦多星报（Toronto Star）付费文章的试读片段，完整正文未发送到浏览器；登录或订阅后重新提取可获得全文。'
        : '',
      allowEmpty: trimmed,
      minChars: trimmed ? 0 : 60
    });
  }

  /* --------------------------- Sky News UK -------------------------- */

  function skyIsNoiseText(text) {
    const t = cleanInline(text);
    if (!t) return true;
    if (/^(?:Watch|Listen|Read more|Related|Follow Sky News|Subscribe|Download the Sky News app|Get the latest)\b/i.test(t) && t.length < 220) return true;
    if (/^This is a limited version of the story\b/i.test(t)) return true;
    return false;
  }

  function skyConvertImageBlocks(root) {
    safeQueryAll('div, section', root).forEach(function (box) {
      const cls = String(box.className || '');
      const comp = String(box.getAttribute('data-component') || '');
      if (!/(sdc-article-image|image-block|sdc-image)/i.test(cls + ' ' + comp)) return;
      if (/article-body/i.test(cls) || box.tagName === 'FIGURE') return;
      const img = box.querySelector('img');
      if (!img) return;
      if (cleanInline(rawText(box)).length > 700) return;
      const capEl = box.querySelector('figcaption, [class*="caption"], [class*="Caption"]');
      const caption = normalizeCaptionText(capEl ? rawText(capEl) : '');
      const fig = box.ownerDocument.createElement('figure');
      fig.appendChild(img.cloneNode(true));
      if (caption) {
        const fc = box.ownerDocument.createElement('figcaption');
        fc.textContent = caption;
        fig.appendChild(fc);
      }
      if (box.parentNode) box.parentNode.replaceChild(fig, box);
    });
  }

  function extractSkyNewsStructured(doc, baseUrl, rule) {
    const siteLabel = rule && rule.englishName ? rule.englishName : 'Sky News';
    const picked = pickFirstRoot(doc, [
      '.sdc-article-body',
      '[data-component="article-body"]',
      '[class*="sdc-article-body"]',
      '.article-body',
      '.article__body',
      '.story-body',
      '[data-testid="article-body"]'
    ], 60);
    if (!picked) return null;

    const clone = picked.el.cloneNode(true);
    removeMatched(clone, [
      'script', 'style', 'noscript', 'template', 'form', 'button', 'iframe', 'svg', 'canvas', 'audio', 'video',
      'input', 'select', 'textarea',
      '[class*="advert"]', '[id^="ad-"]', '.ad',
      '[class*="related"]', '[class*="Related"]', '[class*="newsletter"]', '[class*="Newsletter"]',
      '[class*="share"]', '[class*="Share"]', '[class*="promo"]', '[class*="Promo"]',
      '[class*="recommend"]', '[class*="tags"]', '[class*="byline"]', '[class*="author"]',
      '[data-component*="video"]', '[data-component*="share"]', '[data-component*="related"]',
      '[data-component*="newsletter"]', '[data-component*="promo"]', '[data-component*="advert"]',
      '[class*="video-player"]', '[class*="sdc-video"]'
    ].join(', '));
    skyConvertImageBlocks(clone);
    normalizeAsideQuotes(clone);
    convertStrongOnlyParagraphs(clone);

    let blocks = extractBlocksFromRoot(clone, baseUrl);
    blocks = filterBlocksByText(blocks, skyIsNoiseText);
    const overrides = {};
    const headline = pickDomText(doc, ['h1'], 400);
    if (headline) overrides.title = headline;
    return makeDedicatedResult(siteLabel, '.sdc-article-body 正文块', blocks, { overrides: overrides });
  }

  /* ================================================================ */
  /* 站点专属 DOM 合并：半岛电视台（纽约客保留 DOM 兜底）                */
  /* ================================================================ */

  /**
   * 半岛电视台的正文被拆成多个 .wysiwyg 块；只取单个最大容器会漏掉其余段落。
   * 纽约客在新版页面中优先使用 __PRELOADED_STATE__ 全文；仅当页面没有内嵌状态时，
   * 才回退到合并多个 .body__inner-container 正文容器。
   */
  function extractCombinedContainers(selectors, doc, baseUrl) {
    function collect(root) {
      const found = [];
      selectors.forEach(function (sel) {
        safeQueryAll(sel, root).forEach(function (el) {
          if (found.indexOf(el) === -1) found.push(el);
        });
      });
      return found;
    }
    const articles = safeQueryAll('article', doc);
    let found = [];
    articles.forEach(function (article) {
      const sub = collect(article);
      if (sub.length > found.length) found = sub;
    });
    if (!found.length) found = collect(doc);
    if (!found.length) return [];
    const top = found.filter(function (el) {
      return !found.some(function (other) { return other !== el && other.contains(el); });
    });
    top.sort(function (a, b) {
      if (a === b) return 0;
      return (a.compareDocumentPosition(b) & 4) ? -1 : 1;
    });
    const blocks = [];
    top.slice(0, 40).forEach(function (el) {
      extractBlocksFromRoot(el, baseUrl).forEach(function (block) { blocks.push(block); });
    });
    return finalizeBlocks(blocks);
  }

  function extractNewYorkerCombined(doc, baseUrl) {
    const blocks = extractCombinedContainers(['.body__inner-container'], doc, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 80) return null;
    return { blocks: blocks, chars: chars, detail: 'The New Yorker · 合并多个 .body__inner-container 正文块' };
  }

  function extractAlJazeeraCombined(doc, baseUrl) {
    const blocks = extractCombinedContainers(['.wysiwyg--all-content', '.wysiwyg'], doc, baseUrl);
    if (!blocks.length) return null;
    const chars = charsOfBlocks(blocks);
    if (chars < 80) return null;
    return { blocks: blocks, chars: chars, detail: 'Al Jazeera · 合并多个 .wysiwyg 正文块' };
  }

  /* ================================================================ */
  /* 站点文本清理（统一提取后的轻量修整）                                 */
  /* ================================================================ */

  function applySiteCleanup(rule, blocks) {
    const id = rule && rule.id;
    if (!id) return blocks;
    function cleanText(text) {
      let t = String(text || '');
      if (id === 'reuters') {
        t = t.replace(/,?\s*opens new tab\b/gi, '');
      } else if (id === 'wsj') {
        t = t.replace(/\s*Copyright\s*©?\s*\d{4}\s+Dow\s+Jones\s*&\s*Company.*?All\s+Rights\s+Reserved\.\s*[0-9a-f]{16,}\s*$/i, '');
      } else if (id === 'aljazeera') {
        t = t.replace(/Published On\s+\d+\s+\w+\s+\d+[\s\S]*?(?:\d{4})/i, '').trim();
        t = t.replace(/Click here to share on social media\s*/gi, '').trim();
      }
      return t;
    }
    const out = [];
    blocks.forEach(function (b) {
      if (!b) return;
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote') {
        const t = cleanText(b.text);
        const compact = cleanInline(t);
        if (id === 'globaltimes' && b.type === 'paragraph' && /^Global Times$/i.test(compact)) return;
        if (!compact) return;
        if (t !== b.text) out.push(Object.assign({}, b, { text: t.trim() }));
        else out.push(b);
      } else if (b.type === 'list' && Array.isArray(b.items)) {
        const items = b.items.map(cleanText).map(cleanInline).filter(Boolean);
        if (!items.length) return;
        out.push(Object.assign({}, b, { items: items }));
      } else {
        out.push(b);
      }
    });
    return out;
  }

  /* ================================================================ */
  /* 主流程                                                            */
  /* ================================================================ */

  /**
   * 各来源提取策略：
   *   - 全部内置站点都使用专属提取器（STRUCTURED_EXTRACTORS / DOM_COMBINERS），
   *     不再进入统一提取引擎，也不会回退到 JSON-LD、内嵌数据、通用 DOM 或摘要兜底；
   *   - 统一提取引擎只保留给未知站点和用户自定义站点。
   */
  const STRUCTURED_EXTRACTORS = {
    economist: extractEconomistStructured,
    scmp: extractScmpStructured,
    theatlantic: extractAtlanticStructured,
    nikkei: extractNikkeiStructured,
    nytimes: extractNytStructured,
    bbc: extractBbcStructured,
    washingtonpost: function (doc, baseUrl, rule) { return extractWashingtonPostStructured(doc, baseUrl, rule); },
    globeandmail: function (doc, baseUrl, rule) { return extractArcStructured(doc, baseUrl, rule); },
    bloomberg: extractBloombergStructured,
    wsj: extractWsjStructured,
    ft: extractFtStructured,
    techcrunch: extractTechCrunchStructured,
    csmonitor: extractCsMonitorStructured,
    thenewyorker: extractNewYorkerStructured,
    abcnewsau: extractAbcStructured,
    smh: extractNineStructured,
    theage: extractNineStructured,
    theaustralian: extractNewsCorpStructured,
    foxnews: extractFoxNewsStructured,
    guardian: extractGuardianStructured,
    reuters: extractReutersStructured,
    apnews: extractApStructured,
    cnbc: extractCnbcStructured,
    afp: extractAfpStructured,
    cgtn: extractCgtnStructured,
    chinadaily: extractChinaDailyStructured,
    globaltimes: extractGlobalTimesStructured,
    cbc: extractCbcStructured,
    nationalpost: extractNationalPostStructured,
    thestar: extractTorontoStarStructured,
    skynewsuk: extractSkyNewsStructured
  };

  const DOM_COMBINERS = {
    thenewyorker: extractNewYorkerCombined,
    aljazeera: extractAlJazeeraCombined
  };

  function extractArticle(customRulesText) {
    const doc = document;
    const url = location.href;
    const host = location.hostname;
    const Shared = window.NewsReaderShared;
    const rule = Shared ? Shared.getSiteRule(host, customRulesText || '') : null;

    const ldInfo = extractJsonLd(doc);
    const meta = extractMetadata(doc, rule, ldInfo.node);
    const structuredExtractor = rule && rule.id ? STRUCTURED_EXTRACTORS[rule.id] : null;
    const structured = structuredExtractor ? structuredExtractor(doc, url, rule, ldInfo) : null;
    if (structured) {
      const overrides = structured.overrides || {};
      if (overrides.title) meta.title = overrides.title;
      if (overrides.description) meta.description = overrides.description;
      if (overrides.section) meta.section = overrides.section;
      if (overrides.publishedAt) meta.publishedAt = overrides.publishedAt;
      if (overrides.byline) meta.byline = overrides.byline;
      if (overrides.heroImage) meta.heroImage = overrides.heroImage;
      if (meta.byline && meta.siteName && meta.byline.toLowerCase() === meta.siteName.toLowerCase()) meta.byline = '';
    }
    const paywallHints = detectPaywallHints(doc, ldInfo.accessibleForFree);

    const sourceCandidates = [];
    const isBuiltInSite = !!(rule && rule.id && !rule.custom);
    const domCombiner = rule && rule.id ? DOM_COMBINERS[rule.id] : null;
    const preferredStructured = structured;
    let preferredDomCandidate = null;
    let best = null;

    if (isBuiltInSite) {
      // 内置新闻站点一律使用专属提取器：结构化解析器 / 专属 DOM 清理 / DOM 合并。
      // 不运行统一提取引擎，也不回退到 JSON-LD、页面内嵌数据、通用 DOM 或摘要。
      if (preferredStructured) {
        const c = preferredStructured.candidate;
        c.paragraphs = c.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
        c.score = Infinity;
        best = c;
      } else if (domCombiner) {
        const combined = domCombiner(doc, url);
        if (combined && combined.blocks && combined.blocks.length && combined.chars >= 120) {
          const combinedSource = {
            source: 'site-dom',
            methodLabel: '站点专属规则',
            methodDetail: combined.detail || (rule ? rule.englishName + ' 正文容器' : '站点选择器'),
            blocks: combined.blocks,
            chars: combined.chars,
            weight: 1.26
          };
          combinedSource.paragraphs = combinedSource.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
          combinedSource.score = Infinity;
          preferredDomCandidate = combinedSource;
          best = combinedSource;
        }
      }
    } else {
      // 统一提取引擎：只用于未知站点与用户自定义规则站点。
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
      if (domCombiner) {
        const combined = domCombiner(doc, url);
        if (combined && combined.blocks && combined.blocks.length && combined.chars >= 120) {
          const combinedSource = {
            source: 'site-dom',
            methodLabel: '站点专属规则',
            methodDetail: combined.detail || (rule ? rule.englishName + ' 正文容器' : '站点选择器'),
            blocks: combined.blocks,
            chars: combined.chars,
            weight: 1.26
          };
          sourceCandidates.push(combinedSource);
          preferredDomCandidate = combinedSource;
        }
      }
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

      sourceCandidates.forEach(function (c) {
        const paragraphs = c.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
        const headings = c.blocks.filter(function (b) { return b.type === 'heading'; }).length;
        c.paragraphs = paragraphs;
        c.score = c.chars * c.weight + Math.min(paragraphs, 60) * 18 + headings * 8;
        if (!best || c.score > best.score) best = c;
      });
      if (preferredStructured) {
        const c = preferredStructured.candidate;
        c.paragraphs = c.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
        c.score = Infinity;
        best = c;
      } else if (preferredDomCandidate && preferredDomCandidate.blocks.length && preferredDomCandidate.chars >= 120 &&
                 !sourceCandidates.some(function (c) {
                   return (c.source === 'embedded-state' || c.source === 'jsonld') && c.chars > preferredDomCandidate.chars * 1.15;
                 })) {
        preferredDomCandidate.paragraphs = preferredDomCandidate.blocks.filter(function (b) { return b.type === 'paragraph'; }).length;
        preferredDomCandidate.score = Infinity;
        best = preferredDomCandidate;
      }
    }

    const warnings = [];
    let blocks = best ? best.blocks : [];
    if (blocks.length && rule) blocks = applySiteCleanup(rule, blocks);
    const chars = charsOfBlocks(blocks);
    const stats = computeStats(blocks);
    const usable = !!best && best.source !== 'meta' && chars >= 120 && blocks.length > 0;

    if (!best || chars < 60) {
      if (structured && structured.walled && structured.walledMessage) {
        warnings.push({ code: 'paywall-hint', text: structured.walledMessage });
      } else {
        warnings.push({ code: 'no-content', text: '未能在此页面定位到文章正文，可能不是文章页，或正文尚未加载完成。' });
      }
    } else if (!usable) {
      warnings.push({ code: 'summary-only', text: '未能定位正文，仅找到页面摘要，内容可能不完整。' });
    }
    // 站点结构化/专属正文未被付费墙截断时，不应因页面上的 Piano 遮罩或短文章而误报“可能不完整”；
    // 经济学人、国家邮报等 walled 状态则照常提示。
    const structuredWalled = !!(structured && structured.walled);
    const walledHintText = structuredWalled && structured.walledMessage ? structured.walledMessage : '';
    const trustedComplete = isBuiltInSite
      ? (!!best && !structuredWalled)
      : (!!preferredStructured && !structuredWalled);
    if (usable) {
      if (walledHintText) {
        warnings.push({ code: 'paywall-hint', text: walledHintText });
      } else if (paywallHints.length && chars < 1600 && !trustedComplete) {
        warnings.push({
          code: 'paywall-hint',
          text: '页面检测到付费墙或订阅提示，提取到的正文可能不完整。'
        });
      }
      if ((chars < 280 || stats.paragraphs < 2) && !(trustedComplete && chars >= 120)) {
        warnings.push({ code: 'short-content', text: '正文内容较短，可能只提取到了导语或摘要。' });
      }
    }

    let confidence = 'low';
    if (usable) {
      if (structuredWalled) confidence = 'low';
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
