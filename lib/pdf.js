/*
 * 阅页 · PDF 导出
 * 纯本地生成：把阅读视图中的文章按 A4 分页排版后用 Canvas 绘制为页面图像，
 * 再组装成 PDF 文件（DCTDecode / JPEG 页面）。
 * 不依赖网络与第三方库，也不需要额外扩展权限。
 */
(function (global) {
  'use strict';

  const PAGE = Object.freeze({
    width: 794,
    height: 1123,
    marginX: 64,
    marginTop: 58,
    marginBottom: 78,
    scale: 2,
    ptWidth: 595.28,
    ptHeight: 841.89
  });

  /* ================================================================ */
  /* 纯函数：文本换行与 PDF 组装                                       */
  /* ================================================================ */

  const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

  function tokenizeLine(text) {
    const tokens = [];
    const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === ' ') {
        tokens.push(' ');
        i += 1;
      } else if (CJK_RE.test(ch)) {
        tokens.push(ch);
        i += 1;
      } else {
        let j = i + 1;
        while (j < s.length && s[j] !== ' ' && !CJK_RE.test(s[j])) j += 1;
        tokens.push(s.slice(i, j));
        i = j;
      }
    }
    return tokens;
  }

  function splitLongToken(token, maxWidth, measure) {
    const chunks = [];
    let chunk = '';
    const chars = Array.from(token);
    for (let i = 0; i < chars.length; i += 1) {
      const next = chunk + chars[i];
      if (chunk && measure(next) > maxWidth) {
        chunks.push(chunk);
        chunk = chars[i];
      } else {
        chunk = next;
      }
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  }

  /**
   * 按宽度把文本拆成多行。支持中英文混排：拉丁单词整体换行，
   * 中文逐字换行，超长单词（如 URL）按字符拆分。
   * @param {string} text
   * @param {number} maxWidth
   * @param {(text:string)=>number} measure
   * @returns {string[]}
   */
  function wrapText(text, maxWidth, measure) {
    const lines = [];
    const paragraphs = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    paragraphs.forEach(function (paragraph) {
      const tokens = tokenizeLine(paragraph);
      if (!tokens.length) return;
      let line = '';
      function flushLine() {
        const trimmed = line.replace(/\s+$/, '');
        if (trimmed) lines.push(trimmed);
        line = '';
      }
      tokens.forEach(function (token) {
        if (token === ' ') {
          if (line && !/\s$/.test(line)) line += ' ';
          return;
        }
        if (!line) {
          if (measure(token) > maxWidth) {
            const chunks = splitLongToken(token, maxWidth, measure);
            for (let i = 0; i < chunks.length - 1; i += 1) lines.push(chunks[i]);
            line = chunks[chunks.length - 1] || '';
          } else {
            line = token;
          }
          return;
        }
        const candidate = line + token;
        if (measure(candidate) <= maxWidth) {
          line = candidate;
          return;
        }
        flushLine();
        if (measure(token) > maxWidth) {
          const chunks = splitLongToken(token, maxWidth, measure);
          for (let i = 0; i < chunks.length - 1; i += 1) lines.push(chunks[i]);
          line = chunks[chunks.length - 1] || '';
        } else {
          line = token;
        }
      });
      flushLine();
    });
    return lines;
  }

  function truncateText(text, maxWidth, measure) {
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    if (measure(raw) <= maxWidth) return raw;
    const ellipsis = '…';
    const chars = Array.from(raw);
    let out = '';
    for (let i = 0; i < chars.length; i += 1) {
      const next = out + chars[i];
      if (measure(next + ellipsis) > maxWidth) break;
      out = next;
    }
    return out ? out + ellipsis : ellipsis;
  }

  function utf16Hex(str) {
    const s = String(str == null ? '' : str);
    let out = 'FEFF';
    for (let i = 0; i < s.length; i += 1) {
      out += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    }
    return out;
  }

  /**
   * 把若干张整页 JPEG 图像组装成 PDF 1.4 文件。
   * @param {Array<{jpeg: Uint8Array, width: number, height: number}>} pages
   * @param {{title?: string, pageWidth?: number, pageHeight?: number}} [options]
   * @returns {Uint8Array}
   */
  function buildPdfFromJpegs(pages, options) {
    const list = (Array.isArray(pages) ? pages : []).filter(function (page) {
      return page && page.jpeg && page.jpeg.length;
    });
    if (!list.length) throw new Error('没有可写入 PDF 的页面');
    const opts = options || {};
    const pageW = Number(opts.pageWidth) || PAGE.ptWidth;
    const pageH = Number(opts.pageHeight) || PAGE.ptHeight;
    const pageWText = pageW.toFixed(2);
    const pageHText = pageH.toFixed(2);
    const encoder = new TextEncoder();
    const chunks = [];
    let offset = 0;

    function pushBytes(bytes) {
      chunks.push(bytes);
      offset += bytes.length;
    }
    function writeAscii(str) {
      pushBytes(encoder.encode(str));
    }

    const totalObjects = 3 + list.length * 3;
    const offsets = new Array(totalObjects + 1).fill(0);

    function beginObject(id) {
      offsets[id] = offset;
      writeAscii(id + ' 0 obj\n');
    }
    function endObject() {
      writeAscii('endobj\n');
    }

    // PDF 文件头（含二进制标记注释）
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

    // 1: Catalog
    beginObject(1);
    writeAscii('<< /Type /Catalog /Pages 2 0 R >>\n');
    endObject();

    // 2: Pages
    const pageIds = [];
    for (let i = 0; i < list.length; i += 1) pageIds.push((4 + i * 3) + ' 0 R');
    beginObject(2);
    writeAscii('<< /Type /Pages /Kids [' + pageIds.join(' ') + '] /Count ' + list.length + ' >>\n');
    endObject();

    // 3: Info
    const title = String(opts.title || '阅页文章');
    beginObject(3);
    writeAscii('<< /Title <' + utf16Hex(title) + '> /Producer (Yueye Reader) /Creator (Yueye Reader) >>\n');
    endObject();

    list.forEach(function (page, index) {
      const pageId = 4 + index * 3;
      const imageId = pageId + 1;
      const contentId = pageId + 2;
      const width = Math.max(1, Math.round(Number(page.width) || 1));
      const height = Math.max(1, Math.round(Number(page.height) || 1));
      const jpeg = page.jpeg;

      // 页面对象
      beginObject(pageId);
      writeAscii(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageWText + ' ' + pageHText + '] ' +
        '/Resources << /XObject << /Im0 ' + imageId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>\n'
      );
      endObject();

      // 页面图像（DCTDecode 即 JPEG 数据）
      beginObject(imageId);
      writeAscii(
        '<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'
      );
      pushBytes(jpeg);
      writeAscii('\nendstream\n');
      endObject();

      // 页面内容流：把图像铺满整页
      const content = 'q\n' + pageWText + ' 0 0 ' + pageHText + ' 0 0 cm\n/Im0 Do\nQ\n';
      const contentBytes = encoder.encode(content);
      beginObject(contentId);
      writeAscii('<< /Length ' + contentBytes.length + ' >>\nstream\n');
      pushBytes(contentBytes);
      writeAscii('endstream\n');
      endObject();

    });

    // 交叉引用表
    const xrefOffset = offset;
    let xref = 'xref\n0 ' + (totalObjects + 1) + '\n';
    xref += '0000000000 65535 f \n';
    for (let id = 1; id <= totalObjects; id += 1) {
      xref += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
    }
    writeAscii(xref);
    writeAscii(
      'trailer\n<< /Size ' + (totalObjects + 1) + ' /Root 1 0 R /Info 3 0 R >>\n' +
      'startxref\n' + xrefOffset + '\n%%EOF\n'
    );

    const out = new Uint8Array(offset);
    let cursor = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      out.set(chunks[i], cursor);
      cursor += chunks[i].length;
    }
    return out;
  }

  /* ================================================================ */
  /* 画布排版与渲染                                                    */
  /* ================================================================ */

  function cleanText(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }

  function safeHttpUrl(value) {
    const raw = cleanText(value);
    if (!raw || !/^https?:\/\//i.test(raw)) return '';
    try {
      const url = new URL(raw);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (err) {
      return '';
    }
  }

  function displayStack() {
    return '"Georgia", "Microsoft YaHei", "PingFang SC", "Noto Serif SC", "Noto Sans SC", serif';
  }

  function bodyStack(fontFamily) {
    const Shared = global.NewsReaderShared;
    if (Shared && typeof Shared.fontStack === 'function') {
      try {
        const stack = Shared.fontStack(fontFamily);
        if (stack) return stack;
      } catch (err) {
        /* 使用默认字体栈 */
      }
    }
    return displayStack();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fill();
  }

  function loadImageForPdf(src, timeoutMs) {
    return new Promise(function (resolve) {
      if (!src || typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      let settled = false;
      const timer = setTimeout(function () { finish(null); }, timeoutMs || 8000);
      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        resolve(value);
      }
      img.onload = function () {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        finish(w > 0 && h > 0 ? img : null);
      };
      img.onerror = function () { finish(null); };
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.src = src;
    });
  }

  function createLayout(article, options, images) {
    const Shared = global.NewsReaderShared;
    const Format = global.NewsReaderFormat;
    const scale = PAGE.scale;
    const bodyFamily = bodyStack(options.fontFamily);
    const headFamily = displayStack();
    const contentLeft = PAGE.marginX;
    const contentRight = PAGE.width - PAGE.marginX;
    const contentWidth = contentRight - contentLeft;
    const contentBottom = PAGE.height - PAGE.marginBottom;

    const pages = [];
    let ctx = null;
    let cursorY = PAGE.marginTop;
    const stats = { imageCount: 0, skippedImages: 0 };

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = 8;
    measureCanvas.height = 8;
    const measureCtx = measureCanvas.getContext('2d');

    function font(size, weight, family) {
      return (weight || 400) + ' ' + size + 'px ' + (family || bodyFamily);
    }

    function textWidth(text, fontStr) {
      measureCtx.font = fontStr;
      return measureCtx.measureText(text).width;
    }

    function wrap(text, maxWidth, fontStr) {
      return wrapText(text, maxWidth, function (line) {
        return textWidth(line, fontStr);
      });
    }

    function newPage() {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(PAGE.width * scale);
      canvas.height = Math.round(PAGE.height * scale);
      const c = canvas.getContext('2d');
      if (!c) throw new Error('无法初始化画布');
      c.scale(scale, scale);
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, PAGE.width, PAGE.height);
      c.textBaseline = 'middle';
      c.textAlign = 'left';
      pages.push({ canvas: canvas, ctx: c });
      ctx = c;
      cursorY = PAGE.marginTop;
    }

    function ensureSpace(height) {
      if (cursorY + height > contentBottom && cursorY > PAGE.marginTop) newPage();
    }

    function drawTextBlock(text, style) {
      const fontStr = font(style.size, style.weight || 400, style.family);
      const lines = wrap(text, style.width || contentWidth, fontStr);
      if (!lines.length) return;
      const lineH = style.lineHeight || Math.round(style.size * 1.7);
      const x = style.x != null ? style.x : contentLeft;
      const color = style.color || '#1f2733';
      if (style.spaceBefore) cursorY += style.spaceBefore;
      const keep = style.keepLines || 1;
      ensureSpace(Math.min(lines.length, keep) * lineH);
      for (let i = 0; i < lines.length; i += 1) {
        if (cursorY + lineH > contentBottom) newPage();
        ctx.font = fontStr;
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(lines[i], x, cursorY + lineH / 2);
        cursorY += lineH;
      }
      if (style.spaceAfter) cursorY += style.spaceAfter;
    }

    function drawParagraph(text) {
      drawTextBlock(text, {
        size: 15.5,
        weight: 400,
        lineHeight: 27,
        color: '#1f2733',
        spaceAfter: 15
      });
    }

    function drawHeading(text, level) {
      const size = level === 3 ? 19 : 23;
      drawTextBlock(text, {
        size: size,
        weight: 700,
        family: headFamily,
        lineHeight: Math.round(size * 1.36),
        color: '#172033',
        spaceBefore: level === 3 ? 14 : 20,
        spaceAfter: 8,
        keepLines: 2
      });
    }

    function drawBoxedText(text, style) {
      const fontStr = style.font;
      const padTop = style.padTop != null ? style.padTop : 12;
      const padBottom = style.padBottom != null ? style.padBottom : 12;
      const padRight = style.padRight != null ? style.padRight : 16;
      const barWidth = style.barWidth != null ? style.barWidth : 3;
      const indent = style.indent != null ? style.indent : 18;
      const lines = wrap(text, contentWidth - indent - padRight, fontStr);
      if (!lines.length) return;
      const lineH = style.lineHeight;
      if (style.spaceBefore) cursorY += style.spaceBefore;
      let remaining = lines;
      while (remaining.length) {
        const available = contentBottom - cursorY;
        const maxLines = Math.floor((available - padTop - padBottom) / lineH);
        if (maxLines < 1) {
          newPage();
          continue;
        }
        const chunk = remaining.slice(0, maxLines);
        const rest = remaining.slice(maxLines);
        const boxH = chunk.length * lineH + padTop + padBottom;
        ctx.fillStyle = style.bg;
        fillRoundRect(ctx, contentLeft, cursorY, contentWidth, boxH, 6);
        ctx.fillStyle = style.bar;
        ctx.fillRect(contentLeft, cursorY, barWidth, boxH);
        ctx.font = fontStr;
        ctx.fillStyle = style.color;
        ctx.textAlign = 'left';
        for (let i = 0; i < chunk.length; i += 1) {
          ctx.fillText(chunk[i], contentLeft + indent, cursorY + padTop + lineH / 2 + i * lineH);
        }
        cursorY += boxH;
        remaining = rest;
        if (remaining.length) newPage();
      }
      if (style.spaceAfter) cursorY += style.spaceAfter;
    }

    function drawQuote(text) {
      drawBoxedText(text, {
        font: font(15, 400, bodyFamily),
        lineHeight: 25,
        bg: '#f3f6f6',
        bar: '#1e5c66',
        color: '#2d3a46',
        spaceBefore: 4,
        spaceAfter: 16
      });
    }

    function drawWarning(text) {
      drawBoxedText(text, {
        font: font(12, 400, bodyFamily),
        lineHeight: 20,
        padTop: 10,
        padBottom: 10,
        bg: '#faf1dd',
        bar: '#d9a35f',
        color: '#6b4a12',
        spaceAfter: 16
      });
    }

    function drawList(block) {
      const items = Array.isArray(block.items) ? block.items : [];
      const size = 15.5;
      const lineH = 27;
      const fontStr = font(size, 400, bodyFamily);
      const indent = 24;
      let number = 1;
      items.forEach(function (item) {
        const text = cleanText(item);
        if (!text) return;
        const marker = block.ordered ? number + '.' : '•';
        number += 1;
        const lines = wrap(text, contentWidth - indent, fontStr);
        if (!lines.length) return;
        ensureSpace(lineH);
        for (let i = 0; i < lines.length; i += 1) {
          if (cursorY + lineH > contentBottom) newPage();
          ctx.font = fontStr;
          ctx.fillStyle = '#1f2733';
          ctx.textAlign = 'left';
          if (i === 0) {
            ctx.fillStyle = '#1e5c66';
            ctx.fillText(marker, contentLeft + 4, cursorY + lineH / 2);
            ctx.fillStyle = '#1f2733';
          }
          ctx.fillText(lines[i], contentLeft + indent, cursorY + lineH / 2);
          cursorY += lineH;
        }
        cursorY += 4;
      });
      cursorY += 10;
    }

    function drawFigure(entry, caption, maxHeight) {
      const img = entry && entry.img;
      if (!img) return false;
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) return false;
      const ratio = Math.min(1, contentWidth / natW, maxHeight / natH);
      const w = Math.max(1, Math.round(natW * ratio));
      const h = Math.max(1, Math.round(natH * ratio));
      const x = contentLeft + (contentWidth - w) / 2;
      const capText = cleanText(caption);
      const capFont = font(12, 400, bodyFamily);
      const capLines = capText ? wrap(capText, contentWidth, capFont) : [];
      const capLineH = 19;
      const capGap = capLines.length ? 9 : 0;
      const totalH = h + capGap + capLines.length * capLineH;
      if (cursorY + totalH > contentBottom) newPage();
      ctx.drawImage(img, x, cursorY, w, h);
      ctx.strokeStyle = '#e6e1d7';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, cursorY + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
      cursorY += h;
      if (capLines.length) {
        cursorY += capGap;
        ctx.font = capFont;
        ctx.fillStyle = '#7a756c';
        ctx.textAlign = 'center';
        for (let i = 0; i < capLines.length; i += 1) {
          if (cursorY + capLineH > contentBottom) newPage();
          ctx.font = capFont;
          ctx.fillStyle = '#7a756c';
          ctx.textAlign = 'center';
          ctx.fillText(capLines[i], contentLeft + contentWidth / 2, cursorY + capLineH / 2);
          cursorY += capLineH;
        }
        ctx.textAlign = 'left';
      }
      cursorY += 22;
      stats.imageCount += 1;
      return true;
    }

    function drawHeader(heroEntry, heroCaption, heroSrc, firstImageSrc) {
      const source = cleanText(article.siteName) || cleanText(article.host) || '来源';
      const section = cleanText(article.section);
      const label = source + (section ? ' · ' + section : '');
      const pillFont = font(11.5, 700, bodyFamily);
      const labelText = truncateText(label, contentWidth - 24, function (line) {
        return textWidth(line, pillFont);
      });
      const pillW = Math.min(contentWidth, textWidth(labelText, pillFont) + 24);
      const pillH = 24;
      ctx.fillStyle = '#e2eeee';
      fillRoundRect(ctx, contentLeft, cursorY, pillW, pillH, 12);
      ctx.font = pillFont;
      ctx.fillStyle = '#164a53';
      ctx.textAlign = 'left';
      ctx.fillText(labelText, contentLeft + 12, cursorY + pillH / 2);
      cursorY += pillH + 16;

      drawTextBlock(cleanText(article.title) || '未命名文章', {
        size: 34,
        weight: 700,
        family: headFamily,
        lineHeight: 44,
        color: '#172033',
        spaceAfter: 12
      });

      const description = cleanText(article.description);
      if (description) {
        drawTextBlock(description, {
          size: 17,
          weight: 400,
          lineHeight: 28,
          color: '#465160',
          spaceAfter: 12
        });
      }

      const metaParts = [];
      const byline = cleanText(article.byline);
      if (byline) metaParts.push(byline);
      const lang = typeof article.lang === 'string' && article.lang ? article.lang : 'en';
      const dateText = Format && typeof Format.formatDate === 'function'
        ? cleanText(Format.formatDate(article.publishedAt, lang))
        : '';
      if (dateText) metaParts.push(dateText);
      if (Format && typeof Format.formatStats === 'function') {
        const statsInfo = Format.formatStats(article.stats);
        if (statsInfo && statsInfo.reading) metaParts.push(statsInfo.reading + '阅读');
      }
      if (metaParts.length) {
        drawTextBlock(metaParts.join(' · '), {
          size: 12,
          weight: 400,
          lineHeight: 20,
          color: '#726e67',
          spaceAfter: 10
        });
      }

      ensureSpace(1);
      ctx.fillStyle = '#ddd6c9';
      ctx.fillRect(contentLeft, cursorY, contentWidth, 1);
      cursorY += 20;

      const extraction = article.extraction && typeof article.extraction === 'object' ? article.extraction : {};
      const warnings = Array.isArray(extraction.warnings) ? extraction.warnings : [];
      const warningTexts = warnings.map(function (warning) {
        return typeof warning === 'string' ? cleanText(warning) : cleanText(warning && warning.text);
      }).filter(Boolean);
      if (warningTexts.length) drawWarning('阅读提示：' + warningTexts.join('；'));

      if (options.showImages && heroSrc && heroSrc !== firstImageSrc) {
        if (heroEntry) drawFigure(heroEntry, heroCaption, 400);
        else stats.skippedImages += 1;
      }
    }

    function drawEnd() {
      ensureSpace(90);
      cursorY += 18;
      const centerX = PAGE.width / 2;
      ctx.fillStyle = '#cfc7b8';
      ctx.fillRect(centerX - 70, cursorY, 48, 1);
      ctx.fillRect(centerX + 22, cursorY, 48, 1);
      ctx.font = font(11, 400, bodyFamily);
      ctx.fillStyle = '#1e5c66';
      ctx.textAlign = 'center';
      ctx.fillText('◆', centerX, cursorY);
      ctx.textAlign = 'left';
      cursorY += 28;

      const extraction = article.extraction && typeof article.extraction === 'object' ? article.extraction : {};
      const method = cleanText(extraction.methodLabel) || '通用正文识别引擎';
      let statsText = '';
      if (Format && typeof Format.formatStats === 'function') {
        statsText = Format.formatStats(article.stats).combined || '';
      }
      const note = '由 阅页 提取 · ' + method + (statsText ? ' · ' + statsText : '');
      drawTextBlock(note, {
        size: 11.5,
        weight: 400,
        lineHeight: 19,
        color: '#726e67',
        spaceAfter: 4
      });
      const original = safeHttpUrl(article.canonicalUrl) || safeHttpUrl(article.url);
      if (original) {
        drawTextBlock('原文：' + original, {
          size: 11,
          weight: 400,
          lineHeight: 18,
          color: '#726e67',
          spaceAfter: 4
        });
      }
      drawTextBlock('内容来自原网页已下发到浏览器的数据，仅供个人阅读。', {
        size: 11,
        weight: 400,
        lineHeight: 18,
        color: '#8a847a',
        spaceAfter: 4
      });
    }

    function drawFooters() {
      const total = pages.length;
      const title = cleanText(article.title) || '未命名文章';
      for (let i = 0; i < total; i += 1) {
        const c = pages[i].ctx;
        const y = PAGE.height - 38;
        c.fillStyle = '#ece7dd';
        c.fillRect(contentLeft, y - 16, contentWidth, 1);
        c.textBaseline = 'middle';
        c.fillStyle = '#8a847a';
        const footerFont = font(10.5, 400, bodyFamily);
        c.font = footerFont;
        c.textAlign = 'left';
        const label = truncateText('阅页 · ' + title, contentWidth - 90, function (line) {
          return textWidth(line, footerFont);
        });
        c.fillText(label, contentLeft, y);
        c.textAlign = 'right';
        c.fillText('第 ' + (i + 1) + ' / ' + total + ' 页', contentRight, y);
        c.textAlign = 'left';
      }
    }

    newPage();

    const blocks = Array.isArray(article.blocks) ? article.blocks : [];
    const firstImage = blocks.find(function (block) {
      return block && block.type === 'image' && safeHttpUrl(block.src);
    });
    const firstImageSrc = firstImage ? safeHttpUrl(firstImage.src) : '';
    const hero = article.heroImage && typeof article.heroImage === 'object' ? article.heroImage : null;
    const heroSrc = options.showImages && hero ? safeHttpUrl(hero.src) : '';
    const heroEntry = heroSrc ? images.get(heroSrc) : null;
    drawHeader(heroEntry, hero ? hero.caption : '', heroSrc, firstImageSrc);

    blocks.forEach(function (block) {
      if (!block || typeof block !== 'object') return;
      if (block.type === 'paragraph') {
        const text = cleanText(block.text);
        if (text) drawParagraph(text);
        return;
      }
      if (block.type === 'heading') {
        const text = cleanText(block.text);
        if (text) drawHeading(text, block.level === 3 ? 3 : 2);
        return;
      }
      if (block.type === 'quote') {
        const text = cleanText(block.text);
        if (text) drawQuote(text);
        return;
      }
      if (block.type === 'list') {
        drawList(block);
        return;
      }
      if (block.type === 'image') {
        if (!options.showImages) return;
        const src = safeHttpUrl(block.src);
        if (!src) return;
        const entry = images.get(src);
        if (!entry) {
          stats.skippedImages += 1;
          return;
        }
        drawFigure(entry, block.caption, 560);
        return;
      }
      if (block.type === 'divider') {
        ensureSpace(26);
        cursorY += 10;
        ctx.fillStyle = '#ddd6c9';
        ctx.fillRect(PAGE.width / 2 - 40, cursorY, 80, 1);
        cursorY += 14;
      }
    });

    drawEnd();
    drawFooters();

    return {
      pages: pages.map(function (page) { return page.canvas; }),
      imageCount: stats.imageCount,
      skippedImages: stats.skippedImages
    };
  }

  /**
   * 把文章生成为 PDF。
   * @param {object} article 提取结果（与阅读视图使用的数据结构一致）
   * @param {{showImages?: boolean, fontFamily?: string, onProgress?: (ratio:number)=>void}} [options]
   * @returns {Promise<{blob: Blob, bytes: Uint8Array, pageCount: number, imageCount: number, skippedImages: number}>}
   */
  async function generatePdf(article, options) {
    if (typeof document === 'undefined') throw new Error('当前环境不支持生成 PDF');
    const opts = Object.assign({ showImages: true, fontFamily: 'georgia' }, options || {});
    const blocks = article && Array.isArray(article.blocks) ? article.blocks : [];
    if (!article || typeof article !== 'object' || !blocks.length) {
      throw new Error('没有可导出的文章内容');
    }

    const images = new Map();
    if (opts.showImages) {
      const urls = [];
      const addUrl = function (url) {
        if (url && !urls.includes(url)) urls.push(url);
      };
      const firstImage = blocks.find(function (block) {
        return block && block.type === 'image' && safeHttpUrl(block.src);
      });
      const firstImageSrc = firstImage ? safeHttpUrl(firstImage.src) : '';
      const hero = article.heroImage && typeof article.heroImage === 'object' ? article.heroImage : null;
      const heroSrc = hero ? safeHttpUrl(hero.src) : '';
      if (heroSrc && heroSrc !== firstImageSrc) addUrl(heroSrc);
      blocks.forEach(function (block) {
        if (block && block.type === 'image') addUrl(safeHttpUrl(block.src));
      });
      const loaded = await Promise.all(urls.map(function (url) {
        return loadImageForPdf(url);
      }));
      urls.forEach(function (url, index) {
        if (loaded[index]) images.set(url, { img: loaded[index] });
      });
    }

    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (err) { /* 忽略 */ }
    }

    const report = function (ratio) {
      if (typeof opts.onProgress !== 'function') return;
      try { opts.onProgress(ratio); } catch (err) { /* 忽略 */ }
    };

    report(0.05);
    const layout = createLayout(article, opts, images);
    const jpegPages = [];
    for (let i = 0; i < layout.pages.length; i += 1) {
      const canvas = layout.pages[i];
      const blob = await new Promise(function (resolve) {
        canvas.toBlob(resolve, 'image/jpeg', 0.9);
      });
      if (!blob) throw new Error('无法把页面渲染为图片');
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      jpegPages.push({ jpeg: jpeg, width: canvas.width, height: canvas.height });
      canvas.width = 0;
      canvas.height = 0;
      report(0.05 + ((i + 1) / layout.pages.length) * 0.9);
    }

    const bytes = buildPdfFromJpegs(jpegPages, {
      title: cleanText(article.title) || '阅页文章',
      pageWidth: PAGE.ptWidth,
      pageHeight: PAGE.ptHeight
    });
    report(1);
    return {
      blob: new Blob([bytes], { type: 'application/pdf' }),
      bytes: bytes,
      pageCount: jpegPages.length,
      imageCount: layout.imageCount,
      skippedImages: layout.skippedImages
    };
  }

  const API = {
    PAGE: PAGE,
    wrapText: wrapText,
    truncateText: truncateText,
    utf16Hex: utf16Hex,
    buildPdfFromJpegs: buildPdfFromJpegs,
    generatePdf: generatePdf
  };

  global.NewsReaderPDF = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
