#!/usr/bin/env node
/*
 * Touch check of the games of the hall, in an invisible, silent Chromium (Playwright): a phone upright and
 * sideways, a tablet. Real touches go through the Chrome DevTools protocol, so the controls are tried
 * the way a thumb would. Usage: node tactile_controle.mjs <dossier-du-jeu> <cursus|turris> [dossier-des-captures]
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]);
const kind = process.argv[3];
const outDir = process.argv[4] || '/tmp/tactile-captures';
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = 'http://localhost:' + server.address().port + '/';

const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({
  executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--mute-audio']
});
const errors = [];
let failed = 0;
const check = (ok, msg) => { console.log((ok ? '  ok     ' : '  ECHEC  ') + msg); if (!ok) failed++; };
const hook = kind === 'turris' ? '__turris' : '__cursus';
const guideKey = kind === 'turris' ? 'salle_guide_turris-invicta' : 'salle_guide_cursus-honorum';

async function open(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.addInitScript((k) => { try { localStorage.setItem(k, JSON.stringify({ main: 1, match: 1, hub: 1, titre: 1, partie: 1 })); } catch (e) { /* none */ } }, guideKey);
  await page.goto(base);
  await page.waitForFunction((h) => window[h], hook);
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}
const touch = async (cdp, type, x, y, id = 1) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id }] });
const rect = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, sel);
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

async function startGame(page) {
  if (kind === 'turris') {
    await page.evaluate(() => { const t = window.__turris; t.openSetup('versus-ai'); t.launchConfiguredMatch(); });
    await page.waitForFunction(() => window.__turris.game.state === 'playing');
  } else {
    await page.evaluate(() => window.__cursus.go('hub'));
  }
  await page.waitForTimeout(500);
}
const px = (page) => page.evaluate((k) => {
  if (k === 'turris') { const p = window.__turris.game.players[0]; return { x: p.x, y: p.y }; }
  const a = window.__cursus.hub().avatars[0].p; return { x: a.x, y: a.y };
}, kind);

const views = [
  { name: 'telephone-vertical', viewport: { width: 390, height: 844 }, portrait: true },
  { name: 'telephone-horizontal', viewport: { width: 844, height: 390 }, portrait: false },
  { name: 'tablette-vertical', viewport: { width: 820, height: 1180 }, portrait: true }
];

