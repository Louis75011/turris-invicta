"use strict";

/*
 * Touch controls common to the games of the hall (Cursus Honorum, Turris Invicta).
 * Source of truth: jeux/tactile.js, copied to js/tactile.js in each game (like socle.js).
 *
 * On a touch screen it shows a sliding cross (8 directions with one thumb) on the left and the action
 * buttons on the right. The games keep reading the keyboard: every touch is turned into the same
 * keydown / keyup events, so nothing else changes in the game code.
 *   - Phone held upright: the game stays at the top, the controls fill a band at the bottom.
 *   - Phone held sideways (or tablet): the controls float over the corners, translucent.
 *   - Hidden when a gamepad is connected (until the screen is touched again) and when active() says so.
 *
 *   window.Tactile.init({
 *     keys:    { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS' },      // the cross
 *     buttons: [ { id: 'a', label: 'SAUT', code: 'Space' }, ... ],  // a: big, b: left of a, c: above a
 *     active:  () => true,        // optional: false hides the controls (menus drawn in the page)
 *     hud:     () => 'text'       // optional: one line shown above the controls
 *   });
 */
(function () {
  const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
  let cfg = null;
  let root = null, hudEl = null, tipEl = null, padEl = null;
  let on = false, padPresent = false, touched = false;
  const held = new Map();          // key code -> number of fingers holding it
  const padKeys = new Set();       // codes currently held by the cross

  function fire(code, down) {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: code, key: code, bubbles: true, cancelable: true }));
  }
  function press(code) {
    const n = held.get(code) || 0;
    held.set(code, n + 1);
    if (!n) fire(code, true);
  }
  function release(code) {
    const n = held.get(code) || 0;
    if (n <= 1) { held.delete(code); if (n) fire(code, false); } else held.set(code, n - 1);
  }
  function releaseAll() {
    Array.from(held.keys()).forEach((c) => fire(c, false));
    held.clear(); padKeys.clear();
    if (root) root.querySelectorAll('.on').forEach((el) => el.classList.remove('on'));
  }

  const CSS = [
    '#tact{position:fixed;left:0;right:0;bottom:0;z-index:2147481000;display:none;pointer-events:none;color:#f6e7b4;font-family:system-ui,"Segoe UI",Roboto,sans-serif;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none}',
    'body.tact-on #tact{display:flex}',
    '#tact *{-webkit-tap-highlight-color:transparent;touch-action:none}',
    '#tact .t-zone{display:flex;justify-content:space-between;align-items:flex-end;width:100%;padding:0 14px calc(12px + env(safe-area-inset-bottom)) 14px;gap:10px}',
    '#tact .t-pad{position:relative;width:var(--pad);height:var(--pad);border-radius:50%;background:rgba(21,22,43,.78);border:2px solid #d9a441;pointer-events:auto;flex:none}',
    '#tact .t-pad i{position:absolute;font-style:normal;font-size:calc(var(--pad) * .2);color:#d9a441;line-height:1;transition:color .06s}',
    '#tact .t-pad i.on{color:#fff6cf;text-shadow:0 0 10px #f6c453}',
    '#tact .t-pad .u{left:50%;top:9%;transform:translateX(-50%)}',
    '#tact .t-pad .d{left:50%;bottom:9%;transform:translateX(-50%)}',
    '#tact .t-pad .l{left:9%;top:50%;transform:translateY(-50%)}',
    '#tact .t-pad .r{right:9%;top:50%;transform:translateY(-50%)}',
    '#tact .t-pad b{position:absolute;left:50%;top:50%;width:34%;height:34%;margin:-17% 0 0 -17%;border-radius:50%;background:rgba(246,196,83,.16);border:1px solid rgba(246,196,83,.5);transition:transform .04s}',
    '#tact .t-btns{display:grid;grid-template-columns:repeat(2,var(--btn));grid-auto-rows:var(--btn);gap:10px;flex:none}',
    '#tact .t-b{pointer-events:auto;border-radius:50%;border:2px solid #d9a441;background:rgba(21,22,43,.82);color:#f6c453;font:700 calc(var(--btn) * .18)/1 system-ui,sans-serif;letter-spacing:.02em;display:flex;align-items:center;justify-content:center;padding:0}',
    '#tact .t-b.big{background:rgba(120,78,12,.86);color:#fff3c9}',
    '#tact .t-b.on{background:#f6c453;color:#1a1408;box-shadow:0 0 14px rgba(246,196,83,.7)}',
    '#tact .t-hud{position:absolute;left:0;right:0;text-align:center;font-size:12px;letter-spacing:.03em;pointer-events:none;text-shadow:0 1px 3px #000}',
    '#tact .t-tip{position:absolute;left:0;right:0;text-align:center;font-size:11px;color:#b9b2d6;pointer-events:none;display:none}',
    '#tact-fs{position:fixed;top:8px;right:8px;z-index:2147481500;width:38px;height:38px;border-radius:9px;border:1px solid #d9a441;background:rgba(21,22,43,.85);color:#f6c453;font-size:17px;padding:0;display:none;align-items:center;justify-content:center}',
    'body.tact-on #tact-fs{display:flex}',
    /* Phone held upright: the game at the top, the controls in a band below */
    '@media (orientation:portrait){',
    ':root{--pad:min(168px,44vw);--btn:min(74px,20vw);--tact-h:calc(var(--pad) + 92px)}',
    'body.tact-on{height:calc(100vh - var(--tact-h)) !important;height:calc(100dvh - var(--tact-h)) !important}',
    'body.tact-on #app-frame{max-height:none !important}',
    '#tact{height:var(--tact-h);background:linear-gradient(180deg,rgba(6,6,14,0),#07070f 22%);align-items:flex-end}',
    '#tact .t-hud{top:12px}',
    '#tact .t-tip{display:block;top:32px}',
    '}',
    /* Sideways: the controls float over the corners */
    '@media (orientation:landscape){',
    ':root{--pad:min(160px,40vh);--btn:min(70px,19vh)}',
    '#tact{top:0;align-items:flex-end}',
    '#tact .t-pad,#tact .t-b{opacity:.62}',
    '#tact .t-hud{top:6px;left:60px;right:60px;font-size:11px;opacity:.85}',
    '}'
  ].join('\n');

  function build() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    root = document.createElement('div');
    root.id = 'tact';
    root.setAttribute('aria-hidden', 'true');

    hudEl = document.createElement('div'); hudEl.className = 't-hud';
    tipEl = document.createElement('div'); tipEl.className = 't-tip';
    tipEl.textContent = 'Astuce : tournez le téléphone en paysage pour une vue plus grande.';

    const zone = document.createElement('div'); zone.className = 't-zone';

    padEl = document.createElement('div'); padEl.className = 't-pad';
    padEl.innerHTML = '<i class="u">▲</i><i class="d">▼</i><i class="l">◀</i><i class="r">▶</i><b></b>';
    zone.appendChild(padEl);

    const btns = document.createElement('div'); btns.className = 't-btns';
    const place = { a: 'grid-area:2/2', b: 'grid-area:2/1', c: 'grid-area:1/2' };
    (cfg.buttons || []).forEach((def) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 't-b' + (def.id === 'a' ? ' big' : '');
      el.textContent = def.label;
      if (def.label.length > 5) el.style.fontSize = 'calc(var(--btn) * .145)';
      el.setAttribute('style', place[def.id] || '');
      bindButton(el, def.code);
      btns.appendChild(el);
    });
    zone.appendChild(btns);

    root.appendChild(hudEl); root.appendChild(tipEl); root.appendChild(zone);
    document.body.appendChild(root);
    bindPad();

    const fs = document.createElement('button');
    fs.id = 'tact-fs'; fs.type = 'button';
    fs.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 7V2h5M16 7V2h-5M2 11v5h5M16 11v5h-5"/></svg>';
    fs.setAttribute('aria-label', 'Plein écran en paysage');
    fs.addEventListener('click', toggleFullscreen);
    ['pointerdown', 'mousedown', 'touchstart'].forEach((t) => fs.addEventListener(t, (e) => e.stopPropagation()));
    document.body.appendChild(fs);
  }

  function toggleFullscreen() {
    const d = document;
    if (d.fullscreenElement) { (d.exitFullscreen || function () {}).call(d); return; }
    const el = d.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    Promise.resolve(req.call(el)).then(() => {
      if (window.screen && screen.orientation && screen.orientation.lock) return screen.orientation.lock('landscape');
    }).catch(() => {});
  }

  function bindButton(el, code) {
    let down = false;
    const up = () => { if (!down) return; down = false; el.classList.remove('on'); release(code); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      touched = true; padPresent = false; refresh();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
      if (down) return;
      down = true; el.classList.add('on'); press(code);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, up));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // The cross: one thumb slides over it, the direction follows the position (8 directions).
  function bindPad() {
    const keys = cfg.keys;
    const arrows = { l: padEl.querySelector('.l'), r: padEl.querySelector('.r'), u: padEl.querySelector('.u'), d: padEl.querySelector('.d') };
    const knob = padEl.querySelector('b');
    let id = null;
    function apply(want) {
      Object.keys(arrows).forEach((k) => {
        const code = keys[k];
        const has = padKeys.has(code);
        if (want[k] && !has) { padKeys.add(code); press(code); }
        if (!want[k] && has) { padKeys.delete(code); release(code); }
        arrows[k].classList.toggle('on', !!want[k]);
      });
    }
    function move(e) {
      const r = padEl.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const t = 0.3;
      apply({ l: dx < -t, r: dx > t, u: dy < -t, d: dy > t });
      const len = Math.hypot(dx, dy) || 1, k = Math.min(1, len) * 0.32 / len;
      knob.style.transform = 'translate(' + (dx * k * r.width) + 'px,' + (dy * k * r.height) + 'px)';
    }
    function end(e) {
      if (id === null || (e && e.pointerId !== id)) return;
      id = null; apply({}); knob.style.transform = '';
    }
    padEl.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      touched = true; padPresent = false; refresh();
      if (id !== null) return;
      id = e.pointerId;
      try { padEl.setPointerCapture(id); } catch (err) { /* fine */ }
      move(e);
    });
    padEl.addEventListener('pointermove', (e) => { if (e.pointerId === id) { e.preventDefault(); move(e); } });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => padEl.addEventListener(t, end));
    padEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function refresh() {
    if (!cfg) return;
    const want = mq('(pointer: coarse)') && !padPresent && (!cfg.active || cfg.active());
    if (want === on) return;
    on = want;
    document.body.classList.toggle('tact-on', on);
    if (!on) releaseAll();
    // the game refits its canvas to the room left by the controls
    window.dispatchEvent(new Event('resize'));
  }

  function tick() {
    refresh();
    if (on && hudEl && cfg.hud) {
      let t = '';
      try { t = cfg.hud() || ''; } catch (e) { t = ''; }
      if (hudEl.textContent !== t) hudEl.textContent = t;
    }
  }

  window.Tactile = {
    init(options) {
      if (cfg) return;
      cfg = options;
      const start = () => {
        build();
        window.addEventListener('gamepadconnected', () => { if (!touched) { padPresent = true; refresh(); } });
        window.addEventListener('gamepaddisconnected', () => { padPresent = false; refresh(); });
        window.addEventListener('touchstart', () => { if (padPresent) { touched = true; padPresent = false; refresh(); } }, { passive: true });
        window.addEventListener('blur', releaseAll);
        document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
        window.addEventListener('orientationchange', () => setTimeout(() => window.dispatchEvent(new Event('resize')), 250));
        refresh();
        setInterval(tick, 200);
      };
      if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    },
    get on() { return on; }
  };
})();
