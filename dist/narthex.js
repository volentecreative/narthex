/*! narthex v0.12.1 — all modules — https://github.com/volentecreative/narthex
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
  vci.version = '0.12.1';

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

/* narthex/modal — modals and bottom-sheet drawers, one engine.
 *
 * ROLES  (vci-modal="…")
 *   dialog   a modal host. Needs vci-modal-key="<key>".
 *   drawer   a bottom-sheet host. Same as dialog, plus: no ?modal= URL param,
 *            aria-expanded on its triggers, swipe-down to dismiss on touch.
 *   open     a trigger. vci-modal-key="<key>" names the host.
 *   close    closes the host it sits in (or everything, if it sits in none).
 *   part     an extra element inside a host that also receives the open class
 *            (a drawer's sliding panel; anything you animate separately).
 *            The FIRST part in a drawer is the panel that swipes.
 *   handle   the swipe grab area inside a drawer.
 *   scrim    the backdrop inside a drawer: fades as the panel is dragged, and
 *            clicking it closes the drawer.
 *   dim      a backdrop inside any host; clicking it closes the host.
 *   field    a form input inside a host that is filled on open with the
 *            trigger's vci-modal-value, else the host's, else the host's
 *            vci-modal="title" text, else the key.
 *   title    see field.
 *
 * SETTINGS (vci-modal-<setting>, on the host or any ancestor / <script> / vci.settings.modal)
 *   class      open-state class added to the host and its parts. Default is-visible.
 *   url        "true"/"false" — mirror open state into ?<param>=<key> and open from
 *              it on load. Default true for dialogs, false for drawers.
 *   param      the query-string key. Default modal.
 *   inline     a media query. While it matches the host is ordinary page content:
 *              it never opens, and it closes itself if the viewport crosses into it.
 *              e.g. vci-modal-inline="(min-width: 992px)" for a filter drawer that
 *              becomes a sidebar on desktop.
 *   swipe      "false" to disable drag-to-dismiss on a drawer.
 *   swipe-media media query in which swipe is active. Default (max-width: 991px).
 *   backdrop   "false" so clicking the host element itself does not close it.
 *   enter      entrance animation for the host's parts, and a fade for its
 *              dim/scrim: "sheet" (up from the bottom where the drawer is a
 *              bottom sheet, a small rise above it), "rise", "fade", or "none".
 *              Default none, so a host that already animates itself is left
 *              alone. Needs at least one vci-modal="part" to animate.
 *   enter-duration  length of that animation. Default 300ms.
 *   exit       how it leaves. "match" (default) mirrors enter, or name one of
 *              the same values, or "none" to snap away.
 *   exit-duration   length of the exit. Defaults to enter-duration, so a modal
 *              leaves on the same timing it arrived on.
 *
 * EVENTS  vci:modal:open / vci:modal:close on the host, detail { key, host, trigger }.
 *
 * Something else may toggle the open class — a Webflow interaction, site code,
 * a script that owned the dialog before narthex did. Every host's class is
 * watched, so the scroll lock, aria and events stay truthful either way.
 *
 * An open host also carries vci-modal-state="open", and vci-modal-state="closing"
 * while an exit animation plays. The open class is the site's to name
 * (vci-modal-class), so anything this module styles keys off that attribute
 * instead, and site CSS can use it the same way.
 *
 * A host with an exit keeps the open class until the animation ends — it is
 * the site's own open styling that keeps the host painted, and dropping it is
 * what makes a close look instant. The bookkeeping does not wait: the scroll
 * lock, aria, ?modal= and vci:modal:close all happen the moment close is
 * asked for, so isOpen() never claims a leaving host is open.
 * API     vci.modal.open(key, triggerEl?) · close(keyOrEl?, restore?) · closeAll(restore?)
 *         · isOpen(key) · resolve(key)
 *         restore=false leaves focus where it is on close, for a caller that
 *         restores it itself.
 *
 * The open class can be set on hosts that did not exist at load (rendered
 * later, or annotated by site code): open() resolves live, and the URL param,
 * inline media query and class observer are armed the first time a host is
 * touched. While a host is open the shared scroll lock names it as the one
 * region a finger may scroll inside — see the lock in core.
 */
