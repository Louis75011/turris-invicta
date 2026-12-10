#!/usr/bin/env node
/*
 * Takes the nine showcase pictures (1280x720) and the share banner (1200x630) of the game in an
 * invisible, silent Chromium. The game is played by its own AI, then frozen for the picture.
 * Usage: node outils/captures.mjs <dossier-de-sortie>
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || '/tmp/turris-photos';
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = 'http://localhost:' + server.address().port + '/';
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(() => {
  localStorage.setItem('salle_guide_turris-invicta', JSON.stringify({ main: 1, match: 1 }));
  localStorage.setItem('turris_invicta_save_v1', JSON.stringify({
    gold: 340, unlockedChars: ['marcus', 'jeanne', 'sebastien', 'godefroy'], unlockedOutfits: ['militia', 'imperial', 'crusader'],
    unlockedUpgrades: ['quiver_plus'], maxStageReached: 10, p1Char: 'godefroy', p1Outfit: 'crusader', p2Char: 'jeanne', p2Outfit: 'imperial'
  }));
});
await page.goto(base);
await page.waitForFunction(() => window.__turris);
const snap = async (n, el) => {
  await page.waitForTimeout(300);
  const file = path.join(outDir, n + '.png');
  if (el) await page.locator(el).screenshot({ path: file }); else await page.screenshot({ path: file });
  console.log('capture', n);
};

// A scene: the AI plays `frames` images of a stage, then the game is frozen on a still image
async function scene(mode, stage, frames, variant) {
  await page.evaluate(({ mode, stage, frames, variant }) => {
    const t = window.__turris;
    t.openSetup(mode);
    const g = t.game;
    Object.keys(g.variants).forEach((k) => { g.variants[k] = k === variant; });
    selectedStartStageIdx = stage;
    t.launchConfiguredMatch();
    if (mode.startsWith('versus')) t.loadStage(stage);
    g.players.forEach((p) => { p.isAI = true; });
    for (let i = 0; i < frames && g.state === 'playing'; i++) updateGame(1 / 60, { p1: NO_INPUT, p2: NO_INPUT });
    g.players.forEach((p, i) => { p.isAI = mode === 'adventure-solo' ? false : i === 1 && mode !== 'adventure-coop'; });
    g.state = 'paused';
    hideAllOverlays();
    updateHud();
  }, { mode, stage, frames, variant });
}

await page.evaluate(() => { window.__turris.game.state = 'title'; showOverlay('screen-title'); });
await snap(1);
await page.evaluate(() => { window.__turris.openSetup('adventure-coop'); });
await snap(2);
await scene('adventure-ai', 0, 420); await snap(3);
await scene('adventure-ai', 2, 520); await snap(4);
await scene('adventure-ai', 4, 600); await snap(5);
await scene('adventure-ai', 7, 700); await snap(6);
await scene('versus-ai', 5, 300, 'lowGravity'); await snap(7);
await page.evaluate(() => { window.__turris.game.state = 'title'; window.__turris.save.gold = 420; window.__turris.openShop(); });
await page.evaluate(() => { document.querySelector('.shop-tab-btn[data-tab="chars"]').click(); });
await snap(8);
await scene('adventure-coop', 9, 500); await snap(9);

// Share banner: a frozen boss scene on the right, the title on the left
await scene("adventure-ai", 9, 380);
await page.evaluate(() => { document.querySelectorAll('.side-pillar, .footer-version').forEach((e) => { e.style.display = 'none'; }); });
await page.waitForTimeout(300);
const art = (await page.locator('#game-canvas').screenshot()).toString('base64');
const compose = await ctx.newPage();
await compose.setViewportSize({ width: 1200, height: 630 });
await compose.setContent(`<!DOCTYPE html><html><body style="margin:0;width:1200px;height:630px;background:#050912;overflow:hidden;position:relative;font-family:'Trebuchet MS','Segoe UI',sans-serif">
  <img src="data:image/png;base64,${art}" style="position:absolute;right:0;top:0;height:630px;width:840px">
  <div style="position:absolute;inset:0;background:linear-gradient(90deg,#050912 0,#050912 28%,rgba(5,9,18,.88) 40%,rgba(5,9,18,0) 62%)"></div>
  <div style="position:absolute;left:56px;top:150px;width:520px;color:#f4ebd9">
    <div style="font-size:23px;letter-spacing:.2em;color:#e8a820;white-space:nowrap">LES ARCHERS DU REMPART</div>
    <div style="font-size:96px;line-height:.95;font-weight:900;color:#ffd166;text-shadow:0 5px 0 #7a4a08,0 10px 28px rgba(0,0,0,.7);margin:14px 0 24px">TURRIS<br>INVICTA</div>
    <div style="font-size:27px;color:#f4ebd9">Simili de TowerFall Ascension</div>
    <div style="font-size:21px;color:#8d99ae;margin-top:12px">10 étapes, 2 boss, duels et coop. Clavier ou manette.</div>
  </div>
  <div style="position:absolute;left:56px;bottom:34px;font-size:20px;color:#e8a820;letter-spacing:.12em">LA SALLE DE JEUX</div>
</body></html>`);
await compose.waitForTimeout(300);
await compose.screenshot({ path: path.join(outDir, 'partage.jpg'), type: 'jpeg', quality: 90 });
console.log('capture partage.jpg');

await browser.close(); server.close();
console.log('fini');
