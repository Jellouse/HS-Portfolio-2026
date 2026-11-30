import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticRoot = [join(root, '.vercel/output/static'), join(root, 'dist/client')].find((dir) =>
  existsSync(join(dir, 'index.html')),
);
if (!staticRoot) {
  console.error('Run npm run build first.');
  process.exit(1);
}

const read = (path) => readFileSync(join(staticRoot, path), 'utf8');
const textOf = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'");

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const home = read('index.html');
const shop = read('shop/index.html');
const work = read('work/tonys-chocolonely/index.html');
const service = read('services/physical-build/index.html');
const missing = read('404.html');
const llmsHref = 'https://humansize.de/llms.txt';
const alternate = `<link rel="alternate" type="text/plain" href="${llmsHref}" title="llms.txt">`;

for (const [name, html] of [
  ['/', home],
  ['/shop/', shop],
  ['/work/tonys-chocolonely/', work],
  ['/services/physical-build/', service],
]) {
  assert(html.includes(alternate), `${name} links llms.txt`);
}
assert(!missing.includes('llms.txt'), '404 does not link llms.txt');
assert(!missing.includes('rel="alternate"'), '404 has no alternate link');

for (const [name, html] of [
  ['/', home],
  ['/shop/', shop],
]) {
  const index = html.match(/<div class="sr-only" data-agent-index data-no-reveal>([\s\S]*?)<\/div>/);
  assert(index, `${name} has the agent index`);
  const block = index[1];
  assert(!/display:\s*none|aria-hidden/.test(block), `${name} index stays in the accessibility tree`);
  assert(!/<noscript/i.test(block), `${name} index is not noscript`);
  for (const href of [
    '/services/physical-build/',
    '/services/digital-build/',
    '/services/',
    '/shop/',
    'mailto:schnettker.johann@gmail.com',
  ]) {
    assert(block.includes(`href="${href}"`), `${name} links ${href}`);
  }
  const projectList = block.match(/<h2>Projects<\/h2>\s*<ul>([\s\S]*?)<\/ul>/);
  assert(projectList, `${name} has a project list`);
  const projects = [...projectList[1].matchAll(/href="(\/work\/[^"]+\/)"/g)].map((match) => match[1]);
  const products = [...block.matchAll(/href="(\/shop\/[^"]+\/)"/g)].map((match) => match[1]);
  assert(new Set(projects).size === projects.length && projects.length >= 1, `${name} lists each project once`);
  assert(products.length >= 1, `${name} lists products`);
  assert(block.includes('tabindex="-1"'), `${name} links stay out of tab order`);
  const text = textOf(block);
  assert(/Physical Build/.test(text) && /Digital Build/.test(text), `${name} names both services`);
  assert(/70€/.test(text), `${name} shows the seed price`);
  assert(text.includes('schnettker.johann@gmail.com'), `${name} shows the email`);
}

const homeText = textOf(home);
const shopText = textOf(shop);
assert(homeText.includes('Humansize'), 'home keeps the landing title');
assert(homeText.includes('I partner with companies and artists'), 'home keeps the landing body');
assert(shopText.includes('Humansize'), 'shop keeps the landing title');

const homeIndex = home.match(/data-agent-index[\s\S]*?<\/div>/)[0];
const shopIndex = shop.match(/data-agent-index[\s\S]*?<\/div>/)[0];
assert(shopIndex.indexOf('href="/shop/') < shopIndex.indexOf('href="/services/'), 'shop page lists the shop first');
assert(homeIndex.indexOf('href="/services/') < homeIndex.indexOf('href="/shop/'), 'home lists services before the shop');

console.log('agent index: ok');
