/*
 * 阅页 · 页面展开脚本
 *
 * 针对「软付费墙」：正文其实已经随页面下发，只是被遮罩层、渐隐、模糊、
 * max-height 截断或滚动锁定挡住。本脚本只在当前页面内做样式与 DOM 修复：
 *   - 隐藏付费墙 / 订阅弹窗与背景遮罩
 *   - 解除 html / body 的滚动锁定
 *   - 恢复正文区域的高度、透明度、模糊与隐藏属性
 *   - 在页面底部显示一个轻量提示条，可一键进入阅读视图
 * 如果服务器根本没有下发剩余正文（硬付费墙），本脚本无法凭空补全。
 */
(function () {
  'use strict';

  if (window.__newsReaderUnlock) return;

  const HOST_ID = 'newsreader-toast-host';

  const OVERLAY_WORDS_RE = /\b(paywall|regwall|registration wall|piano|tp modal|tp backdrop|tp iframe|poool|premium wall|meter wall|metered wall|subscribe modal|subscription modal|subscribe overlay|subscription overlay|subscribe wall|subscription wall|subscribe popup|subscription popup|paywall gate|offer overlay|offer modal|login wall|signin wall|sign in wall|login modal|signin modal|sign in modal|subscribe dialog|subscription dialog|modal backdrop|dialog backdrop|registration modal|register modal|subscribe prompt|subscription prompt)\b/i;

  const PAYWALL_COPY_RE = /(subscribe|subscription|sign in|sign up|log in|register|already a subscriber|free trial|become a member|unlock|继续阅读|订阅|登录|注册|开通会员|付费)/i;

  const LOCK_CLASS_RE = /(^|[-_])(locked|no-?scroll|scroll-?lock(?:ed)?|modal-?open|nav-?open|menu-?open|overflow-?hidden|overflow-?lock|paywall(?:-?active)?|regwall(?:-?active)?)([-_]|$)/i;

  const ROOT_CLASS_RE = /(^|[-_])(faded?|fade-?out|blur|blurred|truncated|collapsed|locked|is-?locked|paywalled|paywall-?content|regwall-?content|subscriber-?only|hidden|invisible|teaser|preview-?only)([-_]|$)/i;

  const CONTENT_SKIP_RE = /\b(newsletter|subscribe|subscription|signup|sign up|promo|promotion|advert|advertisement|sponsor|sponsored|related|recommended|share|social|comment|comments|outbrain|taboola|cookie|consent|login|signin|sign in|register|registration|nav|menu|footer|header|form|button|dialog|modal|paywall|regwall|piano)\b/i;

  const COMMON_ROOT_SELECTORS = [
    '[data-qa="ContentBody-ContentBodyContainer"]',
    'section[name="articleBody"]',
    'section.meteredContent',
    '#content-gate',
    '.body__inner-container',
    '.wysiwyg--all-content',
    '[data-component="ArticleBody"]',
    '[data-component="article-body"]',
    '[class*="ArticleBody_root__"]',
    '[class*="ArticleLayout_article"]',
    'article[id="main-article"]',
    '[data-testid="ArticleBody"]',
    '[data-testid="article-body"]',
    '[data-qa="ArticleBody"]',
    '[itemprop="articleBody"]',
    '.article-body',
    '.article__body',
    '.articleBody',
    '.article-content',
    '.article__content',
    '.articleBody-articleBody',
    '.story-body',
    '.story-content',
    '.content-body',
    '.post-content',
    '.entry-content',
    '.RichTextStoryBody',
    'article'
  ];

  function safeQueryAll(selector, root) {
    try {
      return Array.from((root || document).querySelectorAll(selector));
    } catch (err) {
      return [];
    }
  }

  function attrWords(el) {
    const parts = [
      el.getAttribute('class'),
      el.id,
      el.getAttribute('data-testid'),
      el.getAttribute('data-component'),
      el.getAttribute('data-qa'),
      el.getAttribute('data-module'),
      el.getAttribute('role')
    ];
    return parts
      .filter(Boolean)
      .join(' ')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** 只统计可见文本节点的长度，忽略 style / script / template 等不可见内容。 */
  function textLength(el) {
    if (!el) return 0;
    let total = 0;
    (function walk(node) {
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) {
          total += String(child.nodeValue || '').replace(/\s+/g, ' ').trim().length;
        } else if (child.nodeType === 1) {
          const tag = child.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'NOSCRIPT' || tag === 'SVG') continue;
          walk(child);
        }
      }
    })(el);
    return total;
  }

  function hideElement(el) {
    if (!el || el === document.documentElement || el === document.body) return false;
    if (el.id === HOST_ID) return false;
    if (el.getAttribute('data-newsreader-hidden') === '1') return false;
    el.style.setProperty('display', 'none', 'important');
    el.setAttribute('data-newsreader-hidden', '1');
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* 1. 解除滚动锁定                                                   */
  /* ---------------------------------------------------------------- */

  function unlockScroll() {
    const targets = [document.documentElement, document.body].filter(Boolean);
    targets.forEach(function (el) {
      if (el.classList) {
        Array.from(el.classList).forEach(function (cls) {
          if (LOCK_CLASS_RE.test(cls)) el.classList.remove(cls);
        });
      }
      ['overflow', 'overflow-x', 'overflow-y', 'height', 'max-height', 'top', 'touch-action'].forEach(function (prop) {
        el.style.removeProperty(prop);
      });
    });

    const html = document.documentElement;
    const body = document.body;
    if (html) {
      html.style.setProperty('overflow-x', 'visible', 'important');
      html.style.setProperty('overflow-y', 'auto', 'important');
      html.style.setProperty('height', 'auto', 'important');
      html.style.setProperty('max-height', 'none', 'important');
    }
    if (body) {
      body.style.setProperty('overflow-x', 'visible', 'important');
      body.style.setProperty('overflow-y', 'visible', 'important');
      body.style.setProperty('height', 'auto', 'important');
      body.style.setProperty('max-height', 'none', 'important');
      body.style.setProperty('position', 'static', 'important');
      body.style.setProperty('touch-action', 'auto', 'important');
    }
  }

  /* ---------------------------------------------------------------- */
  /* 2. 隐藏遮罩与付费墙弹窗                                           */
  /* ---------------------------------------------------------------- */

  function hideOverlays() {
    let hidden = 0;
    const viewportW = window.innerWidth || 1;
    const viewportH = window.innerHeight || 1;

    // 2.1 已知付费墙供应商的常见容器
    const vendorSelectors = [
      '#piano-modal', '.tp-modal', '.tp-backdrop', '.tp-iframe-wrapper',
      '[class*="tp-modal"]', '[class*="tp-backdrop"]', '[class*="piano-offer"]',
      '#poool-widget', '.poool-widget', '[id^="piano"]'
    ];
    vendorSelectors.forEach(function (sel) {
      safeQueryAll(sel).forEach(function (el) {
        if (el.id === HOST_ID) return;
        if (textLength(el) > 1200) return;
        if (hideElement(el)) hidden += 1;
      });
    });

    // 2.2 按类名 / ID / 角色识别的弹窗与遮罩。
    // 付费墙弹窗通常由脚本追加到 body 末尾，因此从后往前扫描，避免被超长页面的前部节点耗尽预算。
    const candidates = safeQueryAll('[class], [id], [data-testid], [data-component], [role="dialog"], [aria-modal="true"]');
    const minIndex = Math.max(0, candidates.length - 12000);
    for (let i = candidates.length - 1; i >= minIndex && hidden < 40; i -= 1) {
      const el = candidates[i];
      if (el === document.documentElement || el === document.body) continue;
      if (el.id === HOST_ID || el.hasAttribute('data-newsreader-hidden')) continue;

      const words = attrWords(el);
      const role = (el.getAttribute('role') || '').toLowerCase();
      const isDialog = role === 'dialog' || role === 'alertdialog' || el.getAttribute('aria-modal') === 'true';
      const namedOverlay = words && OVERLAY_WORDS_RE.test(words);
      if (!namedOverlay && !isDialog) continue;

      let style;
      try {
        style = window.getComputedStyle(el);
      } catch (err) {
        continue;
      }
      if (!style || style.display === 'none' || style.visibility === 'hidden') continue;

      const len = textLength(el);
      // 长篇正文容器（例如 class="paywall-content" 的文章外层）不要隐藏
      if (len > 900) continue;
      if (el.querySelector && el.querySelector('article, [itemprop="articleBody"], [data-component="ArticleBody"], .article-body')) {
        if (len > 500) continue;
      }

      const position = style.position;
      let rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      try {
        rect = el.getBoundingClientRect();
      } catch (err) { /* 忽略 */ }
      const overlapW = Math.max(0, Math.min(rect.right, viewportW) - Math.max(rect.left, 0));
      const overlapH = Math.max(0, Math.min(rect.bottom, viewportH) - Math.max(rect.top, 0));
      const coverage = (overlapW * overlapH) / (viewportW * viewportH);
      const zIndex = parseInt(style.zIndex, 10) || 0;

      let shouldHide = false;
      if (namedOverlay) {
        if (position === 'fixed' || position === 'sticky' || isDialog || zIndex >= 50 || coverage >= 0.25) shouldHide = true;
        // 名字明确是遮罩/弹窗，即使当前没有布局尺寸
        if (!shouldHide && /(backdrop|overlay|modal|popup|dialog|gate)/i.test(words)) shouldHide = true;
        // 文章中间的内联注册墙/订阅墙（如经济学人的 #tp-regwall）通常不是 fixed 定位，
        // 只要文本不长且不是 paywall-content 之类的正文容器，也一并隐藏
        const contentWrapper = /(paywall|regwall)/i.test(words) && /(content|body|article|text)/i.test(words);
        const inlineWall = !contentWrapper && len > 0 && len < 700 &&
          /\b(regwall|paywall|piano|tp modal|tp backdrop|poool|login wall|signin wall|subscribe wall|subscription wall|premium wall)\b/i.test(words);
        if (!shouldHide && inlineWall) shouldHide = true;
      } else if (isDialog) {
        // 通用对话框：只有文本像是在要求订阅 / 登录时才隐藏
        const copy = String(el.textContent || '').slice(0, 1500);
        if (PAYWALL_COPY_RE.test(copy)) shouldHide = true;
      }

      if (shouldHide && hideElement(el)) hidden += 1;
    }

    // 2.3 页面内没有明确命名的固定底部订阅条
    const fixedBars = safeQueryAll('body > div, body > aside, body > section, body > footer');
    fixedBars.slice(0, 40).forEach(function (el) {
      if (hidden >= 46) return;
      if (el.id === HOST_ID || el.hasAttribute('data-newsreader-hidden')) return;
      let style;
      try {
        style = window.getComputedStyle(el);
      } catch (err) {
        return;
      }
      if (!style || style.position !== 'fixed') return;
      const len = textLength(el);
      if (len < 8 || len > 320) return;
      const copy = String(el.textContent || '');
      if (PAYWALL_COPY_RE.test(copy) && /(subscribe|subscription|sign in|register|unlock|continue reading|订阅|登录|注册|开通会员)/i.test(copy)) {
        if (hideElement(el)) hidden += 1;
      }
    });

    return hidden;
  }

  /* ---------------------------------------------------------------- */
  /* 3. 展开正文区域                                                   */
  /* ---------------------------------------------------------------- */

  const REVEAL_PROPS = [
    ['max-height', 'none'],
    ['overflow', 'visible'],
    ['overflow-y', 'visible'],
    ['opacity', '1'],
    ['filter', 'none'],
    ['-webkit-filter', 'none'],
    ['visibility', 'visible'],
    ['clip-path', 'none'],
    ['-webkit-mask-image', 'none'],
    ['mask-image', 'none'],
    ['-webkit-line-clamp', 'none'],
    ['height', 'auto'],
    ['pointer-events', 'auto'],
    ['user-select', 'text'],
    ['-webkit-user-select', 'text']
  ];

  function revealStyles(el) {
    REVEAL_PROPS.forEach(function (pair) {
      el.style.setProperty(pair[0], pair[1], 'important');
    });
  }

  function cleanRootClasses(el) {
    if (!el.classList) return;
    Array.from(el.classList).forEach(function (cls) {
      if (ROOT_CLASS_RE.test(cls)) el.classList.remove(cls);
    });
  }

  function revealRoot(root) {
    let changed = false;
    const before = root.style.getPropertyValue('max-height') + '|' + root.style.getPropertyValue('overflow') + '|' + root.className;

    root.removeAttribute('hidden');
    root.removeAttribute('inert');
    root.removeAttribute('aria-hidden');
    cleanRootClasses(root);
    revealStyles(root);

    // 向上检查带「付费墙 / 锁定 / 隐藏」语义的外层容器
    let parent = root.parentElement;
    let steps = 0;
    while (parent && parent !== document.body && parent !== document.documentElement && steps < 8) {
      const words = attrWords(parent);
      if (/\b(paywall|regwall|subscriber|premium|locked|faded|truncated|blurred|hidden|collapsed|teaser|preview only)\b/i.test(words)) {
        parent.removeAttribute('hidden');
        parent.removeAttribute('inert');
        parent.removeAttribute('aria-hidden');
        revealStyles(parent);
        changed = true;
      }
      parent = parent.parentElement;
      steps += 1;
    }

    const after = root.style.getPropertyValue('max-height') + '|' + root.style.getPropertyValue('overflow') + '|' + root.className;
    if (before !== after) changed = true;

    // 3.1 隐藏的正文片段（hidden / display:none / aria-hidden / inert）
    const hiddenSelector = '[hidden], [inert], [aria-hidden="true"], [style*="display: none" i], [style*="display:none" i], [style*="visibility: hidden" i]';
    const hiddenEls = safeQueryAll(hiddenSelector, root).slice(0, 80);
    hiddenEls.forEach(function (el) {
      if (el.id === HOST_ID) return;
      // 已被 hideOverlays 隐藏的付费墙/遮罩不能再当成“被藏起来的正文”恢复显示
      if (el.getAttribute('data-newsreader-hidden') === '1') return;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'FORM' || tag === 'BUTTON' || tag === 'NAV' || tag === 'ASIDE' || tag === 'FOOTER' || tag === 'HEADER') return;
      const words = attrWords(el);
      if (words && CONTENT_SKIP_RE.test(words)) return;
      const len = textLength(el);
      if (len < 80) return;
      el.removeAttribute('hidden');
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
      el.style.setProperty('display', tag === 'SPAN' ? 'inline' : 'block', 'important');
      el.style.setProperty('visibility', 'visible', 'important');
      el.style.setProperty('opacity', '1', 'important');
      changed = true;
    });

    // 3.2 正文中的订阅提示小块
    safeQueryAll('[class*="paywall" i], [class*="regwall" i], [class*="subscribe" i]', root).slice(0, 20).forEach(function (el) {
      if (el.id === HOST_ID) return;
      if (el.hasAttribute('data-newsreader-hidden')) return;
      const len = textLength(el);
      if (len > 0 && len < 260 && !el.querySelector('article')) {
        if (hideElement(el)) changed = true;
      }
    });

    // 3.3 底部渐隐 / 遮罩层
    safeQueryAll('[class*="fade" i], [class*="gradient" i], [class*="blur" i], [class*="mask" i], [class*="scrim" i]', root).slice(0, 40).forEach(function (el) {
      if (el.id === HOST_ID || el.hasAttribute('data-newsreader-hidden')) return;
      const words = attrWords(el);
      if (!words || !/\b(fade|faded|fade out|gradient|blur|blurred|mask|overlay|scrim|shadow)\b/i.test(words)) return;
      const len = textLength(el);
      if (len >= 120) {
        // 可能是一个被渐隐 / 截断的正文容器：完整恢复高度、透明度与清晰度
        revealStyles(el);
        changed = true;
        return;
      }
      if (hideElement(el)) changed = true;
    });

    return changed;
  }

  function revealArticle() {
    const Shared = window.NewsReaderShared;
    let rule = null;
    try {
      rule = Shared ? Shared.getSiteRule(location.hostname, currentRulesText || '') : null;
    } catch (err) {
      rule = null;
    }

    const selectors = [];
    if (rule && Array.isArray(rule.selectors)) selectors.push.apply(selectors, rule.selectors);
    selectors.push.apply(selectors, COMMON_ROOT_SELECTORS);

    const roots = [];
    const seen = new Set();
    for (let i = 0; i < selectors.length && roots.length < 8; i += 1) {
      const els = safeQueryAll(selectors[i]).slice(0, 3);
      for (let j = 0; j < els.length && roots.length < 8; j += 1) {
        const el = els[j];
        if (seen.has(el)) continue;
        if (el.closest && el.closest('nav, aside, footer, header.site-header')) continue;
        const len = textLength(el);
        if (len < (i < (rule && rule.selectors ? rule.selectors.length : 0) ? 40 : 180)) continue;
        seen.add(el);
        roots.push(el);
      }
    }

    let revealed = 0;
    roots.forEach(function (root) {
      if (revealRoot(root)) revealed += 1;
    });
    return revealed;
  }

  /* ---------------------------------------------------------------- */
  /* 4. 页面底部提示条（Shadow DOM 隔离样式）                          */
  /* ---------------------------------------------------------------- */

  let currentRulesText = '';
  let toastTimer = 0;

  function showToast(summary) {
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('left', '0', 'important');
    host.style.setProperty('right', '0', 'important');
    host.style.setProperty('bottom', '0', 'important');
    host.style.setProperty('z-index', '2147483647', 'important');
    host.style.setProperty('pointer-events', 'none', 'important');
    host.style.setProperty('display', 'block', 'important');

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = [
      '<style>',
      '.wrap{position:fixed;left:0;right:0;bottom:22px;display:flex;justify-content:center;padding:0 14px;pointer-events:none;font-family:"Georgia","Microsoft YaHei","PingFang SC",sans-serif;z-index:2147483647;}',
      '.toast{pointer-events:auto;display:flex;align-items:center;gap:12px;background:#141b29;color:#f6f1e6;border-radius:14px;padding:10px 10px 10px 13px;box-shadow:0 18px 48px rgba(8,12,20,.38),inset 0 0 0 1px rgba(255,255,255,.08);max-width:660px;width:max-content;animation:nr-rise .28s cubic-bezier(.2,.8,.2,1);}',
      '.mark{width:30px;height:30px;border-radius:9px;background:#c1502e;display:flex;align-items:center;justify-content:center;flex:none;}',
      '.mark svg{display:block;width:17px;height:17px;}',
      '.copy{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.copy strong{font-size:13px;font-weight:650;letter-spacing:.01em;white-space:nowrap;line-height:1.3;}',
      '.copy span{font-size:11.5px;color:#aeb4bf;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.35;}',
      '.primary{appearance:none;border:0;background:#f6f1e6;color:#172033;font-weight:650;font-size:12.5px;padding:8px 12px;border-radius:9px;cursor:pointer;white-space:nowrap;font-family:inherit;line-height:1.2;transition:background .15s,transform .15s;}',
      '.primary:hover{background:#fff;transform:translateY(-1px);}',
      '.primary:disabled{opacity:.65;cursor:default;transform:none;}',
      '.close{appearance:none;border:0;background:transparent;color:#8a92a0;font-size:20px;line-height:1;width:28px;height:28px;border-radius:8px;cursor:pointer;flex:none;font-family:inherit;padding:0;}',
      '.close:hover{background:rgba(255,255,255,.08);color:#fff;}',
      '@media (max-width:560px){.copy span{display:none;}.toast{gap:8px;padding:8px 8px 8px 10px;}}',
      '@keyframes nr-rise{from{opacity:0;transform:translateY(14px) scale(.98);}to{opacity:1;transform:none;}}',
      '</style>',
      '<div class="wrap">',
      '  <div class="toast" role="status" aria-live="polite">',
      '    <span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff7ec" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h10.5a2 2 0 0 1 2 2V20l-5.25-2.8L7 20V6.5a2 2 0 0 1 2-2Z" transform="translate(1.5 -1)"/><path d="M8.5 9.5h7M8.5 13h4.5" transform="translate(1.5 -1)"/></svg></span>',
      '    <div class="copy"><strong>已展开页面正文</strong><span class="sub"></span></div>',
      '    <button class="primary" type="button">打开阅读视图</button>',
      '    <button class="close" type="button" aria-label="关闭提示">×</button>',
      '  </div>',
      '</div>'
    ].join('');

    const sub = shadow.querySelector('.sub');
    sub.textContent = summary || '遮罩已隐藏，滚动已恢复';

    const primary = shadow.querySelector('.primary');
    const close = shadow.querySelector('.close');

    primary.addEventListener('click', async function () {
      primary.disabled = true;
      primary.textContent = '正在提取…';
      try {
        if (typeof window.__newsReaderExtract !== 'function') throw new Error('extractor-missing');
        const article = window.__newsReaderExtract(currentRulesText);
        if (!article || !Array.isArray(article.blocks) || !article.blocks.length) {
          primary.disabled = false;
          primary.textContent = '重试提取';
          sub.textContent = '仍未找到正文，请等页面加载完成后重试';
          return;
        }
        const response = await chrome.runtime.sendMessage({ type: 'OPEN_READER', article: article });
        if (!response || !response.ok) throw new Error((response && response.error) || 'open-failed');
        host.remove();
      } catch (err) {
        primary.disabled = false;
        primary.textContent = '重试';
        sub.textContent = '无法打开阅读视图，请通过插件图标重试';
      }
    });

    close.addEventListener('click', function () {
      window.clearTimeout(toastTimer);
      host.remove();
    });

    function scheduleDismiss(ms) {
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () {
        host.remove();
      }, ms);
    }

    shadow.querySelector('.wrap').addEventListener('mouseenter', function () {
      window.clearTimeout(toastTimer);
    });
    shadow.querySelector('.wrap').addEventListener('mouseleave', function () {
      scheduleDismiss(8000);
    });

    (document.body || document.documentElement).appendChild(host);
    scheduleDismiss(20000);
  }

  /* ---------------------------------------------------------------- */
  /* 入口                                                              */
  /* ---------------------------------------------------------------- */

  function unlockPage(customRulesText) {
    currentRulesText = typeof customRulesText === 'string' ? customRulesText : '';
    unlockScroll();
    const overlaysHidden = hideOverlays();
    const rootsRevealed = revealArticle();

    const parts = [];
    if (overlaysHidden > 0) parts.push('已隐藏 ' + overlaysHidden + ' 个遮挡层');
    if (rootsRevealed > 0) parts.push('已恢复 ' + rootsRevealed + ' 个正文区域');
    const summary = parts.length ? parts.join('，') : '已解除滚动锁定与样式限制';
    showToast(summary);

    return {
      overlaysHidden: overlaysHidden,
      rootsRevealed: rootsRevealed,
      scrollUnlocked: true,
      summary: summary
    };
  }

  window.__newsReaderUnlock = unlockPage;
})();