vci.define('modal', function (vci) {
  'use strict';
  var d = document, w = window;
  var M = 'modal';
  var RATIO = 0.25, VEL = 0.6, THRESH = 6, HIDE_MS = 300;
  var CTRL = 'button, a, input, select, textarea, label, [role="button"]';
  var A = vci.attrName;
  var ST = '[' + A('modal-state') + '="open"]';
  var CL = '[' + A('modal-state') + '="closing"]';
  var lastTrigger = null;
  var drag = null;

  function isHost(el) { var r = vci.role(el, M); return r === 'dialog' || r === 'drawer'; }
  function isDrawer(el) { return vci.role(el, M) === 'drawer'; }
  function keyOf(el) { return vci.attr(el, 'modal-key') || el.id || ''; }
  function openClass(el) { return vci.config(M, 'class', 'is-visible', el); }
  function paramName(el) { return vci.config(M, 'param', 'modal', el); }
  function usesUrl(el) { return vci.bool(vci.config(M, 'url', isDrawer(el) ? 'false' : 'true', el), !isDrawer(el)); }
  function inlineMq(el) {
    var q = vci.attr(el, 'modal-inline');
    return q ? w.matchMedia(q) : null;
  }
  function isInline(el) { var mq = inlineMq(el); return !!(mq && mq.matches); }

  function hosts() {
    return vci.all(M, 'dialog').concat(vci.all(M, 'drawer'));
  }
  function resolve(k) {
    if (!k) return null;
    if (k.nodeType === 1) return k.closest(vci.sel(M, 'dialog') + ',' + vci.sel(M, 'drawer'));
    var esc = w.CSS && CSS.escape ? CSS.escape(k) : k.replace(/["\\]/g, '\\$&');
    var kq = '[' + vci.attrName('modal-key') + '="' + esc + '"]';
    var h = d.querySelector(vci.sel(M, 'dialog') + kq + ',' + vci.sel(M, 'drawer') + kq);
    if (h) return h;
    // Convenience: an id on (or inside) the host, so aria-controls="…" and
    // vci-modal-key="…" can share a value.
    var byId = d.getElementById(k);
    if (byId) return isHost(byId) ? byId : resolve(byId);
    return null;
  }
  function parts(el) { return [el].concat(vci.all(M, 'part', el)); }
  function openEls() { return hosts().filter(function (h) { return h.classList.contains(openClass(h)); }); }
  function triggersFor(el) {
    var k = keyOf(el);
    return vci.all(M, 'open').filter(function (t) { return vci.attr(t, 'modal-key') === k; });
  }

  function setParam(el, k) {
    var u = new URL(w.location.href);
    u.searchParams.set(paramName(el), k);
    history.replaceState(history.state, '', u);
  }
  function clearParam(el) {
    var u = new URL(w.location.href);
    var p = paramName(el);
    if (!u.searchParams.has(p)) return;
    u.searchParams.delete(p);
    history.replaceState(history.state, '', u);
  }

  // The first close affordance is often a scrim or a div (not focusable), so
  // walk for one that takes focus before falling back to the host itself.
  function focusTarget(el) {
    var closes = vci.all(M, 'close', el);
    for (var i = 0; i < closes.length; i++) {
      if (closes[i].matches(vci.FOCUSABLE)) return closes[i];
    }
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    return el;
  }
  // Focus now, and again two frames later if it did not take: a host whose
  // visibility is mid-transition from hidden refuses focus silently, and by
  // the second frame the transition has progressed enough to compute visible.
  function focusInto(el) {
    var t = focusTarget(el);
    try { t.focus({ preventScroll: true }); } catch (x) { t.focus(); }
    if (!w.requestAnimationFrame) return;
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      if (!el.classList.contains(openClass(el)) || el.contains(d.activeElement)) return;
      var t2 = focusTarget(el);
      try { t2.focus({ preventScroll: true }); } catch (x) { t2.focus(); }
    }); });
  }
  // A CMS card's trigger is often the Collection Item (a div) because the card
  // is a component and attributes cannot bind inside a component definition.
  // Restore focus to the link inside it, not the unfocusable wrapper.
  function triggerTarget(trig) {
    if (!trig || !trig.matches) return null;
    if (trig.matches(vci.FOCUSABLE)) return trig;
    return trig.querySelector(vci.FOCUSABLE);
  }
  function fillFields(el, trig, k) {
    var fields = vci.all(M, 'field', el);
    if (!fields.length) return;
    var title = vci.all(M, 'title', el)[0];
    var v = vci.attr(trig, 'modal-value') || vci.attr(el, 'modal-value') ||
            (title && title.textContent.trim()) || k;
    fields.forEach(function (f) { f.value = v; });
  }

  // Bookkeeping for the open and closed states, separate from the class
  // change itself so the observer below can apply it when the class was
  // toggled by someone else.
  var state = new WeakMap();
  // Parts a drag took off their entrance animation, still held off it (see
  // endDrag). Released on close, so the exit and the next entrance play.
  var held = new WeakMap();
  function release(el) {
    (held.get(el) || []).forEach(function (n) { n.style.animation = ''; });
    held.delete(el);
  }
  function applyOpen(el, k, trig) {
    state.set(el, true);
    if (!el.hasAttribute('role')) el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute(A('modal-state'), 'open');
    vci.lock.hold(M + ':' + k, el);
    triggersFor(el).forEach(function (t) { t.setAttribute('aria-expanded', 'true'); });
    if (trig && trig.setAttribute) trig.setAttribute('aria-expanded', 'true');
    if (usesUrl(el)) setParam(el, k);
    vci.emit(el, 'modal:open', { key: k, host: el, trigger: trig || null });
  }
  function applyClose(el, k) {
    state.set(el, false);
    release(el);
    el.removeAttribute('aria-modal');
    el.removeAttribute(A('modal-state'));
    vci.lock.release(M + ':' + k);
    triggersFor(el).forEach(function (t) { t.setAttribute('aria-expanded', 'false'); });
    if (usesUrl(el)) clearParam(el);
    vci.emit(el, 'modal:close', { key: k, host: el });
  }
  /* ---------- entrance animation ---------- */
  // Off unless a host asks for it, so a site that already animates its own
  // panel off the open class keeps doing exactly that.
  //
  // This is an animation and not a transition on purpose. A host that shows
  // itself by flipping display:none to flex has nothing to transition *from* —
  // the panel is laid out for the first time already in its open state, and a
  // transition on that first frame is dead code. An animation just runs when
  // the element is first rendered, which is the same moment. It also carries
  // no fill-mode, so the instant it finishes the panel is back under its own
  // styles and a drawer's drag, which writes inline transforms, is untouched.
  var ENTER = { sheet: 1, rise: 1, fade: 1 };
  function enterOf(el) {
    var v = vci.config(M, 'enter', 'none', el);
    return ENTER[v] ? v : 'none';
  }
  function enterSel(v) { return '[' + A('modal-enter') + '="' + v + '"]' + ST; }
  function exitOf(el) {
    var v = vci.config(M, 'exit', 'match', el);
    if (v === 'match') v = enterOf(el);
    return ENTER[v] ? v : 'none';
  }
  function exitSel(v) { return '[' + A('modal-exit') + '="' + v + '"]' + CL; }
  function reduced() {
    return !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  // "300ms" / "0.3s" / "300" -> 300
  function toMs(v, fallback) {
    var n = parseFloat(v);
    if (isNaN(n)) return fallback;
    v = String(v).trim();
    return /ms$/.test(v) ? n : (/s$/.test(v) ? n * 1000 : n);
  }
  function exitMs(el) {
    if (exitOf(el) === 'none' || reduced()) return 0;
    // Falls through to the entrance's length, matching the CSS var chain above.
    var v = vci.config(M, 'exit-duration', '', el) ||
            vci.config(M, 'enter-duration', '300ms', el);
    return toMs(v, 300);
  }
  var cssDone = false;
  function injectEnterCss() {
    if (cssDone) return;
    cssDone = true;
    // One stylesheet for every host, so the breakpoint that decides where a
    // sheet slides rather than rises is read once, globally — a per-host
    // swipe-media still moves that host's swipe, but not this.
    var mq = vci.config(M, 'swipe-media', '(max-width: 991px)', d.documentElement);
    var part = vci.sel(M, 'part'), panels = [], backs = [];
    for (var v in ENTER) {
      panels.push(enterSel(v) + ' ' + part);
      backs.push(enterSel(v) + ' ' + vci.sel(M, 'dim'), enterSel(v) + ' ' + vci.sel(M, 'scrim'));
    }
    var every = panels.concat(backs).join(',');
    var exitPanels = [], exitBacks = [];
    for (var v2 in ENTER) {
      exitPanels.push(exitSel(v2) + ' ' + part);
      exitBacks.push(exitSel(v2) + ' ' + vci.sel(M, 'dim'), exitSel(v2) + ' ' + vci.sel(M, 'scrim'));
    }
    var everyExit = exitPanels.concat(exitBacks).join(',');
    vci.css('modal-enter',
      '@keyframes vci-modal-fade{from{opacity:0}}' +
      '@keyframes vci-modal-rise{from{opacity:0;transform:translateY(.75rem)}}' +
      '@keyframes vci-modal-sheet{from{transform:translateY(100%)}}' +
      every + '{animation-duration:var(--vci-modal-enter,300ms);' +
        'animation-timing-function:cubic-bezier(.2,.8,.2,1)}' +
      backs.join(',') + '{animation-name:vci-modal-fade;animation-timing-function:ease}' +
      enterSel('fade') + ' ' + part + '{animation-name:vci-modal-fade}' +
      enterSel('rise') + ' ' + part + '{animation-name:vci-modal-rise}' +
      // A sheet is only a sheet where it sits on the bottom edge; above that
      // breakpoint the same host is a centred dialog, and sliding it up from
      // off-screen would read as a mistake.
      enterSel('sheet') + ' ' + part + '{animation-name:vci-modal-rise}' +
      '@media ' + mq + '{' + enterSel('sheet') + ' ' + part +
        '{animation-name:vci-modal-sheet;animation-timing-function:cubic-bezier(.2,.9,.25,1)}}' +
      // Leaving. fill-mode forwards holds the end state until the open class
      // drops, so there is no frame of the panel snapping back before it goes;
      // the state attribute comes off at the same moment, so nothing lingers
      // to outrank a drawer's inline drag transform later.
      // Exits accelerate (ease-in). The entrance's ease-out curve does most of
      // its travel in the first third, so on the way out the panel was gone
      // after ~100ms and the host then sat invisible for the rest of the
      // duration before the class dropped: it read as no animation, just a
      // delay. An accelerating curve spends the duration visibly leaving.
      '@keyframes vci-modal-fade-out{to{opacity:0}}' +
      '@keyframes vci-modal-rise-out{to{opacity:0;transform:translateY(.75rem)}}' +
      '@keyframes vci-modal-sheet-out{to{transform:translateY(100%)}}' +
      CL + '{pointer-events:none}' +
      everyExit + '{animation-duration:var(--vci-modal-exit,var(--vci-modal-enter,300ms));' +
        'animation-timing-function:cubic-bezier(.4,0,1,1);animation-fill-mode:forwards}' +
      exitBacks.join(',') + '{animation-name:vci-modal-fade-out;animation-timing-function:ease-in}' +
      exitSel('fade') + ' ' + part + '{animation-name:vci-modal-fade-out}' +
      exitSel('rise') + ' ' + part + '{animation-name:vci-modal-rise-out}' +
      exitSel('sheet') + ' ' + part + '{animation-name:vci-modal-rise-out}' +
      '@media ' + mq + '{' + exitSel('sheet') + ' ' + part +
        '{animation-name:vci-modal-sheet-out;' +
        'animation-timing-function:cubic-bezier(.5,0,.9,.6)}}' +
      '@media (prefers-reduced-motion:reduce){' + every + ',' + everyExit + '{animation:none}}');
  }
  var enterArmed = new WeakMap();
  function armEnter(el) {
    if (enterArmed.has(el)) return;
    enterArmed.set(el, true);
    var en = enterOf(el), ex = exitOf(el);
    if (en === 'none' && ex === 'none') return;
    injectEnterCss();
    // Settings resolve through ancestors, vci.settings and the script tag, but
    // the CSS has to match on the host, so write the resolved values back onto
    // it. Same value they already had when set there directly.
    if (en !== 'none') el.setAttribute(A('modal-enter'), en);
    if (ex !== 'none') el.setAttribute(A('modal-exit'), ex);
    var dur = vci.config(M, 'enter-duration', '', el);
    if (dur) el.style.setProperty('--vci-modal-enter', dur);
    var xdur = vci.config(M, 'exit-duration', '', el);
    if (xdur) el.style.setProperty('--vci-modal-exit', xdur);
  }

  // The inline media query closes the host when the viewport crosses into
  // it (its content is ordinary page content there). Armed once per host,
  // whether the host was on the page at load or turned up later.
  var armed = new WeakMap();
  function armInline(el) {
    if (armed.has(el)) return;
    armed.set(el, true);
    var mq = inlineMq(el);
    if (!mq) return;
    var onChange = function (ev) { if (ev.matches) hide(el, false); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  function watch(el) {
    armInline(el);
    armEnter(el);
    if (state.has(el)) return;
    state.set(el, el.classList.contains(openClass(el)));
    new MutationObserver(function () {
      var open = el.classList.contains(openClass(el));
      if (open === !!state.get(el)) return;
      var k = keyOf(el);
      if (open) applyOpen(el, k, null);
      else {
        parts(el).forEach(function (p) { p.classList.remove(openClass(el)); });
        applyClose(el, k);
      }
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  }

  function show(k, trig) {
    var el = resolve(k);
    if (!el) return false;
    k = keyOf(el);
    if (isInline(el)) return false;
    var cls = openClass(el);
    // Caught on the way out: cancel the exit and open again from wherever the
    // animation had got to, rather than reporting it already open and doing
    // nothing while it finishes leaving.
    if (closing.get(el)) cancelExit(el);
    else if (el.classList.contains(cls)) return true;
    if (vci.emit(el, 'modal:beforeopen', { key: k, host: el, trigger: trig || null }, true).defaultPrevented) return false;
    openEls().forEach(function (o) { if (o !== el) hide(o, false); });

    watch(el);
    fillFields(el, trig, k);
    lastTrigger = triggerTarget(trig);
    applyOpen(el, k, trig);
    parts(el).forEach(function (p) { p.classList.add(cls); });
    focusInto(el);
    return true;
  }

  // An exit needs the host to stay painted after close is asked for, and what
  // paints it is the site's own open class — so that one class is the only
  // thing that waits. Everything else in applyClose runs now.
  var closing = new WeakMap();
  function cancelExit(el) {
    var c = closing.get(el);
    if (!c) return;
    clearTimeout(c.timer);
    closing['delete'](el);
    el.removeAttribute(A('modal-state'));
  }
  function drop(el, cls) {
    cancelExit(el);
    parts(el).forEach(function (p) { p.classList.remove(cls); });
  }
  // immediate: the caller already played the exit itself — a drawer dragged
  // off-screen has nothing left to animate and should not wait to be hidden.
  function hide(el, restore, immediate) {
    el = resolve(el);
    if (!el) return false;
    var cls = openClass(el);
    if (!el.classList.contains(cls)) return false;
    if (closing.get(el)) return false;
    watch(el);
    applyClose(el, keyOf(el));
    var wait = immediate ? 0 : exitMs(el);
    if (!wait) drop(el, cls);
    else {
      el.setAttribute(A('modal-state'), 'closing');
      closing.set(el, { timer: setTimeout(function () { drop(el, cls); }, wait + 30) });
    }
    if (lastTrigger && restore !== false && lastTrigger.focus) lastTrigger.focus();
    lastTrigger = null;
    return true;
  }

  function closeAll(restore) {
    openEls().forEach(function (el) { hide(el, restore); });
  }

  /* ---------- delegated events ---------- */
  d.addEventListener('click', function (e) {
    var o = vci.closest(e.target, M, 'open');
    if (o) {
      var k = vci.attr(o, 'modal-key');
      if (k && resolve(k)) { e.preventDefault(); show(k, o); return; }
    }
    var c = vci.closest(e.target, M, 'close');
    if (c) {
      e.preventDefault();
      var host = resolve(c);
      if (host) hide(host, true); else closeAll(true);
      return;
    }
    var dim = vci.closest(e.target, M, 'dim') || vci.closest(e.target, M, 'scrim');
    if (dim) { var dh = resolve(dim); if (dh) { hide(dh, true); return; } }
    // The host itself is usually the full-viewport shell; a click that lands on
    // it (not on the dialog box inside) is a backdrop click.
    if (isHost(e.target) && vci.bool(vci.config(M, 'backdrop', 'true', e.target), true)) {
      hide(e.target, true);
    }
  });

  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeAll(true); return; }
    if (e.key === 'Enter' || e.key === ' ') {
      // close affordances are often divs; give them button-like keyboard behaviour
      var c = e.target.closest && vci.closest(e.target, M, 'close');
      if (c && !c.matches('a[href], button')) { e.preventDefault(); c.click(); }
      return;
    }
    if (e.key !== 'Tab') return;
    var open = openEls()[0];
    if (!open) return;
    var f = vci.focusables(open);
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1];
    if (!open.contains(d.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* ---------- drawer swipe-to-dismiss ---------- */
  function swipeOn(el) {
    if (!vci.bool(vci.config(M, 'swipe', 'true', el), true)) return false;
    return w.matchMedia(vci.config(M, 'swipe-media', '(max-width: 991px)', el)).matches;
  }

  d.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var h = vci.closest(e.target, M, 'handle');
    if (!h || e.target.closest(CTRL) || vci.closest(e.target, M, 'close')) return;
    var el = resolve(h);
    if (!el || !isDrawer(el) || !el.classList.contains(openClass(el)) || !swipeOn(el)) return;
    var pnl = vci.all(M, 'part', el)[0];
    if (!pnl) return;
    drag = { root: el, panel: pnl, handle: h, scrim: vci.all(M, 'scrim', el)[0] || null,
      base: 0.5, startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp,
      vel: 0, dy: 0, on: false, h: pnl.offsetHeight || 1, id: e.pointerId };
  });

  d.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (Math.abs(e.clientY - drag.startY) < THRESH) return;
      drag.on = true;
      drag.startY = e.clientY;
      if (drag.handle.setPointerCapture) drag.handle.setPointerCapture(drag.id);
      // A grab during the entrance animation takes the panel off it. While an
      // animation runs it outranks inline styles, so the drag below would move
      // nothing — and the scrim's opacity would be read mid-fade, making the
      // backdrop jump when the drag hands it back.
      drag.panel.style.animation = 'none';
      drag.panel.style.transition = 'none';
      if (drag.scrim) {
        drag.scrim.style.animation = 'none';
        var o = parseFloat(getComputedStyle(drag.scrim).opacity);
        if (!isNaN(o) && o > 0) drag.base = o;
        drag.scrim.style.transition = 'none';
      }
    }
    var dy = e.clientY - drag.startY; if (dy < 0) dy = 0;
    var dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.vel = (e.clientY - drag.lastY) / dt;
    drag.lastY = e.clientY; drag.lastT = e.timeStamp; drag.dy = dy;
    drag.panel.style.transform = 'translateY(' + dy + 'px)';
    if (drag.scrim) {
      var pr = dy / drag.h; if (pr > 1) pr = 1;
      drag.scrim.style.opacity = (drag.base * (1 - pr)).toFixed(3);
    }
  });

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    var dg = drag; drag = null;
    if (!dg.on) return;
    if (dg.handle.releasePointerCapture) {
      try { dg.handle.releasePointerCapture(dg.id); } catch (x) {}
    }
    var kill = dg.dy > dg.h * RATIO || dg.vel > VEL, done = false;
    // A drawer that snaps back stays held off its entrance animation:
    // clearing animation:none would hand the parts their animation-name
    // again, and a newly applied animation starts over - the whole entrance
    // replayed under a drawer that was already open. The hold lasts until the
    // drawer closes (applyClose releases it). A dismissed drawer is closed
    // already by the time this runs, so it lets go here.
    function clean() {
      dg.panel.style.transition = ''; dg.panel.style.transform = '';
      if (dg.scrim) { dg.scrim.style.transition = ''; dg.scrim.style.opacity = ''; }
      var parts = dg.scrim ? [dg.panel, dg.scrim] : [dg.panel];
      if (kill || !state.get(dg.root)) {
        parts.forEach(function (n) { n.style.animation = ''; });
      } else {
        held.set(dg.root, parts);
      }
    }
    function fin() {
      if (done) return; done = true;
      dg.panel.removeEventListener('transitionend', onEnd);
      if (kill) { hide(dg.root, true, true); setTimeout(clean, HIDE_MS); } else clean();
    }
    function onEnd(ev) {
      if (ev.target === dg.panel && ev.propertyName === 'transform') fin();
    }
    dg.panel.addEventListener('transitionend', onEnd);
    dg.panel.style.transition = 'transform 250ms ease';
    dg.panel.style.transform = kill ? 'translateY(100%)' : 'translateY(0px)';
    if (dg.scrim) {
      dg.scrim.style.transition = 'opacity 250ms ease';
      dg.scrim.style.opacity = kill ? '0' : String(dg.base);
    }
    setTimeout(fin, 400);
  }
  d.addEventListener('pointerup', endDrag);
  d.addEventListener('pointercancel', endDrag);

  /* ---------- init ---------- */
  vci.ready(function () {
    hosts().forEach(function (el) {
      var k = keyOf(el);
      triggersFor(el).forEach(function (t) {
        t.setAttribute('aria-expanded', 'false');
        if (!t.hasAttribute('aria-haspopup')) t.setAttribute('aria-haspopup', 'dialog');
      });
      // Something already open on load (a Designer state left on, or a class
      // set server-side) still needs the lock and aria.
      if (el.classList.contains(openClass(el))) { state.set(el, false); applyOpen(el, k, null); }
      watch(el);
    });
    var params = new URLSearchParams(w.location.search);
    hosts().some(function (el) {
      if (!usesUrl(el)) return false;
      var k = params.get(paramName(el));
      if (k && resolve(k) === el) { show(k, null); return true; }
      return false;
    });
  });

  return {
    open: show,
    close: function (k, restore) {
      restore = restore !== false;
      return k == null ? (closeAll(restore), true) : hide(k, restore);
    },
    closeAll: function (restore) { closeAll(restore !== false); },
    isOpen: function (k) {
      var el = resolve(k);
      return !!el && el.classList.contains(openClass(el)) && !closing.get(el);
    },
    resolve: resolve,
    openHosts: function () {
      return openEls().filter(function (el) { return !closing.get(el); });
    }
  };
});

