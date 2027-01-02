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
const KB = require('../lib/kb.js');
const PDF = require('../lib/pdf.js');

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

  const atlantic = Shared.getSiteRule('www.theatlantic.com');
  assert.equal(atlantic.id, 'theatlantic');
  assert.ok(atlantic.selectors.includes('[itemprop="articleBody"]'));
  assert.ok(atlantic.selectors.includes('[class*="ArticleBody_root__"]'));
  assert.equal(Shared.getSiteRule('theatlantic.com').name, '大西洋月刊');

  const newYorker = Shared.getSiteRule('www.newyorker.com');
  assert.equal(newYorker.id, 'thenewyorker');
  assert.ok(newYorker.selectors.includes('.body__inner-container'));
  assert.ok(Shared.getSiteRule('www.techcrunch.com').selectors.includes('.entry-content'));
  assert.ok(Shared.getSiteRule('www.csmonitor.com').selectors.includes('[data-field="body"]'));
  assert.ok(Shared.getSiteRule('www.theaustralian.com.au').selectors.includes('#story-primary'));
  assert.equal(Shared.getSiteRule('www.foxnews.com').id, 'foxnews');
  assert.equal(Shared.getSiteRule('foxnews.com').name, '福克斯新闻');
  assert.ok(Shared.getSiteRule('www.foxnews.com').selectors.includes('.article-body'));
  assert.equal(Shared.getSiteRule('www.aljazeera.com').selectors.includes('.wysiwyg--all-content'), true);
  assert.equal(Shared.getSiteRule('www.theglobeandmail.com').id, 'globeandmail');
  assert.ok(Shared.getSiteRule('www.theglobeandmail.com').selectors.includes('#content-gate'));
  assert.ok(Shared.getSiteRule('www.ft.com').selectors.includes('article#article-body'));
  assert.ok(Shared.getSiteRule('www.washingtonpost.com').selectors.includes('[data-qa="article-body"]'));
  assert.equal(Shared.getSiteRule('asia.nikkei.com').id, 'nikkei');
  assert.equal(Shared.getSiteRule('www.bbc.com').id, 'bbc');
  assert.equal(Shared.getSiteRule('www.nytimes.com').id, 'nytimes');
  assert.equal(Shared.getSiteRule('www.bloomberg.com').id, 'bloomberg');
  assert.equal(Shared.getSiteRule('www.thestar.com').id, 'thestar');
  assert.equal(Shared.getSiteRule('www.smh.com.au').id, 'smh');
  assert.equal(Shared.getSiteRule('www.theage.com.au').id, 'theage');

  assert.equal(Shared.getSiteRule('example.com'), null);
  const custom = Shared.getSiteRule('www.scmp.com', 'scmp.com | .my-body');
  assert.equal(custom.custom, true);
  assert.deepEqual(custom.selectors, ['.my-body']);

  const customRules = Shared.parseCustomRules('example.com | .only-here');
  assert.equal(Shared.getSiteRule('news.example.com', customRules).id, 'custom:example.com');
  assert.equal(Shared.getSiteRule('example.org', customRules), null);
});

