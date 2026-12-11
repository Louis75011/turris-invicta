"use strict";

// Redimensionnement proportionnel du Canvas 4:3
function fitCanvas() {
  const frame = document.getElementById("app-frame");
  const maxH = frame.clientHeight;
  const pillarW = window.innerWidth > 960 ? 280 : 0;
  const availW = frame.clientWidth - pillarW;
  const scale = Math.min(availW / WIDTH, maxH / HEIGHT);
  canvas.style.width = `${Math.floor(WIDTH * scale)}px`;
  canvas.style.height = `${Math.floor(HEIGHT * scale)}px`;
}
window.addEventListener("resize", fitCanvas);

// Boucle principale à pas fixe
let lastTime = performance.now();
function mainLoop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const inputs = pollInputs();
  if (game.state === "playing") {
    updateGame(dt, inputs);
  }
  renderGame();

  requestAnimationFrame(mainLoop);
}

/* =========================================================================
   MENU PAUSE COMMUN (socle.js), TUTORIEL EN BULLES
   ========================================================================= */
let pausedByMenu = false;

function guideSteps(screen) {
  const where = screen || (game.state === "playing" || game.state === "paused" ? "partie" : "titre");
  if (where === "partie") {
    return [
      { title: "Viser et tirer", text: "Maintenez E (ou X sur la manette) pour bander l'arc, orientez avec les directions, relâchez pour tirer. Le carquois n'a que 3 flèches.", at: "#hud-p1-card" },
      { title: "Sauter, esquiver", text: "Espace pour sauter, et de nouveau contre un mur pour rebondir. Maj (ou B) esquive : au bon moment, vous attrapez la flèche qui arrive." },
      { title: "Arène toroïdale", text: "Sortez par un bord, vous revenez par l'autre, comme les flèches. Sauter sur la tête d'un ennemi l'écrase.", at: "#game-canvas" },
      { title: "Flèches spéciales", text: "Les coffres livrent Feu Grégeois, Rayon Solaire, Épines, Tarière, Plume ou Foudre. Ramassez vos flèches plantées dans le décor." }
    ];
  }
  return [
    { title: "Le Rempart vous attend", text: "Aventure en 10 étapes avec deux boss, seul, avec un compagnon IA ou à deux sur le même écran.", at: "#screen-title .btn-grid" },
    { title: "Duel en arène", text: "Un contre l'ordinateur, ou deux joueurs : premier à 5 manches, avec six variantes à activer.", at: '[data-action="setup-versus-ai"]' },
    { title: "L'armurerie", text: "Les écus d'or gagnés au combat débloquent des archers, des tenues et des dotations de départ.", at: '[data-action="open-shop"]' },
    { title: "Pause et réglages", text: "Échap (ou Start) ouvre le menu : volumes, difficulté à trois niveaux, plein écran, retour à la salle de jeux." }
  ];
}

window.Salle.init({
  id: "turris-invicta",
  music: true,
  sfx: true,
  onVolume: ({ music, sfx }) => { volume.music = music; volume.sfx = sfx; },
  difficulty: true,
  onDifficulty: () => { updateHud(); },
  controls: [
    ["Déplacement, visée", "ZQSD, WASD ou flèches (solo)", "Stick gauche ou croix"],
    ["Sauter, saut mural", "Espace", "A"],
    ["Bander l'arc, tirer", "E ou G (relâcher pour tirer)", "X ou gâchette droite"],
    ["Esquive, capture de flèche", "Maj gauche ou R", "B ou gâchettes"],
    ["Joueur 2", "Flèches, Entrée, K, L", "Seconde manette"],
    ["Plein écran", "F", ""],
    ["Sur téléphone ou tablette", "Croix glissante à gauche (8 directions), boutons SAUT, TIR et ESQ. à droite", ""],
    ["Pause", "Échap", "Start"]
  ],
  onPause: () => {
    if (game.state === "playing") { game.state = "paused"; pausedByMenu = true; }
  },
  onResume: () => {
    if (pausedByMenu && game.state === "paused") game.state = "playing";
    pausedByMenu = false;
  },
  onTitle: () => {
    pausedByMenu = false;
    sound.stopMusic();
    game.state = "title";
    updateHud();
    showOverlay("screen-title");
  },
  canTitle: () => game.state !== "title",
  leaveWarning: "L'étape ou le duel en cours sera perdu.",
  saveKeys: [SAVE_KEY],
  records: () => [
    ["Étapes franchies", window.Salle.stat("stages")],
    ["Étape la plus haute", window.Salle.stat("stage_max") || 0],
    ["Ennemis et archers abattus", window.Salle.stat("kills")],
    ["Duels disputés", window.Salle.stat("duels")],
    ["Duels gagnés par J1", window.Salle.stat("duels_won")],
    ["Trésor", saveData.gold + " écus d'or"]
  ],
  guide: () => guideSteps(),
  button: { top: "8px", left: "8px" }
});

// Écrans tactiles : croix glissante et trois boutons, convertis en touches du joueur 1
if (window.Tactile) {
  window.Tactile.init({
    keys: { l: "KeyA", r: "KeyD", u: "KeyW", d: "KeyS" },
    buttons: [
      { id: "a", label: "SAUT", code: "Space" },
      { id: "b", label: "TIR", code: "KeyE" },
      { id: "c", label: "ESQ.", code: "ShiftLeft" }
    ],
    // only while a stage or duel is on screen: the menus are made of ordinary buttons
    active: () => game.state === "playing" || game.state === "paused",
    hud: () => {
      const p1 = game.players[0];
      const adv = game.mode.startsWith("adventure");
      const parts = [];
      if (adv) parts.push(`Étape ${(STAGES[game.stageIndex] || STAGES[0]).num}`, `Vies ${game.sharedLives}`);
      else parts.push(`Manche ${game.roundScore[0] + game.roundScore[1] + 1}`, `${game.roundScore[0]} à ${game.roundScore[1]}`);
      parts.push(`Ennemis ${game.enemies.length}`);
      if (p1) parts.push(`Flèches ${p1.quiver.length}`);
      return parts.join("  ·  ");
    }
  });
}

// Initialisation au démarrage
fitCanvas();
updateHud();
showOverlay("screen-title");
requestAnimationFrame(mainLoop);

// Hook for automated checks (outils/controle.mjs)
window.__turris = {
  get game() { return game; },
  get save() { return saveData; },
  STAGES,
  openSetup, launchConfiguredMatch, loadStage, openShop
};
