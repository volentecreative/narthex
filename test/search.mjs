// The search module and its index builder, against a small made-up site.
// PLAYWRIGHT=<path to its index.js> uses another copy. Needs `npm ci --prefix search` and playwright (see smoke.mjs). BROWSER=webkit to switch.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemble, check, crawl } from '../search/build.js';

const root = join(import.meta.dirname, '..');
const playwright = await import(process.env.PLAYWRIGHT || 'playwright');
const PNG = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
const talk = (slug, title, kind, by, passage, date) => `<div class="talk"><a href="/media/${slug}"><img src="${PNG}"></a><i k="t">${title}</i><i k="k">${kind}</i><i k="s">${by}</i><i k="p">${passage}</i><i k="d">${date}</i></div>`;
const page = (title, main) => `<!DOCTYPE html><title>${title} | Test Church</title><main>${main}</main>`;
const list = [
  talk('hail', 'Hail to the King', 'Sermon', 'Andy Naselli', '1 Timothy 1:12-17', 'December 6, 2026'), talk('unto-us', 'Unto Us a Child', 'Sermon', 'Jared Lawson', 'Isaiah 9:2–7', 'December 13, 2026'),
  talk('rest', 'Rest', 'Sermon', 'Jared Lawson', 'Psalm 23', 'May 3, 2020'), talk('work', 'Work', 'Sermon', 'Jared Lawson', 'Genesis 2', 'May 10, 2020'), talk('creeds', 'The Creeds', 'Class', 'Zach Lee', '', 'June 1, 2019')
];
const site = {
  '/': page('Home', '<h1>Home</h1><p>Welcome to our church.</p><a href="/about/leadership">Leaders</a><a href="/visit/sundays?x=1">Visit</a><a href="/private">x</a>'),
  '/visit/sundays': page('Sundays', '<h1>Sundays</h1><p>We meet at ten.</p><div id="parking"><h2>Parking</h2><p>Use the gravel lot.</p></div><div vci-accordion="item"><div vci-accordion="trigger">What should I wear?</div><div vci-accordion="body"><p>Come as you are, in jeans or a suit.</p></div></div><section class="cta">Reach out about baptism.</section>'),
  '/about/leadership': page('Leadership', `<h1>Leadership</h1><div id="staff"><div class="leader"><img src="${PNG}"><h3>Jared Lawson</h3><p>Pastor</p></div></div><div id="elders"><div class="leader"><h3>Jared Lawson</h3><p>Elder</p></div></div>`),
  '/media': page('Media', list.slice(0, 3).join('') + '<a class="w-pagination-next" href="?p=2">Next</a>'),
  '/media?p=2': page('Media', list.slice(3).join('')),
  '/articles': page('Articles', '<div class="post"><a href="/articles/loved"><h3>Loved</h3></a><div class="copy"><p>We see it on billboards and bumper stickers, and most of us drive on by without another thought about what any of it could mean for us today, or for anyone else who happens to be on the road beside us this morning.</p><p>Without a foundation it is a house built on sand, just like Matthew 7:26 says.</p></div></div>')
};
const f = (k) => `[k="${k}"]`;
const config = {
  site: 'http://test', types: [['sermon', 'Sermons'], ['class', 'Classes'], ['article', 'Articles'], ['page', 'Pages'], ['person', 'People']].map(([id, label]) => ({ id, label })),
  latest: { type: 'sermon', label: 'Latest sermons' },
  lists: [
    { path: '/media', prefix: '/media/', item: '.talk', fresh: true, type: 'sermon', types: { Class: 'class' }, fields: { kind: f('k'), title: f('t'), speaker: f('s'), passage: f('p'), date: f('d'), image: 'img@src' } },
    { path: '/articles', prefix: '/articles/', item: '.post', type: 'article', text: '.copy', fields: { title: 'h3' } }
  ],
  inside: [{ type: 'person', item: '.leader', fields: { title: 'h3', role: 'p[]', image: 'img@src' } }],
  skip: ['.cta'], private: ['/private'], floor: { sermon: 4 }
};

const results = [];
const test = async (name, fn) => { try { await fn(); results.push(1); console.log('  ✓', name); } catch (e) { results.push(0); console.log('  ✗', name, '\n   ', e.message.split('\n').slice(0, 6).join('\n    ')); } };

