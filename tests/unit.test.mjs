import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Shared = require('../lib/sites.js');
const Format = require('../lib/format.js');

/* ------------------------------------------------------------------ */
/* lib/sites.js                                                        */
/* ------------------------------------------------------------------ */

test('normalizeHost 去掉协议、www、端口与路径', () => {
  assert.equal(Shared.normalizeHost('https://www.Economist.com/international?x=1#top'), 'economist.com');
  assert.equal(Shared.normalizeHost('WWW.SCMP.COM:443/news/china'), 'scmp.com');
  assert.equal(Shared.normalizeHost('*.example.org'), 'example.org');
  assert.equal(Shared.normalizeHost('  https://www.example.com./a  '), 'example.com');
  assert.equal(Shared.normalizeHost(''), '');
  assert.equal(Shared.normalizeHost(null), '');
});

test('isValidHost 校验域名与 IP', () => {
  for (const host of ['economist.com', 'www.scmp.com', 'asia.nikkei.com', 'localhost', '127.0.0.1', 'a-b.co.uk']) {
    assert.equal(Shared.isValidHost(host), true, host);
  }
  for (const host of ['', 'com', 'bad host', '-bad.com', 'bad-.com', '999.1.1.1', 'http://x.com', 'a..b.com']) {
    assert.equal(Shared.isValidHost(host), false, host);
  }
});

test('matchHost 支持子域名且不会误匹配后缀', () => {
  assert.equal(Shared.matchHost('www.economist.com', 'economist.com'), true);
  assert.equal(Shared.matchHost('economist.com', 'www.economist.com'), true);
  assert.equal(Shared.matchHost('asia.nikkei.com', 'nikkei.com'), true);
  assert.equal(Shared.matchHost('notscmp.com', 'scmp.com'), false);
  assert.equal(Shared.matchHost('scmp.com.evil.test', 'scmp.com'), false);
  assert.equal(Shared.matchHost('', 'scmp.com'), false);
});

test('splitSelectorList 不会拆坏括号与引号里的逗号', () => {
  const parts = Shared.splitSelectorList('.a, :is(.b, .c), [data-x="a,b"], :not(.d, .e)');
  assert.deepEqual(parts, ['.a', ':is(.b, .c)', '[data-x="a,b"]', ':not(.d, .e)']);
});

test('parseCustomRulesDetailed 解析规则、注释与错误行', () => {
  const text = [
    '# 注释',
    '// 另一种注释',
    '',
    'https://www.Example.com/news | .article-body, .post-content',
    'news.example.org => [data-qa="ArticleBody"]',
    '中文域名.中国 ｜ .body',
    'bad line without separator',
    'not a host!! | .body',
    'example.net | .a'
  ].join('\n');
  const parsed = Shared.parseCustomRulesDetailed(text);
  assert.equal(parsed.rules.length, 4);
  assert.equal(parsed.errors.length, 2);
  assert.deepEqual(parsed.errors.map((e) => e.line), [7, 8]);

  assert.equal(parsed.rules[0].hosts[0], 'example.com');
  assert.equal(parsed.rules[0].custom, true);
  assert.deepEqual(parsed.rules[0].selectors, ['.article-body', '.post-content']);
  assert.deepEqual(parsed.rules[1].selectors, ['[data-qa="ArticleBody"]']);
  assert.equal(parsed.rules[1].hosts[0], 'news.example.org');
  assert.equal(parsed.rules[2].hosts[0], 'xn--fiq06l2rdsvs.xn--fiqs8s', '国际化域名应转换为 punycode');
  assert.deepEqual(parsed.rules[2].selectors, ['.body']);
  assert.equal(parsed.rules[3].hosts[0], 'example.net');
});

test('parseCustomRules 忽略错误并返回有效规则', () => {
  const rules = Shared.parseCustomRules('example.com | .a\nbroken\nfoo.org | .b, .c');
  assert.equal(rules.length, 2);
  assert.deepEqual(rules.map((r) => r.hosts[0]), ['example.com', 'foo.org']);
});

