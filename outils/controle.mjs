#!/usr/bin/env node
/*
 * Browser check in an invisible, silent Chromium (Playwright): every screen, keyboard, simulated pads,
 * the common pause menu, whole adventures and duels played by the AI, fluidity, no console error.
 * Usage: node outils/controle.mjs [dossier-des-captures] [--shots]
 * The Playwright package and browser are those of ~/outils/arx-playwright.
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/turris-captures';
const shots = process.argv.includes('--shots');
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.json': 'application/json' };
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

async function open(viewport, init, guides = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (!guides) await page.addInitScript(() => { try { localStorage.setItem('salle_guide_turris-invicta', JSON.stringify({ main: 1, match: 1 })); } catch (e) { /* none */ } });
  if (init) await page.addInitScript(init);
  await page.goto(base);
  await page.waitForFunction(() => window.__turris);
  return { ctx, page };
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(outDir, name + '.png') }); };
const key = async (page, k, ms = 60) => { await page.keyboard.down(k); await page.waitForTimeout(ms); await page.keyboard.up(k); await page.waitForTimeout(40); };
const state = (page) => page.evaluate(() => window.__turris.game.state);
const click = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

// A fake pad driven by window.__pad, to try the gamepad without hardware
const padInit = () => {
  window.__pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [{ connected: true, index: 0, id: 'Xbox 360 Controller', mapping: 'standard', buttons: window.__pad.buttons, axes: window.__pad.axes }];
};

console.log('== Intégrité des fichiers ==');
{
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check(html.trim().endsWith('</html>'), 'index.html se termine par </html>');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  check(scripts.every((s) => fs.existsSync(path.join(root, s))), scripts.length + ' scripts, tous présents');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  check(scripts.every((s) => sw.includes("'" + s + "'")), 'sw.js met tous les scripts en cache');
  check(fs.existsSync(path.join(root, 'img/partage.jpg')), 'img/partage.jpg présent');
  const dash = /[—–]/.test(html + scripts.map((s) => s.endsWith('socle.js') ? '' : fs.readFileSync(path.join(root, s), 'utf8')).join(''));
  check(!dash, 'aucun tiret long dans les textes');
}

console.log('== Bulles du guide (première visite) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 }, null, true);
  await click(page, '[data-action="guide"]');
  await page.waitForTimeout(400);
  check(await page.evaluate(() => window.Salle.isOpen()), 'le bouton « Comment jouer » ouvre les bulles');
  await shot(page, 'guide');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.__turris.openSetup('adventure-solo'); });
  await click(page, '#btn-setup-start');
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.Salle.isOpen()) && (await state(page)) === 'paused', 'les bulles de la première partie s’ouvrent et mettent le jeu en pause');
  await shot(page, 'guide-partie');
  for (let i = 0; i < 6 && await page.evaluate(() => window.Salle.isOpen()); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  check((await state(page)) === 'playing', 'le jeu reprend à la fermeture des bulles');
  await ctx.close();
}

console.log('== Écrans et menus ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  check((await state(page)) === 'title', 'l’écran titre s’affiche');
  check(await page.evaluate(() => document.body.innerText.toLowerCase().includes('simili de towerfall ascension')), 'la mention « Simili de TowerFall Ascension » est visible');
  await shot(page, 'titre');
  for (const mode of ['adventure-solo', 'adventure-ai', 'adventure-coop', 'versus-ai', 'versus-2p']) {
    await page.evaluate((m) => window.__turris.openSetup(m), mode);
    await page.waitForTimeout(100);
    check((await state(page)) === 'setup', 'préparation : ' + mode);
    await shot(page, 'setup-' + mode);
  }
  await page.evaluate(() => { window.__turris.save.gold = 2000; window.__turris.openShop(); });
  await page.waitForTimeout(150);
  await shot(page, 'armurerie');
  for (const tab of ['chars', 'outfits', 'upgrades']) {
    await click(page, '.shop-tab-btn[data-tab="' + tab + '"]');
    const n = await page.evaluate(() => document.querySelectorAll('#shop-items-container button').length);
    check(n > 0, 'armurerie, onglet ' + tab + ' : ' + n + ' boutons');
  }
  const before = await page.evaluate(() => window.__turris.save.gold);
  await click(page, '.shop-tab-btn[data-tab="chars"]');
  await click(page, '#shop-items-container button:not(:disabled)');
  const after = await page.evaluate(() => window.__turris.save.gold);
  check(after < before, 'un achat à l’armurerie retire des écus (' + before + ' vers ' + after + ')');
  await click(page, '#btn-reset-save');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.Salle.isOpen()), 'effacer la sauvegarde demande confirmation');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check(await page.evaluate(() => window.__turris.save.gold) === after, 'refuser la confirmation garde la sauvegarde');
  await click(page, '#btn-shop-back');
  await click(page, '[data-action="open-controls"]');
  check((await state(page)) === 'controls', 'écran des commandes');
  await shot(page, 'commandes');
  await click(page, '#btn-controls-back');
  // Pause menu from the title screen
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.Salle.isOpen()), 'Échap ouvre le menu Pause commun');
  await shot(page, 'pause');
  await page.keyboard.press('Escape');
  // Save persistence across a reload
  await page.evaluate(() => { window.__turris.save.gold = 777; });
  await page.evaluate(() => { persistSave(); });
  await page.reload();
  await page.waitForFunction(() => window.__turris);
  check(await page.evaluate(() => window.__turris.save.gold) === 777, 'la sauvegarde survit au rechargement');
  await ctx.close();
}