test('内置站点规则数量、字段完整且包含经济学人与南华早报', () => {
  assert.equal(Shared.SITE_RULES.length, 32);
  const ids = Shared.SITE_RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('economist'));
  assert.ok(ids.includes('foxnews'));
  assert.ok(ids.includes('scmp'));
  assert.ok(ids.includes('afp'));
  assert.ok(ids.includes('cgtn'));
  assert.ok(ids.includes('chinadaily'));
  assert.ok(ids.includes('globaltimes'));
  assert.ok(ids.includes('aljazeera'));
  assert.ok(ids.includes('csmonitor'));
  assert.ok(ids.includes('cbc'));
  assert.ok(ids.includes('globeandmail'));
  assert.ok(ids.includes('smh'));
  assert.ok(ids.includes('theage'));
  assert.ok(ids.includes('abcnewsau'));
  assert.ok(ids.includes('skynewsuk'));
  assert.ok(!ids.includes('ctvnews'));
  assert.ok(!ids.includes('skynewsau'));
  assert.equal(Shared.getSiteRule('www.afp.com').id, 'afp');
  assert.equal(Shared.getSiteRule('news.cgtn.com').id, 'cgtn');
  assert.equal(Shared.getSiteRule('www.chinadaily.com.cn').id, 'chinadaily');
  assert.equal(Shared.getSiteRule('www.globaltimes.cn').id, 'globaltimes');
  assert.equal(Shared.getSiteRule('www.aljazeera.com').id, 'aljazeera');
  assert.equal(Shared.getSiteRule('www.csmonitor.com').id, 'csmonitor');
  assert.equal(Shared.getSiteRule('csmonitor.com').name, '基督教科学箴言报');
  assert.equal(Shared.getSiteRule('www.cbc.ca').id, 'cbc');
  assert.equal(Shared.getSiteRule('www.theglobeandmail.com').id, 'globeandmail');
  assert.equal(Shared.getSiteRule('www.smh.com.au').id, 'smh');
  assert.equal(Shared.getSiteRule('www.abc.net.au').id, 'abcnewsau');
  assert.equal(Shared.getSiteRule('news.sky.com').id, 'skynewsuk');
  assert.equal(Shared.getSiteRule('www.sky.com'), null);
  assert.equal(Shared.getSiteRule('www.skynews.com.au'), null);
  for (const rule of Shared.SITE_RULES) {
    assert.ok(rule.name && rule.englishName, rule.id);
    assert.ok(Shared.SITE_COUNTRIES.some((c) => c.id === rule.country), `${rule.id} 应归属有效国家`);
    assert.ok(Array.isArray(rule.hosts) && rule.hosts.length > 0, rule.id);
    assert.ok(Array.isArray(rule.selectors) && rule.selectors.length > 0, rule.id);
    assert.ok(typeof rule.homepage === 'string' && rule.homepage.startsWith('https://'), `${rule.id} 应包含 https 主页地址`);
    const homepageUrl = new URL(rule.homepage);
    assert.ok(
      rule.hosts.some((host) => Shared.matchHost(homepageUrl.hostname, host)),
      `${rule.id} 主页域名应属于该站点：${rule.homepage}`
    );
    for (const host of rule.hosts) assert.equal(Shared.isValidHost(host), true, `${rule.id}: ${host}`);
  }
});

test('内置站点规则按国家分组，中国与中国香港分开并覆盖全部站点', () => {
  const countries = Shared.listSiteCountries();
  assert.deepEqual(countries.map((c) => c.id), ['us', 'uk', 'ca', 'au', 'cn', 'hk', 'jp', 'fr', 'qa']);
  assert.deepEqual(countries.map((c) => c.rules.length), [11, 6, 4, 4, 3, 1, 1, 1, 1]);
  assert.ok(countries.find((c) => c.id === 'us').rules.some((r) => r.id === 'foxnews'));
  assert.equal(countries.reduce((sum, c) => sum + c.rules.length, 0), Shared.SITE_RULES.length);
  for (const country of countries) {
    assert.ok(country.name && country.englishName, country.id);
    for (const rule of country.rules) assert.equal(rule.country, country.id, rule.id);
  }
  const cn = countries.find((c) => c.id === 'cn');
  assert.equal(cn.name, '中国');
  assert.deepEqual(cn.rules.map((r) => r.id).sort(), ['cgtn', 'chinadaily', 'globaltimes']);
  assert.deepEqual(cn.rules.map((r) => r.englishName).sort(), ['CGTN', 'China Daily', 'Global Times']);
  const hk = countries.find((c) => c.id === 'hk');
  assert.equal(hk.name, '中国香港');
  assert.deepEqual(hk.rules.map((r) => r.id), ['scmp']);
  assert.ok(countries.find((c) => c.id === 'ca').rules.some((r) => r.id === 'cbc'));
  assert.ok(countries.find((c) => c.id === 'au').rules.some((r) => r.id === 'abcnewsau'));
  assert.ok(countries.find((c) => c.id === 'uk').rules.some((r) => r.id === 'skynewsuk'));
});

test('PDF.wrapText 中英文按宽度换行，超长单词按字符拆分', () => {
  const measure = (s) => Array.from(s).reduce((sum, ch) => {
    const c = ch.codePointAt(0);
    return sum + (c >= 0x2E80 && c <= 0x9FFF ? 10 : 6);
  }, 0);
  assert.deepEqual(PDF.wrapText('hello world', 40, measure), ['hello', 'world']);
  assert.deepEqual(PDF.wrapText('你好世界', 25, measure), ['你好', '世界']);
  assert.deepEqual(PDF.wrapText('first\nsecond', 80, measure), ['first', 'second']);
  assert.deepEqual(PDF.wrapText('   ', 40, measure), []);
  const url = PDF.wrapText('https://example.com/very/long/path', 60, measure);
  assert.ok(url.length > 1);
  assert.equal(url.join(''), 'https://example.com/very/long/path');
  assert.ok(url.every((line) => measure(line) <= 60));
  assert.equal(PDF.truncateText('abcdefghij', 5, (s) => Array.from(s).length), 'abcd…');
  assert.equal(PDF.truncateText('abc', 5, (s) => Array.from(s).length), 'abc');
});