test('getSiteRule 匹配内置规则，自定义规则优先', () => {
  const eco = Shared.getSiteRule('www.economist.com');
  assert.equal(eco.id, 'economist');
  assert.equal(eco.name, '经济学人');
  assert.equal(eco.custom, false);

  const scmp = Shared.getSiteRule('www.scmp.com');
  assert.equal(scmp.id, 'scmp');
  assert.ok(scmp.selectors.includes('[data-qa="ArticleBody"]'));

  assert.equal(Shared.getSiteRule('example.com'), null);
  const custom = Shared.getSiteRule('www.scmp.com', 'scmp.com | .my-body');
  assert.equal(custom.custom, true);
  assert.deepEqual(custom.selectors, ['.my-body']);

  const customRules = Shared.parseCustomRules('example.com | .only-here');
  assert.equal(Shared.getSiteRule('news.example.com', customRules).id, 'custom:example.com');
  assert.equal(Shared.getSiteRule('example.org', customRules), null);
});

test('内置站点规则数量、字段完整且包含经济学人与南华早报', () => {
  assert.equal(Shared.SITE_RULES.length, 16);
  const ids = Shared.SITE_RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('economist'));
  assert.ok(ids.includes('scmp'));
  for (const rule of Shared.SITE_RULES) {
    assert.ok(rule.name && rule.englishName, rule.id);
    assert.ok(Array.isArray(rule.hosts) && rule.hosts.length > 0, rule.id);
    assert.ok(Array.isArray(rule.selectors) && rule.selectors.length > 0, rule.id);
    for (const host of rule.hosts) assert.equal(Shared.isValidHost(host), true, `${rule.id}: ${host}`);
  }
});

test('normalizeSettings 纠正非法值并限制字号范围', () => {
  assert.deepEqual(Shared.normalizeSettings(undefined), {
    theme: 'paper', fontSize: 19, lineWidth: 'standard', showImages: true
  });
  assert.deepEqual(Shared.normalizeSettings({ theme: 'neon', fontSize: 99, lineWidth: 'huge', showImages: 'yes' }), {
    theme: 'paper', fontSize: 26, lineWidth: 'standard', showImages: true
  });
  assert.deepEqual(Shared.normalizeSettings({ theme: 'night', fontSize: 3, lineWidth: 'wide', showImages: false }), {
    theme: 'night', fontSize: 16, lineWidth: 'wide', showImages: false
  });
  assert.equal(Shared.normalizeSettings({ fontSize: 19.6 }).fontSize, 20);
  assert.equal(Shared.themeLabel('sepia'), '护眼');
  assert.equal(Shared.hostInitial('www.scmp.com'), 'S');
  assert.equal(Shared.hostInitial('economist.com'), 'E');
});

/* ------------------------------------------------------------------ */
/* lib/format.js                                                       */
/* ------------------------------------------------------------------ */

const SAMPLE_ARTICLE = {
  title: 'A quiet test: reading & writing?',
  description: 'Why calm typography matters.',
  byline: 'By Jane Doe',
  publishedAt: '2026-12-20T12:00:00Z',
  lang: 'en',
  siteName: 'Daily Example',
  url: 'https://example.com/story',
  canonicalUrl: 'https://example.com/story?canonical=1',
  heroImage: { src: 'https://example.com/hero.jpg', alt: 'Hero image' },
  stats: { chars: 1500, words: 1200, cjk: 0, paragraphs: 3, readingMinutes: 5 },
  blocks: [
    { type: 'paragraph', text: 'First paragraph of the article.' },
    { type: 'heading', level: 2, text: 'A section heading' },
    { type: 'quote', text: 'Line one of a quote.\nLine two of a quote.' },
    { type: 'list', ordered: false, items: ['First item', 'Second item'] },
    { type: 'list', ordered: true, items: ['Step one', 'Step two'] },
    { type: 'image', src: 'https://example.com/photo.png', alt: 'A photo', caption: 'A caption' },
    { type: 'heading', level: 3, text: 'Minor heading' },
    { type: 'paragraph', text: 'Last paragraph.' },
    { type: 'divider' }
  ]
};

test('formatDate 支持中英文与非法输入', () => {
  assert.equal(Format.formatDate('2026-12-20T12:00:00Z', 'en'), 'December 20, 2026');
  assert.equal(Format.formatDate('2026-12-20T12:00:00Z', 'zh-CN'), '2026年12月20日');
  assert.equal(Format.formatDate('', 'en'), '');
  assert.equal(Format.formatDate('not-a-date', 'en'), 'not-a-date');
});