/* narthex/accordion — class-and-state toggling for any accordion markup, plus a
 * builder that turns a rich-text field into accordion rows.
 *
 * ROLES  (vci-accordion="…")
 *   item      one collapsible row. Gets the open class and vci-accordion-state.
 *   trigger   the clickable heading inside an item. Gets aria-expanded and
 *             vci-accordion-state. Made keyboard-operable if it is not a button.
 *   body      the collapsing panel inside an item. Gets vci-accordion-state,
 *             aria-hidden and inert while closed.
 *   icon      an optional chevron inside the trigger (rotates via the built-in CSS).
 *   group     a wrapper; with vci-accordion-single="true" only one item inside
 *             it is open at a time.
 *   richtext  a rich-text block to convert. Authoring contract:
 *               H1            starts a section (rendered as vci-accordion-section-tag, default h4)
 *               H2–H6         an accordion row (rendered as vci-accordion-item-tag, default h5)
 *               anything else panel content for the row above; before the first row
 *                             of a section it is intro copy and stays put
 *               <hr>          closes the open row so a closing paragraph belongs to
 *                             the page, not the last panel. The rule is not rendered.
 *               empty line    does the same (Webflow's editor makes an <hr> awkward
 *                             to insert; a blank paragraph is what editors can type).
 *                             Empty means no text — an image or embed on its own line
 *                             is content. Turn off with vci-accordion-blank="false".
 *
 * SETTINGS (vci-accordion-<setting>)
 *   class      open-state class on the item. Default is-open.
 *   open       "true" on an item to start open.
 *   single     "true" on a group: opening one item closes its siblings.
 *   click      "trigger" — only the trigger toggles. Default "item": a click
 *              anywhere on a closed item opens it (the trigger alone closes it).
 *   css        "false" to skip the built-in grid-rows collapse CSS.
 *   duration   transition length for the built-in CSS. Default 300ms.
 *   motion     "flip" to open and close on the compositor: the layout changes
 *              once and transforms play the same eased height change, so it
 *              holds 120fps where Safari caps layout animation at 60.
 *              Default "css" (grid-rows transition).
 *   Rich-text builder only (put them on the richtext element or an ancestor):
 *   section-tag, item-tag, section-class, title-class, heading-class,
 *   stack-class, item-class, trigger-class, icon-class, body-class,
 *   inner-class, text-class, icon ("false" to omit the chevron)
 *
 * EVENTS  vci:accordion:toggle on the item, detail { item, open }
 *         vci:accordion:built on the richtext element once rows exist
 * API     vci.accordion.open(item) · close(item) · toggle(item) · init(root?) · build(el)
 */