test('PDF.buildPdfFromJpegs 生成结构完整的 PDF 1.4 文件', () => {
  const jpeg1 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x11, 0x22, 0xFF, 0xD9]);
  const jpeg2 = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x33, 0x44, 0xFF, 0xD9]);
  const bytes = PDF.buildPdfFromJpegs([
    { jpeg: jpeg1, width: 1588, height: 2246 },
    { jpeg: jpeg2, width: 1588, height: 2246 }
  ], { title: '为什么世界重读新闻' });
  const buf = Buffer.from(bytes);
  const text = buf.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.ok(text.includes('/Type /Catalog /Pages 2 0 R'));
  assert.ok(text.includes('/Type /Pages /Kids [4 0 R 7 0 R] /Count 2'));
  assert.ok(text.includes('/Width 1588 /Height 2246'));
  assert.equal((text.match(/\/Filter \/DCTDecode/g) || []).length, 2);
  assert.equal((text.match(/\/Type \/Page /g) || []).length, 2);
  assert.ok(text.includes('/Title <' + PDF.utf16Hex('为什么世界重读新闻') + '>'));
  assert.ok(buf.includes(Buffer.from(jpeg1)));
  assert.ok(buf.includes(Buffer.from(jpeg2)));

  const xrefOffset = Number((text.match(/startxref\n(\d+)\n%%EOF/) || [])[1]);
  assert.ok(xrefOffset > 0);
  assert.equal(text.slice(xrefOffset, xrefOffset + 4), 'xref');
  const xrefLines = text.slice(xrefOffset).split('\n');
  assert.equal(xrefLines[1], '0 10');
  assert.equal(xrefLines[2], '0000000000 65535 f ');
  for (let id = 1; id <= 9; id += 1) {
    const line = xrefLines[2 + id];
    assert.equal(line.length, 19, `xref 第 ${id} 项长度应为 19`);
    const objOffset = Number(line.slice(0, 10));
    assert.ok(text.startsWith(`${id} 0 obj\n`, objOffset), `对象 ${id} 的 xref 偏移不正确`);
  }
  assert.throws(() => PDF.buildPdfFromJpegs([], {}), /没有可写入 PDF 的页面/);
});

test('normalizeSettings 纠正非法值并限制字号范围', () => {
  assert.deepEqual(Shared.normalizeSettings(undefined), {
    theme: 'paper', fontSize: 19, lineWidth: 'standard', showImages: true, fontFamily: 'georgia'
  });
  assert.deepEqual(Shared.normalizeSettings({ theme: 'neon', fontSize: 99, lineWidth: 'huge', showImages: 'yes', fontFamily: 'comic-sans' }), {
    theme: 'paper', fontSize: 26, lineWidth: 'standard', showImages: true, fontFamily: 'georgia'
  });
  assert.deepEqual(Shared.normalizeSettings({ theme: 'night', fontSize: 3, lineWidth: 'wide', showImages: false }), {
    theme: 'night', fontSize: 16, lineWidth: 'wide', showImages: false, fontFamily: 'georgia'
  });
  assert.equal(Shared.normalizeSettings({ fontSize: 19.6 }).fontSize, 20);
  assert.equal(Shared.normalizeSettings({ lineWidth: 'ultrawide' }).lineWidth, 'ultrawide');
  assert.equal(Shared.normalizeSettings({ fontFamily: 'calibri' }).fontFamily, 'calibri');
  assert.deepEqual(Shared.LINE_WIDTHS.map((w) => w.label), ['窄', '标准', '宽', '超宽']);
  assert.equal(Shared.themeLabel('sepia'), '护眼');
  assert.equal(Shared.hostInitial('www.scmp.com'), 'S');
  assert.equal(Shared.hostInitial('economist.com'), 'E');
});

