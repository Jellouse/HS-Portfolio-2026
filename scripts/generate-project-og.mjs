import { createHash } from 'node:crypto';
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
// Hash of what each committed card was drawn from. A changed title or year, a new
// background, or a bumped CARD_VERSION marks the card stale.
const MANIFEST_PATH = join(ROOT, 'scripts/og-manifest.json');
// Bump when cardHtml changes, so every card redraws.
const CARD_VERSION = 1;
const WIDTH = 1200;
const HEIGHT = 630;
const args = new Set(process.argv.slice(2));
// Default: redraw every card and remove files that no longer belong.
// --missing: only cards with no file.
// --stale: cards with no file, or whose title, year or artwork changed.
// --soft: a browser that cannot start is a warning, not a failure (the build uses this).
const missingOnly = args.has('--missing');
const staleOnly = args.has('--stale');
const soft = args.has('--soft');

function sha(input) {
  return createHash('sha1').update(input).digest('hex');
}

function readManifest() {
  try {
    const data = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function writeManifest(manifest) {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  const text = `${JSON.stringify(sorted, null, 2)}\n`;
  if (!existsSync(MANIFEST_PATH) || readFileSync(MANIFEST_PATH, 'utf8') !== text) {
    writeFileSync(MANIFEST_PATH, text);
  }
}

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
  const { chromium } = await import('playwright');
  try {
    return await chromium.launch();
  } catch (first) {
    // Vercel's build image lacks Chromium's system libraries, so installing here only wastes time.
    if (process.env.VERCEL) throw first;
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

  const bgBytes = readFileSync(BG_PATH);
  const fontBytes = readFileSync(FONT_PATH);
  const artwork = `${sha(bgBytes)}:${sha(fontBytes)}`;
  const hashFor = (project) => sha(JSON.stringify([CARD_VERSION, artwork, project.title, project.years]));
  const hashes = new Map(projects.map((project) => [project.slug, hashFor(project)]));
  const cardPath = (project) => join(OUT_DIR, `${project.slug}.jpg`);

  const manifest = readManifest();
  const next = { ...manifest };
  let targets;
  if (missingOnly) {
    targets = projects.filter((project) => !existsSync(cardPath(project)));
  } else if (staleOnly) {
    targets = [];
    for (const project of projects) {
      const known = manifest[project.slug];
      if (!existsSync(cardPath(project))) targets.push(project);
      else if (known === undefined) next[project.slug] = hashes.get(project.slug); // adopt a card made before the manifest
      else if (known !== hashes.get(project.slug)) targets.push(project);
    }
  } else {
    targets = projects;
  }

  const keep = new Set(projects.map((project) => `${project.slug}.jpg`));
  const prune = !missingOnly && !soft;

  if (targets.length) {
    let browser;
    try {
      browser = await launchBrowser();
    } catch (err) {
      if (!soft) throw err;
      const first = String(err?.message || err).split('\n')[0];
      console.warn(`og: warning, no browser to draw ${targets.length} card(s): ${first}`);
      for (const project of targets) console.warn(`og:   ${project.slug}`);
      console.warn('og: pages without a card use the default share image until the OG Cards workflow commits one.');
      writeManifest(next);
      return;
    }

    const bgData = `data:image/jpeg;base64,${bgBytes.toString('base64')}`;
    const fontData = `data:font/woff2;base64,${fontBytes.toString('base64')}`;
    const page = await browser.newPage({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    try {
      for (const project of targets) {
        await page.setContent(cardHtml({ ...project, bgData, fontData }), { waitUntil: 'load' });
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await page.screenshot({
          path: cardPath(project),
          type: 'jpeg',
          quality: 80,
          clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
        });
        next[project.slug] = hashes.get(project.slug);
        console.log(`og: ${project.slug}`);
      }
    } finally {
      await browser.close();
    }
  } else {
    console.log(missingOnly ? 'og: nothing missing' : staleOnly ? 'og: all cards current' : 'og: no published projects');
  }

  if (prune) {
    for (const name of readdirSync(OUT_DIR)) {
      if (!name.endsWith('.jpg') || keep.has(name)) continue;
      rmSync(join(OUT_DIR, name));
      console.log(`og: removed ${name}`);
    }
    for (const slug of Object.keys(next)) {
      if (!keep.has(`${slug}.jpg`)) delete next[slug];
    }
  }
  writeManifest(next);

  // Touch a tiny manifest so git sees the folder intent even if empty someday.
  writeFileSync(join(OUT_DIR, '.gitkeep'), '');

  console.log(`og: wrote ${targets.length} project image(s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