console.log('== Aventure au clavier (solo) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() => { window.__turris.openSetup('adventure-solo'); });
  await click(page, '#btn-setup-start');
  await page.waitForTimeout(300);
  check((await state(page)) === 'playing', 'la partie solo démarre');
  const q0 = await page.evaluate(() => window.__turris.game.players[0].quiver.length);
  check(q0 === 4, 'carquois de Marcus : ' + q0 + ' flèches (3 + 1)');
  const x0 = await page.evaluate(() => window.__turris.game.players[0].x);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(500); await page.keyboard.up('KeyD');
  const x1 = await page.evaluate(() => window.__turris.game.players[0].x);
  check(Math.abs(x1 - x0) > 40, 'D fait avancer l’archer (' + Math.round(x0) + ' vers ' + Math.round(x1) + ')');
  await page.keyboard.down('Space'); await page.waitForTimeout(120);
  check(await page.evaluate(() => window.__turris.game.players[0].vy < 0 || !window.__turris.game.players[0].onGround), 'Espace fait sauter');
  await page.keyboard.up('Space');
  await page.waitForTimeout(700);
  await page.keyboard.down('KeyE'); await page.waitForTimeout(250); await page.keyboard.up('KeyE');
  await page.waitForTimeout(80);
  check(await page.evaluate(() => window.__turris.game.arrows.length > 0 || window.__turris.game.players[0].quiver.length < 4), 'E puis relâcher tire une flèche');
  await key(page, 'ShiftLeft');
  await shot(page, 'jeu-solo');
  // Pause in play
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check((await state(page)) === 'paused' && await page.evaluate(() => window.Salle.isOpen()), 'Échap en jeu : pause et menu commun');
  const t0 = await page.evaluate(() => window.__turris.game.time);
  await page.waitForTimeout(400);
  check(await page.evaluate((t) => window.__turris.game.time === t, t0), 'le temps de jeu est gelé pendant la pause');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await state(page)) === 'playing', 'la partie reprend');
  await ctx.close();
}

console.log('== Difficulté à trois niveaux ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  // Go through the real menu: Pause, then the difficulty row, cycled with the right arrow
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  for (let k = 0; k < 10; k++) {
    const label = await page.evaluate(() => (document.querySelector('.sj-on') || {}).textContent || '');
    if (/Difficult/.test(label)) break;
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40);
  }
  const seen = [];
  for (let i = 0; i < 3; i++) {
    seen.push(await page.evaluate(() => window.Salle.difficulty() + ':' + getDiffMult().lives));
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
  }
  check(new Set(seen).size === 3 && seen.some((s) => s.startsWith('facile:6')) && seen.some((s) => s.startsWith('difficile:2')), 'la difficulté du menu change les vies communes : ' + seen.join(', '));
  await ctx.close();
}

console.log('== Aventure à deux en coopération (clavier) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() => { window.__turris.openSetup('adventure-coop'); });
  await click(page, '#btn-setup-start');
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__turris.game.players.length) === 2, 'deux archers en coopération');
  const p2x0 = await page.evaluate(() => window.__turris.game.players[1].x);
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(500); await page.keyboard.up('ArrowLeft');
  const p2x1 = await page.evaluate(() => window.__turris.game.players[1].x);
  check(Math.abs(p2x1 - p2x0) > 30, 'les flèches pilotent le joueur 2 (' + Math.round(p2x0) + ' vers ' + Math.round(p2x1) + ')');
  const p1x = await page.evaluate(() => window.__turris.game.players[0].x);
  check(Math.abs(p1x - (await page.evaluate(() => window.__turris.game.spawns.p1.x))) < 5, 'les flèches ne bougent pas le joueur 1 en coopération');
  await shot(page, 'coop');
  await ctx.close();
}

