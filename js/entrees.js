"use strict";

/* =========================================================================
   5. GESTION DES ENTRÉES (CLAVIER + MANETTES STEAM DECK / PC)
   ========================================================================= */
const keysDown = new Set();
const keysJustPressed = new Set();
let prevPadButtons = [[], []];
const NO_INPUT = { moveX: 0, moveY: 0, jumpHeld: false, jumpPressed: false, shootHeld: false, dodgePressed: false };

window.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
    e.preventDefault();
  }
  if (!keysDown.has(e.code)) {
    keysJustPressed.add(e.code);
  }
  keysDown.add(e.code);

  if (e.code === "KeyF") {
    toggleFullscreen();
  }
  if (e.code.startsWith("Arrow") && game.state !== "playing" && game.state !== "paused" && !(window.Salle && window.Salle.isOpen())) {
    moveMenuFocus(e.code === "ArrowUp" || e.code === "ArrowLeft" ? -1 : 1);
  }
});

window.addEventListener("keyup", (e) => {
  keysDown.delete(e.code);
});

function getConnectedGamepads() {
  if (!navigator.getGamepads) return [];
  const raw = Array.from(navigator.getGamepads());
  const real = raw.filter((p) => p && p.connected);
  // The Steam Deck also exposes virtual pads (Steam Input): keep the real ones when there are some
  const physical = real.filter((p) => !/virtual/i.test(p.id || ""));
  return physical.length ? physical : real.slice(0, 1);
}

function pollInputs() {
  const pads = getConnectedGamepads();
  document.getElementById("hud-pads").textContent = String(pads.length);
  if (window.Salle && window.Salle.isOpen()) {
    // keep the button memory current so a press that closed the menu is not replayed
    pads.forEach((pad, idx) => { prevPadButtons[idx] = pad.buttons.map((b) => b.pressed); });
    keysJustPressed.clear();
    return { p1: NO_INPUT, p2: NO_INPUT };
  }

  const soloMode = game.mode === "adventure-solo" || game.mode === "versus-ai";

  // Lecture Joueur 1 (Clavier ZQSD + Flèches si solo + Manette 0)
  const p1Pad = pads[0] || null;
  const p1Input = buildPlayerInput(1, soloMode, p1Pad, 0);

  // Lecture Joueur 2 (Clavier Flèches + Manette 1 si 2 joueurs)
  const p2Pad = pads[1] || null;
  const p2Input = buildPlayerInput(2, false, p2Pad, 1);

  // Start (pause) is handled by the common menu (socle.js)

  // Navigation menus à la manette si un overlay est ouvert
  if (game.state !== "playing" && game.state !== "paused" && p1Pad && !(window.Salle && window.Salle.isOpen())) {
    handleMenuGamepadNav(p1Pad);
  }

  // Sauvegarde état boutons manettes
  pads.forEach((pad, idx) => {
    prevPadButtons[idx] = pad.buttons.map((b) => b.pressed);
  });

  keysJustPressed.clear();
  return { p1: p1Input, p2: p2Input };
}

function buildPlayerInput(playerNum, allowArrowsForP1, pad, padIdx) {
  let moveX = 0;
  let moveY = 0;
  let jumpHeld = false;
  let jumpPressed = false;
  let shootHeld = false;
  let shootReleased = false;
  let dodgePressed = false;

  if (playerNum === 1) {
    if (keysDown.has("KeyA") || keysDown.has("KeyQ") || (allowArrowsForP1 && keysDown.has("ArrowLeft"))) moveX -= 1;
    if (keysDown.has("KeyD") || (allowArrowsForP1 && keysDown.has("ArrowRight"))) moveX += 1;
    if (keysDown.has("KeyW") || keysDown.has("KeyZ") || (allowArrowsForP1 && keysDown.has("ArrowUp"))) moveY -= 1;
    if (keysDown.has("KeyS") || (allowArrowsForP1 && keysDown.has("ArrowDown"))) moveY += 1;

    jumpHeld = keysDown.has("Space");
    jumpPressed = keysJustPressed.has("Space");

    shootHeld = keysDown.has("KeyE") || keysDown.has("KeyG");
    dodgePressed = keysJustPressed.has("ShiftLeft") || keysJustPressed.has("KeyR");
  } else {
    if (keysDown.has("ArrowLeft")) moveX -= 1;
    if (keysDown.has("ArrowRight")) moveX += 1;
    if (keysDown.has("ArrowUp")) moveY -= 1;
    if (keysDown.has("ArrowDown")) moveY += 1;

    jumpHeld = keysDown.has("Enter") || keysDown.has("KeyM");
    jumpPressed = keysJustPressed.has("Enter") || keysJustPressed.has("KeyM");

    shootHeld = keysDown.has("KeyK") || keysDown.has("ControlRight");
    dodgePressed = keysJustPressed.has("KeyL") || keysJustPressed.has("Numpad0");
  }

  if (pad) {
    const axX = pad.axes[0] || 0;
    const axY = pad.axes[1] || 0;
    if (Math.abs(axX) > 0.28) moveX = axX > 0 ? 1 : -1;
    if (Math.abs(axY) > 0.28) moveY = axY > 0 ? 1 : -1;
    if (pad.buttons[14]?.pressed) moveX = -1;
    if (pad.buttons[15]?.pressed) moveX = 1;
    if (pad.buttons[12]?.pressed) moveY = -1;
    if (pad.buttons[13]?.pressed) moveY = 1;

    const prev = prevPadButtons[padIdx] || [];
    const btnA = !!pad.buttons[0]?.pressed;
    const btnX = !!pad.buttons[2]?.pressed || !!pad.buttons[7]?.pressed;
    const btnB = !!pad.buttons[1]?.pressed || !!pad.buttons[4]?.pressed || !!pad.buttons[5]?.pressed;

    if (btnA) jumpHeld = true;
    if (btnA && !prev[0]) jumpPressed = true;
    if (btnX) shootHeld = true;
    if (btnB && !(prev[1] || prev[4] || prev[5])) dodgePressed = true;
  }

  return { moveX, moveY, jumpHeld, jumpPressed, shootHeld, dodgePressed };
}

let lastMenuNavTime = 0;
function handleMenuGamepadNav(pad) {
  const now = performance.now();
  if (now - lastMenuNavTime < 180) return;

  const visibleOverlay = document.querySelector(".overlay:not(.hidden)");
  if (!visibleOverlay) return;

  const focusables = Array.from(visibleOverlay.querySelectorAll("button:not(:disabled)"));
  if (!focusables.length) return;

  let idx = focusables.findIndex((el) => el.classList.contains("focused"));
  if (idx === -1) idx = 0;

  const up = pad.buttons[12]?.pressed || (pad.axes[1] || 0) < -0.5;
  const down = pad.buttons[13]?.pressed || (pad.axes[1] || 0) > 0.5;
  const left = pad.buttons[14]?.pressed || (pad.axes[0] || 0) < -0.5;
  const right = pad.buttons[15]?.pressed || (pad.axes[0] || 0) > 0.5;
  const confirm = pad.buttons[0]?.pressed && !(prevPadButtons[0]?.[0]);

  if (up || left) {
    focusables[idx].classList.remove("focused");
    idx = (idx - 1 + focusables.length) % focusables.length;
    focusables[idx].classList.add("focused");
    lastMenuNavTime = now;
  } else if (down || right) {
    focusables[idx].classList.remove("focused");
    idx = (idx + 1) % focusables.length;
    focusables[idx].classList.add("focused");
    lastMenuNavTime = now;
  } else if (confirm) {
    focusables[idx].click();
    lastMenuNavTime = now;
  }
}
