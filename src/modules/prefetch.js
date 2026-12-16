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
 * ROLE  none.
 *
 * SETTINGS (vci-prefetch-<setting>)
 *   off on a link or any ancestor: vci-prefetch="false" — never prefetch it
 *       (use on logout, cart or "add" links that change something on GET).
 *   eagerness   "moderate" (default: hover ~200ms or touch), "conservative"
 *               (touch/mousedown only), "eager" (as soon as a link is near).
 *               Read from <html> or window.vci.settings.prefetch.
 *
 * EVENTS  none.
 * API     vci.prefetch.url(href) — prefetch a page now (fallback path).
 */
vci.define('prefetch', function (vci) {
  'use strict';
  var w = window, d = document;
  var M = 'prefetch';
  var OFF = '[' + vci.attrName(M) + '="false"]';

  var c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return {};

  var eagerness = vci.config(M, 'eagerness', 'moderate', d.documentElement);
  var rulesOk = w.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules');

  if (rulesOk) {
    var s = d.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify({
      prefetch: [{
        source: 'document',
        where: { and: [
          { href_matches: '/*' },
          { not: { href_matches: '/cdn-cgi/*' } },
          { not: { selector_matches: 'a[download], a[target=_blank], a[href*="?"], a[href^="#"], ' + OFF + ', ' + OFF + ' a' } }
        ] },
        eagerness: eagerness
      }]
    });
    (d.head || d.documentElement).appendChild(s);
    return { url: function () {} };
  }

  // Fallback: <link rel=prefetch> on hover (65ms) or touchstart.
  var link = d.createElement('link');
  var linkOk = link.relList && link.relList.supports && link.relList.supports('prefetch');
  var seen = {};

  function wanted(a) {
    if (!a || !a.href || a.hasAttribute('download') || a.target === '_blank') return null;
    if (a.closest(OFF)) return null;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin || u.search || /^\/cdn-cgi\//.test(u.pathname)) return null;
    if (u.pathname === location.pathname) return null; // same page, hash jump
    return u.origin + u.pathname;
  }
  function url(href) {
    if (!linkOk || seen[href]) return;
    seen[href] = true;
    var l = d.createElement('link');
    l.rel = 'prefetch';
    l.href = href;
    l.as = 'document';
    d.head.appendChild(l);
  }
  if (linkOk) {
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
  return { url: url };
});
