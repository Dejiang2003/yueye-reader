/**
 * 生成 icons/icon{16,32,48,128}.png 与 icons/icon.svg。
 * 原理：把 SVG 包进无背景 HTML，用本机 Edge / Chrome 无头截图，
 * 借助浏览器自身的矢量渲染得到边缘平滑的 PNG。
 *
 * 用法：node scripts/generate-icons.mjs
 * 可用环境变量 EDGE_PATH / CHROME_PATH 指定浏览器可执行文件。
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIR = path.join(ROOT, 'icons');
const SIZES = [16, 32, 48, 128];

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="bg" x1="16" y1="8" x2="112" y2="122" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#243654"/>
      <stop offset="0.55" stop-color="#152135"/>
      <stop offset="1" stop-color="#0B121D"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1" gradientTransform="translate(22 12) rotate(48) scale(96)" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#7FB6BC" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#7FB6BC" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="paper" x1="40" y1="18" x2="84" y2="106" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFFDF7"/>
      <stop offset="0.55" stop-color="#FBF4E6"/>
      <stop offset="1" stop-color="#EFE0C6"/>
    </linearGradient>
    <linearGradient id="ribbon" x1="70" y1="84" x2="82" y2="118" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#2F7C86"/>
      <stop offset="1" stop-color="#164B54"/>
    </linearGradient>
    <clipPath id="clip"><rect width="128" height="128" rx="28"/></clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="128" height="128" fill="url(#bg)"/>
    <rect width="128" height="128" fill="url(#glow)"/>
    <circle cx="112" cy="14" r="34" fill="none" stroke="#DCE7F7" stroke-opacity="0.10" stroke-width="1.5"/>
    <circle cx="112" cy="14" r="50" fill="none" stroke="#DCE7F7" stroke-opacity="0.06" stroke-width="1.5"/>

    <!-- 后层纸页 -->
    <rect x="31" y="21" width="64" height="85" rx="8" fill="#D9C8AC" opacity="0.55" transform="rotate(-7 63 63)"/>
    <!-- 纸页投影 -->
    <rect x="34" y="24" width="64" height="86" rx="9" fill="#050A12" opacity="0.38"/>
    <!-- 主纸页（右上折角） -->
    <path d="M37 18H78L93 33V96A8 8 0 0 1 85 104H37A8 8 0 0 1 29 96V26A8 8 0 0 1 37 18Z" fill="url(#paper)"/>
    <path d="M78 18V33H93Z" fill="#DBC8A7"/>
    <path d="M78 18V33H93" fill="none" stroke="#B9A482" stroke-opacity="0.55" stroke-width="1.4" stroke-linejoin="round"/>

    <!-- 标题线与正文线 -->
    <rect x="39" y="41" width="25" height="6.5" rx="3.25" fill="#1E5C66"/>
    <rect x="39" y="56" width="44" height="4.6" rx="2.3" fill="#1A2438" opacity="0.86"/>
    <rect x="39" y="66" width="37" height="4.6" rx="2.3" fill="#1A2438" opacity="0.74"/>
    <rect x="39" y="76" width="43" height="4.6" rx="2.3" fill="#1A2438" opacity="0.80"/>
    <rect x="39" y="86" width="24" height="4.6" rx="2.3" fill="#1A2438" opacity="0.68"/>

    <!-- 朱红书签 -->
    <path d="M69 84H81V118L75 112.5L69 118Z" fill="url(#ribbon)"/>
    <path d="M69 84H81V88H69Z" fill="#0E353B" opacity="0.35"/>

    <!-- 星芒 -->
    <path d="M105 17.5C105.9 22.4 108.1 24.6 113 25.5C108.1 26.4 105.9 28.6 105 33.5C104.1 28.6 101.9 26.4 97 25.5C101.9 24.6 104.1 22.4 105 17.5Z" fill="#F6CE83"/>
    <circle cx="96" cy="14" r="2" fill="#F6CE83" opacity="0.7"/>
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
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

async function main() {
  const browser = findBrowser();
  if (!browser) {
    console.error('找不到 Edge / Chrome，请设置环境变量 EDGE_PATH 或 CHROME_PATH 后重试。');
    process.exit(1);
  }

  await writeFile(path.join(ICON_DIR, 'icon.svg'), `${SVG}\n`, 'utf8');

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'yueye-icons-'));
  const pagePath = path.join(tmpDir, 'icon.html');

  try {
    for (const size of SIZES) {
      const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent;}
svg{display:block;width:${size}px;height:${size}px;}
</style></head><body>${SVG}</body></html>`;
      await writeFile(pagePath, html, 'utf8');

      const outputPath = path.join(ICON_DIR, `icon${size}.png`);
      const profileDir = path.join(tmpDir, `profile-${size}`);
      const args = [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--default-background-color=00000000',
        '--force-device-scale-factor=1',
        `--window-size=${size},${size}`,
        `--user-data-dir=${profileDir}`,
        `--screenshot=${outputPath}`,
        pathToFileURL(pagePath).href
      ];
      const result = spawnSync(browser, args, { encoding: 'utf8', timeout: 60000 });
      if (result.status !== 0) {
        throw new Error(`渲染 ${size}px 图标失败：${result.stderr || result.stdout}`);
      }
      const png = await readFile(outputPath);
      const width = png.readUInt32BE(16);
      const height = png.readUInt32BE(20);
      if (width !== size || height !== size) {
        throw new Error(`图标尺寸不符：期望 ${size}×${size}，实际 ${width}×${height}`);
      }
      console.log(`已生成 icons/icon${size}.png (${width}×${height}, ${png.length} 字节)`);
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

await main();