for (const v of views) {
  console.log('\n== ' + kind + ' : ' + v.name);
  const { ctx, page, cdp } = await open(v.viewport);

  if (kind === 'turris') {
    check(!(await page.evaluate(() => document.body.classList.contains('tact-on'))), 'sur le menu, les boutons tactiles sont cachés');
  }
  await startGame(page);
  check(await page.evaluate(() => document.body.classList.contains('tact-on')), 'les commandes tactiles s’affichent en jeu');

  const cv = await rect(page, 'canvas');
  const band = await rect(page, '#tact .t-zone');
  const pad = await rect(page, '#tact .t-pad');
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(sw <= 1, 'pas de défilement horizontal (' + sw + ' px)');
  check(cv.x >= -1 && cv.r <= v.viewport.width + 1 && cv.y >= -1 && cv.b <= v.viewport.height + 1, 'le jeu tient dans l’écran (' + Math.round(cv.w) + 'x' + Math.round(cv.h) + ')');
  if (v.portrait) {
    check(cv.b <= band.y + band.h - pad.h + 4, 'en vertical, le jeu ne passe pas sous la croix (jeu fini à ' + Math.round(cv.b) + ', croix dès ' + Math.round(pad.y) + ')');
    check(cv.w >= v.viewport.width * 0.95, 'en vertical, le jeu prend toute la largeur');
  }
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll('#tact .t-b')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, w: r.width, h: r.height, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; }));
  check(btns.length === (kind === 'turris' ? 3 : 2) && btns.every((b) => b.in && b.w >= 52 && b.h >= 52), 'boutons ' + btns.map((b) => b.t + ' ' + Math.round(b.w)).join(', ') + ' : dans l’écran, assez grands pour un pouce');
  await page.screenshot({ path: path.join(outDir, kind + '-' + v.name + '.png') });

  // Slide the thumb to the right of the cross: the hero must move right
  const pc = centre(pad);
  const before = await px(page);
  await touch(cdp, 'touchStart', pc.x + pad.w * 0.35, pc.y);
  await page.waitForTimeout(500);
  const held = await page.evaluate(() => document.querySelector('#tact .t-pad .r').classList.contains('on'));
  await touch(cdp, 'touchEnd');
  const after = await px(page);
  check(held, 'la flèche droite de la croix s’allume sous le pouce');
  check(after.x > before.x + 3, 'le héros avance à droite (' + Math.round(before.x) + ' vers ' + Math.round(after.x) + ')');
  await page.waitForTimeout(150);
  const stuck = await page.evaluate(() => document.querySelector('#tact .t-pad .r').classList.contains('on'));
  check(!stuck, 'la touche est relâchée avec le pouce');

  // Diagonal: up-right lights two arrows
  await touch(cdp, 'touchStart', pc.x + pad.w * 0.3, pc.y - pad.h * 0.3);
  await page.waitForTimeout(120);
  const diag = await page.evaluate(() => ['r', 'u'].every((k) => document.querySelector('#tact .t-pad .' + k).classList.contains('on')));
  await touch(cdp, 'touchEnd');
  check(diag, 'la diagonale haut-droite allume deux flèches');

  // The big button jumps
  const a = await rect(page, '#tact .t-b.big');
  await page.waitForTimeout(1000); // let the hero land first
  const y0 = (await px(page)).y;
  let ymin = y0;
  await touch(cdp, 'touchStart', a.x + a.w / 2, a.y + a.h / 2, 7);
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(60); ymin = Math.min(ymin, (await px(page)).y); }
  await touch(cdp, 'touchEnd');
  check(ymin < y0 - 4, 'le bouton SAUT fait sauter (' + Math.round(y0) + ' vers ' + Math.round(ymin) + ')');

  if (kind === 'turris') {
    // Shoot: hold TIR then release must send keys E down and up
    const log = await page.evaluate(() => { window.__k = []; window.addEventListener('keydown', (e) => window.__k.push('d:' + e.code)); window.addEventListener('keyup', (e) => window.__k.push('u:' + e.code)); });
    const bs = await page.evaluate(() => Array.from(document.querySelectorAll('#tact .t-b')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    const tir = bs.find((b) => b.t === 'TIR'), esq = bs.find((b) => b.t.startsWith('ESQ'));
    // two thumbs at once: cross to the right + TIR held
    await touch(cdp, 'touchStart', pc.x + pad.w * 0.35, pc.y, 1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pc.x + pad.w * 0.35, y: pc.y, id: 1 }, { x: tir.x, y: tir.y, id: 2 }] });
    await page.waitForTimeout(200);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(100);
    const k = await page.evaluate(() => window.__k.join(' '));
    check(/d:KeyE/.test(k) && /u:KeyE/.test(k) && /d:KeyD/.test(k) && /u:KeyD/.test(k), 'deux pouces : croix et TIR en même temps, puis tout se relâche (' + k + ')');
    await touch(cdp, 'touchStart', esq.x, esq.y, 9); await page.waitForTimeout(80); await touch(cdp, 'touchEnd');
    check(/d:ShiftLeft/.test(await page.evaluate(() => window.__k.join(' '))), 'le bouton ESQ. envoie Maj');
    const hud = await page.evaluate(() => document.querySelector('#tact .t-hud').textContent);
    check(/Flèches \d/.test(hud), 'la ligne d’état est lisible : « ' + hud + ' »');
  }

  // Pause menu stays reachable and usable by touch
  const fab = await page.evaluate(() => { const f = document.querySelector('.sj-fab'); if (!f) return null; const r = f.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  check(!!fab, 'le bouton Pause du menu commun est présent');
  if (fab) {
    await page.touchscreen.tap(fab.x, fab.y);
    await page.waitForTimeout(400);
    check(await page.evaluate(() => !!(window.Salle && window.Salle.isOpen())), 'un toucher ouvre le menu Pause');
    await page.screenshot({ path: path.join(outDir, kind + '-' + v.name + '-pause.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  await ctx.close();
}

// A gamepad plugged in before any touch hides the controls; touching the screen brings them back
{
  const { ctx, page } = await open({ width: 844, height: 390 });
  await startGame(page);
  console.log('\n== manette');
  await page.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')));
  await page.waitForTimeout(450);
  check(!(await page.evaluate(() => document.body.classList.contains('tact-on'))), 'une manette branchée cache les commandes tactiles');
  await page.touchscreen.tap(400, 200);
  await page.waitForTimeout(450);
  check(await page.evaluate(() => document.body.classList.contains('tact-on')), 'toucher l’écran fait revenir les commandes tactiles');
  await ctx.close();
}

// A desktop (mouse) must not show anything
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript((k) => { try { localStorage.setItem(k, JSON.stringify({ main: 1, match: 1, hub: 1, titre: 1, partie: 1 })); } catch (e) { /* none */ } }, guideKey);
  await page.goto(base);
  await page.waitForFunction((h) => window[h], hook);
  await startGame(page);
  console.log('\n== ordinateur');
  check(!(await page.evaluate(() => document.body.classList.contains('tact-on'))), 'sur ordinateur, aucune commande tactile');
  check(await page.evaluate(() => getComputedStyle(document.getElementById('tact')).display === 'none'), 'la zone tactile reste cachée');
  await ctx.close();
}

await browser.close();
server.close();
console.log('\nErreurs de console : ' + (errors.length ? '\n' + errors.join('\n') : 'aucune'));
console.log(failed || errors.length ? '\nECHEC : ' + failed + ' contrôle(s), ' + errors.length + ' erreur(s)' : '\nTout est bon.');
process.exit(failed || errors.length ? 1 : 0);
