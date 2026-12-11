// Portal check: 8 cards, no console error, captures at three widths, slideshow timing.
// Usage: node outils/portail_controle.mjs <portal folder> <out folder>
import { createRequire } from 'module';
const { chromium } = createRequire('/home/louisrouanet/outils/arx-playwright/package.json')('playwright');
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const portal = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3] || '/tmp/portail-captures');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const errors = [];
let bad = 0;
const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + msg); if (!ok) bad++; };

for (const [name, w, h] of [['grand', 1920, 1080], ['moyen', 1280, 800], ['tablette', 820, 1100], ['mobile', 390, 844]]) {
  for (const mode of ['complet', 'compact']) {
    if (name === 'mobile' && mode === 'compact') continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript((m) => { try { localStorage.setItem('salle_affichage', m); } catch (e) {} }, mode);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(name + ': ' + m.text()); });
    page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    await page.goto(pathToFileURL(path.join(portal, 'index.html')).href);
    await page.waitForTimeout(600);
    const n = await page.locator('ul > li').count();
    check(n === 8, `${name}/${mode}: ${n} cartes`);
    const rows = await page.evaluate(() => { const tops = [...document.querySelectorAll('ul > li')].map((li) => Math.round(li.getBoundingClientRect().top)); const m = new Map(); tops.forEach((t) => m.set(t, (m.get(t) || 0) + 1)); return [...m.values()].join('+'); });
    const expect = { 'grand/complet': '1+3+3+1', 'moyen/complet': '1+3+3+1', 'tablette/complet': '1+2+2+2+1', 'grand/compact': '4+4', 'moyen/compact': '4+4', 'tablette/compact': '3+3+2', 'mobile/complet': '1+1+1+1+1+1+1+1' }[name + '/' + mode];
    check(rows === expect, `${name}/${mode}: rangées ${rows}`);
    const centred = await page.evaluate(() => { const ul = document.querySelector('ul').getBoundingClientRect(); const last = document.querySelector('ul > li:last-child').getBoundingClientRect(); return Math.abs((last.left + last.right) / 2 - (ul.left + ul.right) / 2) < 3; });
    if (rows.endsWith('+1') && name !== 'mobile') check(centred, `${name}/${mode}: dernière carte centrée`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    check(!over, `${name}/${mode}: pas de défilement horizontal`);
    await page.screenshot({ path: path.join(out, `${name}-${mode}.png`), fullPage: true });
    if (name === 'grand' && mode === 'complet') {
      // slideshow: card 7 should change picture within about 2.5 s, crossfade keeps two images for a moment
      const src = () => page.evaluate(() => [...document.querySelectorAll('ul > li:nth-child(4) .art img')].map((i) => i.src.split('/').pop()).join(','));
      await page.locator('ul > li:nth-child(4)').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      const before = await src();
      await page.waitForTimeout(2600);
      const after = await src();
      check(before !== after, `diaporama carte 7 : ${before} -> ${after}`);
      const imgs = await page.evaluate(async () => (await Promise.all(Object.keys(window.PHOTOS).map(async (k) => {
        const c = window.PHOTOS[k].length; let ok = 0;
        for (let i = 1; i <= c; i++) {
          ok += await new Promise((res) => { const im = new Image(); im.onload = () => res(1); im.onerror = () => res(0); im.src = `img/${k}/${i}.jpg`; });
        }
        return k + ':' + ok + '/' + c;
      }))).join(' '));
      console.log(imgs);
      check(imgs.split(' ').every((e) => e.split(':')[1].split('/')[0] === e.split('/')[1]),'toutes les photos se chargent');
    }
    await ctx.close();
  }
}
await browser.close();
check(errors.length === 0, 'aucune erreur console ' + errors.join(' | '));
process.exit(bad ? 1 : 0);