vci.define('accordion', function (vci) {
  'use strict';
  var d = document;
  var M = 'accordion';
  var A = vci.attrName;
  var CHEVRON = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M5 7.5L10 12.5L15 7.5" stroke="currentColor" stroke-width="1.67"></path></svg>';

  function injectCss(root) {
    if (!vci.bool(vci.config(M, 'css', 'true', root), true)) return;
    var dur = vci.config(M, 'duration', '300ms', root);
    var body = vci.sel(M, 'body'), trig = vci.sel(M, 'trigger'), icon = vci.sel(M, 'icon');
    var st = '[' + A('accordion-state') + '="open"]';
    vci.css('accordion',
      body + '{display:grid;grid-template-rows:0fr;transition:grid-template-rows ' + dur + ' ease}' +
      body + '>*{overflow:hidden;min-height:0}' +
      body + st + '{grid-template-rows:1fr}' +
      icon + '{transition:transform ' + dur + ' ease}' +
      trig + st + ' ' + icon + '{transform:rotate(180deg)}' +
      '@media (prefers-reduced-motion:reduce){' + body + ',' + icon + '{transition:none}}');
  }

  function triggerOf(item) {
    return vci.all(M, 'trigger', item).filter(function (t) { return vci.closest(t.parentNode, M, 'item') === item; })[0] || null;
  }
  function bodyOf(item) {
    return vci.all(M, 'body', item).filter(function (b) { return vci.closest(b.parentNode, M, 'item') === item; })[0] || null;
  }

  function setOpen(item, open, silent) {
    var cls = vci.config(M, 'class', 'is-open', item);
    item.classList.toggle(cls, open);
    item.setAttribute(A('accordion-state'), open ? 'open' : 'closed');
    var t = triggerOf(item), b = bodyOf(item);
    if (t) { t.setAttribute('aria-expanded', String(open)); t.setAttribute(A('accordion-state'), open ? 'open' : 'closed'); }
    if (b) {
      b.setAttribute(A('accordion-state'), open ? 'open' : 'closed');
      b.setAttribute('aria-hidden', String(!open));
      if ('inert' in b) b.inert = !open;
    }
    if (!silent) vci.emit(item, 'accordion:toggle', { item: item, open: open });
  }
  function open(item) {
    var g = vci.closest(item.parentNode, M, 'group'), list = [{ item: item, opening: true }];
    if (g && vci.bool(vci.config(M, 'single', 'false', g), false)) {
      vci.all(M, 'item', g).forEach(function (o) {
        if (o !== item && vci.closest(o.parentNode, M, 'group') === g) list.push({ item: o, opening: false });
      });
    }
    change(list);
  }
  function close(item) { change([{ item: item, opening: false }]); }

  /* ---------- motion="flip" ----------
     The bodies are held open (1fr) for the whole run, so layout changes once.
     Each changing item scales from its start height to its end height, its
     children counter-scale so nothing stretches, and everything below
     translates by the sum of the height changes above it. Keyframes are
     sampled through the CSS curve, so the motion matches the grid-rows
     transition. Every element gets exactly one transform animation with the
     default "replace" composite: WebKit only hands replace-composite
     transform animations to the compositor, and anything it keeps on the
     main thread runs at 60fps on a 120Hz iPhone. */
  var running = null;
  function curve(x1, y1, x2, y2) {
    function b(t, a, c) { return 3 * a * t * (1 - t) * (1 - t) + 3 * c * t * t * (1 - t) + t * t * t; }
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 24; i++) { t = (lo + hi) / 2; if (b(t, x1, x2) < x) lo = t; else hi = t; }
      return b(t, y1, y2);
    };
  }
  var EASE = curve(0.25, 0.1, 0.25, 1);
  function ms(v) { var n = parseFloat(v); return /ms\s*$/.test(v) ? n : /s\s*$/.test(v) ? n * 1000 : n; }
  function flipOn(item) {
    return vci.config(M, 'motion', 'css', item) === 'flip' && !!item.animate &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function pinned(cs) { return cs.position === 'fixed' || cs.position === 'sticky'; }
  // A transform on an element turns it into the containing block of any fixed
  // child (a back-to-top button in the footer would ride along off screen), so
  // an element holding a fixed or sticky descendant is moved by its children.
  // A sticky element that isn't stuck is moved itself.
  function take(s, edge, out) {
    if (out.indexOf(s) !== -1) return;
    var cs = getComputedStyle(s);
    if (cs.display === 'none' || cs.position === 'fixed') return;
    // A sticky element that is stuck stays put; one still in the flow moves
    // with the page like anything else.
    if (cs.position === 'sticky' && cs.top !== 'auto' &&
        Math.abs(s.getBoundingClientRect().top - parseFloat(cs.top)) < 1) return;
    if (cs.display !== 'contents' && s.getBoundingClientRect().top < edge - 1) return;
    var holds = cs.display === 'contents' || Array.prototype.some.call(s.querySelectorAll('*'), function (k) { return pinned(getComputedStyle(k)); });
    if (!holds) { out.push(s); return; }
    for (var k = s.firstElementChild; k; k = k.nextElementSibling) take(k, edge, out);
  }
  function below(item, edge, out) {
    for (var el = item; el && el !== d.body; el = el.parentElement) {
      for (var s = el.nextElementSibling; s; s = s.nextElementSibling) take(s, edge, out);
    }
    return out;
  }
  function flip(list) {
    var dur = ms(vci.config(M, 'duration', '300ms', list[0].item));
    // A run already moving keeps going: its items restart from where they are.
    if (running) {
      var t = running.progress();
      running.list.forEach(function (x) {
        var cur = x.from + (x.to - x.from) * EASE(t);
        var again = list.filter(function (c) { return c.item === x.item; })[0];
        if (again) again.cur = cur; else list.push({ item: x.item, opening: x.opening, cur: cur, carried: true });
      });
      running.stop();
    }
    list = list.filter(function (x) { return x.body = bodyOf(x.item); });
    list.forEach(function (x) {
      var b = x.body, it = x.item;
      x.keep = { t: b.style.transition, g: b.style.gridTemplateRows, o: it.style.overflow, to: it.style.transformOrigin };
      b.style.transition = 'none';
      b.style.gridTemplateRows = '1fr';
      if (!x.carried) setOpen(it, x.opening);
    });
    var kids = [], held = list.slice();
    function restore() {
      // Every item held open above is restored, including ones dropped below
      // because they had nothing left to move; a missed one stays forced open.
      // Rows settle while transitions are still off, so the class's own
      // grid-rows transition can't replay the change.
      held.forEach(function (x) { x.body.style.gridTemplateRows = x.keep.g; });
      void d.body.offsetHeight;
      held.forEach(function (x) {
        x.body.style.transition = x.keep.t;
        x.item.style.overflow = x.keep.o; x.item.style.transformOrigin = x.keep.to;
      });
      kids.forEach(function (k) { k.el.style.transformOrigin = k.to; });
    }
    // Heights first, while every body is held open.
    list.forEach(function (x) {
      var full = x.item.getBoundingClientRect().height, shut = full - x.body.getBoundingClientRect().height;
      x.from = x.cur != null ? x.cur : (x.opening ? shut : full);
      x.to = x.opening ? full : shut;
      x.still = !full || Math.abs(x.to - x.from) < 1;
    });
    // An item with nothing left to move (a tap landing as its close ends)
    // goes straight to its own state. Held open with no animation, it would
    // show its whole answer until this run ended and then snap shut.
    var still = list.filter(function (x) { return x.still; });
    if (still.length) {
      still.forEach(function (x) { x.body.style.gridTemplateRows = x.keep.g; });
      void d.body.offsetHeight;
      still.forEach(function (x) {
        x.body.style.transition = x.keep.t;
        x.item.style.overflow = x.keep.o; x.item.style.transformOrigin = x.keep.to;
      });
      list = list.filter(function (x) { return !x.still; });
      held = list.slice();
    }
    if (!list.length) return;
    // Measure everything before the first animation starts: a running scale
    // on an item would skew every box inside it.
    list.forEach(function (x) {
      x.r = x.item.getBoundingClientRect(); x.full = x.r.height;
      var bb = x.body.getBoundingClientRect();
      x.parts = Array.prototype.map.call(x.item.children, function (el) {
        var cr = el.getBoundingClientRect();
        return { el: el, c: cr.top - x.r.top, trailing: !el.contains(x.body) && cr.top >= bb.bottom - 0.5 };
      });
    });
    var rest = [];
    list.forEach(function (x) { below(x.item, x.r.bottom, rest); });
    list.forEach(function (x) { if (rest.indexOf(x.item) === -1) rest.push(x.item); });
    var tops = rest.map(function (el) { return el.getBoundingClientRect().top; });

    var N = Math.max(12, Math.round(dur / 5)), opts = { duration: dur, easing: 'linear', fill: 'forwards' };
    list.forEach(function (x) {
      x.h = [];
      for (var i = 0; i <= N; i++) x.h.push(x.from + (x.to - x.from) * EASE(i / N));
    });
    var anims = [];
    function play(el, frame) {
      var k = [];
      for (var i = 0; i <= N; i++) k.push({ offset: i / N, transform: frame(i) });
      anims.push(el.animate(k, opts));
    }
    // What moves an element already moves everything inside it: an item in a
    // CMS wrapper that is itself below the change takes only what its
    // wrapper doesn't.
    var lifts = rest.map(function (el, n) {
      return list.filter(function (x) { return x.item !== el && x.r.bottom <= tops[n] + 1; });
    });
    rest.forEach(function (el, n) {
      var own = list.filter(function (x) { return x.item === el; })[0];
      var up = el.parentElement, a = -1;
      while (up && a === -1) { a = rest.indexOf(up); up = up.parentElement; }
      var above = lifts[n].filter(function (x) { return a === -1 || lifts[a].indexOf(x) === -1; });
      if (own) { own.item.style.overflow = 'clip'; own.item.style.transformOrigin = '50% 0'; }
      play(el, function (i) {
        var dy = 0;
        above.forEach(function (x) { dy += x.h[i] - x.full; });
        return 'translateY(' + dy + 'px)' + (own ? ' scaleY(' + own.h[i] / own.full + ')' : '');
      });
    });
    list.forEach(function (x) {
      x.parts.forEach(function (p) {
        kids.push({ el: p.el, to: p.el.style.transformOrigin });
        p.el.style.transformOrigin = '50% 0';
        play(p.el, function (i) {
          var h = x.h[i], s = h / x.full, v = p.trailing ? p.c + h - x.full : p.c;
          return 'translateY(' + (v / s - p.c) + 'px) scaleY(' + 1 / s + ')';
        });
      });
    });

    var run = running = {
      list: list,
      progress: function () { return Math.min(1, (anims[0].currentTime || 0) / dur); },
      stop: function () {
        anims.forEach(function (a) { a.onfinish = null; a.cancel(); });
        restore();
        if (running === run) running = null;
      }
    };
    anims[0].onfinish = run.stop;
  }
  function change(list) {
    list = list.filter(function (x) {
      var isOpen = x.item.getAttribute(A('accordion-state')) === 'open';
      var moving = running && running.list.some(function (r) { return r.item === x.item; });
      if (isOpen === x.opening && !moving) return false;
      if (!flipOn(x.item)) { setOpen(x.item, x.opening); return false; }
      return true;
    });
    if (list.length) flip(list);
  }
  function toggle(item) {
    if (item.getAttribute(A('accordion-state')) === 'open') close(item); else open(item);
  }

  function initItem(item) {
    var t = triggerOf(item);
    if (t && !t.matches('button, a[href], [tabindex]')) { t.setAttribute('role', 'button'); t.setAttribute('tabindex', '0'); }
    setOpen(item, vci.bool(vci.attr(item, 'accordion-open'), false), true);
  }
  function init(root) {
    injectCss(root || d.documentElement);
    vci.all(M, 'item', root).forEach(initItem);
  }

  d.addEventListener('click', function (e) {
    var item = vci.closest(e.target, M, 'item');
    if (!item) return;
    var t = vci.closest(e.target, M, 'trigger');
    var onTrigger = !!t && vci.closest(t.parentNode, M, 'item') === item;
    if (onTrigger) { e.preventDefault(); toggle(item); return; }
    var mode = vci.config(M, 'click', 'item', item);
    if (mode !== 'trigger' && item.getAttribute(A('accordion-state')) !== 'open') open(item);
  });
  d.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = vci.closest(e.target, M, 'trigger');
    if (!t || t.matches('button, a[href]')) return;
    e.preventDefault();
    t.click();
  });

  /* ---------- rich text -> accordion ---------- */
  // Webflow writes a non-breaking space into a blank paragraph; strip it
  // before trimming. Media on its own line is content, not a separator.
  function isBlank(node) {
    if (node.querySelector && node.querySelector('img, iframe, video, figure, picture, svg, hr')) return false;
    return !node.textContent.replace(/\u00a0/g, ' ').trim();
  }
  function retag(el, newTag) {
    var n = d.createElement(newTag);
    if (el.className) n.className = el.className;
    while (el.firstChild) n.appendChild(el.firstChild);
    return n;
  }
  function cls(el, name) { return vci.config(M, name + '-class', '', el); }
  function withClass(el, name, root) { var c = cls(root, name); if (c) el.className = (el.className ? el.className + ' ' : '') + c; return el; }
  function mark(el, role) { el.setAttribute(A(M), role); return el; }

  function makeItem(headingEl, rt) {
    var item = withClass(mark(d.createElement('div'), 'item'), 'item', rt);
    withClass(headingEl, 'heading', rt);

    var btn = withClass(mark(d.createElement('button'), 'trigger'), 'trigger', rt);
    btn.type = 'button';
    while (headingEl.firstChild) btn.appendChild(headingEl.firstChild);
    if (vci.bool(vci.config(M, 'icon', 'true', rt), true)) {
      var chev = withClass(mark(d.createElement('span'), 'icon'), 'icon', rt);
      chev.setAttribute('aria-hidden', 'true');
      chev.innerHTML = CHEVRON;
      btn.appendChild(chev);
    }
    headingEl.appendChild(btn);

    var body = withClass(mark(d.createElement('div'), 'body'), 'body', rt);
    var inner = withClass(d.createElement('div'), 'inner', rt);
    var text = withClass(d.createElement('div'), 'text', rt);
    inner.appendChild(text);
    body.appendChild(inner);

    var stackClass = cls(rt, 'stack');
    if (stackClass) {
      var stack = d.createElement('div');
      stack.className = stackClass;
      stack.appendChild(headingEl); stack.appendChild(body);
      item.appendChild(stack);
    } else {
      item.appendChild(headingEl); item.appendChild(body);
    }
    return { item: item, body: text };
  }

  function build(rt) {
    if (rt.getAttribute(A('accordion-ready'))) return;
    rt.setAttribute(A('accordion-ready'), '1');
    var SECTION_TAG = vci.config(M, 'section-tag', 'h4', rt);
    var ITEM_TAG = vci.config(M, 'item-tag', 'h5', rt);
    var BLANK = vci.bool(vci.config(M, 'blank', 'true', rt), true);

    var kids = Array.prototype.slice.call(rt.children);
    var frag = d.createDocumentFragment();
    var section = null, items = null, itemBody = null;

    // Content before the first H1 still gets a section box, so the
    // section + section spacing rule has a sibling to work against.
    function ensureSection() {
      if (section) return;
      section = withClass(mark(d.createElement('div'), 'section'), 'section', rt);
      frag.appendChild(section);
    }
    // Created lazily when the first row of a section appears, which is what
    // keeps intro copy in authored order.
    function ensureItems() {
      ensureSection();
      if (items) return;
      items = mark(d.createElement('div'), 'items');
      items.setAttribute(A(M), 'group');
      section.appendChild(items);
    }

    kids.forEach(function (node) {
      var tag = node.tagName;
      if (tag === 'H1') {
        var titleEl = withClass(mark(retag(node, SECTION_TAG), 'title'), 'title', rt);
        section = withClass(mark(d.createElement('div'), 'section'), 'section', rt);
        section.appendChild(titleEl);
        frag.appendChild(section);
        items = null; itemBody = null;
      } else if (/^H[2-6]$/.test(tag)) {
        ensureItems();
        var built = makeItem(retag(node, ITEM_TAG), rt);
        items.appendChild(built.item);
        itemBody = built.body;
      } else if (tag === 'HR' || (BLANK && isBlank(node))) {
        // Either marker closes the open row and is dropped from the output.
        itemBody = null; items = null;
      } else if (itemBody) {
        itemBody.appendChild(node);
      } else {
        ensureSection();
        section.appendChild(node);
      }
    });

    rt.innerHTML = '';
    rt.appendChild(frag);
    init(rt);
    vci.emit(rt, 'accordion:built', { root: rt });
  }

  vci.ready(function () {
    vci.all(M, 'richtext').forEach(build);
    init();
  });

  return { open: open, close: close, toggle: toggle, init: init, build: build };
});

