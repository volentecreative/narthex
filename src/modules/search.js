/* narthex search — site search with typo tolerance, Scripture references,
 * quoted phrases, and snippets, from a static index. No search service.
 *
 * The index is JSON on a GitHub branch, served by jsDelivr, built by search/
 * (see search/README.md). Once the page has loaded and the browser is idle,
 * the index and the newest items are fetched, so search opens on the right
 * list. Visitors saving data wait until its button is hovered or focused.
 *
 * ROLES
 *   vci-search="modal"      the host: a native <dialog> (Webflow's Modal), or
 *                           narthex's vci-modal="dialog" with a vci-modal-key
 *   vci-search="open"       a button that opens it
 *   vci-search="close"      optional; a button in a native <dialog> that closes it
 *   vci-search="input"      the field
 *   vci-search="clear"      optional; hidden while the field is empty
 *   vci-search="filter"     buttons; vci-search-value = all | <type id>. The
 *                           current one gets aria-pressed="true" and is-active
 *   vci-search="results"    aria-busy="true" while results are on the way. It,
 *                           or a parent inside the modal, scrolls
 *   vci-search="highlight"  optional; glides to the selected or hovered result.
 *                           Put it beside results, in the same positioned box
 *   vci-search="status"     visually hidden live region
 *   vci-search="empty"      no results; the query goes in its slot "query"
 *   vci-search="error"      the index could not be reached
 *   vci-search="templates"  hidden wrapper, cloned from:
 *     vci-search-template="group"    slots: label, items, see-all (with an
 *                                    optional slot "text" inside for its words)
 *     vci-search-template="result"   an <a>; slots: image, title, meta, snippet
 *   A slot is vci-search-slot="<name>"; an empty one gets the hidden attribute.
 *
 * SETTINGS  (on the host, an ancestor, vci.settings.search, or a script tag)
 *   vci-search-index        "owner/repo@branch", or the URL of a folder. Required
 *   vci-search-mark         class on matched text (default "search_mark")
 *   vci-search-class        the selected state's class (default "is-active")
 *
 * CLASSES  is-active on the selected result, current filter, and highlight;
 *   is-instant on the highlight when it should not glide; is-<type> (is-person)
 *   on a result's image, so people can be square.
 *
 * EVENTS   vci:search:open, vci:search:results { query, count, filter },
 *          vci:search:select { item }
 * API      vci.search.open(), .close(), .isOpen(), .run(query)
 * GA4      search_open, search, search_no_results, search_select, search_error,
 *          through window.gtag if the page has one. The parameters: README. */
