// Headless smoke test of every module against demo/index.html.
// Needs playwright + Chromium: `npm i -D playwright` (browsers via `npx playwright install chromium`),
// or point NODE_PATH at a global install.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = 'file://' + join(root, 'demo/index.html');
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓', msg); else { failures++; console.log('  ✗', msg); } };

const launch = { headless: true };
if (process.env.CHROMIUM_PATH) launch.executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(launch);

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(url + (opts.query || ''));
  return { page, ctx, errors };
}

console.log('modal');
{
  const { page, ctx, errors } = await open();
  await page.click('[vci-modal="open"][vci-modal-key="connect"]');
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"]', (e) => e.classList.contains('is-visible')), 'opens with class');
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"]', (e) => e.getAttribute('aria-modal') === 'true' && e.getAttribute('role') === 'dialog'), 'aria-modal + role');
  ok(await page.$eval('[vci-modal="field"]', (e) => e.value === 'Josh'), 'field filled from trigger value');
  ok(await page.evaluate(() => new URL(location.href).searchParams.get('modal') === 'connect'), '?modal= written');
  ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), 'scroll locked');
  ok(await page.$eval('[vci-modal="open"][vci-modal-key="connect"]', (e) => e.getAttribute('aria-expanded') === 'true'), 'trigger aria-expanded');
  ok(await page.evaluate(() => document.activeElement === document.querySelector('[vci-modal="dialog"][vci-modal-key="connect"] [vci-modal="close"]')), 'focus moves to close');
  await page.keyboard.press('Escape');
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"]', (e) => !e.classList.contains('is-visible')), 'Escape closes');
  ok(await page.evaluate(() => !new URL(location.href).searchParams.has('modal')), '?modal= cleared');
  ok(await page.evaluate(() => document.body.style.overflow === ''), 'scroll unlocked');
  ok(await page.evaluate(() => document.activeElement === document.querySelector('[vci-modal="open"][vci-modal-key="connect"]')), 'focus restored to trigger');
  await page.click('[vci-modal="open"][vci-modal-key="connect"]');
  await page.click('[vci-modal="dialog"][vci-modal-key="connect"] [vci-modal="dim"]', { position: { x: 4, y: 4 } });
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"]', (e) => !e.classList.contains('is-visible')), 'dim click closes');
  await page.click('[vci-modal="open"][vci-modal-key="global-search"]');
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="global-search"]', (e) => e.classList.contains('is-visible')), 'second modal opens');
  await page.evaluate(() => vci.modal.open('connect'));
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="global-search"]', (e) => !e.classList.contains('is-visible')), 'opening one closes the other');
  ok(await page.evaluate(() => vci.modal.isOpen('connect')), 'API isOpen');
  await page.evaluate(() => vci.modal.closeAll());
  ok(await page.evaluate(() => !vci.modal.openHosts().length), 'API closeAll');
  // events
  const seen = await page.evaluate(() => new Promise((res) => {
    const got = [];
    document.addEventListener('vci:modal:open', (e) => got.push('open:' + e.detail.key));
    document.addEventListener('vci:modal:close', (e) => got.push('close:' + e.detail.key));
    vci.modal.open('connect'); vci.modal.close('connect');
    res(got.join(','));
  }));
  ok(seen === 'open:connect,close:connect', 'events fire: ' + seen);
  // a foreign script removes the class: lock, aria and events must follow
  await page.evaluate(() => vci.modal.open('connect'));
  const ext = await page.evaluate(() => new Promise((res) => {
    document.addEventListener('vci:modal:close', (e) => res(e.detail.key), { once: true });
    document.querySelector('[vci-modal="dialog"][vci-modal-key="connect"]').classList.remove('is-visible');
  }));
  ok(ext === 'connect', 'class removed externally -> vci:modal:close fires');
  ok(await page.evaluate(() => document.body.style.overflow === '' && !vci.lock.active()), 'external close releases the scroll lock');
  ok(await page.evaluate(() => !new URL(location.href).searchParams.has('modal')), 'external close clears ?modal=');
  await page.evaluate(() => document.querySelector('[vci-modal="dialog"][vci-modal-key="connect"]').classList.add('is-visible'));
  await page.waitForTimeout(20);
  ok(await page.evaluate(() => vci.lock.active() && document.querySelector('[vci-modal="dialog"][vci-modal-key="connect"]').getAttribute('aria-modal') === 'true'), 'class added externally -> lock + aria applied');
  await page.evaluate(() => vci.modal.closeAll());
  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await ctx.close();
}
{
  const { page, ctx } = await open({ query: '?modal=connect' });
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"]', (e) => e.classList.contains('is-visible')), 'opens from ?modal= on load');
  await ctx.close();
}

