/*
 * 阅页 · 文章格式化工具
 * 把提取结果转成 Markdown / 纯文本，供弹窗复制、阅读视图复制/下载与测试使用。
 */
(function (global) {
  'use strict';

  function str(value) {
    return typeof value === 'string' ? value : '';
  }

  function formatDate(value, lang) {
    const raw = str(value).trim();
    if (!raw) return '';
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return raw;
    const locale = /^zh/i.test(str(lang)) ? 'zh-CN' : 'en-US';
    try {
      return new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }).format(date);
    } catch (err) {
      return raw;
    }
  }

  function formatStats(stats) {
    const s = stats && typeof stats === 'object' ? stats : {};
    const cjk = Math.max(0, Number(s.cjk) || 0);
    const words = Math.max(0, Number(s.words) || 0);
    const minutes = Math.max(1, Number(s.readingMinutes) || 1);
    const cjkDominant = cjk > words * 2;
    const size = cjkDominant
      ? '约 ' + (cjk + words).toLocaleString('en-US') + ' 字'
      : words.toLocaleString('en-US') + ' 词';
    const reading = '约 ' + minutes + ' 分钟';
    return { size: size, reading: reading, combined: size + ' · ' + reading };
  }

  function slugifyFilename(title) {
    const raw = str(title).trim();
    if (!raw) return 'article';
    const cleaned = raw
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, '-')
      .replace(/[^\p{L}\p{N}._-]+/gu, '')
      .replace(/-+/g, '-')
      .replace(/^[-_.]+|[-_.]+$/g, '')
      .slice(0, 60)
      .replace(/[-_.]+$/g, '');
    return cleaned || 'article';
  }

  function safeUrl(value) {
    const raw = str(value).trim();
    if (!raw) return '';
    return /^https?:\/\//i.test(raw) ? raw : '';
  }

  function blockToPlainText(block) {
    if (!block || typeof block !== 'object') return '';
    switch (block.type) {
      case 'heading':
      case 'paragraph':
      case 'quote':
        return str(block.text);
      case 'list': {
        const items = Array.isArray(block.items) ? block.items : [];
        return items
          .map(function (item, index) {
            return (block.ordered ? String(index + 1) + '. ' : '• ') + str(item);
          })
          .join('\n');
      }
      case 'image': {
        const caption = str(block.caption).trim();
        return caption ? '［图片］' + caption : '';
      }
      default:
        return '';
    }
  }

  function articleToPlainText(article) {
    const a = article && typeof article === 'object' ? article : {};
    const parts = [];
    const title = str(a.title).trim();
    if (title) parts.push(title);

    const meta = [];
    if (str(a.byline).trim()) meta.push(str(a.byline).trim());
    const date = formatDate(a.publishedAt, a.lang);
    if (date) meta.push(date);
    if (str(a.siteName).trim()) meta.push(str(a.siteName).trim());
    if (meta.length) parts.push(meta.join(' · '));

    const description = str(a.description).trim();
    if (description) parts.push(description);

    const blocks = Array.isArray(a.blocks) ? a.blocks : [];
    const bodyParts = [];
    blocks.forEach(function (block) {
      const text = blockToPlainText(block).trim();
      if (text) bodyParts.push(text);
    });
    if (bodyParts.length) parts.push(bodyParts.join('\n\n'));

    const url = safeUrl(a.canonicalUrl) || safeUrl(a.url);
    if (url) parts.push('原文：' + url);

    return parts.join('\n\n').trim() + '\n';
  }

  function escapeMarkdownLine(text) {
    return str(text).replace(/\s+/g, ' ').trim();
  }

  function blockToMarkdown(block) {
    if (!block || typeof block !== 'object') return '';
    switch (block.type) {
      case 'heading': {
        const text = escapeMarkdownLine(block.text);
        if (!text) return '';
        return (block.level === 3 ? '### ' : '## ') + text;
      }
      case 'paragraph':
        return escapeMarkdownLine(block.text);
      case 'quote': {
        const text = str(block.text).trim();
        if (!text) return '';
        return text
          .split(/\n+/)
          .map(function (line) { return '> ' + line.trim(); })
          .join('\n');
      }
      case 'list': {
        const items = Array.isArray(block.items) ? block.items : [];
        return items
          .map(function (item) { return escapeMarkdownLine(item); })
          .filter(Boolean)
          .map(function (item, index) {
            return (block.ordered ? String(index + 1) + '. ' : '- ') + item;
          })
          .join('\n');
      }
      case 'image': {
        const src = safeUrl(block.src);
        if (!src) return '';
        const alt = escapeMarkdownLine(block.alt).replace(/[[\]]/g, '');
        const caption = escapeMarkdownLine(block.caption);
        return '![' + alt + '](' + src + ')' + (caption ? '\n\n*' + caption + '*' : '');
      }
      case 'divider':
        return '---';
      default:
        return '';
    }
  }

  function articleToMarkdown(article) {
    const a = article && typeof article === 'object' ? article : {};
    const out = [];
    const title = escapeMarkdownLine(a.title) || '未命名文章';
    out.push('# ' + title);

    const description = escapeMarkdownLine(a.description);
    if (description) out.push('> ' + description);

    const meta = [];
    if (escapeMarkdownLine(a.byline)) meta.push(escapeMarkdownLine(a.byline));
    const date = formatDate(a.publishedAt, a.lang);
    if (date) meta.push(date);
    if (escapeMarkdownLine(a.siteName)) meta.push(escapeMarkdownLine(a.siteName));
    if (meta.length) out.push('*' + meta.join(' · ') + '*');

    const heroSrc = a.heroImage && safeUrl(a.heroImage.src);
    const blocks = Array.isArray(a.blocks) ? a.blocks : [];
    const firstImageSrc = blocks.find(function (b) { return b && b.type === 'image'; });
    if (heroSrc && (!firstImageSrc || firstImageSrc.src !== heroSrc)) {
      out.push('![' + escapeMarkdownLine(a.heroImage.alt || a.title).replace(/[[\]]/g, '') + '](' + heroSrc + ')');
    }

    blocks.forEach(function (block) {
      const md = blockToMarkdown(block);
      if (md) out.push(md);
    });

    const url = safeUrl(a.canonicalUrl) || safeUrl(a.url);
    const footer = [];
    if (url) footer.push('原文：[' + (escapeMarkdownLine(a.siteName) || '链接') + '](' + url + ')');
    footer.push('由 阅页 提取整理，仅供个人阅读。');
    out.push('---');
    out.push(footer.join('\n\n'));

    return out.join('\n\n').trim() + '\n';
  }

  const API = {
    formatDate: formatDate,
    formatStats: formatStats,
    slugifyFilename: slugifyFilename,
    articleToPlainText: articleToPlainText,
    articleToMarkdown: articleToMarkdown
  };

  global.NewsReaderFormat = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