const built = await crawl(config, async (url) => site[url.replace('http://test', '')] ?? null);
const files = assemble({ ...built, config }), items = JSON.parse(files['records.json']).items;
const titled = (t) => items.filter((i) => i.title === t);
console.log('builder');
await test('reads every page of a list, and other pages by following links', () => assert.deepEqual(items.map((i) => i.url).sort(), ['/', '/about/leadership', '/about/leadership#staff', '/articles/loved', '/media/creeds', '/media/hail', '/media/rest', '/media/unto-us', '/media/work', '/visit/sundays']));
await test('maps kinds to types and dates to ISO', () => { assert.equal(titled('The Creeds')[0].type, 'class'); assert.equal(titled('Hail to the King')[0].date, '2026-12-06'); });
await test('the same site tagged with attributes needs no selectors', async () => {
  const names = { t: 'title', k: 'kind', s: 'speaker', p: 'passage', d: 'date' };
  const tag = (html) => html.replace(/ k="(\w)"/g, (_, k) => ` vci-search-field="${names[k]}"`)
    .replaceAll('class="talk"', 'vci-search-item="sermon"').replaceAll('class="post"', 'vci-search-item="article"').replaceAll('class="copy"', 'vci-search-field="text"')
    .replaceAll('class="leader"', 'vci-search-item="Person"').replaceAll('class="cta"', 'vci-search-skip').replaceAll('<img ', '<img vci-search-field="image" ')
    .replace(/<h3>/g, '<h3 vci-search-field="title">').replace(/<p>(Pastor|Elder)/g, '<p vci-search-field="role">$1');
  const tagged = Object.fromEntries(Object.entries(site).map(([path, html]) => [path, tag(html)]));
  tagged['/'] = tagged['/'].replace('</main>', tag(list[0]) + '</main>'); // "latest sermon" on the home page: no second record
  const bare = { ...config, lists: [{ path: '/media', prefix: '/media/', type: 'sermon', types: { Class: 'class' } }, { path: '/articles', prefix: '/articles/', type: 'article' }], inside: undefined, skip: undefined };
  const twin = assemble({ ...(await crawl(bare, async (url) => tagged[url.replace('http://test', '')] ?? null)), config: bare });
  const flat = (text) => JSON.parse(text).items.map((i) => Object.fromEntries(Object.entries(i).sort()));
  assert.deepEqual(flat(twin['records.json']), flat(files['records.json']));
});
await test('one record for a person listed twice', () => assert.deepEqual(titled('Jared Lawson').map((p) => p.role), ['Pastor, Elder']));
await test('questions belong to their page; skipped blocks do not', () => { const body = JSON.stringify(titled('Sundays')[0].body); assert.match(body, /What should I wear/); assert.doesNotMatch(body, /baptism/); });
await test('passes its own check, and refuses a big drop', async () => {
  assert.deepEqual((await check({ files, config })).problems, []);
  assert.match((await check({ files, config, previous: { items: [...items, ...Array(9).fill({ type: 'sermon' })] } })).problems[0], /sermon fell from 13 to 4/);
});

