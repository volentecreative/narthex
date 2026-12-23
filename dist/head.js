/*! narthex v0.13.1 — head: images + prefetch — https://github.com/volentecreative/narthex
 * Attribute-driven utilities for Webflow. MIT. */
/* narthex core — shared plumbing every module uses.
 *
 * Global namespace: window.vci. It is safe to load more than one dist file on a
 * page (say modal.js and accordion.js): the core installs once and each module
 * registers once, whichever file gets there first.
 *
 * Attribute convention — see README:
 *   vci-<module>="<role>"             marks what an element IS to that module
 *   vci-<module>-<setting>="<value>"  configures behaviour; read from the
 *                                     element, then its ancestors (so a setting
 *                                     can sit on a wrapper or on <html>), then
 *                                     window.vci.settings.<module>.<setting>,
 *                                     then the <script> tag that loaded us.
 */
(function (w, d) {
  'use strict';
  var vci = w.vci = w.vci || {};
  if (vci.__core) return;
  vci.__core = true;
  vci.version = '0.13.1';

  // Set window.vci = { prefix: 'acme' } BEFORE the script loads to rebrand
  // every attribute. Everything below reads P rather than the literal.
  var P = vci.prefix = vci.prefix || 'vci';
  vci.settings = vci.settings || {};
  vci.modules = {};

  var scriptEl = d.currentScript || null;

  /* ---------- attribute helpers ---------- */
  vci.attrName = function (name) { return P + '-' + name; };
  vci.attr = function (el, name) { return el && el.getAttribute ? el.getAttribute(P + '-' + name) : null; };
  vci.has = function (el, name) { return !!(el && el.hasAttribute && el.hasAttribute(P + '-' + name)); };
  vci.sel = function (module, role) {
    var a = '[' + P + '-' + module;
    return role == null ? a + ']' : a + '="' + role + '"]';
  };
  vci.all = function (module, role, root) {
    return Array.prototype.slice.call((root || d).querySelectorAll(vci.sel(module, role)));
  };
  vci.closest = function (el, module, role) {
    return el && el.closest ? el.closest(vci.sel(module, role)) : null;
  };
  vci.role = function (el, module) { return vci.attr(el, module); };

  /* ---------- settings ---------- */
  // config('modal', 'class', 'is-visible', el)
  vci.config = function (module, setting, fallback, el) {
    var name = P + '-' + module + '-' + setting;
    var v = null;
    if (el && el.closest) {
      var holder = el.closest('[' + name + ']');
      if (holder) v = holder.getAttribute(name);
    }
    if (v == null) {
      var s = vci.settings[module];
      if (s && s[setting] != null) v = s[setting];
    }
    if (v == null) {
      var tag = d.querySelector('script[' + name + ']');
      if (tag) v = tag.getAttribute(name);
    }
    return v == null ? fallback : v;
  };
  vci.bool = function (v, fallback) {
    if (v == null) return !!fallback;
    if (typeof v === 'boolean') return v;
    v = String(v).trim().toLowerCase();
    if (v === '' || v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
    if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
    return !!fallback;
  };
  vci.num = function (v, fallback) {
    var n = parseFloat(v);
    return isNaN(n) ? fallback : n;
  };
  vci.list = function (v) {
    if (v == null) return [];
    return String(v).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  };

  /* ---------- lifecycle ---------- */
  vci.ready = function (fn) {
    if (d.readyState !== 'loading') fn();
    else d.addEventListener('DOMContentLoaded', fn, { once: true });
  };
  vci.emit = function (el, name, detail, cancelable) {
    var ev = new CustomEvent(P + ':' + name, { bubbles: true, cancelable: !!cancelable, detail: detail || {} });
    (el || d).dispatchEvent(ev);
    return ev;
  };
  vci.log = function () {
    if (!vci.bool(vci.config('debug', 'log', 'false'), false)) return;
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[' + P + ']');
    (w.console && w.console.log).apply(w.console, a);
  };
  vci.warn = function () {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[' + P + ']');
    (w.console && w.console.warn).apply(w.console, a);
  };

  // One stylesheet per key, injected once. Modules use it for the small
  // amount of presentation they own (state-driven, never decorative).
  var styles = {};
  vci.css = function (key, text) {
    if (styles[key]) return styles[key];
    var s = d.createElement('style');
    s.setAttribute(P + '-style', key);
    s.textContent = text;
    (d.head || d.documentElement).appendChild(s);
    styles[key] = s;
    return s;
  };

  /* ---------- scroll lock (shared by modal + nav) ---------- */
  // Several things can want the page locked at once (a drawer over an open
  // nav). Each holds by id; the body unlocks when the last one lets go.
  //
  // overflow:hidden on <body> is the lock on every browser but iOS Safari,
  // which ignores it: a finger on an open sheet still pans the page behind
  // it, and overscroll-behavior is not reliably honoured either, so a panel
  // whose body has nothing to scroll chains every touch straight through to
  // the page. So each hold names the element a finger MAY scroll inside
  // (the dialog, the drawer, the menu), and while any hold is active a
  // touchmove is allowed only over something inside one of those regions
  // that genuinely overflows, and not past its edges (top pulling down and
  // bottom pushing up are what chain to the page). Everything else is
  // prevented. Non-passive by necessity: a passive listener's
  // preventDefault is a no-op.
  var holds = {};
  function applyLock() {
    var active = Object.keys(holds).length > 0;
    var b = d.body;
    if (!b) return;
    if (active) {
      if (b.style.overflow === 'hidden') return;
      var sw = w.innerWidth - d.documentElement.clientWidth;
      b.style.overflow = 'hidden';
      if (sw > 0) b.style.paddingRight = sw + 'px';
    } else {
      b.style.overflow = '';
      b.style.paddingRight = '';
    }
  }
  function regionOf(node) {
    var ids = Object.keys(holds);
    for (var i = 0; i < ids.length; i++) {
      var r = holds[ids[i]];
      if (r && r.nodeType === 1 && r.contains(node)) return r;
    }
    return null;
  }
  function scrollableWithin(node, region) {
    for (var el = node; el; el = el.parentNode) {
      if (el.nodeType === 1 && el.scrollHeight > el.clientHeight + 1) {
        var oy = getComputedStyle(el).overflowY;
        if (oy === 'auto' || oy === 'scroll') return el;
      }
      if (el === region) return null;
    }
    return null;
  }
  var touchY = null;
  d.addEventListener('touchstart', function (e) {
    touchY = (vci.lock.active() && e.touches && e.touches.length === 1) ? e.touches[0].clientY : null;
  }, { passive: true });
  d.addEventListener('touchmove', function (e) {
    if (!vci.lock.active()) return;
    var region = regionOf(e.target);
    if (!region) { e.preventDefault(); return; }
    var sc = scrollableWithin(e.target, region);
    if (!sc) { e.preventDefault(); return; }
    if (!e.touches || e.touches.length !== 1 || touchY === null) return;
    var y = e.touches[0].clientY;
    var dy = y - touchY; // finger moving down = content scrolling up
    touchY = y;
    var atTop = sc.scrollTop <= 0;
    var atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atBottom)) e.preventDefault();
  }, { passive: false });
  vci.lock = {
    // hold(id, region): region is the element a touch may scroll inside
    // while this hold is active. Omit it and nothing scrolls by touch.
    hold: function (id, region) { holds[id] = region || true; applyLock(); },
    release: function (id) { delete holds[id]; applyLock(); },
    active: function () { return Object.keys(holds).length > 0; },
    ids: function () { return Object.keys(holds); },
    // Would this touch be allowed to scroll? Exposed for tests and for site
    // code that wants to reason about the lock without dispatching touches.
    allows: function (node) { return !vci.lock.active() || !!(regionOf(node) && scrollableWithin(node, regionOf(node))); }
  };

  /* ---------- focus helpers ---------- */
  vci.FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  vci.focusables = function (el) {
    return Array.prototype.filter.call(el.querySelectorAll(vci.FOCUSABLE), function (n) {
      return n.offsetWidth || n.offsetHeight || n.getClientRects().length;
    });
  };

  /* ---------- module registry ---------- */
  // define('modal', function (vci) { ...; return api; })
  vci.define = function (name, factory) {
    if (vci.modules[name]) return vci.modules[name];
    var api = factory(vci) || {};
    api.name = name;
    vci.modules[name] = api;
    if (!vci[name]) vci[name] = api;
    return api;
  };

  vci.script = scriptEl;
})(window, document);