window.vci.define('search', function (vci) {
  'use strict';
  var w = window, d = document, engine = w.vciSearchEngine;
  var Index = engine.Index, parts = engine.parts;
  var PER_GROUP = 3, PAGE = 12, WAIT = 150, HOLD = 1500, SETTLE = 1200, HEAL_MAX = 12, LOCK = 'search';
  var HOST = vci.sel('search', 'modal'), ROLE = function (r) { return vci.sel('search', r); };
  var A = function (n) { return vci.attrName('search-' + n); };
  var RESULT = ROLE('results') + ' [' + A('template') + '="result"]';

  /* ---------- the modal: native <dialog>, or narthex's ---------- */
  function host() { return d.querySelector(HOST); }
  function native(h) { return !!(h && h.showModal); }
  function key(h) { return vci.attr(h, 'modal-key'); }
  function isOpen() {
    var h = host();
    return !!h && (native(h) ? h.open : !!(vci.modal && vci.modal.isOpen(key(h))));
  }
  function open() {
    var h = host();
    if (!h || isOpen()) return;
    if (native(h)) h.showModal(); else if (vci.modal) vci.modal.open(key(h));
  }
  function close() {
    var h = host();
    if (!isOpen()) return;
    if (native(h)) h.close(); else vci.modal.close(key(h), false);
  }

  /* ---------- loading ---------- */
  function json(url, opts) {
    return fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  // jsDelivr, or GitHub itself if jsDelivr fails or has not answered in 4 seconds.
  // live: GitHub first. It has a push within 5 minutes; jsDelivr can take 12 hours.
  function either(ref, path, opts, live) {
    return new Promise(function (resolve, reject) {
      var failed = 0, backup = 0;
      var urls = ['https://cdn.jsdelivr.net/gh/' + repo + '@' + ref + '/' + path, 'https://raw.githubusercontent.com/' + repo + '/' + ref + '/' + path];
      if (live) urls.reverse();
      function second() {
        if (backup++) return;
        json(urls[1], opts).then(resolve, fail);
      }
      function fail(e) { if (++failed === 2) reject(e); else second(); }
      var timer = setTimeout(second, 4000);
      json(urls[0], opts).then(resolve, fail).then(function () { clearTimeout(timer); });
    });
  }
  var index = null, config = {}, loading = null, thumbs = '', repo = '';
  function load() {
    if (loading) return loading;
    var stage = 'manifest', from = vci.config('search', 'index', '', host());
    var git = /^([\w.-]+\/[\w.-]+)@([\w.\/-]+)$/.exec(from), base = from.replace(/\/?$/, '/');
    if (git) repo = git[1]; else thumbs = base + 'thumbs/';
    var get = !git ? Promise.resolve(function (path) { return json(base + path); })
      // "no-cache" makes the browser ask again instead of using its own copy.
      : either(git[2], 'manifest.json', { cache: 'no-cache' }, true).then(function (m) {
        if (!/^[0-9a-f]{40}$/.test(m.commit)) throw new Error('bad manifest');
        thumbs = 'https://cdn.jsdelivr.net/gh/' + repo + '@' + m.commit + '/thumbs/';
        return function (path) { return either(m.commit, path); };
      });
    loading = get.then(function (g) {
      stage = 'records';
      return g('records.json').then(function (r) {
        index = new Index(r, g);
        index.pages = r.pages || {};
        config = r.config;
        index.onfail = function (what) { sendError(what); };
        return index;
      });
    });
    loading.catch(function (e) { e.stage = stage; loading = null; }); // the next open tries again
    return loading;
  }

  /* ---------- freshness ---------- */
  // The index is rebuilt on a schedule that can run late, so check it against
  // the site: the list pages config marks fresh have every new or edited card,
  // and the sitemap, when there is one, dates the other pages.
  var freshened = null, healed = null, changed = false;
  function parse(html) { return new DOMParser().parseFromString(html, 'text/html'); }
  function get(path) {
    return fetch(path, { cache: 'no-cache', priority: 'low' }).then(function (r) { return r.ok && !r.redirected ? r.text() : ''; });
  }
  function trust(p) { return p && p.catch(function () { /* trust the index */ }); }
  // The list pages: what "latest" shows.
  function fresh() {
    if (freshened) return freshened;
    var same = function (a, b) {
      return ['title', 'type', 'speaker', 'series', 'passage', 'date', 'image'].every(function (k) { return (a[k] || '') === (b[k] || ''); });
    };
    var lists = (config.lists || []).filter(function (l) { return l.fresh; }).map(function (rule) {
      return get(rule.path).then(function (html) {
        var by = {};
        index.items.forEach(function (it) { by[it.url] = it; });
        engine.extractList(parse(html), rule, config).forEach(function (x) {
          var old = by[x.item.url];
          if (old && same(old, x.item)) return;
          index.remove(x.item.url);
          index.add(x.item, x.paras);
          changed = true;
        });
      });
    });
    freshened = Promise.all(lists.map(trust));
    return freshened;
  }
  // The lists, then every other page.
  function heal() {
    if (healed) return healed;
    var pages = !Object.keys(index.pages).length ? null : get('/sitemap.xml').then(function (xml) {
      var site = engine.readSitemap(xml, config), known = Object.keys(index.pages), now = Object.keys(site);
      if (now.length < known.length / 2) return null; // missing or broken: trust the index
      // Webflow may serve a sitemap up to 12 hours old after a CMS item is
      // published, so it cannot speak for pages newer than its newest entry.
      var newest = now.reduce(function (max, p) { return site[p] > max ? site[p] : max; }, '');
      known.forEach(function (p) { if (!(p in site) && index.pages[p] <= newest) { index.remove(p); changed = true; } });
      var stale = now.filter(function (p) { return !engine.listOf(config, p) && (!(p in index.pages) || site[p] > index.pages[p]); }).slice(0, HEAL_MAX);
      var next = function () {
        var p = stale.shift();
        return p && get(p).then(function (html) {
          if (!html) return;
          index.remove(p);
          engine.extract(parse(html), p, config).forEach(function (it) { index.add(it); });
          changed = true;
        }).catch(function () { /* leave this one as it was */ }).then(next);
      };
      return Promise.all([next(), next()]);
    });
    healed = Promise.all([fresh(), trust(pages)]).then(function () { return changed; });
    return healed;
  }
  // Everything the first view needs, before search is opened. Its cards are
  // made now too, so their pictures are ready.
  function preload() {
    load().then(fresh).then(function () {
      if (host()) index.latest((config.latest || {}).type).slice(0, PER_GROUP).forEach(function (it) { card({ item: it }); });
    }).catch(function () { /* opening tries again */ });
  }

  /* ---------- analytics ---------- */
  // GA4 events, through the page's own gtag. No gtag (none installed, or the
  // visitor opted out), nothing sent.
  var showing = null, settle = 0, sent = {}, shortcut = false, hurry = false;
  function send(name, params) {
    try { if (typeof w.gtag === 'function') w.gtag('event', name, params); } catch (e) { /* never break search */ }
  }
  function cleanTerm(q) {
    q = q.trim().replace(/\s+/g, ' ').toLowerCase();
    if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(q) || /\d(?:[\s.()-]*\d){6}/.test(q)) return '(redacted)';
    return q.slice(0, 100);
  }
  function sendError(stage) {
    if (sent['!' + stage]) return;
    sent['!' + stage] = 1;
    send('search_error', { stage: stage });
  }
  // Results are up for a query. It counts as a search once the visitor stops there.
  function settled(q, count) {
    clearTimeout(settle);
    showing = { term: cleanTerm(q), count: count, filter: filter || 'all' };
    if (hurry) sendSearch(); else settle = setTimeout(sendSearch, SETTLE);
  }
  function sendSearch() {
    clearTimeout(settle);
    hurry = false;
    if (!showing || showing.term.length < 2 || showing.count === null) return;
    var id = showing.filter + ' ' + showing.term;
    if (sent[id]) return;
    sent[id] = 1;
    send('search', { search_term: showing.term, results_count: showing.count, search_filter: showing.filter });
    if (!showing.count) send('search_no_results', { search_term: showing.term, search_filter: showing.filter });
  }
  function sendSelect(a) {
    var it = items.get(a);
    if (!it) return;
    sendSearch();
    vci.emit(a, 'search:select', { item: it });
    send('search_select', {
      search_term: showing ? showing.term : '(none)', search_filter: showing ? showing.filter : filter || 'all', result_type: it.type,
      result_title: it.title.slice(0, 100), result_path: it.url.slice(0, 100),
      result_position: Array.prototype.indexOf.call(d.querySelectorAll(HOST + ' ' + RESULT), a) + 1
    });
  }

  /* ---------- drawing ---------- */
  var filter = '', shown = PAGE, turn = 0, timer = 0, active = null, nodes = new Map(), items = new WeakMap();
  function part(name) { var h = host(); return h && h.querySelector(ROLE(name)); }
  // What scrolls: the results, or the box around them.
  function scroller() {
    for (var el = part('results'), h = host(); el && el !== h; el = el.parentElement) if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return part('results');
  }
  function typeOf(id) { return (config.types || []).filter(function (t) { return t.id === id; })[0]; }
  function activeClass() { return vci.config('search', 'class', 'is-active', host()); }
  function labelOf(id) { var t = typeOf(id); return t ? t.label : id; }
  // Webflow's own display rules (.w-button, .w-inline-block) beat [hidden], so say it twice.
  function toggle(el, on) { if (el) { el.hidden = !on; el.style.display = on ? '' : 'none'; } }
  function clone(name) {
    var t = host().querySelector(ROLE('templates') + ' [' + A('template') + '="' + name + '"]');
    return t && t.cloneNode(true);
  }
  function slot(node, name) {
    var sel = '[' + A('slot') + '="' + name + '"]';
    return node.matches(sel) ? node : node.querySelector(sel);
  }
  // value: text, or [[text, matched]].
  function fill(node, name, value) {
    var el = slot(node, name);
    if (!el) return;
    toggle(el, value && value.length);
    if (!value) return;
    el.replaceChildren.apply(el, (typeof value === 'string' ? [[value]] : value).map(function (p) {
      if (!p[1]) return d.createTextNode(p[0]);
      var m = d.createElement('mark');
      m.className = vci.config('search', 'mark', 'search_mark', host());
      m.textContent = p[0];
      return m;
    }));
  }
  function clock(s) {
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = ('0' + s % 60).slice(-2);
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + x;
  }
  function day(iso) {
    return iso && new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  // /about/beliefs/member-covenant → "About › Beliefs"
  function folders(it) {
    return it.type !== 'page' ? '' : it.path.split('/').slice(1, -1).map(function (s) {
      return s.replace(/-/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
    }).join(' › ');
  }
  function card(row, parsed) {
    var it = row.item, a = nodes.get(it), show = row.snippet || {};
    if (!a) {
      nodes.set(it, (a = clone('result')));
      items.set(a, it);
      var pic = slot(a, 'image'), img = pic && (pic.matches('img') ? pic : pic.querySelector('img'));
      toggle(pic, it.image);
      if (img) {
        img.classList.add('is-' + it.type);
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        if (it.image) {
          img.alt = '';
          // The index's own small copy. The site's is full size, about 110 KB.
          img.onerror = function () { img.onerror = null; img.src = it.image; };
          img.src = it.thumb ? thumbs + it.thumb + '.webp' : it.image;
        } else img.removeAttribute('src');
      }
    }
    var series = it.series && parsed && parts(it.series, parsed).matched;
    a.href = show.url || it.url;
    fill(a, 'title', parsed ? parts(it.title, parsed).parts : it.title);
    fill(a, 'meta', [it.speaker || it.role || folders(it), day(it.date), it.passage, series && it.series, show.seconds >= 0 && 'at ' + clock(show.seconds)].filter(Boolean).join(' · '));
    fill(a, 'snippet', show.parts);
    return a;
  }
  function group(g, parsed) {
    var node = clone('group');
    fill(node, 'label', g.label);
    var list = slot(node, 'items'), more = slot(node, 'see-all');
    list.replaceChildren.apply(list, g.rows.map(function (r) { return card(r, parsed); }));
    toggle(more, g.more);
    if (more && g.more) {
      (slot(more, 'text') || more).textContent = g.more;
      more.setAttribute(A('more'), g.type);
      if (more.tagName !== 'BUTTON') more.setAttribute('role', 'button');
      if (more.tagName === 'A') more.setAttribute('href', '#');
    }
    return node;
  }
  function draw(groups, parsed) {
    var box = part('results'), focused = box.contains(d.activeElement) ? d.activeElement : null;
    activate(null);
    box.replaceChildren.apply(box, groups.map(function (g) { return group(g, parsed); }));
    if (focused) (focused.isConnected ? focused : part('input')).focus({ preventScroll: true });
  }
  // The one result that is selected, by keyboard or by pointer.
  function activate(a) {
    var glide = part('highlight'), from = active;
    if (active) active.classList.remove(activeClass());
    active = a;
    var on = !!a && items.has(a);
    if (on) a.classList.add(activeClass());
    if (!glide) return;
    glide.classList.toggle(activeClass(), on);
    if (!on) return;
    var r = a.getBoundingClientRect(), box = glide.offsetParent || glide.parentElement, b = box.getBoundingClientRect();
    glide.classList.toggle('is-instant', !from || matchMedia('(prefers-reduced-motion: reduce)').matches);
    glide.style.width = r.width + 'px';
    glide.style.height = r.height + 'px';
    glide.style.transform = 'translate(' + (r.left - b.left - box.clientLeft) + 'px,' + (r.top - b.top - box.clientTop + box.scrollTop) + 'px)';
  }
  // Scrolls the results box, never the page.
  function reveal(el) {
    var box = scroller(), b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (el === part('results').querySelector('a[href]')) box.scrollTop = 0; // with its group's label
    else if (r.top < b.top) box.scrollTop -= b.top - r.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }
  function say(text) { var s = part('status'); if (s && s.textContent !== text) s.textContent = text; }
  function busy(on) { var box = part('results'); if (box) box.setAttribute('aria-busy', String(on)); }

  /* ---------- running a query ---------- */
  function run() {
    var input = part('input'), box = part('results');
    if (!input || !box) return;
    clearTimeout(timer);
    clearTimeout(settle);
    var typed = input.value, q = typed.trim(), mine = ++turn;
    var current = function () { return mine === turn; };
    var unavailable = function () {
      showing = null;
      box.replaceChildren();
      toggle(part('empty'), false);
      toggle(part('error'), true);
      say('Search is not available right now. Please try again in a moment.');
    };
    toggle(part('clear'), typed);
    busy(true);
    load().then(async function () {
      if (!current()) return;
      toggle(part('error'), false);
      if (!q) {
        // Wait for the newest items instead of swapping them in under the reader.
        await Promise.race([fresh(), new Promise(function (r) { setTimeout(r, HOLD); })]);
        if (!current()) return;
        var type = filter || (config.latest || {}).type, all = index.latest(type), rows = all.slice(0, filter ? shown : PER_GROUP);
        showing = null;
        draw(rows.length ? [{
          type: type, rows: rows.map(function (it) { return { item: it }; }),
          label: !filter && config.latest.label || labelOf(type), more: filter && all.length > rows.length ? 'Show more' : ''
        }] : []);
        toggle(part('empty'), false);
        say('');
        return;
      }
      // What the records alone can answer goes up at once; the transcripts,
      // which may need a file each, follow.
      var full = index.search(typed, { filter: filter });
      var quick = await Promise.race([full, new Promise(function (r) { setTimeout(r, 60); })]);
      if (!quick) {
        var first = await index.search(typed, { filter: filter, transcripts: false });
        if (current() && first.hits.length) {
          toggle(part('empty'), false);
          await results(first, current);
          if (current()) showing = { term: cleanTerm(q), count: first.hits.length, filter: filter || 'all' };
        }
      }
      var res = await full;
      if (!current()) return;
      var n = res.hits.length, none = part('empty');
      if (!n && res.failed) { unavailable(); return; } // cannot tell "nothing" from "could not look"
      await results(res, current);
      if (!current()) return;
      toggle(none, !n);
      if (none && slot(none, 'query')) slot(none, 'query').textContent = q;
      say(!n ? 'No results for ' + q
        : (res.relaxed ? 'No exact match. Showing ' : '') + n + (res.capped ? ' or more' : '') + (n === 1 ? ' result' : ' results') + ' for ' + (res.relaxed ? 'part of your search' : q));
      settled(q, n);
      vci.emit(host(), 'search:results', { query: q, count: n, filter: filter || 'all' });
    }).catch(function (e) {
      if (w.console) console.warn('[site search]', e);
      if (!current()) return;
      if (e.stage) sendError(e.stage);
      unavailable();
    }).then(function () { if (current()) busy(false); });
  }
  async function results(res, current) {
    var by = new Map(), groups = [];
    res.hits.forEach(function (h) { if (!by.has(h.item.type)) by.set(h.item.type, []); by.get(h.item.type).push(h); });
    by.forEach(function (hits, type) {
      var rows = hits.slice(0, filter ? shown : PER_GROUP).map(function (h) { return { item: h.item, hit: h }; });
      var left = hits.length > rows.length;
      groups.push({
        type: type, rows: rows, label: labelOf(type) + (res.capped ? '' : ' (' + hits.length + ')'),
        more: filter ? (left ? 'Show more' : '') : left || res.capped ? 'See all' + (res.capped ? '' : ' ' + hits.length) + ' in ' + labelOf(type) : ''
      });
    });
    // Snippets may need a sermon's text. Give them a moment so the list does not
    // jump, then draw anyway and let the late ones drop in.
    var rows = [].concat.apply([], groups.map(function (g) { return g.rows; }));
    var all = Promise.all(rows.map(function (r) {
      return index.snippet(r.hit, res.parsed).then(function (s) {
        r.snippet = s;
        if (r.drawn && current()) card(r, res.parsed);
      });
    }));
    await Promise.race([all, new Promise(function (r) { setTimeout(r, 400); })]);
    if (!current()) return;
    draw(groups, res.parsed);
    rows.forEach(function (r) { r.drawn = true; });
  }

  function setFilter(value) {
    filter = typeOf(value) ? value : '';
    shown = PAGE;
    scroller().scrollTop = 0;
    paintFilters();
    run();
  }
  function paintFilters() {
    vci.all('search', 'filter', host()).forEach(function (b) {
      var on = (b.getAttribute(A('value')) || 'all') === (filter || 'all');
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle(activeClass(), on);
    });
  }

  /* ---------- opening, typing, keys ---------- */
  function focusInput() {
    var input = part('input');
    if (!input || d.activeElement === input) return;
    input.focus({ preventScroll: true });
    input.select();
  }
  function opened() {
    sent = {};
    showing = null;
    if (native(host())) vci.lock.hold(LOCK, host()); // narthex's modal holds its own
    vci.emit(host(), 'search:open');
    send('search_open', { method: shortcut ? 'shortcut' : 'button' });
    shortcut = false;
    paintFilters();
    run();
    // The modal focuses its first control as it opens. Take over straight after,
    // inside the same tap so phones bring up the keyboard, and once more in case
    // the modal was still fading in and refused focus.
    Promise.resolve().then(focusInput);
    setTimeout(focusInput, 60);
    load().then(function () {
      setTimeout(function () {
        heal().then(function (changed) { if (changed && isOpen() && part('input').value.trim() && !part('results').contains(d.activeElement)) run(); });
      }, 300);
    }, function () { /* run() reports it */ });
  }
  function closed() {
    vci.lock.release(LOCK);
    sendSearch();
    turn++;
    clearTimeout(timer);
    busy(false);
    activate(null);
  }
  // A native dialog is opened by a button's own command, so watch for it.
  function watch(h) {
    var was = h.open;
    new MutationObserver(function () {
      if (h.open === was) return;
      was = h.open;
      if (was) opened(); else closed();
    }).observe(h, { attributes: true, attributeFilter: ['open'] });
  }
  d.addEventListener(vci.prefix + ':modal:open', function (e) { if (host() && e.target === host()) opened(); });
  d.addEventListener(vci.prefix + ':modal:close', function (e) { if (host() && e.target === host()) closed(); });
  // Browsers without button commands (Safari before 26.2) open and close it here.
  d.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest(ROLE('open') + ',' + ROLE('close'));
    if (!b || !native(host()) || (b.commandForElement && b.commandForElement === host())) return;
    e.preventDefault();
    if (vci.role(b, 'search') === 'close') close(); else open();
  });

  function warm(e) {
    if (e.target.closest && e.target.closest(ROLE('open'))) preload();
  }
  d.addEventListener('pointerover', warm, { passive: true });
  d.addEventListener('focusin', function (e) {
    warm(e);
    var box = part('results');
    activate(box && box.contains(e.target) ? e.target.closest('a[href],button') : null);
  });
  // pointermove, not pointerover: results drawn under a resting pointer are not a choice.
  var seen = '';
  d.addEventListener('pointermove', function (e) {
    var at = e.screenX + ',' + e.screenY;
    if (at === seen || e.pointerType === 'touch') return;
    seen = at;
    var a = e.target.closest && e.target.closest(RESULT);
    if (a !== active && (a || !active || !active.contains(d.activeElement))) activate(a);
  }, { passive: true });

  d.addEventListener('input', function (e) {
    if (e.target !== part('input')) return;
    toggle(part('clear'), e.target.value);
    shown = PAGE;
    clearTimeout(timer);
    clearTimeout(settle);
    showing = null;
    hurry = false;
    turn++; // whatever is on its way answers the old query
    timer = setTimeout(function () { scroller().scrollTop = 0; run(); }, e.target.value.trim() ? WAIT : 0);
  });

  d.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest(HOST)) return;
    var control = e.target.closest(ROLE('filter') + ',' + ROLE('clear') + ',[' + A('more') + ']');
    if (control) {
      e.preventDefault();
      if (control.hasAttribute(A('more'))) {
        if (filter) { shown += PAGE; run(); } else { focusInput(); setFilter(control.getAttribute(A('more'))); }
      } else if (vci.role(control, 'search') === 'clear') {
        part('input').value = '';
        focusInput();
        run();
      } else setFilter(control.getAttribute(A('value')));
      return;
    }
    var a = e.target.closest(RESULT);
    if (!a) return;
    sendSelect(a);
    // A result on the page we are already on: get out of its way first.
    if (a.pathname === location.pathname && !e.metaKey && !e.ctrlKey && !e.shiftKey) close();
  }, true);
  d.addEventListener('auxclick', function (e) { // middle click: a new tab
    var a = e.button === 1 && e.target.closest && e.target.closest(RESULT);
    if (a) sendSelect(a);
  }, true);

  function typing(el) { return !!(el && el.closest && (el.isContentEditable || el.closest('input,textarea,select'))); }
  d.addEventListener('keydown', function (e) {
    var input = part('input'), k = e.key || '';
    if (!input || e.isComposing || e.defaultPrevented) return;
    if ((k === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) || (k.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey)) {
      if (typing(e.target)) return;
      e.preventDefault();
      if (isOpen()) { focusInput(); return; }
      shortcut = true;
      open();
      setTimeout(function () { shortcut = false; }, 0); // a dialog reports opening a moment later
      return;
    }
    // Chrome spends Escape in a search field on clearing it. Close instead.
    if (k === 'Escape' && e.target === input && native(host())) { e.preventDefault(); close(); return; }
    var box = part('results');
    if (!box || (e.target !== input && !box.contains(e.target))) return;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      var stops = Array.prototype.filter.call(box.querySelectorAll('a[href],button'), function (n) { return n.offsetParent; });
      var from = stops.indexOf(active), to = from + (k === 'ArrowDown' ? 1 : -1);
      e.preventDefault();
      if (from < 0 && k === 'ArrowUp') return;
      if (to < 0) { scroller().scrollTop = 0; input.focus({ preventScroll: true }); } else if (stops[to]) { stops[to].focus({ preventScroll: true }); reveal(stops[to]); }
    } else if (k === 'Enter' && e.target === input) {
      e.preventDefault(); // never submit a form around the field
      if (!input.value.trim()) return;
      var ready = showing && box.getAttribute('aria-busy') !== 'true';
      if (ready) sendSearch(); else { hurry = true; run(); }
      if (matchMedia('(hover: none)').matches) { input.blur(); return; } // "Search" on a phone keyboard: show the results
      var go = active || box.querySelector(RESULT);
      if (go && ready) go.click();
    }
  });

  vci.ready(function () {
    var h = host();
    if (!h) return;
    if (native(h)) watch(h);
    if (isOpen()) opened(); // before this script ran
    if ((navigator.connection || {}).saveData) return;
    var idle = function () { (w.requestIdleCallback || setTimeout)(preload); };
    if (d.readyState === 'complete') idle(); else w.addEventListener('load', idle);
  });

  return {
    open: open, close: close, isOpen: isOpen,
    run: function (q) { open(); part('input').value = q; run(); }
  };
});