/* narthex/nav — header measurements and menu coordination.
 *
 * Two kinds of menu are supported and they behave the same from the outside:
 *
 *   Webflow navbar   the markup Webflow's Navbar element produces. It fires no
 *                    open event, so the only signal is the w--open class it
 *                    toggles on .w-nav-button — this watches that and owns
 *                    nothing.
 *   plain markup     a hamburger and a panel that are just divs (a hand-built
 *                    header, or a Webflow site that never used the Navbar
 *                    element). Give them the toggle and menu roles and narthex
 *                    owns the open class; or set vci-nav-own="false" and it
 *                    watches the class something else (an Interaction, site
 *                    code) is already toggling.
 *
 * Either way you get: the dim backdrop, the shared scroll lock, aria-expanded
 * on the toggle, Escape to close, and vci:nav:open / vci:nav:close.
 *
 * ROLES  (vci-nav="…")
 *   header   the sticky header. Its height is written to --header-height and
 *            its current bottom edge (as it scrolls) to --nav-offset, both on
 *            <html>, so CSS can offset anchors and sticky elements below it.
 *   menu     the panel that opens. A .w-nav (or anything inside one) is treated
 *            as a Webflow navbar; anything else is plain markup.
 *   toggle   the hamburger. Clicking it opens and closes the menu it is paired
 *            with. Gets aria-expanded and vci-nav-toggle-class, and is made
 *            keyboard-operable if it is not already a button or link.
 *   dim      a full-page backdrop. Gets vci-nav-dim-class while the menu it
 *            belongs to is open; clicking it closes the menu.
 *
 * Roles pair by vci-nav-key, resolved from the element or any ancestor — so one
 * key on the header wrapper covers its toggle, menu and dim. A page with a
 * single menu needs no key at all.
 *
 * SETTINGS (vci-nav-<setting>)
 *   height-var    CSS variable name for the header height. Default --header-height.
 *   offset-var    CSS variable name for the header's bottom edge. Default --nav-offset.
 *   dim-class     class on the dim while the menu is open. Default is-open.
 *   menu-class    class on the menu while it is open. Default is-open. Plain
 *                 markup only — a Webflow navbar's classes are Webflow's.
 *   toggle-class  class on the toggle while the menu is open. Default is-open.
 *   own           "false" to leave the menu class to something else and only
 *                 watch it. Plain markup only. Default true.
 *   link-close    "false" to leave the menu open when a link inside it is
 *                 clicked. Default true.
 *   esc           "false" to leave Escape alone. Default true.
 *   lock          "false" to leave the page scrollable while the menu is open.
 *
 * EVENTS  vci:nav:open / vci:nav:close on the menu, detail { nav, menu }
 * API     vci.nav.isOpen(el?) · open(el?) · close(el?) · toggle(el?) · measure()
 */
