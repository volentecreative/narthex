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
