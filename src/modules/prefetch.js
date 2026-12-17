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
