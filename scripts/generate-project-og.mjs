import { chromium } from 'playwright';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { yearRange } from '../src/lib/project-label.mjs';

const require = createRequire(import.meta.url);
const { parse } = require('yaml');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public/og/projects');
const BG_PATH = join(ROOT, 'public/og/bg.jpg');
const FONT_PATH = join(ROOT, 'public/fonts/ABCAreal-Regular.woff2');
const WIDTH = 1200;
const HEIGHT = 630;
const missingOnly = process.argv.includes('--missing');

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function publishedProjects() {
  const dir = join(ROOT, 'src/content/projects');
  const items = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name, 'index.yaml');
    if (!statSync(join(dir, name)).isDirectory() || !existsSync(path)) continue;
    const data = parse(readFileSync(path, 'utf8'));
    if (data?.published === false) continue;
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    if (!title) continue;
    items.push({
      slug: name,
      title,
      years: yearRange(data?.year, data?.yearEnd),
    });
  }
  return items.sort((a, b) => a.slug.localeCompare(b.slug));
}

function cardHtml({ title, years, bgData, fontData }) {
  const yearBlock = years
    ? `<p class="years">${escapeHtml(years)}</p>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
@font-face {
  font-family: "ABC Areal";
  src: url("${fontData}") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
html, body {
  margin: 0;
  width: ${WIDTH}px;
  height: ${HEIGHT}px;
  overflow: hidden;
  background: #fff;
}
.card {
  box-sizing: border-box;
  width: ${WIDTH}px;
  height: ${HEIGHT}px;
  display: grid;
  place-items: center;
  padding: 80px 140px;
  background: #fff url("${bgData}") center / cover no-repeat;
  font-family: "ABC Areal", sans-serif;
  letter-spacing: -0.02em;
  text-align: center;
  color: #fff;
}
.stack {
  max-width: 900px;
}
.title {
  margin: 0;
  font-size: 49.62px;
  line-height: 52px;
  font-weight: 400;
  color: #fff;
  text-wrap: balance;
}
.years {
  margin: 12px 0 0;
  font-size: 49.62px;
  line-height: 52px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.55);
}
</style>
</head>
<body>
  <div class="card">
    <div class="stack">
      <p class="title">${escapeHtml(title)}</p>
      ${yearBlock}
    </div>
  </div>
</body>
</html>`;
}

async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (first) {
    console.log('og: Playwright Chromium missing; installing…');
    execSync('npx playwright install chromium', { stdio: 'inherit', cwd: ROOT });
    return await chromium.launch();
  }
}

async function main() {
  if (!existsSync(BG_PATH)) {
    console.error('Missing public/og/bg.jpg');
    process.exit(1);
  }
  if (!existsSync(FONT_PATH)) {
    console.error('Missing public/fonts/ABCAreal-Regular.woff2');
    process.exit(1);
  }

  const projects = publishedProjects();
  mkdirSync(OUT_DIR, { recursive: true });

  const targets = missingOnly
    ? projects.filter((project) => !existsSync(join(OUT_DIR, `${project.slug}.jpg`)))
    : projects;

  if (!targets.length) {
    console.log(missingOnly ? 'og: nothing missing' : 'og: no published projects');
    return;
  }

  const bgData = `data:image/jpeg;base64,${readFileSync(BG_PATH).toString('base64')}`;
  const fontData = `data:font/woff2;base64,${readFileSync(FONT_PATH).toString('base64')}`;

  const browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });

  const keep = new Set(projects.map((project) => `${project.slug}.jpg`));
  for (const project of targets) {
    await page.setContent(cardHtml({ ...project, bgData, fontData }), { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const out = join(OUT_DIR, `${project.slug}.jpg`);
    await page.screenshot({
      path: out,
      type: 'jpeg',
      quality: 80,
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    });
    console.log(`og: ${project.slug}`);
  }

  await browser.close();

  if (!missingOnly) {
    for (const name of readdirSync(OUT_DIR)) {
      if (!name.endsWith('.jpg')) continue;
      if (keep.has(name)) continue;
      rmSync(join(OUT_DIR, name));
      console.log(`og: removed ${name}`);
    }
  }

  // Touch a tiny manifest so git sees the folder intent even if empty someday.
  writeFileSync(
    join(OUT_DIR, '.gitkeep'),
    '',
  );

  console.log(`og: wrote ${targets.length} project image(s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