console.log('drawer');
{
  const { page, ctx } = await open();
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  ok(await page.$eval('.drawer', (e) => e.classList.contains('is-visible')), 'drawer opens');
  ok(await page.$eval('.drawer-panel', (e) => e.classList.contains('is-visible')), 'part gets class');
  ok(await page.$eval('.drawer', (e) => e.getAttribute('vci-modal-state') === 'open'), 'host carries vci-modal-state="open"');
  ok(await page.evaluate(() => !!document.querySelector('style[vci-style="modal-enter"]')), 'entrance stylesheet injected');
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'vci-modal-sheet'), 'enter="sheet" slides the panel up below the swipe breakpoint');
  const timing = (sel) => page.$eval(sel, (e) => {
    const s = getComputedStyle(e);
    return s.animationDuration + ' ' + s.animationTimingFunction;
  });
  const entering = await timing('.drawer-panel');
  ok(await page.evaluate(() => !new URL(location.href).searchParams.has('modal')), 'drawer skips URL param');
  ok(await page.$eval('[vci-modal="open"][vci-modal-key="filters"]', (e) => e.getAttribute('aria-expanded') === 'true'), 'trigger aria-expanded');
  await page.waitForTimeout(60);
  ok(await page.evaluate(() => document.activeElement === document.querySelector('.drawer-panel button[vci-modal="close"]')), 'focus walks past the div close to the button');
  // the touch half of the scroll lock (iOS ignores overflow:hidden on body)
  const touch = (sel, y) => page.evaluate(([sel, y]) => {
    const t = document.querySelector(sel);
    const mk = (type) => new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: [new Touch({ identifier: 1, target: t, clientX: 10, clientY: y })] });
    t.dispatchEvent(mk('touchstart'));
    const mv = mk('touchmove');
    t.dispatchEvent(mv);
    return mv.defaultPrevented;
  }, [sel, y]);
  ok(await touch('body', 100) === true, 'touchmove on the page behind the drawer is prevented');
  ok(await page.evaluate(() => !vci.lock.allows(document.body) && vci.lock.allows(document.querySelector('#drawer-scroll p'))), 'lock.allows: page no, scrollable panel body yes');
  await page.evaluate(() => { document.querySelector('#drawer-scroll').scrollTop = 20; });
  ok(await touch('#drawer-scroll p', 100) === false, 'touchmove inside the scrollable body mid-scroll is allowed');
  await page.evaluate(() => { document.querySelector('#drawer-scroll').scrollTop = 0; });
  ok(await page.evaluate(() => {
    const t = document.querySelector('#drawer-scroll p');
    const mk = (type, y) => new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: [new Touch({ identifier: 1, target: t, clientX: 10, clientY: y })] });
    t.dispatchEvent(mk('touchstart', 100));
    const mv = mk('touchmove', 140); // finger down at the top = page would scroll next
    t.dispatchEvent(mv);
    return mv.defaultPrevented;
  }), 'pulling down at the top of the scrollable body is prevented (would chain to the page)');
  // close(key, false) leaves focus where it is
  await page.evaluate(() => vci.modal.close('filters', false));
  ok(await page.evaluate(() => document.activeElement !== document.querySelector('[vci-modal="open"][vci-modal-key="filters"]')), 'close(key, false) does not restore focus');
  ok(await page.$eval('.drawer', (e) => e.getAttribute('vci-modal-state') === 'closing'), 'close marks the host closing, not gone');
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'vci-modal-sheet-out'), 'exit slides the panel back down');
  // Same duration as the entrance, but an accelerating curve: an ease-out exit
  // is visually over in its first third and then just sits there.
  const leaving = await timing('.drawer-panel');
  ok(leaving.split(' ')[0] === entering.split(' ')[0] && /cubic-bezier\(0\.5, 0, 0\.9, 0\.6\)/.test(leaving), `exit keeps the entrance duration and accelerates out (${leaving})`);
  ok(await page.evaluate(() => !vci.modal.isOpen('filters') && !vci.modal.openHosts().length), 'a leaving host does not report itself open');
  await page.waitForTimeout(400);
  ok(await page.$eval('.drawer', (e) => !e.hasAttribute('vci-modal-state') && !e.classList.contains('is-visible')), 'state attribute and open class both cleared once the exit lands');
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'none'), 'nothing is left applied, so both animations run again next open');
  ok(await page.evaluate(() => vci.lock.allows(document.body)), 'lock released: touches allowed again');
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  // swipe down to dismiss. Let the entrance animation land first: measuring the
  // handle while the panel is still sliding gives a box it has already left, and
  // the press lands on the scrim instead.
  await page.$eval('.drawer-panel', (e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const h = await page.$('[vci-modal="handle"]');
  const box = await h.boundingBox();
  // a short drag snaps back - and must not replay the entrance once it lands
  await page.mouse.move(box.x + 50, box.y + 10);
  await page.mouse.down();
  // slowly, so it reads as a drag rather than a flick (a flick dismisses)
  for (let i = 1; i <= 3; i++) { await page.mouse.move(box.x + 50, box.y + 10 + i * 10); await page.waitForTimeout(60); }
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(500);
  ok(await page.$eval('.drawer', (e) => e.classList.contains('is-visible')), 'a short drag snaps back open');
  ok(await page.$eval('.drawer-panel', (e) => !e.getAnimations().length && e.style.transform === ''), 'snapping back does not replay the entrance animation');
  ok(await page.$eval('[vci-modal="scrim"]', (e) => !e.getAnimations().length), 'nor the scrim fade');
  await page.evaluate(() => vci.modal.close('filters'));
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'vci-modal-sheet-out'), 'after a snap-back, close still plays the exit');
  await page.waitForTimeout(400);
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'vci-modal-sheet'), 'and the next open plays the entrance again');
  await page.$eval('.drawer-panel', (e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  await page.mouse.move(box.x + 50, box.y + 10);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + 50, box.y + 10 + i * 40);
  await page.mouse.up();
  await page.waitForTimeout(600);
  ok(await page.$eval('.drawer', (e) => !e.classList.contains('is-visible')), 'swipe down dismisses');
  ok(await page.$eval('.drawer-panel', (e) => e.style.transform === ''), 'inline transform cleaned up');
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  await page.click('[vci-modal="scrim"]', { position: { x: 4, y: 4 } });
  await page.waitForTimeout(400);
  ok(await page.$eval('.drawer', (e) => !e.classList.contains('is-visible')), 'scrim click closes drawer');
  await ctx.close();
}
{
  const { page, ctx } = await open({ viewport: { width: 1200, height: 800 } });
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  ok(await page.$eval('.drawer', (e) => !e.classList.contains('is-visible')), 'inline media query blocks opening on desktop');
  await ctx.close();
}
{
  // a host that turns up after load (rendered or annotated by site code)
  const { page, ctx } = await open();
  await page.evaluate(() => {
    const h = document.createElement('div');
    h.className = 'drawer';
    h.setAttribute('vci-modal', 'drawer');
    h.setAttribute('vci-modal-key', 'late');
    h.setAttribute('vci-modal-inline', '(min-width: 992px)');
    h.innerHTML = '<div class="drawer-panel" vci-modal="part"><button vci-modal="close">x</button></div>';
    document.body.appendChild(h);
  });
  ok(await page.evaluate(() => vci.modal.open('late')), 'late host opens by key');
  ok(await page.evaluate(() => vci.lock.active()), 'late host holds the lock');
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.waitForTimeout(50);
  ok(await page.evaluate(() => !vci.modal.isOpen('late') && !vci.lock.active()), 'late host closes when the viewport crosses into its inline query');
  await ctx.close();
}