/* narthex/images — downloads the smallest copy of each image that still looks sharp.
 *
 * Webflow writes a srcset (500, 800, 1080, … px copies) on every image, but its
 * `sizes` attribute is a guess, often "100vw" or the image's full width. A phone
 * then downloads the large copy for an image that shows at 343px. This module
 * measures how wide each image actually renders and sets `sizes` to that, so
 * the browser picks the right copy for the screen (it applies pixel density
 * itself). Nothing changes visually; only which file downloads.
 *
 * On by default for every img[srcset] on the page, including images added
 * later (CMS lists, Finsweet loads, modals). No markup needed.
 *
 * LOAD IT IN THE HEAD so it runs before images start downloading:
 *   <script src="https://cdn.jsdelivr.net/gh/volentecreative/narthex@vX.Y.Z/dist/images.min.js"></script>
 * The full bundle (narthex.js) includes it too; from the footer it still fixes
 * lazy-loaded images, which are most images below the first screen.
 *
 * ROLE  none.
 *
 * SETTINGS (vci-images-<setting>, on the img, any ancestor, or the script tag)
 *   sizes   "false" leaves Webflow's sizes alone for that image (or a whole
 *           section, or the site when it is on the script tag). Default "true".
 *
 * Skips an image that has already finished loading (changing it then would
 * fetch a second file). An image that has no width yet (display:none, a
 * closed tab) is sized the moment it gets one. On resize, sizes only grows,
 * so a rotated phone gets a sharper copy and never re-downloads a smaller one.
 * object-fit: cover images are sized to their larger side so the crop stays sharp.
 *
 * EVENTS  vci:images:sized on the img, detail { width }
 * API     vci.images.fix(img) · scan(root?)
 */