let broken = false, slow = 0;
const server = createServer((req, res) => {
  const path = decodeURI(req.url);
  const send = (body, type) => { res.writeHead(200, { 'content-type': type }); res.end(body); };
  if (path === '/dist/search.js') return send(readFileSync(join(root, 'dist/search.js')), 'text/javascript');
  if (path.startsWith('/index/')) { const body = !broken && files[path.slice(7)]; if (body) return send(body, 'application/json'); }
  else if (path === '/fixture' || path === '/media/hail') return send(readFileSync(join(root, 'test/fixtures/search.html')), 'text/html');
  else if (path === '/media') return setTimeout(() => send(site['/media'].replace('</main>', talk('brand-new', 'Fresh Bread', 'Sermon', 'Guest', '', 'December 20, 2026') + '</main>').replace('Rest<', 'Rest for the Tired<'), 'text/html'), slow);
  else if (site[path]) return send(site[path], 'text/html');
  res.writeHead(404); res.end();
}).listen(0);
const at = `http://localhost:${server.address().port}`;
const browser = await (playwright.default ?? playwright)[process.env.BROWSER || 'chromium'].launch();
const RESULTS = '[vci-search="results"]', TITLES = `${RESULTS} [vci-search-slot="title"]`;
async function fresh() {
  const p = await browser.newPage({ viewport: { width: 900, height: 700 } });
  p.setDefaultTimeout(5000);
  p.errors = []; p.requests = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('request', (r) => p.requests.push(new URL(r.url()).pathname));
  await p.goto(at + '/fixture');
  p.titles = () => p.$$eval(TITLES, (n) => n.map((e) => e.textContent));
  p.search = async (q) => { await p.fill('[vci-search="input"]', q); await p.waitForFunction((q) => (document.querySelector('[vci-search="status"]').textContent || '').includes(q), q); return p.titles(); };
  p.open = async () => { await p.click('#trigger'); await p.waitForSelector(TITLES); };
  return p;
}
console.log('browser');
const p = await fresh();
await test('preloads the index and the newest items before it is opened', async () => {
  await p.waitForResponse((r) => r.url().endsWith('/media')).catch(() => {});
  assert.deepEqual(['/index/records.json', '/media'].filter((u) => !p.requests.includes(u)), []);
});
await test('opened early on a slow connection, the first list is already the right one', async () => {
  slow = 700; const s = await fresh();
  await s.evaluate((sel) => { window.firsts = []; new MutationObserver(() => { const t = document.querySelector(sel); if (t) window.firsts.push(t.textContent); }).observe(document.querySelector('dialog'), { childList: true, subtree: true }); }, TITLES);
  await s.open(); await s.waitForTimeout(1200); slow = 0;
  assert.deepEqual([...new Set(await s.evaluate(() => window.firsts))], ['Fresh Bread']);
  await s.close();
});
await test('opens from the button, focuses the field, locks the page, shows the latest', async () => {
  await p.open();
  assert.equal(await p.evaluate(() => document.activeElement.type), 'search');
  assert.equal(await p.evaluate(() => document.body.style.overflow), 'hidden');
  assert.match(await p.textContent(RESULTS), /Latest sermons/);
});
await test('adds new list items and edits without a rebuild', async () => { await p.waitForFunction((s) => document.querySelector(s).textContent === 'Fresh Bread', TITLES); assert.deepEqual(await p.search('tired'), ['Rest for the Tired']); });
await test('typos, references, phrases, and questions', async () => {
  assert.deepEqual(await p.search('nasseli'), ['Hail to the King']);
  assert.deepEqual(await p.search('1 tim 1:15'), ['Hail to the King']);
  assert.deepEqual(await p.search('"built on sand"'), ['Loved']);
  assert.match(await p.textContent(RESULTS), /house built on sand/);
  assert.deepEqual(await p.search('what should i wear'), ['Sundays']);
});
await test('a section match links to its section; nested pages name their folder', async () => { await p.search('gravel'); assert.equal(await p.getAttribute(`${RESULTS} a`, 'href'), '/visit/sundays#parking'); assert.match(await p.textContent(RESULTS), /Visit/); });
await test('groups, see all, and filters', async () => {
  await p.search('lawson');
  assert.match(await p.textContent(RESULTS), /People \(1\)/);
  assert.equal(await p.locator(`${RESULTS} [vci-search-slot="see-all"]:visible`).count(), 0); // two of two
  await p.click('[vci-search-value="person"]');
  await p.waitForFunction((s) => document.querySelectorAll(s).length === 1, TITLES);
  assert.equal(await p.getAttribute('[vci-search-value="person"]', 'aria-pressed'), 'true');
  assert.ok(await p.$eval(`${RESULTS} img`, (i) => i.classList.contains('is-person')));
  await p.click('[vci-search-value="all"]');
});
await test('arrow keys select, the highlight follows, Enter opens', async () => {
  await p.search('hail');
  await p.press('[vci-search="input"]', 'ArrowDown');
  const [r, g] = await p.evaluate(() => [document.querySelector('[vci-search="results"] a.is-active'), document.querySelector('[vci-search="highlight"].is-active')].map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(Math.abs(r.top - g.top) < 1 && Math.abs(r.height - g.height) < 1, `${r.top} ${g.top}`);
  await p.keyboard.press('Enter');
  await p.waitForURL('**/media/hail');
});
const q = await fresh();
await test('no results, clear, Escape unlocks', async () => {
  await q.open();
  await q.search('zzqqxx');
  assert.equal(await q.isVisible('[vci-search="empty"]'), true);
  await q.click('[vci-search="clear"]');
  await q.waitForSelector(TITLES);
  await q.keyboard.press('Escape');
  await q.waitForFunction(() => document.body.style.overflow === '');
});
await test('the close button', async () => { await q.click('#trigger'); await q.click('[vci-search="close"]'); await q.waitForFunction(() => !document.querySelector('dialog').open); });
await test('/ opens it, but not while typing elsewhere', async () => {
  await q.focus('#other'); await q.keyboard.press('/');
  assert.equal(await q.$eval('dialog', (d) => d.open), false);
  await q.evaluate(() => document.activeElement.blur()); await q.keyboard.press('/');
  await q.waitForFunction(() => document.querySelector('dialog').open);
});
await test('GA4 events, with contact details redacted', async () => {
  await q.search('hail'); await q.keyboard.press('Escape'); await q.click('#trigger'); await q.search('me@example.com'); await q.keyboard.press('Escape');
  await q.waitForFunction(() => events.some((e) => e[1].search_term === '(redacted)'));
  const events = await q.evaluate(() => window.events);
  assert.deepEqual(events.filter((e) => e[0] === 'search_open').map((e) => e[1].method), ['button', 'button', 'shortcut', 'button']);
  assert.ok(events.some((e) => e[0] === 'search' && e[1].search_term === 'hail' && e[1].results_count === 1));
  assert.doesNotMatch(JSON.stringify(events), /example\.com/);
});
await test('says so when the index is unreachable, and recovers', async () => {
  broken = true; const b = await fresh();
  await b.click('#trigger'); await b.waitForSelector('[vci-search="error"]:not([hidden])');
  broken = false; await b.keyboard.press('Escape'); await b.click('#trigger'); await b.waitForSelector(TITLES);
  assert.equal(await b.isVisible('[vci-search="error"]'), false);
});
await test('no page errors', () => assert.deepEqual([...p.errors, ...q.errors], []));
await browser.close(); server.close();
if (results.includes(0)) process.exit(1);
console.log(`${results.length} passed`);
