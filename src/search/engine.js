/* narthex search engine: words, Scripture references, reading pages, ranking.
 * No DOM of its own, so the page (src/modules/search.js) and the index builder
 * (search/build.js, in Node) run the same code and cannot disagree about how a
 * page is read or a word is split. Not ES5: async functions and \p{} classes,
 * which every browser with <dialog> has.
 *
 * What a site is made of comes from its config, which the builder stores in
 * the index. The fields: search/README.md. */
(function () {
  'use strict';
  var root = typeof window === 'undefined' ? globalThis : window;
  if (root.vciSearchEngine) return;

  /* ---------- words ---------- */
  var WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  var STOP = {};
  ('a about after again all also am an and any are as at be because been before being but by can could did do does ' +
    'doing don dont down for from get go going had has have he her here him his how i if in into is it its just know ' +
    'let like may me might more much must my no not now of on one or our out over re say says shall should so some than that thats the their them then ' +
    'there these they thing things this those to up us very was we were what when where which who why will with would ' +
    'you your').split(' ').forEach(function (x) { STOP[x] = 1; });

  function norm(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();
  }
  function scan(text) {
    var out = [], m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(text))) out.push({ w: norm(m[0]), s: m.index, e: m.index + m[0].length });
    return out;
  }
  function words(text) { return scan(text).map(function (t) { return t.w; }); }
  // Too common, or too short a number, to be worth its size in the transcript index.
  function common(w) { return STOP[w] === 1 || w.length < 2 || /^\d{1,3}$/.test(w); }

  // Edit distance with swaps, up to max. With prefix, the distance to the
  // closest beginning of b, for a word still being typed.
  function distance(a, b, max, prefix) {
    if (a.length - b.length > max || (!prefix && b.length - a.length > max)) return max + 1;
    var before, row = [], prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      row = [i];
      var low = i;
      for (j = 1; j <= b.length; j++) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
        if (row[j] < low) low = row[j];
      }
      if (low > max) return max + 1;
      before = prev; prev = row;
    }
    return prefix ? Math.min.apply(null, row) : row[b.length];
  }

  /* ---------- Scripture references ---------- */
  // key: the names people write. The first is the full name.
  var BOOKS = {};
  ('gen:genesis gn|ex:exodus exod|lev:leviticus lv|num:numbers nm|deut:deuteronomy dt|josh:joshua|judg:judges jdg|' +
    'ruth:ruth|#sam:samuel sa|#kgs:kings ki kin|#chr:chronicles chron ch|ezra:ezra|neh:nehemiah|esth:esther est|job:job|' +
    'ps:psalms psalm psa pss|prov:proverbs prv pr|eccl:ecclesiastes ecc|song:song_of_solomon song_of_songs sos|' +
    'isa:isaiah|jer:jeremiah|lam:lamentations|ezek:ezekiel ezk|dan:daniel dn|hos:hosea|joel:joel|amos:amos|' +
    'obad:obadiah|jonah:jonah jon|mic:micah|nah:nahum|hab:habakkuk|zeph:zephaniah|hag:haggai|zech:zechariah zec|' +
    'mal:malachi|matt:matthew mt|mark:mark mk|luke:luke lk|john:john jn|acts:acts|rom:romans rm|#cor:corinthians co|' +
    'gal:galatians|eph:ephesians|phil:philippians php|col:colossians|#thess:thessalonians thes th|#tim:timothy ti|' +
    'titus:titus|phlm:philemon phm|heb:hebrews|jas:james jm|#pet:peter pe pt|#john:john jn|jude:jude|rev:revelation revelations')
    .split('|').forEach(function (row) {
      var key = row.split(':')[0], names = row.split(':')[1].split(' ');
      if (names.indexOf(key.replace('#', '')) < 0) names.push(key.replace('#', ''));
      names.forEach(function (n) { BOOKS[(key[0] === '#' ? '#' : '') + n.replace(/_/g, ' ')] = key; });
    });
  var ORDINAL = { 1: 1, '1st': 1, first: 1, i: 1, 2: 2, '2nd': 2, second: 2, ii: 2, 3: 3, '3rd': 3, third: 3, iii: 3 };
  function names(numbered) {
    return Object.keys(BOOKS).filter(function (n) { return (n[0] === '#') === numbered; })
      .map(function (n) { return n.replace('#', ''); })
      .sort(function (a, b) { return b.length - a.length; }).join('|');
  }
  var BOOK = '\\b(?:(1|2|3|1st|2nd|3rd|first|second|third|i|ii|iii)\\s+(' + names(true) + ')|(' + names(false) + '))\\b\\.?';
  // "1 Timothy 2:11–12", "1 Timothy 1, 12-17", "Romans 8 verse 28", "1 Timothy 2:11–3:1"
  var PLACE = '(?:\\s*,?\\s*(?:chapter\\s+)?(\\d{1,3})(?:SEP(\\d{1,3})(?!\\s+(?:' + names(true) + ')\\b)(?:\\s*(?:[-–—]|to|through)\\s*(?:(\\d{1,3}):)?(\\d{1,3}))?)?)?(?![\\d])';
  var REF = new RegExp(BOOK + PLACE.replace('SEP', '(?:\\s*:\\s*|\\.|\\s*,?\\s*(?:verses?|vv?\\.?)\\s*|,\\s*)'), 'gi');
  // Slugs and typed queries also leave the colon out: "1 timothy 1 12 17".
  var REF_LOOSE = new RegExp(BOOK + PLACE.replace('SEP', '(?:\\s*:\\s*|\\.|\\s*,?\\s*(?:verses?|vv?\\.?)\\s*|,\\s*|\\s+)')
    .replace('[-–—]|to|through', '[-–—]|to|through|(?=\\d)'), 'gi');

  // [{ book, ch, from, to, ch2, s, e }] A book with no chapter counts only when
  // it is numbered: "John" and "Mark" are people too.
  function refs(text, loose) {
    var re = loose ? REF_LOOSE : REF, out = [], m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      var ch = +m[4] || 0;
      if (!ch && (!m[1] || /^i+$/i.test(m[1]))) continue;
      var n = m[1] ? ORDINAL[m[1].toLowerCase()] : '', book = m[1] ? BOOKS['#' + m[2].toLowerCase()].replace('#', n) : BOOKS[m[3].toLowerCase()];
      if (n === 3 && book !== '3john') continue;
      var from = +m[5] || 0, to = +m[7] || from, ch2 = +m[6] || 0;
      if (ch2 <= ch) ch2 = 0;
      if (!ch2 && to < from) to = from;
      out.push({ book: book, ch: ch, from: from, to: to, ch2: ch2, s: m.index, e: m.index + m[0].replace(/[\s,.]+$/, '').length });
    }
    return out;
  }
  // How well a reference in the content answers the one asked for, 0 to 1.
  function refQuality(q, r) {
    if (q.book !== r.book) return 0;
    if (!q.ch) return r.ch ? 0.9 : 1;
    if (!r.ch) return 0;
    if (r.ch2 && q.ch > r.ch && q.ch < r.ch2) return 0.9;
    if (r.ch2 && q.ch === r.ch2) return !q.from || q.from <= r.to ? 0.95 : 0;
    if (q.ch !== r.ch) return 0;
    if (!q.from) return 1;
    if (!r.from) return 0.4;
    var end = r.ch2 ? 200 : r.to;
    return q.from <= end && (q.to || q.from) >= r.from ? (q.from === r.from ? 1 : 0.9) : 0;
  }
  // The keys a reference is filed under in the transcript index.
  function refKeys(r) {
    var out = [r.book];
    if (r.ch) out.push(r.book + '.' + r.ch);
    if (r.ch2) out.push(r.book + '.' + r.ch2);
    if (r.from && !r.ch2) for (var v = r.from; v <= Math.min(r.to, r.from + 40); v++) out.push(r.book + '.' + r.ch + '.' + v);
    return out;
  }

  /* ---------- transcript index: files and keys ---------- */
  // Paragraphs are numbered through all sermons in record order. A shard maps
  // each word to its paragraphs, as base-36 gaps: "1c,4,2f".
  function shardOf(word) { var c = word[0]; return c >= 'a' && c <= 'z' ? c : '0'; }
  var REF_SHARD = 'refs';
  function paraKeys(text) {
    var out = {}, seen = {};
    words(text).forEach(function (w) { if (!common(w) && !seen[w]) { seen[w] = 1; (out[shardOf(w)] = out[shardOf(w)] || []).push(w); } });
    refs(text).forEach(function (r) {
      refKeys(r).forEach(function (k) { if (!seen['ref ' + k]) { seen['ref ' + k] = 1; (out[REF_SHARD] = out[REF_SHARD] || []).push(k); } });
    });
    return out;
  }
  function pack(ids) {
    var last = 0;
    return ids.map(function (id) { var gap = id - last; last = id; return gap.toString(36); }).join(',');
  }
  function unpack(s) {
    var at = 0;
    return s.split(',').map(function (gap) { return (at += parseInt(gap, 36)); });
  }

  /* ---------- reading a page ---------- */
  var SKIP = 'script,style,noscript,template,svg,nav,footer,form,button,dialog,h1,.w-condition-invisible,.w-dyn-empty,[hidden],[aria-hidden="true"],' +
    '[vci-button],[vci-modal="dialog"],[vci-modal="drawer"],[vci-search-skip]';
  // Cards tagged in the markup, so config needs no selectors:
  // vci-search-item="<type id>", with vci-search-field="title" and so on inside.
  var ITEM = '[vci-search-item]', FIELDS = {};
  ['title', 'speaker', 'series', 'role', 'passage', 'date', 'image', 'kind', 'text'].forEach(function (k) {
    var sel = '[vci-search-field="' + k + '"]';
    FIELDS[k] = k === 'image' ? 'img' + sel + ',' + sel + ' img@src' : sel + (k === 'speaker' || k === 'role' ? '[]' : '');
  });
  var FAQ = { item: '[vci-accordion="item"]', question: '[vci-accordion="trigger"]', answer: '[vci-accordion="body"]' };
  var INLINE = /^(a|abbr|b|cite|code|em|i|mark|q|s|small|span|strong|sub|sup|u)$/i;

  function decode(s) {
    return String(s || '').replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi, function (m, dec, hex, name) {
      return name ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[name.toLowerCase()] : String.fromCodePoint(dec ? +dec : parseInt(hex, 16));
    });
  }
  function tidy(s) { return (s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim(); }
  function textOf(el) { return el ? tidy(el.textContent) : ''; }
  function attr(el, name) { return (el && el.getAttribute(name)) || ''; }
  function all(el, sel) { return Array.prototype.slice.call(el.querySelectorAll(sel)); }
  function pathOf(href) { return decode(href).replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/\/$/, '') || '/'; }
  function isPrivate(config, path) { return (config.private || []).indexOf(path) >= 0; }
  // The list a page's items belong to, if it is an item: /media/<slug>.
  function listOf(config, path) {
    return (config.lists || []).filter(function (l) { return path.indexOf(l.prefix) === 0; })[0];
  }

  // [[heading, anchor id, text]]: the page's own copy, split at its headings, so
  // a match deep in a long page can link to its section.
  function sections(main, config) {
    var out = [['', '', '']], used = {}, faq = config.faq || FAQ;
    var skip = [SKIP, ITEM, faq.item].concat(config.skip || [], (config.inside || []).map(function (r) { return r.item || ITEM; })).join(',');
    var cards = (config.lists || []).map(function (l) { return 'a[href^="' + l.prefix + '"]'; }).join(',');
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { out[out.length - 1][2] += c.data; continue; }
        if (c.nodeType !== 1 || c.matches(skip)) continue;
        // Lists of things that are records themselves: they speak for themselves.
        if (cards && c.matches('.w-dyn-list') && c.querySelector(cards)) continue;
        if (/^h[2-4]$/i.test(c.tagName)) {
          var host = c.closest('[id]:not([id^="w-node"])'), id = host && main.contains(host) ? host.id : '';
          out.push([textOf(c), used[id] ? '' : id, '']);
          used[id] = 1;
          continue;
        }
        if (INLINE.test(c.tagName)) { walk(c); continue; }
        out[out.length - 1][2] += ' ';
        walk(c);
        out[out.length - 1][2] += ' ';
      }
    })(main);
    return out.map(function (x) { return [x[0], x[1], tidy(x[2])]; }).filter(function (x) { return x[0] || x[2]; });
  }
  function plain(el, config) { return el ? sections(el, config).map(function (s) { return (s[0] + ' ' + s[2]).trim(); }).join(' ') : ''; }

  function isoDate(text) {
    if (/^\d{4}-\d\d-\d\d/.test(text)) return text.slice(0, 10);
    var m = /([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/.exec(text || '');
    var month = m && 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 + 1;
    return month >= 1 ? m[3] + '-' + ('0' + month).slice(-2) + '-' + ('0' + m[2]).slice(-2) : '';
  }

  // sitemap.xml → { path: lastmod }
  function readSitemap(xml, config) {
    var out = {}, m, re = /<loc>\s*([^<]+?)\s*<\/loc>\s*(?:<lastmod>\s*([^<]*?)\s*<\/lastmod>)?/g;
    while ((m = re.exec(xml))) { var path = pathOf(m[1]); if (path[0] === '/' && !isPrivate(config, path)) out[path] = m[2] || ''; }
    return out;
  }

  // "selector", "selector@attribute", or "selector[]" for every match, joined.
  function read(el, spec) {
    var many = /\[\]$/.test(spec), at = /^(.*?)@([\w-]+)$/.exec(spec = spec.replace(/\[\]$/, '')), sel = at ? at[1] : spec;
    return (sel ? all(el, sel) : [el]).slice(0, many ? 99 : 1).map(function (n) { return at ? attr(n, at[2]) : textOf(n); }).filter(Boolean).join(', ');
  }
  function record(el, rule, url) {
    var item = { type: rule.type, title: '', url: url }, own = rule.fields || {};
    for (var k in FIELDS) if (k !== 'text') { var v = read(el, own[k] || FIELDS[k]); item[k] = k === 'date' ? isoDate(v) : v; }
    var tag = attr(el, 'vci-search-item'), types = rule.types || {};
    item.type = types[item.kind] || types[tag] || tag.toLowerCase() || rule.type;
    delete item.kind;
    return item;
  }
  function trim(item) {
    for (var k in item) if (item[k] === '' || (Array.isArray(item[k]) && !item[k].length)) delete item[k];
    return item;
  }

  // A long text → [[null, text]], a paragraph or a few short ones each.
  function paragraphs(el) {
    var out = [];
    Array.prototype.forEach.call(el.children, function (c) {
      var t = textOf(c), last = out[out.length - 1];
      if (!t) return;
      if (last && last[1].length < 200) last[1] += (/[.?!:”"]$/.test(last[1]) ? ' ' : '. ') + t; else out.push([null, t]);
    });
    return out;
  }

  // A list page → [{ item, paras }], one for each card.
  function extractList(doc, rule, config) {
    var out = [];
    all(doc, rule.item || ITEM).forEach(function (card) {
      var link = 'a[href^="' + rule.prefix + '"]', a = card.matches(link) ? card : card.querySelector(link);
      if (!a) return;
      var item = record(card, rule, pathOf(attr(a, 'href'))), text = card.querySelector(rule.text || FIELDS.text), paras = text ? paragraphs(text) : [];
      if (paras.length) item.body = [['', '', paras[0][1].slice(0, 240)]]; // the lead; the rest is searched like a transcript
      if (item.title && !isPrivate(config, item.url)) out.push({ item: trim(item), paras: paras.length ? paras : null });
    });
    return out;
  }

  // Any other page → its records: the page, then the people (or whatever
  // config.inside names, or the markup tags) on it.
  function extract(doc, path, config) {
    if (/noindex|none/i.test(attr(doc.querySelector('meta[name="robots" i]'), 'content'))) return [];
    var main = doc.querySelector('main') || doc.body, faq = config.faq || FAQ, seen = {};
    var page = { type: 'page', title: textOf(doc.querySelector('title')).split(' | ')[0] || textOf(doc.querySelector('h1')), url: path, body: sections(main, config) }, items = [page];
    all(main, faq.item).forEach(function (f) {
      var question = textOf(f.querySelector(faq.question));
      if (question) page.body.push([question, '', plain(f.querySelector(faq.answer), config)]);
    });
    // A tagged card that a list already covers, such as "latest sermons" on the
    // home page, is not a second record.
    var listed = (config.lists || []).map(function (l) { return 'a[href^="' + l.prefix + '"]'; }).join(',');
    (config.inside || []).concat({}).forEach(function (rule) {
      all(main, rule.item || ITEM).forEach(function (el) {
        if (!rule.item && listed && (el.matches(listed) || el.querySelector(listed))) return;
        var host = el.closest('[id]:not([id^="w-node"])'), item = record(el, rule, path + (host && main.contains(host) ? '#' + host.id : ''));
        if (!item.title || !item.type) return;
        if (seen[item.title]) { // listed twice, as staff and as an elder: one record, both roles
          var one = seen[item.title];
          (item.role || '').split(', ').forEach(function (r) { if (r && (one.role || '').split(', ').indexOf(r) < 0) one.role = one.role ? one.role + ', ' + r : r; });
          return;
        }
        items.push(seen[item.title] = trim(item));
      });
    });
    trim(page);
    return items;
  }

  /* ---------- the query ---------- */
  // { terms: [{ w, last } | { ref } ], phrases: [[word]], loose: [word] }
  function parse(q) {
    var terms = [], phrases = [], extra = [], typing = !/[\s"”]$/.test(q);
    var add = function (t) { if (!terms.some(function (x) { return x.w && x.w === t.w; })) terms.push(t); };
    q = q.replace(/["“”]([^"“”]+)["“”]/g, function (m, inside) {
      var ws = words(inside);
      if (ws.length) phrases.push(ws);
      var rare = ws.filter(function (w) { return !common(w); });
      (rare.length ? rare : ws).forEach(function (w) { add({ w: w, exact: 1 }); });
      return ' ';
    }).replace(/["“”]/g, ' ');

    // Books as people type them: "1 tim", "1 co", "first tomothy 1", "roman 8".
    q = q.replace(/\b(1|2|3|1st|2nd|3rd|first|second|third)\s+([a-z]{2,})\b\.?(?=(\s*\d)?)/gi, function (m, a, b, digit) {
      var full = closestBook(b, true, digit);
      return full ? a + ' ' + full : m;
    }).replace(/\b([a-z]{3,})\b\.?(?=\s*\d)/gi, function (m, b) { return closestBook(b, false, 1) || m; });
    refs(q, true).reverse().forEach(function (r) {
      terms.push({ ref: r });
      q = q.slice(0, r.s) + ' ' + q.slice(r.e);
    });

    var ws = words(q);
    ws.forEach(function (w, i) {
      var last = typing && i === ws.length - 1;
      if (common(w)) extra.push(w); else add({ w: w, last: last });
    });
    // Nothing but common words ("who is he"): then they are the query.
    if (!terms.length && !phrases.length) extra.splice(0).forEach(function (w, i, all) { add({ w: w, last: typing && i === all.length - 1, weak: 1 }); });
    return { terms: terms, phrases: phrases, extra: extra, text: words(q).join(' ') };
  }
  function closestBook(word, numbered, sure) {
    word = word.toLowerCase();
    var pre = numbered ? '#' : '', full = [];
    if (BOOKS[pre + word]) return word;
    Object.keys(BOOKS).forEach(function (n) {
      if ((n[0] === '#') === numbered && n.length > 4 && n.indexOf(' ') < 0) full.push(n.slice(pre.length));
    });
    var begins = full.filter(function (n) { return n.indexOf(word) === 0; });
    if (begins.length) return begins[0];
    if (!sure && !numbered || word.length < 5) return '';
    return full.filter(function (n) { return distance(word, n, 1) <= 1; })[0] || '';
  }

  // How well a word in the content answers a word in the query, 0 to 1.
  function quality(t, w, typos) {
    if (w === t.w) return 1;
    if (t.exact) return 0;
    if (t.w.length > 2 && w.length > 2 && (w === t.w + 's' || w === t.w + 'es' || t.w === w + 's' || t.w === w + 'es')) return 0.95;
    if (t.last && !t.weak && w.indexOf(t.w) === 0) return 0.85;
    if (!typos || t.w.length < 4 || w.length < 3 || /\d/.test(t.w)) return 0;
    var max = t.w.length < 7 ? 1 : 2;
    if (t.w.length < 5 && w[0] !== t.w[0]) return 0;
    var d = distance(t.w, w, max, t.last);
    return d > max ? 0 : d === 1 ? 0.6 : 0.4;
  }

  /* ---------- the index ---------- */
  var WEIGHT = { title: 100, second: 40, head: 20, body: 8, said: 3 };

  // get(path) → Promise of the parsed file.
  function Index(records, get) {
    this.get = get;
    this.config = records.config;
    this.items = [];
    this.vocab = new Map();   // word → Map(item → weight)
    this.owner = [];          // paragraph → item
    this.shards = {};
    this.live = {};           // the same shape as a shard, for pages read in the browser
    this.texts = new Map();
    this.failures = 0;
    this.onfail = null;       // told 'shard' or 'text' when a file cannot be had
    var self = this;
    records.items.forEach(function (it) { self.add(Object.assign({}, it)); });
  }
  Index.prototype.add = function (it, paras) {
    var self = this;
    it.path = it.url.replace(/[?#].*$/, '');
    it.refs = [];
    var put = function (text, weight) {
      if (!text) return;
      words(text).forEach(function (w) {
        var m = self.vocab.get(w);
        if (!m) self.vocab.set(w, (m = new Map()));
        if (!(m.get(it) >= weight)) m.set(it, weight);
      });
      refs(text).forEach(function (r) { it.refs.push([r, Math.min(weight, WEIGHT.second)]); });
    };
    put(it.title, WEIGHT.title);
    put(it.speaker, WEIGHT.second); put(it.series, WEIGHT.second); put(it.role, WEIGHT.second); put(it.passage, WEIGHT.second);
    (it.body || []).forEach(function (s) { put(s[0], WEIGHT.head); put(s[2], WEIGHT.body); });
    // Slugs may carry a passage: /media/hail-to-the-king-1-timothy-1-12-17
    if (!it.passage) refs(it.path.replace(/^.*\//, '').replace(/-/g, ' '), true).forEach(function (r) { it.refs.push([r, WEIGHT.second]); });
    it.first = this.owner.length;
    var n = paras ? paras.length : it.paras || 0;
    for (var i = 0; i < n; i++) this.owner.push(it);
    if (paras) {
      it.paras = n;
      this.texts.set(it, Promise.resolve(paras));
      paras.forEach(function (p, i) {
        var keys = paraKeys(p[1]);
        for (var shard in keys) {
          var into = self.live[shard] = self.live[shard] || new Map();
          keys[shard].forEach(function (k) { if (!into.has(k)) into.set(k, []); into.get(k).push(it.first + i); });
        }
      });
    }
    this.items.push(it);
  };
  Index.prototype.remove = function (path) {
    this.items = this.items.filter(function (it) { if (it.path !== path) return true; it.gone = true; return false; });
  };
  Index.prototype.latest = function (filter) {
    return this.items.filter(function (it) { return it.type === filter; }).sort(newest);
  };
  function newest(a, b) { return (b.date || '') < (a.date || '') ? -1 : (b.date || '') > (a.date || '') ? 1 : 0; }

  function fileOf(it) { return it.url.replace(/[?#].*$/, '').slice(1).replace(/\//g, '_'); }
  Index.prototype.text = function (it) {
    var self = this;
    if (!this.texts.has(it)) {
      this.texts.set(it, this.get('texts/' + fileOf(it) + '.json').catch(function () {
        self.texts.delete(it);
        self.failed('text');
        return [];
      }));
    }
    return this.texts.get(it);
  };
  Index.prototype.shard = function (key) {
    var self = this;
    if (!this.owner.length) return Promise.resolve({}); // no long texts on this site
    if (!this.shards[key]) {
      this.shards[key] = this.get('terms/' + key + '.json').catch(function () {
        delete self.shards[key];
        self.failed('shard');
        return {};
      });
    }
    return this.shards[key];
  };

  Index.prototype.failed = function (what) { this.failures++; if (this.onfail) this.onfail(what); };

  // Which paragraphs answer a term: Map(paragraph → quality).
  function heard(term, shard, live, typos) {
    var out = new Map();
    var put = function (ids, q) { ids.forEach(function (id) { if (!(out.get(id) >= q)) out.set(id, q); }); };
    if (term.ref) {
      var r = term.ref, key = r.book + (r.ch ? '.' + r.ch : '') + (r.from ? '.' + r.from : '');
      if (shard[key]) put(unpack(shard[key]), 1);
      if (live && live.has(key)) put(live.get(key), 1);
      return out;
    }
    for (var w in shard) { var q = quality(term, w, typos); if (q) put(unpack(shard[w]), q); }
    if (live) live.forEach(function (ids, w) { var q = quality(term, w, typos); if (q) put(ids, q); });
    return out;
  }
  // A lone letter or two would load a shard for every word that starts with it.
  function spoken(term) { return !!term.ref || (!term.weak && term.w.length > 2) || !!term.exact; }

  // Everything that answers the query, best first: [{ item, score, need, paras }].
  // need: the terms only the transcript answers. paras: where, best first.
  // Without transcripts it is synchronous-fast and covers the records alone.
  Index.prototype.search = async function (q, opts) {
    opts = opts || {};
    var self = this, parsed = parse(q), terms = parsed.terms, shards = [], failures = this.failures;
    if (opts.transcripts !== false) {
      shards = await Promise.all(terms.map(function (t) {
        return spoken(t) ? self.shard(t.ref ? REF_SHARD : shardOf(t.w)) : null;
      }));
    }
    var said = [], known = [];
    terms.forEach(function (t, i) {
      var live = self.live[t.ref ? REF_SHARD : shardOf(t.w)];
      var collect = function (typos) {
        said[i] = shards[i] ? heard(t, shards[i], live, typos) : new Map();
        known[i] = self.known(t, typos);
      };
      collect(false);
      if (t.ref || t.exact) return;
      // Misspellings count only when the word as typed is (nearly) unknown, so
      // "grave" does not bring up every "Grace".
      var found = new Set(known[i].keys());
      said[i].forEach(function (_, p) { found.add(self.owner[p]); });
      t.typos = found.size < 3;
      if (t.typos && opts.transcripts !== false) collect(true);
    });

    var hits = [], relaxed = false, exact = parsed.phrases.length > 0, use = terms.map(function (_, i) { return i; });
    var attempt = function (loose) { hits = self.match(parsed, use, known, said, loose, opts.filter); return hits.length; };
    attempt(false);
    // Nothing: words anywhere in the same sermon, then without the last words.
    while (!hits.length && !exact && use.length && opts.transcripts !== false) {
      if (use.length > 1 && attempt(true)) break;
      relaxed = true;
      // A verse nobody mentions: try its chapter before giving up on it.
      var verse = use.filter(function (i) { return terms[i].ref && terms[i].ref.from; })[0];
      if (verse >= 0) {
        terms[verse].ref.from = terms[verse].ref.to = 0;
        known[verse] = this.known(terms[verse]);
        said[verse] = heard(terms[verse], shards[verse] || {}, this.live[REF_SHARD]);
      } else use = use.slice(0, -1);
      if (use.length) attempt(false);
    }
    var capped = false;
    if (exact && opts.transcripts !== false) {
      // Checked against the text itself, a sermon file each: in batches, until
      // there are enough to show or it has cost too much.
      var kept = [], from = 0, enough = opts.filter ? 24 : 9;
      while (from < hits.length && from < 80 && kept.length < enough) {
        kept = kept.concat((await Promise.all(hits.slice(from, from += 20).map(function (h) { return self.phrase(h, parsed.phrases); }))).filter(Boolean));
      }
      capped = from < hits.length;
      hits = kept;
    } else if (exact) {
      hits = hits.filter(function (h) { return !h.need.length && inRecord(h.item, parsed.phrases); });
    } else if (opts.transcripts !== false) {
      await self.closest(hits, parsed);
    }
    return { hits: hits.sort(order), parsed: parsed, relaxed: relaxed && hits.length > 0, capped: capped, failed: this.failures > failures };
  };
  function order(a, b) { return b.score - a.score || newest(a.item, b.item); }

  // Which records answer a term: Map(item → weight × quality).
  Index.prototype.known = function (t, typos) {
    var out = new Map();
    var put = function (it, score) { if (!it.gone && !(out.get(it) >= score)) out.set(it, score); };
    if (t.ref) {
      this.items.forEach(function (it) { it.refs.forEach(function (r) { var q = refQuality(t.ref, r[0]); if (q) put(it, r[1] * q); }); });
    } else {
      this.vocab.forEach(function (items, w) {
        var q = quality(t, w, typos);
        if (q) items.forEach(function (weight, it) { put(it, weight * q); });
      });
    }
    return out;
  };

  Index.prototype.match = function (parsed, use, known, said, loose, filter) {
    var self = this, spots = new Map(), hits = [];
    if (!use.length) return hits;
    use.forEach(function (i) {
      said[i].forEach(function (q, p) {
        var it = self.owner[p];
        if (it.gone) return;
        if (!spots.has(it)) spots.set(it, new Map());
        var at = spots.get(it);
        if (!at.has(p)) at.set(p, {});
        at.get(p)[i] = q;
      });
    });
    this.items.forEach(function (it) {
      if (filter && it.type !== filter) return;
      var need = [], score = 0, paras = [];
      use.forEach(function (i) { if (known[i].has(it)) score += known[i].get(it); else need.push(i); });
      if (need.length) {
        var at = spots.get(it), best = 0, seen = {};
        if (!at) return;
        at.forEach(function (got, p) {
          var n = 0, sum = 0;
          need.forEach(function (i) {
            // A quoted phrase may run over the end of a paragraph.
            var q = got[i] || (parsed.phrases.length && at.has(p + 1) && at.get(p + 1)[i]);
            if (q) { n++; sum += q; seen[i] = 1; }
          });
          if (n && (n === need.length || loose)) paras.push([p - it.first, n, sum]);
          if (n) best = Math.max(best, sum);
        });
        if (!paras.length || Object.keys(seen).length < need.length) return;
        paras.sort(function (a, b) { return b[1] - a[1] || b[2] - a[2] || a[0] - b[0]; });
        score += WEIGHT.said * best + Math.floor(Math.log2(paras.length)) / 2;
      }
      var title = ' ' + words(it.title).join(' ') + ' ';
      parsed.extra.forEach(function (w) { if (title.indexOf(' ' + w + ' ') >= 0) score += 5; });
      if (parsed.text && title.indexOf(' ' + parsed.text) >= 0) score += title.indexOf(' ' + parsed.text) === 0 ? 60 : 40;
      hits.push({ item: it, score: score, need: need, paras: paras.map(function (p) { return p[0]; }) });
    });
    return hits.sort(order);
  };

  function hasPhrase(tokens, phrase) {
    for (var i = 0; i + phrase.length <= tokens.length; i++) {
      for (var j = 0; j < phrase.length && tokens[i + j] === phrase[j]; j++);
      if (j === phrase.length) return i;
    }
    return -1;
  }
  function fields(it) {
    var out = [it.title, it.speaker, it.series, it.role, it.passage];
    (it.body || []).forEach(function (s) { out.push(s[0], s[2]); });
    return out.filter(Boolean);
  }
  function inRecord(it, phrases) {
    var all = fields(it).map(words);
    return phrases.every(function (p) { return all.some(function (f) { return hasPhrase(f, p) >= 0; }); });
  }
  // Keeps a hit only if it really says each phrase, word for word.
  Index.prototype.phrase = async function (hit, phrases) {
    if (inRecord(hit.item, phrases)) { hit.need = []; return hit; }
    if (!hit.item.paras) return null;
    var paras = await this.text(hit.item), all = [], from = [];
    paras.forEach(function (p, i) { words(p[1]).forEach(function (w) { all.push(w); from.push(i); }); });
    var at = -1;
    var ok = phrases.every(function (p) {
      var i = hasPhrase(all, p);
      if (i >= 0) at = from[i];
      return i >= 0 || inRecord(hit.item, [p]);
    });
    if (!ok) return null;
    if (at >= 0) { hit.paras = [at]; hit.need = hit.need.length ? hit.need : [0]; }
    return hit;
  };
  // Among the best transcript hits, put the ones that say the words together
  // first, at the paragraph where they do.
  Index.prototype.closest = async function (hits, parsed) {
    var self = this;
    await Promise.all(hits.filter(function (h) { return h.need.length > 1; }).slice(0, 8).map(async function (h) {
      var paras = await self.text(h.item), best = 0;
      h.paras.slice(0, 40).forEach(function (n) {
        if (!paras[n]) return;
        var tokens = scan(paras[n][1]), last = {}, tight = Infinity;
        tokens.forEach(function (tok, at) {
          h.need.forEach(function (i) { if (parsed.terms[i].w && quality(parsed.terms[i], tok.w, parsed.terms[i].typos)) last[i] = at; });
          var spots = Object.keys(last);
          if (spots.length === h.need.length) tight = Math.min(tight, at - Math.min.apply(null, spots.map(function (i) { return last[i]; })));
        });
        var close = (' ' + tokens.map(function (t) { return t.w; }).join(' ')).indexOf(' ' + parsed.text) >= 0 ? 4 : tight < h.need.length + 2 ? 2 : tight < 12 ? 1 : 0;
        if (close > best) { best = close; h.paras = [n].concat(h.paras.filter(function (x) { return x !== n; })); }
      });
      h.score += best;
    }));
  };

  /* ---------- highlights and snippets ---------- */
  // [[start, end]] of what matched in a text.
  function marks(text, parsed) {
    var out = [], tokens = scan(text);
    parsed.terms.forEach(function (t) {
      if (t.ref) refs(text).forEach(function (r) { if (refQuality(t.ref, r)) out.push([r.s, r.e]); });
    });
    parsed.phrases.forEach(function (p) {
      var i = hasPhrase(tokens.map(function (t) { return t.w; }), p);
      if (i >= 0) out.push([tokens[i].s, tokens[i + p.length - 1].e]);
    });
    tokens.forEach(function (tok) {
      parsed.terms.forEach(function (t) {
        if (!t.w || (t.exact && parsed.phrases.length)) return;
        var q = quality(t, tok.w, t.typos);
        if (!q) return;
        // While a word is being typed, mark the part typed so far.
        var part = q === 0.85 && tok.e - tok.s === tok.w.length;
        out.push([tok.s, part ? tok.s + t.w.length : tok.e]);
      });
    });
    out.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    return out.filter(function (m, i) { return !i || m[0] >= Math.max.apply(null, out.slice(0, i).map(function (x) { return x[1]; })); });
  }
  // Text → [[text, matched]], cut to about size characters around the densest matches.
  function parts(text, parsed, size) {
    var ms = marks(text, parsed), from = 0, to = text.length, at = ms.length ? ms[0][0] : 0;
    if (size && text.length > size) {
      var best = -1;
      ms.forEach(function (m) {
        var n = 0;
        ms.forEach(function (o) { if (o[0] >= m[0] && o[1] <= m[0] + size * 0.7) n += o[1] - o[0]; });
        if (n > best) { best = n; at = m[0]; }
      });
      from = Math.max(0, at - Math.round(size * 0.25));
      // Start at the sentence if it begins nearby, else at a word.
      var lead = text.slice(from, at), stop = lead.search(/[.!?]["'”’]?\s+\S/);
      if (from) from += stop >= 0 ? stop + lead.slice(stop).search(/\s\S/) + 1 : lead.indexOf(' ') + 1;
      to = Math.min(text.length, from + size);
      if (to < text.length) to = Math.max(text.lastIndexOf(' ', to), at + 1);
    }
    var out = [], pos = from;
    if (from) out.push(['…', false]);
    ms.forEach(function (m) {
      if (m[0] < pos || m[1] > to) return;
      if (m[0] > pos) out.push([text.slice(pos, m[0]), false]);
      out.push([text.slice(m[0], m[1]), true]);
      pos = m[1];
    });
    if (pos < to) out.push([text.slice(pos, to), false]);
    if (to < text.length) out.push(['…', false]);
    return { parts: out, at: at, matched: ms.length > 0 };
  }

  var SNIPPET = 150;
  // What to show under a result, and where it links: { parts, url, seconds }.
  Index.prototype.snippet = async function (hit, parsed) {
    var it = hit.item, res;
    if (hit.need.length && it.paras) {
      var paras = await this.text(it), n = hit.paras[0], p = paras[n];
      if (!p) return { url: it.url };
      res = parts(p[1], parsed, SNIPPET);
      if (p[0] === null) return { parts: res.parts, url: it.url }; // an article, not a recording
      // A paragraph runs for most of a minute. Aim for the sentence, on the
      // same estimate the transcript itself uses: time spread evenly by length.
      var start = p[1].slice(0, res.at).search(/[^.!?]*$/), end = paras[n + 1] ? paras[n + 1][0] : p[0] + p[1].length / 14;
      var t = Math.floor(p[0] + (end - p[0]) * Math.max(0, start) / p[1].length);
      return { parts: res.parts, url: it.url + '#t=' + Math.max(t, Math.ceil(p[0])), seconds: t };
    }
    if (!it.body || (marks(it.title, parsed).length && hit.score >= WEIGHT.title)) return { url: it.url };
    var best = null;
    it.body.forEach(function (s) {
      [s[2], s[0]].forEach(function (text, isHead) {
        var ms = text ? marks(text, parsed) : [], n = new Set(ms.map(function (m) { return norm(text.slice(m[0], m[1])); })).size + (isHead ? 0.5 : 0);
        if (ms.length && (!best || n > best.n)) best = { n: n, text: isHead && s[2] ? text + (/[.?!:]$/.test(text) ? ' ' : '. ') + s[2] : text, id: s[1] };
      });
    });
    if (!best) return { url: it.url };
    return { parts: parts(best.text, parsed, SNIPPET).parts, url: it.url + (best.id ? '#' + best.id : '') };
  };

  root.vciSearchEngine = {
    Index: Index, REF_SHARD: REF_SHARD, words: words, refs: refs, parse: parse, distance: distance, paraKeys: paraKeys, pack: pack,
    extract: extract, extractList: extractList, readSitemap: readSitemap, listOf: listOf, isPrivate: isPrivate, pathOf: pathOf, fileOf: fileOf, parts: parts
  };
})();