vci.define('images', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'images';
  var done = typeof WeakSet === 'function' ? new WeakSet() : null;
  if (!done) return {};

  var ro = w.ResizeObserver ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { if (e.contentRect.width && fix(e.target)) ro.unobserve(e.target); });
  }) : null;

  function need(img) {
    var r = img.getBoundingClientRect();
    if (!r.width || !r.height) return 0;
    var cover = w.getComputedStyle(img).objectFit === 'cover';
    return Math.ceil(cover ? Math.max(r.width, r.height) : r.width);
  }

  // true when the image needs nothing more from us
  function fix(img) {
    if (!img.srcset || done.has(img)) return true;
    if (!vci.bool(vci.config(M, 'sizes', 'true', img), true)) return true;
    if (img.complete && img.currentSrc) return true;
    var px = need(img);
    if (!px) { if (ro) ro.observe(img); return false; }
    img.sizes = px + 'px';
    done.add(img);
    vci.emit(img, 'images:sized', { width: px });
    return true;
  }

  function scan(root) {
    root = root || d;
    if (root.tagName === 'IMG') fix(root);
    if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll('img[srcset]'), fix);
  }

  // Runs now, not on ready: from the head this sees each image as the parser
  // adds it, before the browser has picked a file.
  if (w.MutationObserver) {
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'attributes') { done.delete(m.target); fix(m.target); return; }
        Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) scan(n); });
      });
    }).observe(d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['srcset'] });
  }
  vci.ready(function () { scan(d); });

  var t;
  w.addEventListener('resize', function () {
    clearTimeout(t);
    t = setTimeout(function () {
      Array.prototype.forEach.call(d.querySelectorAll('img[srcset]'), function (img) {
        if (!done.has(img)) return;
        var px = need(img);
        if (px && px > parseInt(img.sizes, 10)) img.sizes = px + 'px';
      });
    }, 200);
  });

  return { fix: fix, scan: scan };
});

/* narthex/prefetch — the next page is already loading when someone taps a link.
 *
 * Adds speculation rules that prefetch a same-site page the moment a visitor
 * shows intent: hovering a link for a beat with a mouse, or touching it on a
 * phone (the fetch starts on touchstart, about 100ms before the tap lands).
 * The click then opens a page that is already downloaded. Only the HTML is
 * fetched, never images or scripts, and only for links someone is reaching
 * for, so the extra data is one small document per hesitation.
 *
 * Browsers without speculation rules (Safari, Firefox) get a fallback on the
 * same intent signals: a <link rel="prefetch"> where supported, otherwise
 * nothing. Nothing changes for anyone on Save-Data or a 2G connection.
 *
 * On by default for every same-origin link. Skipped automatically: links with
 * a query string or hash-only targets, downloads, target=_blank, and anything
 * under /cdn-cgi/.
 *
 * On scroll: phones give no hover, so links to the site's main pages are also
 * prefetched when they sit in view after scrolling stops (400ms). "Main pages"
 * means the pages the site's own <nav> links to; the links themselves must be
 * in the page content, not in the header, nav or footer. At most 3 per page
 * view, each once. Mark any other link, or a whole section of links, with
 * vci-prefetch="eager" to include it. Works in Chrome and in Safari versions
 * with speculation rules; elsewhere only the hover/touch path runs.
 *
 * ROLE  none.
 *
 * SETTINGS (vci-prefetch-<setting>)
 *   off on a link or any ancestor: vci-prefetch="false" — never prefetch it
 *       (use on logout, cart or "add" links that change something on GET).
 *   on a link or any ancestor: vci-prefetch="eager" — prefetch it when it
 *       scrolls into view (counts toward the per-page limit).
 *   viewport    most pages to prefetch on scroll per page view: "3" (default),
 *               "0" turns scroll prefetch off. Read like eagerness.
 *   eagerness   "moderate" (default: hover ~200ms or touch), "conservative"
 *               (touch/mousedown only), "eager" (as soon as a link is near).
 *               Read from <html> or window.vci.settings.prefetch.
 *
 * EVENTS  none.
 * API     vci.prefetch.url(href) — prefetch a page now.
 */