test('FONTS 内置 10 种阅读字体且包含必备字体', () => {
  assert.equal(Shared.FONTS.length, 10);
  const labels = Shared.FONTS.map((f) => f.label);
  for (const required of ['Calibri', 'Georgia', 'Helvetica', 'Times New Roman', 'Arial']) {
    assert.ok(labels.includes(required), `缺少必备字体：${required}`);
  }
  const ids = Shared.FONTS.map((f) => f.id);
  assert.equal(new Set(ids).size, 10);
  for (const font of Shared.FONTS) {
    assert.ok(font.stack.includes(font.label.split(' ')[0]), `${font.id} 字体栈应包含自身字体名`);
    assert.ok(/Microsoft YaHei/.test(font.stack), `${font.id} 应包含中文回退字体`);
  }
  assert.equal(Shared.fontLabel('times-new-roman'), 'Times New Roman');
  assert.equal(Shared.fontLabel('not-a-font'), 'Georgia');
  assert.ok(Shared.fontStack('calibri').includes('Calibri'));
  assert.ok(Shared.fontStack('nope').includes('Georgia'), '未知字体回退到默认字体 Georgia');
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
/* lib/kb.js                                                           */
/* ------------------------------------------------------------------ */

function sampleArticle(overrides = {}) {
  return Object.assign({
    version: 1,
    ok: true,
    url: 'https://example.com/story?utm_source=x&b=2&a=1#top',
    canonicalUrl: 'https://example.com/story?utm_source=x&b=2&a=1#top',
    host: 'www.example.com',
    siteName: 'Daily Example',
    title: 'A quiet test: reading & writing?',
    description: 'Why calm typography matters.',
    byline: 'By Jane Doe',
    publishedAt: '2026-12-20T12:00:00Z',
    section: 'Culture',
    lang: 'en',
    heroImage: { src: 'https://example.com/hero.jpg', alt: 'Hero', caption: 'A hero' },
    blocks: [
      { type: 'paragraph', text: 'First paragraph of the article about calm reading.' },
      { type: 'heading', level: 2, text: 'A section heading' },
      { type: 'quote', text: 'Line one.\nLine two.' },
      { type: 'list', ordered: false, items: ['First item', 'Second item'] },
      { type: 'image', src: 'https://example.com/photo.png', alt: 'A photo', caption: 'A caption', extra: 'ignored' },
      { type: 'paragraph', text: 'Last paragraph.' }
    ],
    extraction: {
      source: 'generic-dom',
      methodLabel: '通用正文识别引擎',
      methodDetail: 'detail',
      warnings: [{ code: 'x', text: 'warn text' }],
      extra: 'drop'
    }
  }, overrides);
}

function createFakeStorage(initial = {}, options = {}) {
  function clone(value) {
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
  }
  const data = {};
  for (const [key, value] of Object.entries(initial)) data[key] = clone(value);
  const limit = options.limitBytes || 0;
  const storage = {
    data,
    QUOTA_BYTES: options.quotaBytes || 10 * 1024 * 1024,
    failSetOnKey: '',
    async get(keys) {
      if (keys == null) return clone(data);
      if (typeof keys === 'string') return keys in data ? { [keys]: clone(data[keys]) } : {};
      if (Array.isArray(keys)) {
        const out = {};
        keys.forEach((k) => { if (k in data) out[k] = clone(data[k]); });
        return out;
      }
      const out = {};
      Object.keys(keys).forEach((k) => { out[k] = k in data ? clone(data[k]) : keys[k]; });
      return out;
    },
    async set(obj) {
      const keys = Object.keys(obj);
      if (storage.failSetOnKey && keys.includes(storage.failSetOnKey)) {
        throw new Error('QUOTA_BYTES quota exceeded');
      }
      if (limit) {
        const next = Object.assign({}, data);
        keys.forEach((k) => { next[k] = obj[k]; });
        if (JSON.stringify(next).length > limit) throw new Error('QUOTA_BYTES quota exceeded');
      }
      keys.forEach((k) => { data[k] = clone(obj[k]); });
    },
    async remove(keys) {
      (Array.isArray(keys) ? keys : [keys]).forEach((k) => { delete data[k]; });
    },
    async getBytesInUse(keys) {
      if (keys == null) return JSON.stringify(data).length;
      const list = Array.isArray(keys) ? keys : [keys];
      const subset = {};
      list.forEach((k) => { if (k in data) subset[k] = data[k]; });
      return JSON.stringify(subset).length;
    }
  };
  return storage;
}

test('KB.sanitizeArticle 清洗正文并拒绝无效数据', () => {
  const clean = KB.sanitizeArticle(sampleArticle({
    extraTop: 'drop',
    heroImage: { src: 'javascript:alert(1)' }
  }));
  assert.equal(clean.ok, true);
  assert.equal(clean.title, 'A quiet test: reading & writing?');
  assert.equal(clean.heroImage, null);
  assert.equal(clean.extraTop, undefined);
  assert.equal(clean.extraction.extra, undefined);
  assert.equal(clean.extraction.warnings[0].text, 'warn text');
  const img = clean.blocks.find((b) => b.type === 'image');
  assert.equal(img.extra, undefined);
  assert.ok(clean.stats.words > 10);
  assert.ok(clean.stats.chars > 60);

  assert.equal(KB.sanitizeArticle({ ok: false, title: 'x', blocks: [{ type: 'paragraph', text: 'hi' }] }), null);
  assert.equal(KB.sanitizeArticle({ title: 'x', blocks: [] }), null);
  assert.equal(KB.sanitizeArticle(null), null);
  const unsafeImg = KB.sanitizeArticle({
    title: 't',
    blocks: [{ type: 'image', src: 'javascript:x' }, { type: 'paragraph', text: 'safe' }]
  });
  assert.deepEqual(unsafeImg.blocks.map((b) => b.type), ['paragraph']);
  assert.equal(
    KB.sanitizeArticle({ title: '  ', blocks: [{ type: 'paragraph', text: 'only text' }] }).title,
    '未命名文章'
  );
});

test('KB.urlKey 规范化链接并去除跟踪参数', () => {
  const a = KB.urlKey({ canonicalUrl: 'https://www.Example.com/story?utm_source=x&b=2&a=1#top' });
  const b = KB.urlKey({ url: 'https://www.example.com/story?a=1&b=2&utm_medium=y' });
  assert.equal(a, b);
  assert.ok(a.startsWith('url:'));
  assert.notEqual(a, KB.urlKey({ url: 'https://example.com/story?a=1&b=3' }));
  assert.equal(KB.urlKey({ title: '  Hello   World ', host: 'www.Example.com' }), 'title:hello world|example.com');
  assert.equal(KB.urlKey({}), '');
});

test('KB.normalizeTags 去重、裁剪并限制数量', () => {
  assert.deepEqual(KB.normalizeTags('经济, 长读，经济; #测试\n'), ['经济', '长读', '测试']);
  assert.deepEqual(KB.normalizeTags(['a', 'A', 'b', 'a']), ['a', 'b']);
  const many = Array.from({ length: 20 }, (_, i) => 't' + i);
  assert.equal(KB.normalizeTags(many).length, KB.MAX_TAGS);
  assert.ok(KB.normalizeTags(['x'.repeat(50)])[0].length <= 24);
});

test('KB 存储：保存、同链接去重更新并保留收藏 / 标签 / 笔记', async () => {
  const storage = createFakeStorage();
  const store = KB.createKBStore(storage);
  const first = await store.save(sampleArticle(), { now: 1000 });
  assert.equal(first.created, true);
  assert.match(first.id, /^kb-/);
  assert.equal(first.meta.favorite, false);
  assert.deepEqual(first.meta.tags, []);
  assert.equal(first.meta.savedAt, 1000);
  assert.equal(first.meta.updatedAt, 1000);
  assert.ok(first.meta.excerpt.startsWith('First paragraph'));
  assert.equal(storage.data[KB.INDEX_KEY].length, 1);

  const saved = await store.get(first.id);
  assert.equal(saved.title, 'A quiet test: reading & writing?');
  assert.equal(saved.blocks.length, 6);

  await store.updateMeta(first.id, { favorite: true, tags: '经济, 长读', note: '我的笔记' });
  await store.markRead(first.id);

  const second = await store.save(sampleArticle({
    title: 'Updated title',
    url: 'https://example.com/story?utm_campaign=z&a=1&b=2',
    canonicalUrl: 'https://example.com/story?utm_campaign=z&a=1&b=2',
    blocks: [{ type: 'paragraph', text: 'Updated first paragraph.' }]
  }), { now: 5000 });
  assert.equal(second.created, false);
  assert.equal(second.id, first.id, '同一链接应更新原条目');
  assert.equal(second.meta.title, 'Updated title');
  assert.equal(second.meta.savedAt, 1000, '首次保存时间应保留');
  assert.equal(second.meta.updatedAt, 5000);
  assert.equal(second.meta.favorite, true);
  assert.deepEqual(second.meta.tags, ['经济', '长读']);
  assert.equal(second.meta.note, '我的笔记');
  assert.equal(second.meta.readCount, 1);
  assert.equal((await store.list()).length, 1);
  const updatedRecord = await store.get(first.id);
  assert.equal(updatedRecord.title, 'Updated title');
  assert.equal(updatedRecord.blocks.length, 1);

  await assert.rejects(
    () => store.save({ ok: false, title: 'x', blocks: [{ type: 'paragraph', text: 'x' }] }),
    (err) => err.code === 'EMPTY_ARTICLE'
  );
});

test('KB 存储：多篇排序、删除、清空并保留其他存储键', async () => {
  const storage = createFakeStorage({ otherKey: { keep: true } });
  const store = KB.createKBStore(storage);
  await store.save(sampleArticle({ title: 'A', url: 'https://example.com/a', canonicalUrl: 'https://example.com/a' }), { now: 1000 });
  const b = await store.save(sampleArticle({ title: 'B', url: 'https://example.com/b', canonicalUrl: 'https://example.com/b' }), { now: 2000 });
  await store.save(sampleArticle({ title: 'C', url: 'https://example.com/c', canonicalUrl: 'https://example.com/c' }), { now: 3000 });
  let list = await store.list();
  assert.deepEqual(list.map((m) => m.title), ['C', 'B', 'A']);

  await store.save(sampleArticle({ title: 'A2', url: 'https://example.com/a', canonicalUrl: 'https://example.com/a' }), { now: 4000 });
  list = await store.list();
  assert.deepEqual(list.map((m) => m.title), ['A2', 'C', 'B']);

  assert.equal(await store.remove([b.id]), 1);
  assert.equal(await store.get(b.id), null);
  list = await store.list();
  assert.deepEqual(list.map((m) => m.title), ['A2', 'C']);

  const removed = await store.clear();
  assert.equal(removed, 2);
  assert.equal(storage.data[KB.INDEX_KEY], undefined);
  assert.ok(Object.keys(storage.data).every((k) => k.indexOf(KB.ARTICLE_PREFIX) !== 0));
  assert.deepEqual(storage.data.otherKey, { keep: true });
});

test('KB 存储：更新元数据校验与阅读计数', async () => {
  const storage = createFakeStorage();
  const store = KB.createKBStore(storage);
  const saved = await store.save(sampleArticle());
  const updated = await store.updateMeta(saved.id, {
    favorite: true,
    tags: ['#金融', '金融', '长读'],
    note: 'x'.repeat(KB.MAX_NOTE_LENGTH + 50)
  });
  assert.equal(updated.favorite, true);
  assert.deepEqual(updated.tags, ['金融', '长读']);
  assert.equal(updated.note.length, KB.MAX_NOTE_LENGTH);

  await store.updateMeta(saved.id, { tags: '新标签', note: '  笔记  ' });
  const meta = await store.getMeta(saved.id);
  assert.deepEqual(meta.tags, ['新标签']);
  assert.equal(meta.note, '笔记');

  await store.markRead(saved.id);
  await store.markRead(saved.id);
  assert.equal((await store.getMeta(saved.id)).readCount, 2);
  await assert.rejects(() => store.updateMeta('kb-missing-1', { favorite: true }), (err) => err.code === 'NOT_FOUND');
});

test('KB.filterAndSort 支持全文检索、筛选与排序', () => {
  const index = [
    KB.sanitizeMeta({
      id: 'kb-aaaa', title: 'Alpha Story', host: 'www.example.com', siteName: 'Example', byline: 'Jane',
      tags: ['经济'], note: 'important note', excerpt: 'first excerpt',
      stats: { words: 100, readingMinutes: 2, cjk: 0 }, savedAt: 100
    }),
    KB.sanitizeMeta({
      id: 'kb-bbbb', title: 'Beta Report', host: 'news.test.org', siteName: 'Test', byline: 'John',
      tags: ['科技', '长读'], excerpt: 'second excerpt',
      stats: { words: 500, readingMinutes: 5, cjk: 0 }, savedAt: 200
    }),
    KB.sanitizeMeta({
      id: 'kb-cccc', title: '中文文章', host: 'cn.example.com', siteName: '中文站', tags: ['经济'],
      excerpt: '中文摘要', stats: { words: 0, cjk: 400, readingMinutes: 3 }, savedAt: 300, favorite: true
    })
  ];
  const haystacks = { 'kb-aaaa': 'hidden fulltext keyword phoenix' };
  assert.equal(KB.filterAndSort(index, {}).length, 3);
  assert.deepEqual(KB.filterAndSort(index, { query: 'phoenix', haystacks }).map((m) => m.id), ['kb-aaaa']);
  assert.deepEqual(KB.filterAndSort(index, { query: 'john beta' }).map((m) => m.id), ['kb-bbbb']);
  assert.deepEqual(KB.filterAndSort(index, { favoriteOnly: true }).map((m) => m.id), ['kb-cccc']);
  assert.deepEqual(KB.filterAndSort(index, { host: 'www.example.com' }).map((m) => m.id), ['kb-aaaa']);
  assert.deepEqual(KB.filterAndSort(index, { host: 'example.com' }).map((m) => m.id), ['kb-aaaa']);
  assert.deepEqual(KB.filterAndSort(index, { host: 'cn.example.com' }).map((m) => m.id), ['kb-cccc']);
  assert.deepEqual(KB.filterAndSort(index, { tag: '经济' }).map((m) => m.id), ['kb-aaaa', 'kb-cccc']);
  const byTitle = KB.filterAndSort(index, { sort: 'title-asc' }).map((m) => m.id);
  assert.equal(byTitle.length, 3);
  assert.ok(byTitle.indexOf('kb-aaaa') < byTitle.indexOf('kb-bbbb'));
  assert.equal(KB.filterAndSort(index, { sort: 'reading-desc' })[0].id, 'kb-bbbb');
  assert.equal(KB.filterAndSort(index, { sort: 'saved-asc' })[0].id, 'kb-aaaa');

  const tags = KB.allTags(index);
  assert.equal(tags.length, 3);
  assert.equal(tags[0].tag, '经济');
  assert.equal(tags[0].count, 2);

  const summary = KB.summarizeIndex(index);
  assert.equal(summary.count, 3);
  assert.equal(summary.favorites, 1);
  assert.equal(summary.sites, 3);
  assert.equal(summary.readingMinutes, 10);
  assert.equal(summary.tags, 3);
  assert.equal(summary.latestSavedAt, 300);
  assert.equal(summary.oldestSavedAt, 100);
});

test('KB 导出与导入：保留元数据、跳过无效条目并恢复备份', async () => {
  const storage = createFakeStorage();
  const store = KB.createKBStore(storage);
  const a = await store.save(sampleArticle({ title: 'A', url: 'https://example.com/a', canonicalUrl: 'https://example.com/a' }), { now: 1000 });
  await store.save(sampleArticle({ title: 'B', url: 'https://example.com/b', canonicalUrl: 'https://example.com/b' }), { now: 2000 });
  await store.updateMeta(a.id, { favorite: true, tags: '收藏, 精读', note: 'backup note' });
  const exported = await store.exportData();
  assert.equal(exported.format, 'yueye-kb');
  assert.equal(exported.version, 1);
  assert.equal(exported.articles.length, 2);
  assert.equal(exported.articles[0].meta.title, 'B');
  const json = JSON.parse(JSON.stringify(exported));

  const fresh = KB.createKBStore(createFakeStorage());
  const result = await fresh.importData(json);
  assert.equal(result.imported, 2);
  assert.equal(result.updated, 0);
  assert.equal(result.skipped, 0);
  const restoredList = await fresh.list();
  assert.equal(restoredList.length, 2);
  const restoredA = restoredList.find((m) => m.title === 'A');
  const restoredB = restoredList.find((m) => m.title === 'B');
  assert.equal(restoredA.favorite, true);
  assert.deepEqual(restoredA.tags, ['收藏', '精读']);
  assert.equal(restoredA.note, 'backup note');
  assert.equal(restoredA.savedAt, 1000);

  const again = await fresh.importData(json);
  assert.equal(again.imported, 0);
  assert.equal(again.updated, 2);
  assert.equal((await fresh.list()).length, 2);

  const mixed = await fresh.importData({
    format: 'yueye-kb',
    articles: [json.articles[0], { article: { title: 'bad', blocks: [] } }, { foo: 'bar' }]
  });
  assert.equal(mixed.updated, 1);
  assert.equal(mixed.skipped, 2);
  await assert.rejects(() => fresh.importData({ nope: true }), (err) => err.code === 'INVALID_BACKUP');

  const partial = await fresh.exportData([restoredB.id]);
  assert.equal(partial.articles.length, 1);
  assert.equal(partial.articles[0].meta.title, 'B');
});

test('KB 维护：清理孤立正文与失效索引、统计用量并处理配额错误', async () => {
  const storage = createFakeStorage({
    'kbArticle:kb-orphan-1': sampleArticle(),
    [KB.INDEX_KEY]: [{ id: 'kb-ghost-1', title: 'Ghost', savedAt: 1, updatedAt: 1 }]
  });
  const store = KB.createKBStore(storage);
  const saved = await store.save(sampleArticle({
    title: 'Real', url: 'https://example.com/real', canonicalUrl: 'https://example.com/real'
  }), { now: 500 });
  const repaired = await store.repair();
  assert.equal(repaired.removedOrphans, 1);
  assert.equal(repaired.removedIndex, 1);
  assert.equal(storage.data['kbArticle:kb-orphan-1'], undefined);
  assert.deepEqual((await store.list()).map((m) => m.id), [saved.id]);

  const usage = await store.usage();
  assert.ok(usage.used > 0);
  assert.equal(usage.quota, 10 * 1024 * 1024);
  assert.ok(usage.ratio > 0 && usage.ratio < 1);

  const limitedStorage = createFakeStorage({}, { limitBytes: 1200 });
  const limited = KB.createKBStore(limitedStorage);
  await assert.rejects(() => limited.save(sampleArticle()), (err) => err.code === 'QUOTA_EXCEEDED');
  assert.deepEqual(limitedStorage.data, {});
  await assert.rejects(() => store.save(sampleArticle({ ok: false })), (err) => err.code === 'EMPTY_ARTICLE');
});

test('KB 展示辅助：相对时间、容量与正文纯文本', () => {
  const now = Date.UTC(2027, 0, 2, 12, 0, 0);
  assert.equal(KB.formatRelativeTime(now - 10 * 1000, now), '刚刚');
  assert.equal(KB.formatRelativeTime(now - 5 * 60 * 1000, now), '5 分钟前');
  assert.equal(KB.formatRelativeTime(now - 3 * 3600 * 1000, now), '3 小时前');
  assert.equal(KB.formatRelativeTime(now - 26 * 3600 * 1000, now), '昨天');
  assert.equal(KB.formatRelativeTime(now - 3 * 24 * 3600 * 1000, now), '3 天前');
  const older = new Date(2026, 10, 20, 12, 0, 0).getTime();
  assert.equal(KB.formatRelativeTime(older, now), '2026年11月20日');
  assert.equal(KB.formatRelativeTime(0, now), '');
  assert.equal(KB.formatBytes(512), '512 B');
  assert.equal(KB.formatBytes(2048), '2.0 KB');
  assert.equal(KB.formatBytes(5 * 1024 * 1024), '5.00 MB');
  const text = KB.articlePlainText(KB.sanitizeArticle(sampleArticle()));
  assert.ok(text.includes('First paragraph of the article'));
  assert.ok(text.includes('First item'));
  assert.ok(text.includes('A caption'));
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

test('每个内置站点都有对应的本地小图标', () => {
  for (const rule of Shared.SITE_RULES) {
    const file = path.join(ROOT, 'icons', 'sites', `${rule.id}.png`);
    assert.ok(existsSync(file), `缺少站点图标：icons/sites/${rule.id}.png`);
    const png = readFileSync(file);
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${rule.id} 不是 PNG`);
    assert.equal(png.readUInt32BE(16), 120, `${rule.id} 图标宽度应为 120`);
    assert.equal(png.readUInt32BE(20), 120, `${rule.id} 图标高度应为 120`);
  }
});

test('全部内置站点都配置了专属提取器（不再使用统一提取引擎）', () => {
  const src = read('content/extract.js');
  function registryKeys(name) {
    const m = src.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\n  \\};`));
    assert.ok(m, `缺少 ${name}`);
    return [...m[1].matchAll(/^\s{4}([a-z0-9]+):/gm)].map((x) => x[1]);
  }
  const ids = new Set([...registryKeys('STRUCTURED_EXTRACTORS'), ...registryKeys('DOM_COMBINERS')]);
  for (const rule of Shared.SITE_RULES) {
    assert.ok(ids.has(rule.id), `${rule.id} 缺少专属提取器，不能回退到统一提取引擎`);
  }
});

test('页面不包含内联脚本与内联事件处理器', () => {
  for (const page of ['popup/popup.html', 'reader/reader.html', 'options/options.html', 'library/library.html']) {
    const html = read(page);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
    assert.ok(scripts.length >= 1, page);
    for (const match of scripts) assert.match(match[1], /\bsrc=/, `${page} 存在内联脚本`);
    assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), `${page} 存在内联事件处理器`);
    assert.ok(!/javascript:/i.test(html), `${page} 存在 javascript: 链接`);
  }
});