test('formatStats 根据语言选择量词', () => {
  assert.equal(Format.formatStats({ words: 1234, cjk: 0, readingMinutes: 6 }).size, '1,234 词');
  assert.equal(Format.formatStats({ words: 5, cjk: 900, readingMinutes: 3 }).size, '约 905 字');
  assert.equal(Format.formatStats({}).combined, '0 词 · 约 1 分钟');
  assert.equal(Format.formatStats({ words: 300, cjk: 0, readingMinutes: 2 }).reading, '约 2 分钟');
});

test('slugifyFilename 生成安全的文件名', () => {
  assert.equal(Format.slugifyFilename('A quiet test: reading & writing?'), 'A-quiet-test-reading-writing');
  assert.equal(Format.slugifyFilename('  ../..//路径 穿越??  '), '路径-穿越');
  assert.equal(Format.slugifyFilename(''), 'article');
  assert.ok(Format.slugifyFilename('x'.repeat(120)).length <= 60);
});

test('articleToMarkdown 输出完整的 Markdown 结构', () => {
  const md = Format.articleToMarkdown(SAMPLE_ARTICLE);
  assert.match(md, /^# A quiet test: reading & writing\?\n/);
  assert.match(md, /> Why calm typography matters\./);
  assert.match(md, /\*By Jane Doe · December 20, 2026 · Daily Example\*/);
  assert.match(md, /!\[Hero image\]\(https:\/\/example\.com\/hero\.jpg\)/);
  assert.match(md, /First paragraph of the article\./);
  assert.match(md, /## A section heading/);
  assert.match(md, /> Line one of a quote\.\n> Line two of a quote\./);
  assert.match(md, /- First item\n- Second item/);
  assert.match(md, /1\. Step one\n2\. Step two/);
  assert.match(md, /!\[A photo\]\(https:\/\/example\.com\/photo\.png\)\n\n\*A caption\*/);
  assert.match(md, /### Minor heading/);
  assert.match(md, /原文：\[Daily Example\]\(https:\/\/example\.com\/story\?canonical=1\)/);
  assert.ok(md.includes('由 阅页 提取整理'));
  // 正文图片与封面相同则不应重复输出封面
  const noHero = Format.articleToMarkdown({
    ...SAMPLE_ARTICLE,
    heroImage: { src: 'https://example.com/photo.png', alt: 'A photo' }
  });
  assert.ok(!noHero.includes('![Hero image]'));
  // 拒绝 javascript: 链接
  const unsafe = Format.articleToMarkdown({
    ...SAMPLE_ARTICLE,
    canonicalUrl: 'javascript:alert(1)',
    url: 'javascript:alert(2)',
    blocks: [{ type: 'image', src: 'javascript:alert(3)', alt: 'x' }]
  });
  assert.ok(!unsafe.includes('javascript:'));
});

test('articleToPlainText 输出纯文本与链接', () => {
  const text = Format.articleToPlainText(SAMPLE_ARTICLE);
  assert.match(text, /^A quiet test: reading & writing\?\n\nBy Jane Doe · December 20, 2026 · Daily Example/);
  assert.match(text, /Why calm typography matters\./);
  assert.match(text, /• First item\n• Second item/);
  assert.match(text, /1\. Step one\n2\. Step two/);
  assert.match(text, /［图片］A caption/);
  assert.match(text, /原文：https:\/\/example\.com\/story\?canonical=1\n$/);
});

/* ------------------------------------------------------------------ */
/* 项目完整性                                                          */
/* ------------------------------------------------------------------ */

function read(rel) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

function walk(dir, out = []) {
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else out.push(rel.split(path.sep).join('/'));
  }
  return out;
}

test('manifest.json 合法且权限最小化', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.name.includes('阅页'));
  assert.equal(manifest.action.default_popup, 'popup/popup.html');
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.equal(manifest.options_ui.page, 'options/options.html');
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'clipboardWrite', 'contextMenus', 'scripting', 'storage']);
  for (const size of ['16', '32', '48', '128']) {
    assert.equal(manifest.icons[size], `icons/icon${size}.png`);
    assert.ok(existsSync(path.join(ROOT, `icons/icon${size}.png`)));
  }
  assert.ok(manifest.commands._execute_action.suggested_key.default);
});

