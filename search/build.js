// Builds the index the narthex search module reads: walks a site's public
// pages and writes
//   records.json        the site's config, and every page, person, and list item
//   terms/<letter>.json the words of the long texts, by first letter (refs.json: Scripture)
//   texts/<path>.json   each long text, [[seconds or null, text]]
//   thumbs/<key>.webp   a small copy of each picture
// Pages are read and words split by src/search/engine.js, the browser's own code.
//
//   node build.js --config <search.config.json> --out <dir> [--previous <dir>] [--force]
//
// --previous  the last index, compared with the new one before it is written.
// --force     write it despite a failed check.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';

(0, eval)(readFileSync(new URL('../src/search/engine.js', import.meta.url), 'utf8'));
export const engine = globalThis.vciSearchEngine;

const DELAY = 250;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export async function get(url) {
  for (let attempt = 1; ; attempt++) {
    let error;
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'narthex-search' }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.text();
      if (r.status === 404 || r.status === 410) return null;
      error = new Error(`HTTP ${r.status}`);
    } catch (e) { error = e; }
    if (attempt === 3) throw error;
    await sleep(attempt * 3000);
  }
}

// { rows: [{ item, paras }], mods: { path: lastmod } }. Any page that cannot be
// read stops the build: the last index stays up, and the next run tries again.
export async function crawl(config, read = get, log = () => {}) {
  const site = config.site.replace(/\/$/, ''), rows = new Map(), parse = (html) => parseHTML(html).document;
  let n = 0;
  const page = async (path) => { if (n++) await sleep(DELAY); return read(site + path); };

  // Lists: every page of each, by Webflow's own "next" link.
  for (const rule of config.lists ?? []) {
    let next = rule.path, before = rows.size;
    for (const seen = new Set(); next && !seen.has(next);) {
      seen.add(next);
      const html = await page(next);
      if (html === null) throw new Error(`${next} is gone`);
      const doc = parse(html);
      for (const row of engine.extractList(doc, rule, config)) if (!rows.has(row.item.url)) rows.set(row.item.url, row);
      const link = [...doc.querySelectorAll('.w-pagination-next')].find((a) => a.getAttribute('href'));
      next = link ? rule.path + link.getAttribute('href').replace(/^[^?]*/, '') : '';
    }
    log(`${rule.path}: ${rows.size - before} items`);
  }

  // The other pages: from the sitemap, or by following links if there is none
  // (Webflow makes no sitemap for a staging site).
  const xml = await page('/sitemap.xml'), mods = xml ? engine.readSitemap(xml, config) : {};
  const queue = xml ? Object.keys(mods).sort() : ['/'], seen = new Set(queue);
  for (let path; (path = queue.shift());) {
    if (engine.listOf(config, path)) continue;
    const html = await page(path);
    if (html === null) { log(`gone: ${path}`); delete mods[path]; continue; }
    const doc = parse(html);
    for (const item of engine.extract(doc, path, config)) rows.set(item.url + ' ' + item.title, { item, paras: null });
    if (xml) continue;
    for (const a of doc.querySelectorAll('a[href^="/"]')) {
      const to = engine.pathOf(a.getAttribute('href'));
      if (seen.has(to) || to.startsWith('//') || /\.\w+$/.test(to) || engine.listOf(config, to) || engine.isPrivate(config, to)) continue;
      seen.add(to);
      queue.push(to);
    }
  }
  log(`${n} pages read`);
  return { rows: [...rows.values()], mods };
}