test('HTML 引用的本地资源全部存在，CSP 兼容', () => {
  for (const page of ['popup/popup.html', 'reader/reader.html', 'options/options.html', 'library/library.html']) {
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
  assert.deepEqual(imports, ['lib/sites.js', 'lib/kb.js']);
  for (const file of ['background.js', 'content/extract.js', 'content/unlock.js', 'popup/popup.js', 'reader/reader.js', 'options/options.js', 'library/library.js', 'lib/sites.js', 'lib/format.js', 'lib/kb.js', 'lib/pdf.js']) {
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
  for (const file of ['reader/reader.js', 'options/options.js', 'popup/popup.js', 'library/library.js', 'lib/pdf.js']) {
    const src = read(file);
    assert.ok(!/innerHTML\s*=/.test(src), `${file} 不应写入 innerHTML`);
    assert.ok(!/outerHTML\s*=/.test(src), `${file} 不应写入 outerHTML`);
    assert.ok(!/insertAdjacentHTML/.test(src), `${file} 不应使用 insertAdjacentHTML`);
  }
});

test('CSS/JS 中不包含不可见的零宽字符', () => {
  const files = walk('.').filter((f) => /\.(js|css|html|json|md)$/.test(f) && !f.startsWith('tests/.artifacts/'));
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
