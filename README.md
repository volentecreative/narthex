# narthex

Attribute-driven JavaScript utilities for Webflow sites, served from jsDelivr.
One script, one attribute vocabulary, no per-site reinvention.

The idea is [Finsweet Attributes](https://finsweet.com/attributes) but for the
things we keep rebuilding on every build: modals and bottom-sheet drawers,
accordions (including rich-text-to-accordion), header offsets, native
smooth scroll, hover-dropdown safe triangles, tooltips, and word-by-word reveals. Site-specific behaviour (a church's livestream notice, a
MinistryPlatform widget theme) stays in that site's own repo.

```html
<!-- everything -->
<script src="https://cdn.jsdelivr.net/gh/volentecreative/narthex@v0.1.0/dist/narthex.min.js"></script>

<!-- or only what the site uses -->
<script src="https://cdn.jsdelivr.net/gh/volentecreative/narthex@v0.1.0/dist/modal.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/volentecreative/narthex@v0.1.0/dist/accordion.min.js"></script>
```

Put it in **Site settings → Custom code → Footer**. Every module waits for
`DOMContentLoaded` on its own, so `defer` is fine. Loading two module files on
one page is fine too: the core installs once and each module registers once.

> **jsDelivr only serves public repositories.** This repo has to be public for
> the URLs above to resolve. Nothing in it is secret — site-specific keys stay
> in the site's own attributes, never in this code.

## The attribute convention

Prefix is `vci-`. Two shapes, and only two:

| Shape | Meaning | Example |
| --- | --- | --- |
| `vci-<module>="<role>"` | what this element **is** to that module | `vci-modal="open"` |
| `vci-<module>-<setting>="<value>"` | how that module **behaves** | `vci-modal-key="connect"` |

Settings resolve in this order, first hit wins:

1. the attribute on the element itself
2. the same attribute on any **ancestor** — so a setting can sit on a wrapper,
   or on `<html>` to apply site-wide
3. `window.vci.settings.<module>.<setting>`, set before the script loads
4. the same attribute on the `<script>` tag that loaded narthex
5. the module's default

Keys pair elements: a trigger with `vci-modal-key="connect"` opens the host
with `vci-modal-key="connect"`. Roles are exclusive (one `vci-modal` value per
element); settings stack freely.

Why not `data-*`? Attribute values cannot be bound to component props inside a
Webflow component definition, but *any* attribute name works on the instance
side, and a distinct prefix makes "what does the site's JS hook into" a single
Designer search. Finsweet chose `fs-` for the same reason. To rebrand for
another agency set `window.vci = { prefix: 'acme' }` before the script loads
and every attribute becomes `acme-…`.

## Modules

Each module documents its full attribute surface in the header comment of its
source file — that comment is the reference, kept next to the code so it
cannot drift.

| Module | File | What it does |
| --- | --- | --- |
| **images** | [`src/modules/images.js`](src/modules/images.js) | On by default, no markup. Sets each `img[srcset]`'s `sizes` to the width it actually renders, so phones download Webflow's 500/800px copy instead of the full-size one. Load `dist/head.js` (images + prefetch) in the head so it runs before images download; the bundle includes it too. `vci-images-sizes="false"` on an image, section, or the script tag opts out. An image in a shrink-to-fit wrapper (max-width but no width) takes its width from `sizes` and gets measured tiny: give the wrapper a width. Compress images before upload as well (see below). |
| **prefetch** | [`src/modules/prefetch.js`](src/modules/prefetch.js) | On by default, no markup. Speculation rules prefetch a same-site page when someone hovers a link (~200ms) or touches it, so the tap opens a page that is already downloaded. Phones have no hover, so links to the site's main pages (the pages its `<nav>` links to) are also prefetched when they sit in view after scrolling stops, if they're in the page content rather than the header, nav or footer: at most 3 per page view. `vci-prefetch="eager"` on a link or section adds it to that; `vci-prefetch-viewport="0"` turns scroll prefetch off. HTML only; skips query strings, downloads, new-tab links, and Save-Data connections. `vci-prefetch="false"` on a link or section opts out (use on links that change something on GET). |
| **modal** | [`src/modules/modal.js`](src/modules/modal.js) | Modals and bottom-sheet drawers. Roles `dialog` / `drawer` / `open` / `close` / `part` / `handle` / `scrim` / `dim` / `field` / `title`. Focus trap, Escape, scroll lock, `?modal=<key>` deep links, swipe-to-dismiss, a media query that makes a drawer inline content on desktop, and an opt-in entrance/exit animation (`vci-modal-enter` / `vci-modal-exit`). |
| **accordion** | [`src/modules/accordion.js`](src/modules/accordion.js) | Roles `item` / `trigger` / `body` / `icon` / `group`. Owns the collapse mechanics (grid-rows animation, `aria-expanded`, `inert`) and leaves the look to your classes. `vci-accordion="richtext"` converts a rich-text field: H1 → section, H2–H6 → row, `<hr>` closes a row. |
| **nav** | [`src/modules/nav.js`](src/modules/nav.js) | `header` writes `--header-height` and `--nav-offset` to `<html>`. `menu` / `toggle` / `dim` run the mobile menu: on a Webflow navbar it watches the `w--open` class on `.w-nav-button` and owns nothing, and on a hand-built header (just divs) it owns the open class itself. Either way you get the dim, `aria-expanded`, Escape, a keyboard-operable hamburger, and the scroll lock shared with modal. |
| **dropdown** | [`src/modules/dropdown.js`](src/modules/dropdown.js) | A safe triangle for hover dropdowns. `vci-dropdown="group"` on the wrapper (a navbar menu): moving diagonally from a tab down into its open panel no longer opens the neighbouring tab it crosses, or closes the open one. Resting on the other tab, or turning away, lets it through. Works with stock Webflow dropdowns (holds back their mouseover/mouseout while aiming); `item` / `list` / `class` settings for any other hover menu. |
| **scroll** | [`src/modules/scroll.js`](src/modules/scroll.js) | `<script … vci-scroll="native">` turns off Webflow's jQuery anchor scroll and uses `scroll-behavior: smooth` + `:target { scroll-margin-top }`, which respects the header offset and reduced-motion. |
| **tooltip** | [`src/modules/tooltip.js`](src/modules/tooltip.js) | `vci-tooltip="Copy transcript"` on any element shows that text on mouse hover (after a short delay) and keyboard focus, never on touch. Empty value uses the element's `aria-label`. One shared, viewport-aware tooltip; the look is your class (`vci-tooltip-class`, default `tooltip`). Delegated, so script-built UI needs nothing. |
| **words** | [`src/modules/words.js`](src/modules/words.js) | `vci-words="reveal"` on a large heading or line splits its text into words and staggers them in (fade + short rise) the first time it scrolls into view. Inner markup is kept; an inline `<svg>`/`<img>` arrives as one word. Settings: `stagger`, `duration`, `rise`, `easing`, `threshold`, `class` (default `is-revealed`). Events `vci:words:start` / `vci:words:done` for chaining further animation. Reduced motion shows plain text. |
| **search** | [`src/modules/search.js`](src/modules/search.js) | Site search from a static index: typos, Bible references, quoted phrases, snippets, filters, keyboard, and GA4 events. Works in a native `<dialog>` (Webflow's Modal) or a narthex modal. Its own file only (`dist/search.js`), not in the bundle. A GitHub Action in the site's repo builds the index; no Worker. Set-up: [`search/README.md`](search/README.md). |
Every module exposes an API on `window.vci.<module>` and fires
`vci:<module>:<event>` DOM events (bubbling, with `detail`), so site-specific
code can listen instead of watching class mutations.

### Quick examples

```html
<!-- modal -->
<a href="#" vci-modal="open" vci-modal-key="connect">Connect</a>
<div class="modal" vci-modal="dialog" vci-modal-key="connect">
  <div class="modal-dim" vci-modal="dim"></div>
  <div class="modal-dialog">
    <h3 vci-modal="title">Connect</h3>
    <button vci-modal="close">×</button>
  </div>
</div>

<!-- drawer that becomes a sidebar at ≥992px -->
<div class="drawer" vci-modal="drawer" vci-modal-key="filters" vci-modal-inline="(min-width: 992px)">
  <div class="drawer-scrim" vci-modal="scrim"></div>
  <div class="drawer-panel" vci-modal="part">
    <div class="drawer-header" vci-modal="handle">…</div>
  </div>
</div>

<!-- accordion -->
<div vci-accordion="group" vci-accordion-single="true">
  <div class="faq-item" vci-accordion="item" vci-accordion-open="true">
    <h3><button vci-accordion="trigger">Question <span vci-accordion="icon">⌄</span></button></h3>
    <div vci-accordion="body"><div>Answer</div></div>
  </div>
</div>

<!-- rich text field on a CMS template -->
<div class="w-richtext" vci-accordion="richtext"
     vci-accordion-item-class="accordion-item"
     vci-accordion-trigger-class="accordion-heading text-size-regular text-weight-bold"></div>

<!-- header measurement + native smooth scroll -->
<header class="navbar w-nav" vci-nav="header">…</header>
<script src="…/narthex.min.js" vci-scroll="native"></script>

<!-- a header that never used Webflow's Navbar element: narthex owns the open
     class, so the hamburger and panel can be plain divs -->
<nav class="navbar" vci-nav="header" vci-nav-key="main">
  <div class="navbar_menu" vci-nav="menu">…</div>
  <div class="navbar_hamburger" vci-nav="toggle"></div>
</nav>
<div class="navbar_dim" vci-nav="dim" vci-nav-key="main"></div>
```

The demo page [`demo/index.html`](demo/index.html) has a working instance of
every role with just enough CSS to see it move.

### What narthex owns and what it leaves to you

narthex changes **state**: classes, `aria-*`, `inert`, a few CSS variables, and
the small amount of CSS that state needs to mean anything (the accordion's
grid-rows collapse; the scroll module's `:target` margin). The scroll lock the
modal and nav modules share is `overflow: hidden` on `<body>` plus a touch
guard for iOS, which ignores that property: while anything is open, a finger
may scroll only inside the open element, over something that genuinely
overflows, and not past its edges. It never sets
colours, sizes, or layout — those are Webflow classes on your elements, and the
open-state class name (`is-visible`, `is-open`) is a setting, so it fits
whatever the site already uses.

### Images: compress before upload

The images module picks the right-size copy, but Webflow's copies are made from
whatever was uploaded, and the largest is served as-is. Guidance for editors and
for any sync that writes images into the CMS:

- Export photos at **at most 2× their largest display width** (usually 1600px
  for full-width, 800px for cards and thumbnails), as **WebP, quality ~75**.
- A sync that copies images from another system (MinistryPlatform, a podcast
  host) resizes them before upload; see the North Church worker's
  `image-resizer.js`.

## Versioning and releases

jsDelivr resolves GitHub tags, so a release is a tag:

```bash
npm version minor        # bumps package.json, builds nothing yet
npm run build            # dist/ is committed — jsDelivr serves the repo as-is
git add -A && git commit -m "v0.2.0" && git tag v0.2.0 && git push --tags
```

URL forms, from safest to most convenient:

| URL | Behaviour |
| --- | --- |
| `…/narthex@v0.2.0/dist/narthex.min.js` | pinned; never changes |
| `…/narthex@v0.2/dist/narthex.min.js` | latest patch of 0.2 |
| `…/narthex@v0/dist/narthex.min.js` | latest 0.x — takes new modules and fixes, not breaking changes |
| `…/narthex@main/dist/narthex.min.js` | bleeding edge, cached up to 12 h — not for production |

Append `.min.js` to any path and jsDelivr minifies it on request; the committed
`dist/` stays readable for debugging in DevTools. Breaking attribute changes
bump the major and get a migration note in the changelog.

## Development

```bash
npm run build     # src/core.js + src/modules/*.js → dist/*.js and dist/narthex.js
npm run check     # syntax-check every dist file
npm test          # build + check + headless smoke test of every module (needs playwright)
npm run serve     # http-server for the demo page
```

The smoke test (`test/smoke.mjs`) opens `demo/index.html` in headless Chromium
and exercises every role: open/close/focus/URL/lock for modals, swipe and
inline media query for drawers, single-mode and rich-text building for
accordions, and so on. `npm i -D playwright && npx playwright install chromium`
once, or symlink a global install into `node_modules/`.

Conventions: plain ES5-compatible browser JavaScript inside each module (the
build only concatenates — nothing is transpiled), JSDoc-style header comment
listing every role, setting, event and API, no dependencies. Modules register
with `vci.define('<name>', function (vci) { … return api; })` and do their own
`vci.ready()`.

## What stays in a site's own repo

narthex is for behaviour every build needs. Things that belong to one site's
stack stay with that site, even when they are attribute-driven:

- **The North Church**: the YouTube livestream notice, the MinistryPlatform
  shadow-root theme injector, the Finsweet label-value / deep-link helpers,
  the Algolia search modal renderer, and the MP auth scripts. They live in
  `thenorthchurch/webflow/` and in that site's page custom code, and they run
  alongside narthex without conflict (different attributes, shared nothing).
- Small one-off helpers (`data-newtab`, a class toggle) are cheaper as five
  lines of site code than as a versioned module. If the same helper shows up
  on a third site, that is the signal to add it here.

## Migrating an existing site

One doc per site maps every `data-*` attribute and class hook it used onto the
`vci-*` equivalent, and lists what to delete from Webflow custom code once the
swap is done:

- [`docs/migration-thenorthchurch.md`](docs/migration-thenorthchurch.md) — the
  first site, and the template for the rest.
- [`docs/migration-christtheking.md`](docs/migration-christtheking.md) — the
  second. Its header never used Webflow's Navbar element, which is what the
  `toggle` / `menu` roles exist for.

Each has a fixture and a test (`npm run test:migration`) that proves the map
against markup shaped like the live Designer, before anything is touched.