console.log('== Manette simulée ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 }, padInit);
  await page.evaluate(() => { window.__turris.openSetup('adventure-solo'); });
  // menus with the pad: down + A on the start button is already focused
  await page.evaluate(() => { window.__pad.axes[1] = 1; }); await page.waitForTimeout(150); await page.evaluate(() => { window.__pad.axes[1] = 0; }); await page.waitForTimeout(250);
  await page.evaluate(() => { window.__turris.launchConfiguredMatch(); });
  await page.waitForTimeout(300);
  const x0 = await page.evaluate(() => window.__turris.game.players[0].x);
  await page.evaluate(() => { window.__pad.axes[0] = 1; });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__pad.axes[0] = 0; });
  const x1 = await page.evaluate(() => window.__turris.game.players[0].x);
  check(Math.abs(x1 - x0) > 40, 'le stick fait avancer l’archer (' + Math.round(x0) + ' vers ' + Math.round(x1) + ')');
  await page.evaluate(() => { window.__pad.buttons[0].pressed = true; });
  await page.waitForTimeout(120);
  const jumped = await page.evaluate(() => !window.__turris.game.players[0].onGround);
  await page.evaluate(() => { window.__pad.buttons[0].pressed = false; });
  check(jumped, 'le bouton A fait sauter');
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__pad.buttons[2].pressed = true; });
  await page.waitForTimeout(250);
  await page.evaluate(() => { window.__pad.buttons[2].pressed = false; });
  await page.waitForTimeout(80);
  check(await page.evaluate(() => window.__turris.game.arrows.length > 0 || window.__turris.game.players[0].quiver.length < 4), 'le bouton X tire');
  await page.evaluate(() => { window.__pad.buttons[9].pressed = true; });
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.__pad.buttons[9].pressed = false; });
  await page.waitForTimeout(150);
  check(await page.evaluate(() => window.Salle.isOpen()) && (await state(page)) === 'paused', 'Start ouvre le menu Pause commun');
  await page.evaluate(() => { window.__pad.buttons[9].pressed = true; });
  await page.waitForTimeout(150);
  await page.evaluate(() => { window.__pad.buttons[9].pressed = false; });
  await page.waitForTimeout(300);
  check((await state(page)) === 'playing', 'Start referme le menu et reprend la partie');
  await shot(page, 'manette');
  await ctx.close();
}

console.log('== Manettes virtuelles du Steam Deck ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 }, () => {
    const mk = (index, id) => ({ connected: true, index, id, mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] });
    navigator.getGamepads = () => [mk(0, 'Steam Virtual Gamepad (STANDARD GAMEPAD)'), mk(1, 'Steam Deck Controller (STANDARD GAMEPAD)'), mk(2, 'Steam Virtual Gamepad (STANDARD GAMEPAD)')];
  });
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.getElementById('hud-pads').textContent) === '1', 'une seule manette comptée parmi trois, les virtuelles écartées');
  await ctx.close();
}

console.log('== Parties entières jouées par l’IA ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  for (const mode of ['adventure-ai', 'adventure-coop']) {
    const r = await page.evaluate((m) => {
      const t = window.__turris;
      t.openSetup(m);
      t.launchConfiguredMatch();
      const g = t.game;
      g.players.forEach((p) => { p.isAI = true; });
      const out = [];
      const t0 = Date.now();
      let frames = 0;
      let stuck = 0;
      for (let stage = 0; stage < 10 && Date.now() - t0 < 150000; stage++) {
        let tries = 0;
        let cleared = false;
        while (!cleared && tries < 3 && Date.now() - t0 < 150000) {
          let f = 0;
          let lastEnemies = g.enemies.length, quiet = 0, maxQuiet = 0;
          while (g.state === 'playing' && f < 60 * 420) {
            updateGame(1 / 60, { p1: NO_INPUT, p2: NO_INPUT });
            f++;
            if (g.enemies.length !== lastEnemies) { lastEnemies = g.enemies.length; quiet = 0; } else { quiet++; maxQuiet = Math.max(maxQuiet, quiet); }
            if (g.players.every((p) => !p.alive) && g.sharedLives === 0) break;
          }
          frames += f;
          if (maxQuiet > 60 * 150) stuck++;
          if (g.state === 'end') {
            cleared = document.getElementById('end-title').textContent.startsWith('Victoire');
            tries++;
            if (!cleared || stage < 9) document.getElementById('btn-end-next').click();
            if (!cleared) { g.players.forEach((p) => { p.isAI = true; }); }
            else { g.players.forEach((p) => { p.isAI = true; }); }
          } else { out.push({ stage: stage + 1, state: g.state, frames: f, enemies: g.enemies.length }); break; }
        }
        out.push({ stage: stage + 1, cleared, tries });
        if (!cleared) break;
        if (stage === 9) g.state = 'title';
      }
      g.state = 'title';
      return { out, frames, stuck, gold: t.save.gold };
    }, mode);
    const cleared = r.out.filter((o) => o.cleared).length;
    check(cleared >= 4 && r.stuck === 0, mode + ' : ' + cleared + ' étapes passées par l’IA, ' + r.frames + ' images simulées, ' + r.stuck + ' blocage(s), écus ' + r.gold + ' (' + JSON.stringify(r.out.map((o) => o.stage + (o.cleared ? 'V' : o.state ? '?' : 'D'))) + ')');
  }
  await ctx.close();
}