{
  // reopening while it is still leaving
  const { page, ctx } = await open();
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  await page.$eval('.drawer-panel', (e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  await page.evaluate(() => vci.modal.close('filters'));
  ok(await page.$eval('.drawer', (e) => e.getAttribute('vci-modal-state') === 'closing'), 'mid-exit');
  await page.evaluate(() => vci.modal.open('filters'));
  ok(await page.$eval('.drawer', (e) => e.getAttribute('vci-modal-state') === 'open'), 'reopening mid-exit cancels the exit');
  ok(await page.evaluate(() => vci.modal.isOpen('filters')), 'and it reports open again');
  await page.waitForTimeout(400);
  ok(await page.$eval('.drawer', (e) => e.classList.contains('is-visible')), 'the cancelled exit does not fire later and hide it');
  await ctx.close();
}
{
  const { page, ctx } = await open({ reducedMotion: 'reduce' });
  await page.click('[vci-modal="open"][vci-modal-key="filters"]');
  ok(await page.$eval('.drawer-panel', (e) => getComputedStyle(e).animationName === 'none'), 'reduced motion: entrance animation is dropped');
  await page.evaluate(() => vci.modal.close('filters'));
  ok(await page.$eval('.drawer', (e) => !e.classList.contains('is-visible')), 'reduced motion: close is immediate, not held open for an exit that never plays');
  await ctx.close();
}
{
  const { page, ctx } = await open();
  await page.click('[vci-modal="open"][vci-modal-key="connect"]');
  ok(await page.$eval('[vci-modal="dialog"][vci-modal-key="connect"] [vci-modal="dim"]', (e) => getComputedStyle(e).animationName === 'none'), 'a host that never asks for an entrance is left alone');
  await ctx.close();
}

console.log('accordion');
{
  const { page, ctx } = await open();
  const items = '#faq [vci-accordion="item"]';
  ok(await page.$$eval(items, (l) => l[0].classList.contains('is-open') && l[0].getAttribute('vci-accordion-state') === 'open'), 'vci-accordion-open starts open');
  ok(await page.$$eval(items, (l) => l[1].querySelector('[vci-accordion="body"]').getAttribute('aria-hidden') === 'true' && l[1].querySelector('[vci-accordion="body"]').inert === true), 'closed body is aria-hidden + inert');
  await page.click(items + ':nth-child(2) [vci-accordion="trigger"]');
  ok(await page.$$eval(items, (l) => l[1].classList.contains('is-open') && !l[0].classList.contains('is-open')), 'single mode: opening second closes first');
  ok(await page.$$eval(items, (l) => l[1].querySelector('[vci-accordion="trigger"]').getAttribute('aria-expanded') === 'true'), 'trigger aria-expanded');
  await page.waitForTimeout(400);
  ok(await page.$$eval(items, (l) => getComputedStyle(l[1].querySelector('[vci-accordion="body"]')).gridTemplateRows !== '0px'), 'open body expands via built-in CSS');
  await page.click(items + ':nth-child(2) [vci-accordion="trigger"]');
  ok(await page.$$eval(items, (l) => !l[1].classList.contains('is-open')), 'trigger click closes');
  await page.click(items + ':nth-child(2) .acc-text', { force: true }).catch(() => {});
  // rich text
  const rt = await page.$eval('#rt', (e) => ({
    ready: e.getAttribute('vci-accordion-ready'),
    sections: e.querySelectorAll('[vci-accordion="section"]').length,
    items: e.querySelectorAll('[vci-accordion="item"]').length,
    order: Array.from(e.children[0].children).map((c) => c.tagName + (c.getAttribute('vci-accordion') ? '.' + c.getAttribute('vci-accordion') : '')).join(' '),
    kids: Array.from(e.children[1].children).map((c) => c.tagName + (c.getAttribute('vci-accordion') ? '.' + c.getAttribute('vci-accordion') : '')).join(' '),
    youth: Array.from(e.children[2].children).map((c) => c.tagName + (c.getAttribute('vci-accordion') ? '.' + c.getAttribute('vci-accordion') : '')).join(' '),
    firstTrigger: e.querySelector('[vci-accordion="item"] [vci-accordion="trigger"]').className,
    hasIcon: !!e.querySelector('[vci-accordion="icon"] svg')
  }));
  ok(rt.ready === '1' && rt.sections === 3 && rt.items === 3, `richtext built 3 sections / 3 items (got ${rt.sections}/${rt.items})`);
  ok(rt.order === 'P', 'pre-H1 content boxed in its own section: ' + rt.order);
  ok(rt.kids === 'H4.title P DIV.group P', 'section keeps authored order, hr closes the row: ' + rt.kids);
  ok(rt.firstTrigger === 'acc-trigger' && rt.hasIcon, 'classes + chevron applied');
  ok(rt.youth === 'H4.title DIV.group P', 'blank paragraph closes the row and is dropped: ' + rt.youth);
  await ctx.close();
}

{
  // flip: a second tap landing as a close ends must not leave that item
  // held open with nothing animating it.
  const { page, ctx, errors } = await open();
  await page.evaluate(() => {
    const g = document.getElementById('faq');
    g.setAttribute('vci-accordion-motion', 'flip');
    g.setAttribute('vci-accordion-single', 'false');
  });
  const [a, b] = await page.$$('#faq .acc-trigger');
  await page.waitForTimeout(400);
  await a.click(); // first item closes
  await page.evaluate(() => document.getAnimations().forEach((x) => { x.currentTime = 299.9; }));
  await b.click(); // second opens while the first has <1px left
  await page.waitForTimeout(32);
  const h = await page.evaluate(() => document.querySelector('#faq [vci-accordion="item"] [vci-accordion="body"]').getBoundingClientRect().height);
  ok(h <= 1, `flip: item closed at the end of its run is not held open by the next tap (body ${Math.round(h)}px)`);
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

console.log('nav');
{
  const { page, ctx } = await open();
  ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--header-height').trim() === '56px'), '--header-height written');
  ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nav-offset').trim() === '56px'), '--nav-offset written');
  await page.click('.w-nav-button');
  await page.waitForTimeout(50);
  ok(await page.$eval('[vci-nav="dim"]', (e) => e.classList.contains('is-open')), 'dim class follows w--open');
  ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), 'menu locks scroll');
  await page.click('[vci-nav="dim"]');
  await page.waitForTimeout(50);
  ok(await page.$eval('[vci-nav="dim"]', (e) => !e.classList.contains('is-open')), 'clicking dim closes menu');
  ok(await page.evaluate(() => document.body.style.overflow === ''), 'unlocked after menu closes');

  // plain markup: a hamburger and a panel that are just divs
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('[vci-nav="toggle"]');
  await page.waitForTimeout(50);
  ok(await page.$eval('[vci-nav="menu"]', (e) => e.classList.contains('is-open')), 'toggle opens a plain menu');
  ok(await page.$eval('[vci-nav="toggle"]', (e) => e.getAttribute('aria-expanded') === 'true'), 'toggle gets aria-expanded');
  ok(await page.$eval('.plain-dim', (e) => e.classList.contains('is-open')), 'plain dim follows its own menu');
  ok(await page.$eval('.nav-dim', (e) => !e.classList.contains('is-open')), 'the other menu\'s dim is untouched');
  ok(await page.evaluate(() => document.body.style.overflow === 'hidden'), 'plain menu locks scroll');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  ok(await page.$eval('[vci-nav="menu"]', (e) => !e.classList.contains('is-open')), 'Escape closes a plain menu');
  ok(await page.evaluate(() => document.body.style.overflow === ''), 'unlocked after Escape');

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('[vci-nav="toggle"]');
  await page.waitForTimeout(50);
  await page.click('[vci-nav="menu"] a[href="#faq"]', { noWaitAfter: true });
  await page.waitForTimeout(50);
  ok(await page.$eval('[vci-nav="menu"]', (e) => !e.classList.contains('is-open')), 'a link inside the menu closes it');

  ok(await page.evaluate(() => {
    window.vci.nav.open(document.querySelector('[vci-nav="menu"]'));
    const open = window.vci.nav.isOpen(document.querySelector('[vci-nav="menu"]'));
    window.vci.nav.close(document.querySelector('[vci-nav="menu"]'));
    return open && !window.vci.nav.isOpen(document.querySelector('[vci-nav="menu"]'));
  }), 'open/close/isOpen API drives a plain menu');
  await ctx.close();
}

console.log('scroll');
{
  const { page, ctx } = await open();
  ok(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior === 'smooth'), 'smooth scroll on');
  ok(await page.evaluate(() => !!document.querySelector('style[vci-style="scroll"]')?.textContent.includes('scroll-margin-top:var(--header-height, 0px)')), ':target offset injected');
  await ctx.close();
}