vci.define('nav', function (vci) {
  'use strict';
  var d = document, w = window;
  var M = 'nav';
  var root = d.documentElement;
  var header = null;

  function measureOffset() {
    if (!header) return;
    root.style.setProperty(vci.config(M, 'offset-var', '--nav-offset', header),
      Math.max(0, header.getBoundingClientRect().bottom) + 'px');
  }
  function measure() {
    if (!header) return;
    root.style.setProperty(vci.config(M, 'height-var', '--header-height', header), header.offsetHeight + 'px');
    measureOffset();
  }

  /* ---------- entries ---------- */
  // One entry per menu. Webflow entries read their open state from the
  // navbar button's w--open; plain ones from the menu's own open class.
  var tracked = [];

  function wnavOf(el) { return el && el.closest ? el.closest('.w-nav') : null; }
  function buttonOf(nav) { return nav ? nav.querySelector('.w-nav-button') : null; }
  function menuClass(entry) { return vci.config(M, 'menu-class', 'is-open', entry.menu); }

  function readOpen(entry) {
    if (entry.webflow) {
      var b = buttonOf(entry.nav);
      return !!(b && b.classList.contains('w--open'));
    }
    return entry.menu.classList.contains(menuClass(entry));
  }

  function entryFor(el) {
    if (!el) return tracked[0] || null;
    for (var i = 0; i < tracked.length; i++) {
      var e = tracked[i];
      if (e.nav === el || e.menu === el || e.nav.contains(el) || e.menu.contains(el)) return e;
      if (e.toggles.indexOf(el) >= 0 || e.dims.indexOf(el) >= 0) return e;
    }
    return null;
  }

  function add(nav, menu, webflow) {
    var entry = null;
    for (var i = 0; i < tracked.length; i++) if (tracked[i].nav === nav) entry = tracked[i];
    if (entry) return entry;
    entry = { nav: nav, menu: menu || nav, webflow: !!webflow, toggles: [], dims: [], open: false };
    tracked.push(entry);
    entry.open = readOpen(entry);

    var watched = webflow ? buttonOf(nav) : entry.menu;
    if (watched) {
      new MutationObserver(function () { sync(entry); })
        .observe(watched, { attributes: true, attributeFilter: ['class'] });
    }
    return entry;
  }

  function sync(entry) {
    var open = readOpen(entry);
    entry.dims.forEach(function (dm) {
      dm.classList.toggle(vci.config(M, 'dim-class', 'is-open', dm), open);
    });
    entry.toggles.forEach(function (t) {
      t.classList.toggle(vci.config(M, 'toggle-class', 'is-open', t), open);
      t.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    if (vci.bool(vci.config(M, 'lock', 'true', entry.nav), true)) {
      if (open) vci.lock.hold('nav:' + tracked.indexOf(entry), entry.menu);
      else vci.lock.release('nav:' + tracked.indexOf(entry));
    }
    if (open === entry.open) return;
    entry.open = open;
    vci.emit(entry.menu, open ? 'nav:open' : 'nav:close', { nav: entry.nav, menu: entry.menu });
  }

  function setOpen(entry, open) {
    if (!entry || readOpen(entry) === open) return;
    if (entry.webflow) {
      var b = buttonOf(entry.nav);
      if (b) b.click();
      return;
    }
    if (vci.bool(vci.config(M, 'own', 'true', entry.menu), true)) {
      entry.menu.classList.toggle(menuClass(entry), open);
    }
    sync(entry);
  }

  /* ---------- public ---------- */
  function isOpen(el) {
    var e = entryFor(el);
    return e ? readOpen(e) : false;
  }
  function open(el) { setOpen(entryFor(el), true); }
  function close(el) { setOpen(entryFor(el), false); }
  function toggle(el) {
    var e = entryFor(el);
    if (e) setOpen(e, !readOpen(e));
  }

  /* ---------- events ---------- */
  d.addEventListener('click', function (e) {
    var t = vci.closest(e.target, M, 'toggle');
    if (t) {
      var te = entryFor(t);
      if (te) {
        // A Webflow navbar button is its own toggle — let Webflow handle it.
        if (!(te.webflow && buttonOf(te.nav) === t)) e.preventDefault();
        setOpen(te, !readOpen(te));
      }
      return;
    }
    var dim = vci.closest(e.target, M, 'dim');
    if (dim) { close(dim); return; }

    var link = e.target.closest && e.target.closest('a[href]');
    if (!link) return;
    for (var i = 0; i < tracked.length; i++) {
      var entry = tracked[i];
      if (entry.webflow || !entry.menu.contains(link) || !readOpen(entry)) continue;
      if (vci.bool(vci.config(M, 'link-close', 'true', entry.menu), true)) setOpen(entry, false);
    }
  });

  d.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      var t = vci.closest(e.target, M, 'toggle');
      if (t && !t.matches('button, a[href]')) {
        e.preventDefault();
        toggle(t);
      }
      return;
    }
    if (e.key !== 'Escape') return;
    tracked.forEach(function (entry) {
      if (!readOpen(entry)) return;
      if (!vci.bool(vci.config(M, 'esc', 'true', entry.menu), true)) return;
      setOpen(entry, false);
      var t = entry.toggles[0];
      if (t && t.focus) t.focus();
    });
  });

  /* ---------- boot ---------- */
  vci.ready(function () {
    header = vci.all(M, 'header')[0] || null;
    if (header) {
      measure();
      if ('ResizeObserver' in w) new ResizeObserver(measure).observe(header);
      else w.addEventListener('resize', measure);
      w.addEventListener('scroll', measureOffset, { passive: true });
      w.addEventListener('resize', measureOffset);
    }

    // Group the roles by key, so one header's toggle/menu/dim find each other.
    var groups = {}, order = [];
    function bucket(el) {
      var k = vci.config(M, 'key', '', el) || '';
      if (!groups[k]) { groups[k] = { menu: null, toggles: [], dims: [] }; order.push(k); }
      return groups[k];
    }
    vci.all(M, 'menu').forEach(function (n) { var g = bucket(n); if (!g.menu) g.menu = n; });
    vci.all(M, 'toggle').forEach(function (n) {
      // A hamburger built from divs is not focusable and announces nothing.
      if (!n.matches('button, a[href], [tabindex]')) {
        n.setAttribute('role', 'button');
        n.setAttribute('tabindex', '0');
      }
      bucket(n).toggles.push(n);
    });
    vci.all(M, 'dim').forEach(function (n) { bucket(n).dims.push(n); });

    // A header that is itself a Webflow navbar is tracked even with no roles on it.
    if (header && header.matches('.w-nav')) add(header, header, true);

    order.forEach(function (k) {
      var g = groups[k];
      var menu = g.menu;
      // With no menu role, fall back to the Webflow navbar nearest the dim or
      // toggle — the shape the dim role has always had.
      var wnav = menu ? (menu.matches('.w-nav') ? menu : wnavOf(menu)) : null;
      if (!menu) {
        var anchor = g.dims[0] || g.toggles[0];
        wnav = wnavOf(anchor) || d.querySelector('.w-nav');
        if (!wnav) return;
      }
      var entry = wnav ? add(wnav, wnav, true) : add(menu, menu, false);
      g.toggles.forEach(function (t) { if (entry.toggles.indexOf(t) < 0) entry.toggles.push(t); });
      g.dims.forEach(function (dm) { if (entry.dims.indexOf(dm) < 0) entry.dims.push(dm); });
    });

    tracked.forEach(sync);
  });

  return { isOpen: isOpen, open: open, close: close, toggle: toggle, measure: measure };
});