test('图标是尺寸正确的 PNG', () => {
  for (const size of [16, 32, 48, 128]) {
    const png = readFileSync(path.join(ROOT, `icons/icon${size}.png`));
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test('页面不包含内联脚本与内联事件处理器', () => {
  for (const page of ['popup/popup.html', 'reader/reader.html', 'options/options.html']) {
    const html = read(page);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
    assert.ok(scripts.length >= 1, page);
    for (const match of scripts) assert.match(match[1], /\bsrc=/, `${page} 存在内联脚本`);
    assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), `${page} 存在内联事件处理器`);
    assert.ok(!/javascript:/i.test(html), `${page} 存在 javascript: 链接`);
  }
});

test('HTML 引用的本地资源全部存在，CSP 兼容', () => {
  for (const page of ['popup/popup.html', 'reader/reader.html', 'options/options.html']) {
    const dir = path.dirname(page);
    const html = read(page);
    const refs = [
      ...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)
    ].map((m) => m[1]).filter((ref) => !/^(https?:|data:|mailto:)/i.test(ref));
    for (const ref of refs) {
      const target = path.posix.normalize(path.posix.join(dir, ref));
      assert.ok(existsSync(path.join(ROOT, target)), `${page} 引用了不存在的资源：${ref}`);
    }
    assert.ok(!/<script[^>]+type="module"/i.test(html), `${page} 使用了模块脚本`);
  }
});

test('background.js 的 importScripts 目标存在，页面脚本均为经典脚本', () => {
  const bg = read('background.js');
  const imports = [...bg.matchAll(/importScripts\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  assert.deepEqual(imports, ['lib/sites.js']);
  for (const file of ['background.js', 'content/extract.js', 'content/unlock.js', 'popup/popup.js', 'reader/reader.js', 'options/options.js', 'lib/sites.js', 'lib/format.js']) {
    const src = read(file);
    assert.ok(!/^\s*(?:import|export)\s/m.test(src), `${file} 不应使用 ES Module 语法`);
    assert.ok(!/\beval\s*\(/.test(src), `${file} 不应使用 eval`);
    assert.ok(!/\bnew Function\b/.test(src), `${file} 不应使用 new Function`);
  }
});

test('扩展不发起网络请求（提取与展示全部在本地完成）', () => {
  const files = walk('.').filter((f) => /\.(js|html)$/.test(f) && !f.startsWith('tests/') && !f.startsWith('scripts/'));
  for (const file of files) {
    const src = read(file);
    assert.ok(!/\bfetch\s*\(/.test(src), `${file} 包含 fetch()`);
    assert.ok(!/\bXMLHttpRequest\b/.test(src), `${file} 包含 XMLHttpRequest`);
    assert.ok(!/\bWebSocket\b/.test(src), `${file} 包含 WebSocket`);
    assert.ok(!/\bsendBeacon\b/.test(src), `${file} 包含 sendBeacon`);
  }
});

test('阅读视图与设置页只使用安全的 DOM 写入方式', () => {
  for (const file of ['reader/reader.js', 'options/options.js', 'popup/popup.js']) {
    const src = read(file);
    assert.ok(!/innerHTML\s*=/.test(src), `${file} 不应写入 innerHTML`);
    assert.ok(!/outerHTML\s*=/.test(src), `${file} 不应写入 outerHTML`);
    assert.ok(!/insertAdjacentHTML/.test(src), `${file} 不应使用 insertAdjacentHTML`);
  }
});

test('CSS/JS 中不包含不可见的零宽字符', () => {
  const files = walk('.').filter((f) => /\.(js|css|html|json|md)$/.test(f));
  for (const file of files) {
    const src = read(file);
    for (const ch of ['​', '‌', '‍', '⁠', '﻿', '­']) {
      assert.ok(!src.includes(ch), `${file} 包含不可见字符 U+${ch.codePointAt(0).toString(16)}`);
    }
  }
});

test('README 与关键文档文件存在', () => {
  for (const file of ['README.md', 'icons/icon.svg', 'scripts/generate-icons.mjs', 'tests/fixtures.mjs']) {
    assert.ok(existsSync(path.join(ROOT, file)), file);
  }
});