// Small copies of the pictures, square for people. One that cannot be had keeps
// no thumb, and the browser uses the original.
export async function thumbnails(rows, dir, log = () => {}) {
  mkdirSync(dir, { recursive: true });
  const by = new Map(), keep = new Set();
  for (const { item } of rows) {
    if (!item.image) continue;
    const square = item.type === 'person', key = createHash('sha256').update(item.image + (square ? ' square' : '')).digest('hex').slice(0, 16);
    if (!by.has(key)) by.set(key, { square, image: item.image, items: [] });
    by.get(key).items.push(item);
  }
  const queue = [...by];
  const work = async () => {
    for (let next; (next = queue.pop());) {
      const [key, { square, image, items }] = next, file = join(dir, `${key}.webp`);
      try {
        if (!existsSync(file)) {
          const r = await fetch(image, { signal: AbortSignal.timeout(30000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          writeFileSync(file, await sharp(Buffer.from(await r.arrayBuffer())).resize(256, square ? 256 : 144, { position: square ? 'top' : 'centre' }).webp({ quality: 65 }).toBuffer());
        }
        for (const item of items) item.thumb = key;
        keep.add(`${key}.webp`);
      } catch (e) { log(`no thumbnail for ${items[0].url} (${e.message})`); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  for (const name of readdirSync(dir)) if (!keep.has(name)) rmSync(join(dir, name));
  log(`${keep.size} thumbnails`);
}

// { file name: contents }, the same bytes for the same pages.
export function assemble({ rows, mods, config }) {
  const by = (x) => (x.item.date ?? '') + ' ' + x.item.url + ' ' + x.item.title;
  rows = [...rows].sort((a, b) => (by(a) < by(b) ? -1 : 1)); // a new one adds paragraph numbers at the end
  const files = {}, shards = {}, items = [];
  let n = 0;
  for (const { item, paras } of rows) {
    items.push(paras ? { ...item, paras: paras.length } : item);
    if (!paras) continue;
    files[`texts/${engine.fileOf(item)}.json`] = JSON.stringify(paras);
    for (const [, text] of paras) {
      for (const [shard, keys] of Object.entries(engine.paraKeys(text))) {
        for (const key of keys) ((shards[shard] ??= new Map()).get(key) ?? shards[shard].set(key, []).get(key)).push(n);
      }
      n++;
    }
  }
  // Every shard exists, so a word with a rare first letter is a miss and not an error.
  if (n) for (const shard of [...'0abcdefghijklmnopqrstuvwxyz', engine.REF_SHARD]) {
    const words = shards[shard] ?? new Map();
    files[`terms/${shard}.json`] = JSON.stringify(Object.fromEntries([...words.keys()].sort().map((w) => [w, engine.pack(words.get(w))])));
  }
  const { floor, ...shared } = config;
  files['records.json'] = JSON.stringify({ config: shared, pages: Object.fromEntries(Object.entries(mods).sort()), items });
  return files;
}

const tally = (items) => items.reduce((n, i) => ({ ...n, [i.type]: (n[i.type] ?? 0) + 1 }), {});

// Reasons not to publish, empty when it is fine. A markup change that hides,
// say, every sermon shows up here before it reaches a visitor.
export async function check({ files, config, previous }) {
  const records = JSON.parse(files['records.json']), now = tally(records.items), problems = [];
  for (const [type, least] of Object.entries(config.floor ?? {})) if (!(now[type] >= least)) problems.push(`only ${now[type] ?? 0} ${type}, expected at least ${least}`);
  for (const [type, was] of Object.entries(previous ? tally(previous.items) : {})) if ((now[type] ?? 0) < was * 0.9 - 1) problems.push(`${type} fell from ${was} to ${now[type] ?? 0}`);
  const known = new Set(config.types.map((t) => t.id)), stray = Object.keys(now).filter((t) => !known.has(t));
  if (stray.length) problems.push(`types missing from the config: ${stray}`);
  const index = new engine.Index(records, async (path) => JSON.parse(files[path])), step = Math.ceil(records.items.length / 20);
  for (let i = 0; i < records.items.length; i += step) {
    const { title } = records.items[i];
    if (!(await index.search(title)).hits.slice(0, 12).some((h) => h.item.title === title)) problems.push(`"${title}" does not find itself`);
  }
  return { problems, now };
}

async function main() {
  const { values: a } = parseArgs({ options: { config: { type: 'string' }, out: { type: 'string' }, previous: { type: 'string' }, force: { type: 'boolean' } } });
  if (!a.config || !a.out) throw new Error('--config <file> and --out <dir> are required');
  const config = readJson(a.config), last = a.previous && join(a.previous, 'records.json');
  const previous = last && existsSync(last) ? readJson(last) : null;
  const { rows, mods } = await crawl(config, get, console.log);
  await thumbnails(rows, join(a.out, 'thumbs'), console.log);
  const files = assemble({ rows, mods, config });
  const { problems, now } = await check({ files, config, previous });
  console.log(Object.entries(now).map(([k, n]) => `${n} ${k}`).join(', '));
  if (problems.length) {
    console.error(`Not publishing:\n- ${problems.join('\n- ')}`);
    if (!a.force) process.exit(1);
  }
  for (const dir of ['terms', 'texts']) {
    rmSync(join(a.out, dir), { recursive: true, force: true });
    mkdirSync(join(a.out, dir), { recursive: true });
  }
  for (const [name, text] of Object.entries(files)) writeFileSync(join(a.out, name), text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