/* narthex/dropdown — a safe triangle for hover dropdowns (Webflow's, or any that open on mouseover).
 *
 * Moving the mouse diagonally from a tab down into its open panel often crosses a
 * neighbouring tab, which opens instead — or the open one closes the moment the
 * pointer leaves its tab. This holds both back while the pointer is aiming at the
 * open panel: inside the triangle from where the pointer was a moment ago to the
 * panel's top corners, and heading clearly downward. Resting on the other tab, or
 * turning away, lets the held hover through after all.
 *
 * It works by holding the mouseover/mouseout events the dropdowns listen for (jQuery's
 * mouseenter/mouseleave, as Webflow uses, ride on those), in the capture phase on the
 * group, and replaying them when the hold ends. Nothing is restyled; touch is untouched.
 *
 * ROLES  (vci-dropdown="…")
 *   group   a wrapper around the hover dropdowns (a navbar menu). Each dropdown inside it
 *           is found by the item setting; its panel by the list setting.
 *
 * SETTINGS (vci-dropdown-<setting>, on the group or any ancestor / <script> / vci.settings.dropdown)
 *   item          selector for one dropdown. Default .w-dropdown
 *   list          selector for its panel, inside the item. Default .w-dropdown-list
 *   class         open-state class on the panel. Default w--open
 *   safe-triangle "false" to turn the hold off.
 *   rest          ms resting on another tab inside the triangle before it opens anyway. Default 120.
 *   slope         how steeply down (dy/dx) the pointer must move to count as aiming. Default 0.35.
 *   pad           px the triangle's base overhangs the panel on each side. Default 12.
 *
 * EVENTS  vci:dropdown:hold on the item held back, detail { item, open }
 *         vci:dropdown:release on it when the hold ends, detail { item, open, replayed }
 * API     vci.dropdown.init(root?) · aiming(panelEl) — true while the pointer heads for it
 */
vci.define('dropdown', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'dropdown';
  var pt = null, anchor = null, apex = null, mouse = true;

  // The pointer now, a few px ago (anchor) and a few px before that (apex, the triangle's tip).
  d.addEventListener('pointermove', function (e) {
    mouse = e.pointerType === 'mouse';
    var p = { x: e.clientX, y: e.clientY };
    if (!anchor) anchor = apex = p;
    var dx = p.x - anchor.x, dy = p.y - anchor.y;
    if (dx * dx + dy * dy > 36) { apex = anchor; anchor = p; }
    pt = p;
  }, { passive: true, capture: true });

  function side(p, a, b) { return (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y); }

  function aiming(panel, group) {
    if (!panel || !pt || !apex) return false;
    var r = panel.getBoundingClientRect();
    if (!r.width || !r.height || pt.y >= r.top) return false;
    var slope = vci.num(vci.config(M, 'slope', '0.35', group), 0.35);
    var pad = vci.num(vci.config(M, 'pad', '12', group), 12);
    // Clearly heading down; a pointer low on the tabs otherwise makes a flat triangle
    // that would hold ordinary sideways moves between tabs.
    if (pt.y - apex.y < 1 || pt.y - apex.y < slope * Math.abs(pt.x - apex.x)) return false;
    var l = { x: r.left - pad, y: r.top }, rr = { x: r.right + pad, y: r.top };
    var d1 = side(pt, apex, l), d2 = side(pt, l, rr), d3 = side(pt, rr, apex);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }

  function wire(group) {
    if (group.__vciDropdown) return;
    group.__vciDropdown = true;
    var itemSel = vci.config(M, 'item', '.w-dropdown', group);
    var listSel = vci.config(M, 'list', '.w-dropdown-list', group);
    var openCls = vci.config(M, 'class', 'w--open', group);
    var rest = vci.num(vci.config(M, 'rest', '120', group), 120);
    var held = []; // events kept back, replayed in order when the hold ends
    var timer = 0, replaying = false, holding = null;

    function itemOf(node) {
      var it = node && node.closest ? node.closest(itemSel) : null;
      return it && group.contains(it) ? it : null;
    }
    function panelOf(it) { return it ? it.querySelector(listSel) : null; }
    function openItem() {
      var all = group.querySelectorAll(itemSel);
      for (var i = 0; i < all.length; i++) { var p = panelOf(all[i]); if (p && p.classList.contains(openCls)) return all[i]; }
      return null;
    }
    function on() { return mouse && vci.bool(vci.config(M, 'safe-triangle', 'true', group), true); }

    function fire(target, type, related) {
      target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: w, clientX: pt ? pt.x : 0, clientY: pt ? pt.y : 0, relatedTarget: related || null }));
    }
    // End the hold. With replay, act on where the pointer is NOW (not on every crossing it made
    // on the way): leave the open dropdown if the pointer is outside it, and enter the one under it.
    function release(replay) {
      clearTimeout(timer);
      var open = holding, out = null;
      held.forEach(function (h) { if (h.type === 'mouseout') out = out || h.target; });
      holding = null; held = [];
      if (!open) return;
      if (replay && pt) {
        var over = d.elementFromPoint(pt.x, pt.y);
        replaying = true;
        if (!open.contains(over)) fire(out && out.isConnected ? out : open, 'mouseout', over);
        var next = itemOf(over);
        if (next && next !== open) fire(over, 'mouseover', null);
        replaying = false;
      }
      vci.emit(open, 'dropdown:release', { item: open, open: open, replayed: !!replay });
    }

    function intercept(e) {
      if (replaying) return;
      var open = holding || openItem();
      if (!open || !on()) return;
      var from = itemOf(e.target), to = itemOf(e.relatedTarget);
      // Only the crossings that would close the open one or open another.
      var leaving = e.type === 'mouseout' && from === open && to !== open;
      var entering = e.type === 'mouseover' && from && from !== open && itemOf(e.relatedTarget) !== from;
      var other = e.type === 'mouseover' && from && from !== open && holding; // moving within the held tab
      if (!leaving && !entering && !other) return;
      if (!holding && !aiming(panelOf(open), group)) return;
      e.stopImmediatePropagation();
      held.push({ type: e.type, target: e.target });
      if (!holding) { holding = open; vci.emit(open, 'dropdown:hold', { item: from || open, open: open }); }
      // Resting on another tab: it gets its turn after all.
      clearTimeout(timer);
      timer = setTimeout(function () { release(true); }, rest);
    }
    group.addEventListener('mouseover', intercept, true);
    group.addEventListener('mouseout', intercept, true);

    // Each move while holding: reached the panel (or back on its tab) ends the hold quietly;
    // turning away from the panel lets the held hovers through now.
    d.addEventListener('pointermove', function () {
      if (!holding) return;
      var over = d.elementFromPoint(pt.x, pt.y);
      if (holding.contains(over)) { release(false); return; }
      if (!aiming(panelOf(holding), group)) release(true);
    }, { passive: true });
  }

  function init(root) { vci.all(M, 'group', root).forEach(wire); }
  vci.ready(function () { init(); });
  return { init: init, aiming: function (panel) { return aiming(panel, panel); } };
});

/* narthex/scroll — native smooth anchor scrolling with a header offset.
 *
 * Webflow's own anchor handler (jQuery, "click.wf-scroll") animates the scroll
 * and ignores scroll-margin, so a sticky header covers the target. This turns it
 * off and lets the browser do it: html { scroll-behavior: smooth } plus
 * :target { scroll-margin-top } — which works with keyboard focus, hash
 * navigation and prefers-reduced-motion for free.
 *
 * Opt in on the <script> tag, on <html>, or with vci.settings.scroll = { native: true }:
 *   vci-scroll="native"                turn it on
 *   vci-scroll-offset="…"              CSS length kept clear above the target.
 *                                      Default var(--header-height, 0px), which the
 *                                      nav module's header role fills in.
 *   vci-scroll-webflow="false"         leave Webflow's jQuery handler alone
 */
vci.define('scroll', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'scroll';
  var name = vci.attrName(M);

  function enabled() {
    var s = vci.settings.scroll;
    if (s && s.native != null) return vci.bool(s.native, false);
    var tag = d.querySelector('script[' + name + ']');
    if (tag) return tag.getAttribute(name) === 'native';
    return d.documentElement.getAttribute(name) === 'native';
  }

  function apply() {
    if (!enabled()) return false;
    var off = vci.config(M, 'offset', 'var(--header-height, 0px)');
    vci.css('scroll',
      'html{scroll-behavior:smooth}' +
      ':target{scroll-margin-top:' + off + '}' +
      '@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}');
    if (vci.bool(vci.config(M, 'webflow', 'true'), true)) {
      w.Webflow = w.Webflow || [];
      w.Webflow.push(function () {
        var $ = w.jQuery;
        if ($ && $(d).off) $(d).off('click.wf-scroll');
      });
    }
    return true;
  }
  apply();
  return { apply: apply, enabled: enabled };
});

/* narthex/tooltip — a hover/focus label for icon buttons and anything else.
 *
 * MARK   vci-tooltip="Copy transcript"   the text to show. Left empty
 *        (vci-tooltip=""), the element's aria-label is used instead, read at
 *        show time — so a Play/Pause button's tooltip follows its label.
 *        (The one module whose main attribute carries text rather than a
 *        role: a tooltip has nothing else to say.)
 *
 * One shared tooltip element is appended to <body> and positioned (fixed) next
 * to the element: above it, flipping below when there is no room, kept inside
 * the viewport. It shows after a short delay for a mouse, at once for keyboard
 * focus, never for touch, and hides on Escape, scroll, click and pointer-out.
 * Listeners are delegated, so elements added later (a CMS list, script-built
 * UI) need nothing. Screen readers hear each label once: the tooltip itself is
 * aria-hidden, and only when its text differs from the element's accessible name
 * does the element get aria-describedby pointing at it while shown.
 *
 * SETTINGS (vci-tooltip-<setting>, on the element or any ancestor / <script> / vci.settings.tooltip)
 *   class      class on the tooltip element, for the site to style. Default tooltip.
 *   placement  top (default) · bottom · left · right. Flips when it would leave the viewport.
 *   offset     gap between element and tooltip, in px. Default 8.
 *   delay      hover delay in ms. Default 300. Focus shows at once.
 *   css        "false" to skip the built-in fade (the tooltip is still positioned).
 *
 * The tooltip carries vci-tooltip-state="open" while shown and
 * vci-tooltip-placement="<side>" for the side it ended up on, so site CSS can
 * draw an arrow or vary the motion by side.
 *
 * EVENTS  vci:tooltip:show / vci:tooltip:hide on the element, detail { el, text }
 * API     vci.tooltip.show(el) · hide() · current()
 */
