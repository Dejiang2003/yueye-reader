/**
 * 生成测试用的文章配图 tests/assets/photo.png（1200×675）。
 * 用法：node scripts/generate-fixture-photo.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'tests', 'assets');

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8e4cc"/><stop offset="0.55" stop-color="#f1c9a4"/><stop offset="1" stop-color="#e6ad86"/></linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff3dc"/><stop offset="0.55" stop-color="#f8cf9c"/><stop offset="1" stop-color="#ee9a6c"/></radialGradient>
    <linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9b8ae"/><stop offset="1" stop-color="#8ba19c"/></linearGradient>
    <linearGradient id="h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f8c8c"/><stop offset="1" stop-color="#547277"/></linearGradient>
    <linearGradient id="h3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f475e"/><stop offset="1" stop-color="#1b2c40"/></linearGradient>
    <linearGradient id="desk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8efe0"/><stop offset="1" stop-color="#ead7bd"/></linearGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#sky)"/>
  <circle cx="905" cy="205" r="128" fill="url(#sun)" opacity="0.95"/>
  <circle cx="905" cy="205" r="190" fill="none" stroke="#fff1dc" stroke-opacity="0.35" stroke-width="2"/>
  <circle cx="905" cy="205" r="250" fill="none" stroke="#fff1dc" stroke-opacity="0.18" stroke-width="2"/>
  <path d="M0 430 C 150 360 260 380 390 420 C 520 460 640 350 780 385 C 900 415 1040 370 1200 400 L1200 675 L0 675 Z" fill="url(#h1)" opacity="0.75"/>
  <path d="M0 485 C 140 440 280 455 420 495 C 560 535 700 445 850 470 C 980 492 1090 470 1200 455 L1200 675 L0 675 Z" fill="url(#h2)"/>
  <path d="M0 565 C 170 520 330 555 480 580 C 640 607 790 545 950 558 C 1040 565 1130 575 1200 585 L1200 675 L0 675 Z" fill="url(#h3)"/>
  <path d="M0 612 C 200 580 360 600 560 622 C 760 645 960 598 1200 615 L1200 675 L0 675 Z" fill="url(#desk)"/>
  <g opacity="0.92">
    <path d="M470 622 C 520 598 570 594 615 612 C 660 594 715 598 760 622 L 748 650 C 706 634 660 630 615 646 C 570 630 525 634 482 650 Z" fill="#fffaf0"/>
    <path d="M615 612 L615 646" stroke="#d8c3a6" stroke-width="3"/>
    <path d="M500 618 C 540 606 575 606 600 616 M508 630 C 544 618 576 618 600 628 M712 616 C 680 606 648 606 630 616 M728 618 C 692 608 660 608 630 628" fill="none" stroke="#c9b596" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
  </g>
  <g fill="none" stroke="#1f2f44" stroke-opacity="0.5" stroke-width="2.5" stroke-linecap="round">
    <path d="M120 132 q 14 -14 28 0 q 14 -14 28 0"/>
    <path d="M196 104 q 10 -10 20 0 q 10 -10 20 0"/>
    <path d="M300 168 q 9 -9 18 0 q 9 -9 18 0"/>
  </g>
</svg>`;

function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

const browser = findBrowser();
if (!browser) {
  console.error('找不到 Edge / Chrome，请设置 EDGE_PATH 或 CHROME_PATH。');
  process.exit(1);
}

const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'yueye-photo-'));
const pagePath = path.join(tmpDir, 'photo.html');
const outputPath = path.join(OUT_DIR, 'photo.png');
await writeFile(
  pagePath,
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:1200px;height:675px;overflow:hidden;background:#f4dcc2}svg{display:block;width:1200px;height:675px}</style></head><body>${SVG}</body></html>`,
  'utf8'
);
const result = spawnSync(browser, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-extensions',
  '--force-device-scale-factor=1', '--window-size=1200,675',
  `--user-data-dir=${path.join(tmpDir, 'profile')}`,
  `--screenshot=${outputPath}`,
  pathToFileURL(pagePath).href
], { encoding: 'utf8', timeout: 60000 });
await rm(tmpDir, { recursive: true, force: true });
if (result.status !== 0 || !existsSync(outputPath)) {
  console.error('生成配图失败：', result.stderr || result.stdout);
  process.exit(1);
}
console.log('已生成 tests/assets/photo.png');