console.log('== Duels entiers, six variantes ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  const variants = ['infiniteArrows', 'startShield', 'lowGravity', 'triggerCorpses', 'fastArrows', 'allBomb'];
  for (const v of [null, ...variants]) {
    const r = await page.evaluate((variant) => {
      const t = window.__turris;
      t.openSetup('versus-ai');
      const g = t.game;
      Object.keys(g.variants).forEach((k) => { g.variants[k] = k === variant; });
      t.launchConfiguredMatch();
      g.players.forEach((p) => { p.isAI = true; });
      const t0 = Date.now();
      let f = 0;
      let arenas = 0, lastArena = g.stageIndex, longest = 0, since = 0;
      // Two AI archers dodge almost everything, so a duel may last: it must either end or keep turning over rounds
      while (g.state === 'playing' && f < 60 * 60 * 15 && Date.now() - t0 < 40000) {
        updateGame(1 / 60, { p1: NO_INPUT, p2: NO_INPUT });
        f++; since++;
        if (g.stageIndex !== lastArena) { lastArena = g.stageIndex; arenas++; longest = Math.max(longest, since); since = 0; }
      }
      const res = { state: g.state, score: g.roundScore.slice(), minutes: (f / 3600).toFixed(1), arenas, longest: Math.round(longest / 60) };
      g.state = 'title';
      return res;
    }, v);
    check(r.state === 'end' || (r.arenas >= 6 && r.longest <= 130), 'duel ' + (v || 'de base') + ' : ' + (r.state === 'end' ? 'terminé' : 'manches qui tournent, pas de blocage') + ', score ' + r.score.join('-') + ', ' + r.minutes + ' min simulées, ' + r.arenas + ' arènes, manche la plus longue ' + r.longest + ' s');
  }
  // rematch button works
  const again = await page.evaluate(() => {
    const t = window.__turris; t.openSetup('versus-ai'); t.launchConfiguredMatch(); const g = t.game;
    g.players.forEach((p) => { p.isAI = true; });
    let f = 0; while (g.state === 'playing' && f < 60 * 60 * 25) { updateGame(1 / 60, { p1: NO_INPUT, p2: NO_INPUT }); f++; }
    document.getElementById('btn-end-next').click();
    return { state: g.state, score: g.roundScore.slice(), alive: g.players.every((p) => p.alive) };
  });
  check(again.state === 'playing' && again.score.join() === '0,0' && again.alive, 'la revanche relance un duel à 0 – 0');
  await ctx.close();
}

console.log('== Fluidité en temps réel (boss final, deux IA) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() => {
    const t = window.__turris; t.save.maxStageReached = 10; t.openSetup('adventure-ai');
    window.__turris.game.mode = 'adventure-ai';
    window.__start = 9;
  });
  await page.evaluate(() => { selectedStartStageIdx = 9; window.__turris.launchConfiguredMatch(); window.__turris.game.players.forEach((p) => { p.isAI = true; }); });
  const r = await page.evaluate(() => new Promise((resolve) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    function f(now) { gaps.push(now - last); last = now; if (now - t0 < 15000) requestAnimationFrame(f); else resolve({ max: Math.max(...gaps), mean: gaps.reduce((a, b) => a + b, 0) / gaps.length, n: gaps.length, state: window.__turris.game.state }); }
    requestAnimationFrame(f);
  }));
  await shot(page, 'boss');
  check(r.max < 250, 'plus long intervalle entre deux images : ' + Math.round(r.max) + ' ms (moyenne ' + r.mean.toFixed(1) + ' ms, ' + r.n + ' images, état ' + r.state + ')');
  await ctx.close();
}

console.log('== Petits écrans ==');
for (const [w, h] of [[1024, 768], [1280, 800], [740, 360]]) {
  const { ctx, page } = await open({ width: w, height: h });
  const size = await page.evaluate(() => { const c = document.getElementById('game-canvas').getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)]; });
  check(size[0] > 300 && size[1] > 220 && size[0] <= w && size[1] <= h, w + 'x' + h + ' : le canevas tient dans la fenêtre (' + size.join(' x ') + ')');
  await shot(page, 'ecran-' + w);
  await ctx.close();
}

await browser.close();
server.close();
console.log('== Erreurs de la console ==');
check(errors.length === 0, errors.length ? errors.slice(0, 6).join('\n    ') : 'aucune erreur');
console.log(failed ? 'ECHEC (' + failed + ')' : 'Tout est bon');
process.exit(failed ? 1 : 0);