vci.define('tooltip', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'tooltip';
  var A = vci.attrName;
  var tip = null, owner = null, timer = null, described = false;

  function textOf(el) {
    var t = (vci.attr(el, M) || '').trim();
    return t || (el.getAttribute('aria-label') || '').trim();
  }

  function ensure(el) {
    if (!tip) {
      tip = d.createElement('div');
      tip.id = A('tooltip') + '-' + Math.random().toString(36).slice(2, 8);
      tip.setAttribute('role', 'tooltip');
      // Never read as page content: the element's own label already names it, and a tooltip
      // that adds something reaches screen readers through aria-describedby (which reads
      // hidden elements too). So nothing is announced twice.
      tip.setAttribute('aria-hidden', 'true');
      tip.setAttribute(A('tooltip-el'), '');
      d.body.appendChild(tip);
      var css = '[' + A('tooltip-el') + ']{position:fixed;top:0;left:0;z-index:2147483000;pointer-events:none;visibility:hidden}' +
        '[' + A('tooltip-el') + '][' + A('tooltip-state') + '="open"]{visibility:visible}';
      if (vci.bool(vci.config(M, 'css', 'true', el), true)) {
        css += '[' + A('tooltip-el') + ']{opacity:0;transition:opacity .12s ease,visibility 0s linear .12s}' +
          '[' + A('tooltip-el') + '][' + A('tooltip-state') + '="open"]{opacity:1;transition:opacity .12s ease}';
      }
      vci.css('tooltip', css);
    }
    tip.className = vci.config(M, 'class', 'tooltip', el);
    return tip;
  }

  var FLIP = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  function place(el) {
    var gap = vci.num(vci.config(M, 'offset', '8', el), 8);
    var want = vci.config(M, 'placement', 'top', el);
    if (!FLIP[want]) want = 'top';
    var r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    var vw = d.documentElement.clientWidth, vh = d.documentElement.clientHeight;
    function fits(side) {
      if (side === 'top') return r.top - gap - th >= 0;
      if (side === 'bottom') return r.bottom + gap + th <= vh;
      if (side === 'left') return r.left - gap - tw >= 0;
      return r.right + gap + tw <= vw;
    }
    var side = fits(want) || !fits(FLIP[want]) ? want : FLIP[want];
    var x, y;
    if (side === 'top' || side === 'bottom') {
      x = r.left + r.width / 2 - tw / 2;
      y = side === 'top' ? r.top - gap - th : r.bottom + gap;
    } else {
      x = side === 'left' ? r.left - gap - tw : r.right + gap;
      y = r.top + r.height / 2 - th / 2;
    }
    x = Math.max(4, Math.min(x, vw - tw - 4));
    y = Math.max(4, Math.min(y, vh - th - 4));
    tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    tip.setAttribute(A('tooltip-placement'), side);
  }

  function show(el) {
    clearTimeout(timer);
    var text = textOf(el);
    if (!text) return hide();
    if (owner && owner !== el) hide();
    ensure(el);
    tip.textContent = text;
    owner = el;
    place(el);
    tip.setAttribute(A('tooltip-state'), 'open');
    described = text !== (el.getAttribute('aria-label') || '').trim() && text !== (el.textContent || '').trim();
    if (described) el.setAttribute('aria-describedby', tip.id);
    vci.emit(el, 'tooltip:show', { el: el, text: text });
  }

  function hide() {
    clearTimeout(timer);
    if (!owner) return;
    var el = owner;
    owner = null;
    if (tip) tip.removeAttribute(A('tooltip-state'));
    if (described && el.getAttribute('aria-describedby') === (tip && tip.id)) el.removeAttribute('aria-describedby');
    described = false;
    vci.emit(el, 'tooltip:hide', { el: el });
  }

  function target(node) { return vci.closest(node && node.nodeType === 1 ? node : node && node.parentElement, M); }

  vci.ready(function () {
    d.addEventListener('pointerover', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      var el = target(e.target);
      if (!el || el === owner) return;
      clearTimeout(timer);
      if (owner) { show(el); return; } // moving between tooltips: no second wait
      var delay = vci.num(vci.config(M, 'delay', '300', el), 300);
      timer = setTimeout(function () { if (el.isConnected) show(el); }, delay);
    });
    d.addEventListener('pointerout', function (e) {
      var el = target(e.target);
      if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
      clearTimeout(timer);
      if (el === owner) hide();
    });
    d.addEventListener('focusin', function (e) {
      var el = target(e.target);
      if (!el) return;
      // Keyboard focus only: a click also focuses, and then the tooltip would cover what was clicked.
      try { if (!e.target.matches(':focus-visible')) return; } catch (x) { /* old browser: show anyway */ }
      show(el);
    });
    d.addEventListener('focusout', function (e) { if (owner && target(e.target) === owner) hide(); });
    d.addEventListener('pointerdown', hide, true);
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    // Scrolling hides a shown tooltip but keeps a pending hover: a smooth scroll can still be
    // settling when the pointer comes to rest, and the tooltip is placed when it shows.
    function drop() { if (owner) hide(); }
    w.addEventListener('scroll', drop, { passive: true, capture: true });
    w.addEventListener('resize', drop);
  });

  return { show: show, hide: hide, current: function () { return owner; } };
});

/* narthex/words — staggered word-by-word reveal for a large line of text.
 *
 * Splits the text inside the element into words and brings them in one after
 * another the first time the element scrolls into view: each word fades in and
 * rises a short distance into place. Markup inside is kept as it is — links,
 * spans with classes, icons — only the bare text is split, so a phrase wrapped
 * in a no-wrap span still never breaks. An inline <svg> or <img> counts as one
 * word, so an icon arrives in turn with the word beside it.
 *
 * ROLE  vci-words="reveal"   on the heading or paragraph to animate
 *
 * SETTINGS  (vci-words-<setting>, on the element or any ancestor)
 *   stagger    ms between words. Default 45.
 *   duration   ms each word takes. Default 700.
 *   rise       CSS length each word rises from. Default 0.45em.
 *   easing     Default cubic-bezier(.2,.7,.2,1).
 *   threshold  0..1 of the element in view before it starts. Default 0.35.
 *   class      class added to the element once every word is in. Default is-revealed.
 *
 * EVENTS  vci:words:start and vci:words:done on the element, detail { units }
 *         — hook further animation (an icon drawing itself) onto these.
 *
 * Safe by construction: nothing is hidden unless this runs; reduced motion and
 * browsers without IntersectionObserver / Web Animations get the plain text;
 * only opacity and transform animate. Each word is an inline-block span marked
 * vci-words-unit; spaces stay real text so wrapping and copy/paste are normal.
 */
vci.define('words', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'words';
  var UNIT = vci.attrName('words-unit');
  var motionOk = !!(w.IntersectionObserver && Element.prototype.animate) &&
    !(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function split(el) {
    var units = [];
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var parts = n.textContent.split(/(\s+)/);
          if (parts.length < 2 && !parts[0].trim()) return;
          var frag = d.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(d.createTextNode(p)); return; }
            var s = d.createElement('span');
            s.setAttribute(UNIT, '');
            s.style.display = 'inline-block';
            s.textContent = p;
            frag.appendChild(s);
            units.push(s);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1) {
          var tag = n.tagName.toLowerCase();
          if (tag === 'svg' || tag === 'img') { units.push(n); return; }
          if (n.hasAttribute(UNIT)) { units.push(n); return; }
          walk(n);
        }
      });
    })(el);
    return units;
  }

  function play(el, units) {
    var stagger = vci.num(vci.config(M, 'stagger', 45, el), 45);
    var dur = vci.num(vci.config(M, 'duration', 700, el), 700);
    var rise = vci.config(M, 'rise', '0.45em', el);
    var ease = vci.config(M, 'easing', 'cubic-bezier(.2,.7,.2,1)', el);
    var cls = vci.config(M, 'class', 'is-revealed', el);
    vci.emit(el, 'words:start', { units: units });
    var last = null;
    units.forEach(function (u, i) {
      last = u.animate(
        [{ opacity: 0, transform: 'translateY(' + rise + ')' }, { opacity: 1, transform: 'none' }],
        { duration: dur, delay: i * stagger, easing: ease, fill: 'backwards' });
      u.style.opacity = '';
    });
    var finish = function () { el.classList.add(cls); vci.emit(el, 'words:done', { units: units }); };
    if (last) last.onfinish = finish; else finish();
  }

  function init(el) {
    if (el.__vciWords) return;
    el.__vciWords = true;
    var units = split(el);
    if (!motionOk || !units.length) return;
    units.forEach(function (u) { u.style.opacity = '0'; });
    var threshold = vci.num(vci.config(M, 'threshold', 0.35, el), 0.35);
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.disconnect();
        play(el, units);
      });
    }, { threshold: threshold });
    io.observe(el);
    // Anything that needs it visible right now (find-in-page, focus, print) gets it.
    var reveal = function () { io.disconnect(); units.forEach(function (u) { u.style.opacity = ''; }); };
    el.addEventListener('focusin', reveal, { once: true });
    w.addEventListener('beforeprint', reveal, { once: true });
  }

  function scan(root) { vci.all(M, 'reveal', root).forEach(init); }
  vci.ready(function () { scan(); });
  return { scan: scan, split: split };
});