vci.define('prefetch', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'prefetch';
  var A = vci.attrName(M);
  var OFF = '[' + A + '="false"]';
  var EAGER = '[' + A + '="eager"]';
  var CHROME = 'header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]';

  var c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return {};

  var html = d.documentElement;
  var eagerness = vci.config(M, 'eagerness', 'moderate', html);
  var budget = parseInt(vci.config(M, 'viewport', '3', html), 10) || 0;
  var rulesOk = w.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules');
  var link = d.createElement('link');
  var linkOk = link.relList && link.relList.supports && link.relList.supports('prefetch');
  if (!rulesOk && !linkOk) return { url: function () {} };

  var seen = {};
  seen[location.origin + location.pathname] = true;

  function addRules(rule) {
    var s = d.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify({ prefetch: [rule] });
    (d.head || html).appendChild(s);
  }
  function wanted(a) {
    if (!a || !a.href || a.hasAttribute('download') || a.target === '_blank') return null;
    if (a.closest(OFF)) return null;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin || u.search || /^\/cdn-cgi\//.test(u.pathname)) return null;
    return u.origin + u.pathname;
  }
  function url(href) {
    if (seen[href]) return;
    seen[href] = true;
    if (rulesOk) { addRules({ source: 'list', urls: [href], eagerness: 'immediate' }); return; }
    var l = d.createElement('link');
    l.rel = 'prefetch';
    l.href = href;
    l.as = 'document';
    d.head.appendChild(l);
  }

  if (rulesOk) {
    // Hover (desktop) and touch (phone) intent, handled by the browser.
    addRules({
      source: 'document',
      where: { and: [
        { href_matches: '/*' },
        { not: { href_matches: '/cdn-cgi/*' } },
        { not: { selector_matches: 'a[download], a[target=_blank], a[href*="?"], a[href^="#"], ' + OFF + ', ' + OFF + ' a' } }
      ] },
      eagerness: eagerness
    });
  } else {
    // Fallback: <link rel=prefetch> on hover (65ms) or touchstart.
    var timer;
    d.addEventListener('mouseover', function (e) {
      var href = wanted(e.target.closest && e.target.closest('a'));
      if (!href) return;
      clearTimeout(timer);
      timer = setTimeout(function () { url(href); }, 65);
    }, { passive: true });
    d.addEventListener('mouseout', function () { clearTimeout(timer); }, { passive: true });
    d.addEventListener('touchstart', function (e) {
      var href = wanted(e.target.closest && e.target.closest('a'));
      if (href) url(href);
    }, { passive: true });
  }

  // Scroll: main-page links that stay in view once scrolling stops.
  if (budget > 0 && w.IntersectionObserver) vci.ready(function () {
    var main = {}, i, a, h;
    var navLinks = d.querySelectorAll('nav a[href], [role="navigation"] a[href]');
    for (i = 0; i < navLinks.length; i++) { h = wanted(navLinks[i]); if (h) main[h] = true; }

    var inView = [];
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var at = inView.indexOf(e.target);
        if (e.isIntersecting) { if (at < 0) inView.push(e.target); }
        else if (at >= 0) inView.splice(at, 1);
      });
    });
    var all = d.querySelectorAll('a[href]');
    for (i = 0; i < all.length; i++) {
      a = all[i];
      h = wanted(a);
      if (!h || seen[h]) continue;
      if (a.closest(EAGER) || (main[h] && !a.closest(CHROME))) io.observe(a);
    }

    var wait;
    function settle() { clearTimeout(wait); wait = setTimeout(take, 400); }
    function take() {
      for (var j = 0; j < inView.length && budget > 0; j++) {
        var href = wanted(inView[j]);
        if (href && !seen[href]) { url(href); budget--; }
      }
      if (budget <= 0) { io.disconnect(); w.removeEventListener('scroll', settle); }
    }
    w.addEventListener('scroll', settle, { passive: true });
    if (d.readyState === 'complete') settle(); else w.addEventListener('load', settle, { once: true });
  });

  return { url: url };
});