console.log('dropdown');
{
  const { page, ctx, errors } = await open({ viewport: { width: 800, height: 900 } });
  await page.evaluate(() => document.getElementById('dropdown-demo').scrollIntoView({ behavior: 'instant', block: 'start' }));
  await page.waitForTimeout(400);
  const box = async (sel) => (await page.$(sel)).boundingBox();
  const openOf = () => page.evaluate(() => ['dd-a', 'dd-b'].filter((id) => document.querySelector('#' + id + ' .w-dropdown-list').classList.contains('w--open')).join());
  const a = await box('#dd-a .w-dropdown-toggle');
  const reset = async () => { await page.mouse.move(700, 880); await page.waitForTimeout(50); await page.mouse.move(a.x + 60, a.y + 8); await page.mouse.move(a.x + 62, a.y + 10); };
  // Diagonal from About's tab into its panel, through Connect's tab.
  await reset();
  ok(await openOf() === 'dd-a', 'hover opens the first dropdown');
  await page.mouse.move(a.x + 230, a.y + 120, { steps: 14 });
  ok(await openOf() === 'dd-a', 'diagonal into the panel across the next tab keeps it open');
  await page.waitForTimeout(200);
  ok(await openOf() === 'dd-a', '…and it stays open once the panel is reached');
  // Sideways to the next tab: switches at once.
  await reset();
  await page.mouse.move(a.x + 120, a.y + 10, { steps: 6 });
  ok(await openOf() === 'dd-b', 'a sideways move switches tabs at once');
  // Heading down into the next tab and resting there: it opens after the rest.
  await reset();
  await page.mouse.move(a.x + 100, a.y + 30, { steps: 6 });
  const during = await openOf();
  await page.waitForTimeout(200);
  ok(during === 'dd-a' && await openOf() === 'dd-b', 'resting on the next tab opens it after the pause');
  // Turned off.
  await page.evaluate(() => document.querySelector('[vci-dropdown="group"]').setAttribute('vci-dropdown-safe-triangle', 'false'));
  await reset();
  await page.mouse.move(a.x + 230, a.y + 120, { steps: 14 });
  ok(await openOf() !== 'dd-a', 'safe-triangle="false" leaves hovers alone');
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

console.log('tooltip');
{
  const { page, ctx, errors } = await open();
  const tip = () => page.evaluate(() => { const t = document.querySelector('[vci-tooltip-el]'); return t && { open: t.getAttribute('vci-tooltip-state') === 'open', text: t.textContent, cls: t.className, side: t.getAttribute('vci-tooltip-placement'), r: t.getBoundingClientRect().toJSON() }; });
  await page.hover('[vci-tooltip="Copy transcript"]');
  await page.waitForTimeout(450);
  let t = await tip();
  ok(t && t.open && t.text === 'Copy transcript' && t.cls === 'tooltip', 'mouse hover shows the text, with the site class');
  const btn = await page.$eval('[vci-tooltip="Copy transcript"]', (e) => e.getBoundingClientRect().toJSON());
  ok(t.side === 'top' && t.r.bottom <= btn.top && t.r.left >= 4, 'placed above, kept inside the viewport');
  ok(await page.$eval('[vci-tooltip="Copy transcript"]', (e) => e.getAttribute('aria-describedby') === document.querySelector('[vci-tooltip-el]').id), 'aria-describedby while shown');
  await page.mouse.move(390, 790);
  t = await tip();
  ok(!t.open, 'pointer-out hides');
  ok(await page.$eval('[vci-tooltip="Copy transcript"]', (e) => !e.hasAttribute('aria-describedby')), 'aria-describedby removed');
  await page.hover('[aria-label="Download transcript"]');
  await page.waitForTimeout(450);
  t = await tip();
  ok(t.open && t.text === 'Download transcript', 'empty value falls back to aria-label');
  ok(await page.$eval('[aria-label="Download transcript"]', (e) => !e.hasAttribute('aria-describedby')), 'no describedby when it repeats the label');
  ok(await page.evaluate(() => document.querySelector('[vci-tooltip-el]').getAttribute('aria-hidden') === 'true'), 'tooltip is never read as page content');
  await page.keyboard.press('Escape');
  ok(!(await tip()).open, 'Escape hides');
  await page.evaluate(() => vci.tooltip.show(document.querySelector('[vci-tooltip="Below"]')));
  ok((await tip()).side === 'bottom', 'placement setting');
  await page.evaluate(() => vci.tooltip.hide());
  await page.evaluate(() => { const b = document.createElement('button'); b.setAttribute('vci-tooltip', 'Added later'); b.textContent = 'x'; b.id = 'late'; document.getElementById('tooltip-demo').appendChild(b); });
  await page.hover('#late');
  await page.waitForTimeout(450);
  ok((await tip()).text === 'Added later', 'works on elements added after load');
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
  const touch = await open({ hasTouch: true, isMobile: true });
  await touch.page.tap('[vci-tooltip="Copy transcript"]');
  await touch.page.waitForTimeout(450);
  ok(await touch.page.evaluate(() => { const t = document.querySelector('[vci-tooltip-el]'); return !t || t.getAttribute('vci-tooltip-state') !== 'open'; }), 'touch never shows it');
  await touch.ctx.close();
}

console.log('words');
{
  const { page, ctx, errors } = await open();
  const h = '[vci-words="reveal"]';
  ok(await page.$eval(h, (e) => e.textContent.replace(/\s+/g, ' ').trim() === 'We exist to delight in Him.'), 'text unchanged after split');
  ok(await page.$eval(h, (e) => e.querySelectorAll('[vci-words-unit]').length === 6 && !!e.querySelector('.lead svg')), 'words split, inner markup and icon kept');
  ok(await page.$eval(h, (e) => getComputedStyle(e.querySelector('[vci-words-unit]')).opacity === '0'), 'hidden until in view');
  const done = page.$eval(h, (e) => new Promise((r) => e.addEventListener('vci:words:done', () => r(true), { once: true })));
  await page.$eval(h, (e) => e.scrollIntoView({ block: 'center' }));
  ok(await done, 'vci:words:done fires');
  ok(await page.$eval(h, (e) => e.classList.contains('is-revealed') && [...e.querySelectorAll('[vci-words-unit]')].every((u) => getComputedStyle(u).opacity === '1')), 'all words visible, is-revealed added');
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
  const still = await open({ reducedMotion: 'reduce' });
  ok(await still.page.$eval(h, (e) => getComputedStyle(e.querySelector('[vci-words-unit]')).opacity === '1'), 'reduced motion: shown, not hidden');
  await still.ctx.close();
}

console.log('images');
{
  const { page, ctx, errors } = await open();
  const r = await page.evaluate(async () => {
    const tick = () => new Promise((res) => setTimeout(res, 120));
    const mk = (style, parent) => {
      const i = document.createElement('img');
      i.srcset = 'nope-500.webp 500w, nope-1000.webp 1000w';
      i.sizes = '100vw';
      i.loading = 'lazy';
      i.style.cssText = style;
      (parent || document.body).appendChild(i);
      return i;
    };
    let ev = 0; document.addEventListener('vci:images:sized', () => ev++);
    const plain = mk('display:block;width:200px;height:100px');
    const cover = mk('display:block;width:100px;height:300px;object-fit:cover');
    const off = document.createElement('div'); off.setAttribute('vci-images-sizes', 'false'); document.body.appendChild(off);
    const skipped = mk('display:block;width:200px;height:100px', off);
    const hidden = mk('display:none;width:240px;height:100px');
    await tick();
    return { plain: plain.sizes, cover: cover.sizes, skipped: skipped.sizes, hidden: hidden.sizes, ev };
  });
  ok(r.plain === '200px', 'sizes set to rendered width (' + r.plain + ')');
  ok(r.cover === '300px', 'object-fit cover sized to its larger side (' + r.cover + ')');
  ok(r.skipped === '100vw', 'vci-images-sizes="false" leaves sizes alone');
  // A file:// test cannot hold an image's download open, so the "sized once it
  // shows" path (ResizeObserver) is checked on a real site, not here.
  ok(r.hidden === '100vw', 'a hidden image is not sized to 0');
  ok(r.ev === 2, 'vci:images:sized fires per image (' + r.ev + ')');
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

console.log('prefetch');
{
  const { page, ctx, errors } = await open();
  const rules = await page.evaluate(() => { const s = document.querySelector('script[type="speculationrules"]'); return s && JSON.parse(s.textContent); });
  ok(!!rules && rules.prefetch[0].eagerness === 'moderate', 'speculation rules added, moderate eagerness');
  ok(!!rules && JSON.stringify(rules).includes('[vci-prefetch=\\"false\\"]'), 'vci-prefetch="false" excluded');
  ok(!errors.length, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('file://' + join(root, 'test/fixtures/prefetch.html'));
  const listed = () => page.evaluate(() => [...document.querySelectorAll('script[type="speculationrules"]')]
    .map((s) => JSON.parse(s.textContent).prefetch[0]).filter((r) => r.source === 'list').map((r) => r.urls[0].split('/').pop()));
  await page.waitForTimeout(700);
  ok(JSON.stringify(await listed()) === '["sundays.html"]', 'main-page link in view at load is prefetched');
  await page.evaluate(() => document.getElementById('main').scrollIntoView());
  await page.waitForTimeout(150);
  ok((await listed()).length === 1, 'nothing more while still scrolling');
  await page.waitForTimeout(600);
  const after = await listed();
  ok(after.includes('give.html') && !after.includes('blog.html'), 'main page prefetched after scroll stops, other pages not');
  await page.evaluate(() => document.getElementById('eager').scrollIntoView());
  await page.waitForTimeout(700);
  const last = await listed();
  ok(last.includes('sermon.html'), 'vci-prefetch="eager" section prefetched in view');
  await page.evaluate(() => document.getElementById('off').scrollIntoView());
  await page.waitForTimeout(700);
  ok(!(await listed()).includes('about.html') && (await listed()).length === 3, 'off links, footer, and the 3-page limit respected');
  await ctx.close();
}

console.log('bundle isolation');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('file://' + join(root, 'test/fixtures/isolation.html'));
  ok(await page.evaluate(() => Object.keys(vci.modules).sort().join(',') === 'accordion,modal'), 'separate dist files share one core, load once each');
  ok(await page.evaluate((v) => vci.version === v, pkgVersion), `version stamped (${pkgVersion})`);
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} failure(s)` : '\nall good');
process.exit(failures ? 1 : 0);
