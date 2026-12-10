"use strict";

/* =========================================================================
   6. MOTEUR DU JEU, ENTITÉS, PHYSIQUE TOROÏDALE ET IA
   ========================================================================= */
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const game = {
  state: "title", // title, setup, shop, controls, playing, paused, end
  mode: "adventure-solo", // adventure-solo, adventure-ai, adventure-coop, versus-ai, versus-2p
  stageIndex: 0,
  waveIndex: 0,
  sharedLives: 4,
  hitstop: 0,
  shake: 0,
  time: 0,
  roundScore: [0, 0],
  versusWinsNeeded: 5,
  variants: {
    infiniteArrows: false,
    startShield: false,
    lowGravity: false,
    triggerCorpses: false,
    fastArrows: false,
    allBomb: false
  },
  grid: [],
  players: [],
  arrows: [],
  enemies: [],
  chests: [],
  lanterns: [],
  hazards: [], // flammes, ronces
  pickups: [], // écus d'or au sol
  particles: [],
  spawns: { p1: { x: 120, y: 440 }, p2: { x: 800, y: 440 }, enemies: [], boss: { x: 480, y: 520 } },
  stageEarnedGold: 0,
  roundResetTimer: 0,
  roundClock: 0, // seconds since the round began (duels end a stalled round)
  calmClock: 0, // seconds without a kill (adventure: the foes weaken after a while)
  prevEnemyCount: 0,
  banner: null // short centred message { text, t }
};

const ROUND_LIMIT = 75; // seconds before a duel round is declared void

function wrapX(x) {
  if (x < 0) return x + WIDTH;
  if (x >= WIDTH) return x - WIDTH;
  return x;
}

function wrapY(y) {
  if (y < 0) return y + HEIGHT;
  if (y >= HEIGHT) return y - HEIGHT;
  return y;
}

function toroidDist(x1, y1, x2, y2) {
  let dx = Math.abs(x1 - x2);
  let dy = Math.abs(y1 - y2);
  if (dx > WIDTH / 2) dx = WIDTH - dx;
  if (dy > HEIGHT / 2) dy = HEIGHT - dy;
  return Math.hypot(dx, dy);
}

function getDiffMult() {
  const level = window.Salle ? window.Salle.difficulty() : "normal";
  if (level === "facile") return { lives: 6, enemyHp: 0.8, enemySpeed: 0.82 };
  if (level === "difficile") return { lives: 2, enemyHp: 1.35, enemySpeed: 1.22 };
  return { lives: 4, enemyHp: 1.0, enemySpeed: 1.0 };
}

function spawnParticles(x, y, color, count = 12, speed = 220) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.3 + Math.random() * 0.7) * speed;
    game.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 40,
      life: 0.25 + Math.random() * 0.35,
      maxLife: 0.6,
      color,
      size: 2 + Math.random() * 3.5
    });
  }
}

function addGold(amount) {
  const mult = saveData.unlockedUpgrades.includes("gold_magnet") ? 1.25 : 1.0;
  const finalAmt = Math.max(1, Math.round(amount * mult));
  saveData.gold += finalAmt;
  game.stageEarnedGold += finalAmt;
  persistSave();
  updateHud();
}

/* =========================================================================
   7. CLASSE ARCHER (JOUEUR 1, JOUEUR 2 OU COMPAGNON / RIVAL IA)
   ========================================================================= */
class Archer {
  constructor(slot, charId, outfitId, isAI = false, team = 1) {
    this.slot = slot; // 0 = J1, 1 = J2/IA
    this.char = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    this.outfit = OUTFITS.find((o) => o.id === outfitId) || OUTFITS[0];
    this.isAI = isAI;
    this.team = team;

    this.w = 24;
    this.h = 34;
    this.resetForSpawn();
  }

  resetForSpawn() {
    const sp = this.slot === 0 ? game.spawns.p1 : game.spawns.p2;
    this.x = sp.x;
    this.y = sp.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = this.slot === 0 ? 1 : -1;
    this.aimX = this.facing;
    this.aimY = 0;

    this.onGround = false;
    this.onWall = 0; // -1 gauche, 1 droite
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;

    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.airDodgeAvailable = true;

    this.drawingBow = false;
    this.chargeTime = 0;

    this.alive = true;
    this.reviveProgress = 0;
    this.invulnTimer = 1.4;

    this.shield = this.char.startShield || (game.mode.startsWith("versus") && game.variants.startShield);
    this.wings = false;
    this.boots = false;
    this.airJumps = 0;
    this.kills = 0;
    this.emptyTimer = 0;

    this.quiver = [];
    this.refillBaseQuiver();

    // États IA
    this.aiTimer = 0;
    this.aiMoveDir = 0;
    this.aiWantJump = false;
    this.aiWantShoot = false;
    this.aiBestDist = 9999;
    this.aiStuck = 0;
    this.aiDetour = 1;
    this.aiDetourTime = 0;
  }

  refillBaseQuiver() {
    this.quiver = [];
    let count = 3 + this.char.bonusArrows;
    if (saveData.unlockedUpgrades.includes("quiver_plus")) count += 1;

    for (let i = 0; i < count; i++) {
      this.quiver.push(game.mode.startsWith("versus") && game.variants.allBomb ? "bomb" : "standard");
    }
    if (saveData.unlockedUpgrades.includes("start_feather")) {
      this.quiver.push("feather");
    }
    if (saveData.unlockedUpgrades.includes("start_bomb")) {
      this.quiver.push("bomb");
    }
  }

  update(dt, input) {
    if (!this.alive) return;

    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;

    // Pilotage par IA si activé
    if (this.isAI) {
      input = this.computeAIInput(dt);
    }

    // Mise à jour direction de visée
    if (input.moveX !== 0 || input.moveY !== 0) {
      const len = Math.hypot(input.moveX, input.moveY);
      this.aimX = input.moveX / len;
      this.aimY = input.moveY / len;
      if (input.moveX !== 0) this.facing = input.moveX > 0 ? 1 : -1;
    } else {
      this.aimX = this.facing;
      this.aimY = 0;
    }

    // Esquive (Dash) et Capture de flèche
    if (input.dodgePressed && this.dodgeCooldown <= 0 && (this.onGround || this.airDodgeAvailable)) {
      this.dodgeTimer = 0.19;
      this.dodgeCooldown = 0.38;
      if (!this.onGround) this.airDodgeAvailable = false;

      const dx = input.moveX !== 0 ? input.moveX : this.facing;
      const dy = input.moveY;
      const len = Math.hypot(dx, dy) || 1;
      this.vx = (dx / len) * 560;
      this.vy = (dy / len) * 460;
      this.drawingBow = false;
      sound.sfxDodge();
      spawnParticles(this.x + this.w / 2, this.y + this.h / 2, "#ffd166", 7, 150);
    }

    // Tentative de capture de flèche pendant l'esquive
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.tryCatchArrows();
    }

    // Mouvement horizontal
    const baseSpeed = 265 * this.char.speedMult * (this.boots ? 1.25 : 1.0);
    const aimSlow = this.drawingBow ? 0.45 : 1.0;

    if (this.dodgeTimer <= 0) {
      const targetVx = input.moveX * baseSpeed * aimSlow;
      const accel = this.onGround ? 2400 : 1500;
      if (this.vx < targetVx) this.vx = Math.min(targetVx, this.vx + accel * dt);
      else if (this.vx > targetVx) this.vx = Math.max(targetVx, this.vx - accel * dt);
    }

    // Saut & Saut mural & Hyper-esquive
    if (input.jumpPressed) {
      this.jumpBuffer = 0.12;
    } else if (this.jumpBuffer > 0) {
      this.jumpBuffer -= dt;
    }

    if (this.onGround) {
      this.coyoteTimer = 0.1;
      this.airDodgeAvailable = true;
      this.airJumps = this.wings ? 2 : 0;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    if (this.jumpBuffer > 0) {
      if (this.coyoteTimer > 0) {
        // Saut normal ou Hyper-esquive si en cours de dash au sol
        const hyperBoost = this.dodgeTimer > 0 ? 1.45 : 1.0;
        this.vy = -560;
        this.vx *= hyperBoost;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.dodgeTimer = 0;
        sound.sfxJump();
        spawnParticles(this.x + this.w / 2, this.y + this.h, "#cbd5e1", 6, 110);
      } else if (this.onWall !== 0) {
        // Saut mural
        this.vy = -530;
        this.vx = -this.onWall * 340;
        this.facing = -this.onWall;
        this.jumpBuffer = 0;
        this.airDodgeAvailable = true;
        sound.sfxJump();
        spawnParticles(this.x + (this.onWall > 0 ? this.w : 0), this.y + 16, "#cbd5e1", 6, 120);
      } else if (this.airJumps > 0) {
        // Ailes d'ange
        this.vy = -500;
        this.airJumps--;
        this.jumpBuffer = 0;
        sound.sfxJump();
        spawnParticles(this.x + this.w / 2, this.y + this.h, "#fde047", 10, 140);
      }
    }

    // Gravité et glissade murale
    const grav = (game.mode.startsWith("versus") && game.variants.lowGravity) ? GRAVITY * 0.55 : GRAVITY;
    if (this.dodgeTimer <= 0) {
      this.vy += grav * dt;
      if (!input.jumpHeld && this.vy < -220) {
        this.vy += grav * 1.4 * dt; // Saut variable court
      }
      if (this.onWall !== 0 && this.vy > 140) {
        this.vy = 140; // Wall slide ralenti
      }
      if (this.vy > MAX_FALL) this.vy = MAX_FALL;
    }

    // Déplacement et collisions avec le décor (traversée vers le bas si Bas + Saut sur plateforme semi-perméable)
    const dropThrough = input.moveY > 0.5 && input.jumpPressed;
    this.moveAndCollide(dt, dropThrough);

    // Gestion de l'arc et du tir
    if (input.shootHeld) {
      if (this.quiver.length > 0 || (game.mode.startsWith("versus") && game.variants.infiniteArrows)) {
        this.drawingBow = true;
        this.chargeTime += dt;
      }
    } else if (this.drawingBow) {
      this.fireArrow();
      this.drawingBow = false;
      this.chargeTime = 0;
    }

    // Intendance du Rempart : un carquois vide trop longtemps est regarni (jamais de partie bloquée sans flèche)
    const infinite = game.mode.startsWith("versus") && game.variants.infiniteArrows;
    if (this.quiver.length === 0 && !infinite && !this.drawingBow) {
      this.emptyTimer += dt;
      if (this.emptyTimer > (game.mode.startsWith("versus") ? 12 : 8)) {
        this.emptyTimer = 0;
        this.refillBaseQuiver();
        sound.sfxCatch();
        spawnParticles(this.x + this.w / 2, this.y + this.h / 2, "#ffd166", 16, 160);
      }
    } else {
      this.emptyTimer = 0;
    }

    // Écrasement (Stomp) sur les ennemis ou joueurs adverses
    this.checkStomp();
  }

  moveAndCollide(dt, dropThrough) {
    // Axe X
    this.x = wrapX(this.x + this.vx * dt);
    this.onWall = 0;

    if (rectCollidesSolid(this.x, this.y, this.w, this.h, false)) {
      if (this.vx > 0) {
        this.x = Math.floor((this.x + this.w) / TILE) * TILE - this.w - 0.01;
        this.onWall = 1;
      } else if (this.vx < 0) {
        this.x = Math.floor(this.x / TILE + 1) * TILE + 0.01;
        this.onWall = -1;
      }
      this.vx = 0;
    }

    // Axe Y
    const prevBottom = this.y + this.h;
    this.y = wrapY(this.y + this.vy * dt);
    this.onGround = false;

    if (this.vy >= 0) {
      if (rectCollidesSolid(this.x, this.y, this.w, this.h, true, prevBottom, dropThrough)) {
        this.y = Math.floor((this.y + this.h) / TILE) * TILE - this.h - 0.01;
        this.vy = 0;
        this.onGround = true;
      }
    } else {
      if (rectCollidesSolid(this.x, this.y, this.w, this.h, false)) {
        this.y = Math.floor(this.y / TILE + 1) * TILE + 0.01;
        this.vy = 0;
      }
    }
  }

  fireArrow() {
    const inf = game.mode.startsWith("versus") && game.variants.infiniteArrows;
    if (this.quiver.length === 0 && !inf) return;

    const type = inf ? (game.variants.allBomb ? "bomb" : "standard") : this.quiver.pop();
    const speedMult = (game.mode.startsWith("versus") && game.variants.fastArrows) ? 1.4 : 1.0;
    const speed = (type === "feather" ? 960 : 760) * speedMult;

    const cx = this.x + this.w / 2 + this.aimX * 16;
    const cy = this.y + this.h / 2 - 2 + this.aimY * 16;

    game.arrows.push(new Arrow(cx, cy, this.aimX * speed, this.aimY * speed, type, this));
    sound.sfxShoot();
  }

  tryCatchArrows() {
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const radius = this.char.id === "sebastien" ? 44 : 34;

    for (const ar of game.arrows) {
      if (ar.stuck || ar.owner === this) continue;
      if (ar.owner && ar.owner.team === this.team && game.mode.startsWith("adventure")) continue;

      if (toroidDist(cx, cy, ar.x, ar.y) <= radius) {
        ar.dead = true;
        this.quiver.push(ar.type);
        this.airDodgeAvailable = true;
        this.dodgeCooldown = 0;
        game.hitstop = 0.045;
        sound.sfxCatch();
        spawnParticles(cx, cy, "#38bdf8", 14, 200);
        break;
      }
    }
  }

  checkStomp() {
    if (this.vy <= 120) return;
    const feetY = this.y + this.h;
    const cx = this.x + this.w / 2;

    // Écraser ennemis
    for (const en of game.enemies) {
      if (en.dead) continue;
      if (Math.abs(cx - (en.x + en.w / 2)) < (this.w + en.w) * 0.45 &&
          Math.abs(feetY - en.y) < 18) {
        this.vy = -490;
        this.airDodgeAvailable = true;
        en.damage(2, this, true);
        return;
      }
    }

    // Écraser rival en Versus
    if (game.mode.startsWith("versus")) {
      for (const other of game.players) {
        if (other === this || !other.alive) continue;
        if (Math.abs(cx - (other.x + other.w / 2)) < 24 &&
            Math.abs(feetY - other.y) < 18) {
          this.vy = -490;
          other.killOrDamage(this);
          return;
        }
      }
    }
  }

  killOrDamage(attacker) {
    if (!this.alive || this.invulnTimer > 0 || this.dodgeTimer > 0) return;

    if (this.shield) {
      this.shield = false;
      this.invulnTimer = 1.0;
      game.hitstop = 0.05;
      game.shake = 7;
      sound.sfxShieldBreak();
      spawnParticles(this.x + this.w / 2, this.y + this.h / 2, "#38bdf8", 18, 220);
      return;
    }

    this.alive = false;
    this.reviveProgress = 0;
    game.hitstop = 0.07;
    game.shake = 10;
    sound.sfxHit();
    spawnParticles(this.x + this.w / 2, this.y + this.h / 2, this.outfit.primary, 24, 260);

    if (attacker && attacker instanceof Archer && attacker !== this) {
      attacker.kills++;
      if (!attacker.isAI && window.Salle) window.Salle.add("kills");
    }

    if (game.mode.startsWith("versus") && game.variants.triggerCorpses) {
      triggerExplosion(this.x + this.w / 2, this.y + this.h / 2, 85, null);
    }
  }

  computeAIInput(dt) {
    this.aiTimer -= dt;
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;

    // 1. Esquive réflexe si une flèche hostile approche
    let dodgePressed = false;
    for (const ar of game.arrows) {
      if (!ar.stuck && ar.owner !== this && toroidDist(cx, cy, ar.x, ar.y) < 75) {
        dodgePressed = true;
        break;
      }
    }

    // 2. Cible prioritaire : allié tombé à réanimer, flèche au sol si carquois vide, ou ennemi/rival
    let targetX = cx;
    let targetY = cy;
    let shouldShoot = false;

    const fallenAlly = game.players.find((p) => p !== this && !p.alive && p.team === this.team);
    // Revive the ally only when no foe lurks near it, otherwise deal with the foes first
    const foeNearAlly = fallenAlly && game.enemies.some((e) => !e.dead && toroidDist(e.x, e.y, fallenAlly.x, fallenAlly.y) < 180);
    if (fallenAlly && game.mode.startsWith("adventure") && !foeNearAlly) {
      targetX = fallenAlly.x + fallenAlly.w / 2;
      targetY = fallenAlly.y + fallenAlly.h / 2;
    } else if (this.quiver.length === 0) {
      // Quiver empty: nearest arrow stuck in the scenery, otherwise charge the nearest foe to stomp it
      let dropped = null;
      let dropDist = 9999;
      for (const a of game.arrows) {
        if (!a.stuck) continue;
        const d = toroidDist(cx, cy, a.x, a.y);
        if (d < dropDist) { dropDist = d; dropped = a; }
      }
      if (dropped) {
        targetX = dropped.x;
        targetY = dropped.y;
      } else {
        let foeDist = 9999;
        const foes = game.mode.startsWith("versus")
          ? game.players.filter((p) => p !== this && p.alive)
          : game.enemies.filter((e) => !e.dead);
        for (const c of foes) {
          const d = toroidDist(cx, cy, c.x + c.w / 2, c.y + c.h / 2);
          if (d < foeDist) { foeDist = d; targetX = c.x + c.w / 2; targetY = c.y + c.h / 2; }
        }
      }
    } else {
      // Trouver ennemi ou rival le plus proche
      let bestDist = 9999;
      const candidates = game.mode.startsWith("versus")
        ? game.players.filter((p) => p !== this && p.alive)
        : game.enemies.filter((e) => !e.dead);

      for (const c of candidates) {
        const d = toroidDist(cx, cy, c.x + c.w / 2, c.y + c.h / 2);
        if (d < bestDist) {
          bestDist = d;
          targetX = c.x + c.w / 2;
          targetY = c.y + c.h / 2;
        }
      }

      // Shoot when the foe sits on one of the eight aiming lines (straight or 45 degrees), or roughly level
      const below = targetY - cy;
      const lineAng = Math.atan2(below, targetX - cx);
      const lineErr = Math.abs(lineAng - Math.round(lineAng / (Math.PI / 4)) * (Math.PI / 4));
      if (bestDist < 560 && (lineErr < 0.28 || Math.abs(below) < 90)) {
        shouldShoot = true;
      }
    }

    if (this.aiTimer <= 0) {
      this.aiTimer = 0.22 + Math.random() * 0.2;
      const dx = targetX - cx;
      this.aiMoveDir = Math.abs(dx) > 18 ? (dx > 0 ? 1 : -1) : 0;
      this.aiWantJump = targetY < cy - 28 || this.onWall !== 0 || Math.random() < 0.18;
    }

    const aimDx = targetX - cx;
    const aimDy = targetY - cy;
    let aimX = Math.abs(aimDx) > 20 ? (aimDx > 0 ? 1 : -1) : this.facing;
    let aimY = aimDy < -45 ? -1 : (aimDy > 45 ? 1 : 0);
    if (shouldShoot) {
      // snap the aim to the nearest of the eight directions
      const snap = Math.round(Math.atan2(aimDy, aimDx) / (Math.PI / 4)) * (Math.PI / 4);
      aimX = Math.abs(Math.cos(snap)) > 0.3 ? Math.sign(Math.cos(snap)) : 0;
      aimY = Math.abs(Math.sin(snap)) > 0.3 ? Math.sign(Math.sin(snap)) : 0;
    }
    // Target right below on a thin platform: drop through it (Down + Jump)
    const dropNow = this.onGround && aimDy > 70 && Math.abs(aimDx) < 70 && (this.quiver.length === 0 || !shouldShoot);

    if (shouldShoot && !this.drawingBow) {
      this.aiWantShoot = true;
    } else if (this.drawingBow && this.chargeTime > 0.14) {
      this.aiWantShoot = false;
    }

    // Unstick: no progress towards the target for a while, wander sideways for a moment
    const tgtDist = toroidDist(cx, cy, targetX, targetY);
    if (shouldShoot || tgtDist < this.aiBestDist - 12 || this.drawingBow) {
      this.aiBestDist = tgtDist;
      this.aiStuck = 0;
    } else {
      this.aiStuck += dt;
    }
    if (this.aiStuck > 2.2) {
      this.aiStuck = 0;
      this.aiBestDist = 9999;
      this.aiDetour = Math.random() < 0.5 ? -1 : 1;
      this.aiDetourTime = 1.2;
    }
    const detour = this.aiDetourTime > 0;
    if (detour) this.aiDetourTime -= dt;

    return {
      moveX: detour ? this.aiDetour : (shouldShoot ? aimX : this.aiMoveDir),
      moveY: detour ? 0 : aimY,
      jumpHeld: this.aiWantJump || detour,
      jumpPressed: (this.aiWantJump || dropNow || (detour && Math.random() < 0.08)) && this.onGround,
      shootHeld: this.aiWantShoot,
      dodgePressed
    };
  }
}

/* =========================================================================
   8. CLASSE FLÈCHE & EXPLOSIONS
   ========================================================================= */
class Arrow {
  constructor(x, y, vx, vy, type, owner) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.type = type;
    this.owner = owner;
    this.stuck = false;
    this.dead = false;
    this.age = 0;
    this.bounces = type === "laser" ? 3 : 0;
  }

  update(dt) {
    if (this.dead) return;
    this.age += dt;

    if (this.stuck) {
      // Vérifier ramassage par un joueur
      for (const p of game.players) {
        if (!p.alive) continue;
        if (p.quiver.length >= MAX_QUIVER) continue;
        if (toroidDist(this.x, this.y, p.x + p.w / 2, p.y + p.h / 2) < 28) {
          this.dead = true;
          p.quiver.push(this.type === "laser" ? "standard" : this.type);
          sound.sfxCoin();
          break;
        }
      }
      return;
    }

    // Guidage léger pour la flèche Foudre
    if (this.type === "bolt" && this.age > 0.06) {
      const targets = game.mode.startsWith("versus")
        ? game.players.filter((p) => p !== this.owner && p.alive)
        : game.enemies.filter((e) => !e.dead);

      let nearest = null;
      let minD = 260;
      for (const t of targets) {
        const d = toroidDist(this.x, this.y, t.x + t.w / 2, t.y + t.h / 2);
        if (d < minD) {
          minD = d;
          nearest = t;
        }
      }
      if (nearest) {
        const ang = Math.atan2((nearest.y + nearest.h / 2) - this.y, (nearest.x + nearest.w / 2) - this.x);
        const spd = Math.hypot(this.vx, this.vy);
        this.vx = this.vx * 0.88 + Math.cos(ang) * spd * 0.12;
        this.vy = this.vy * 0.88 + Math.sin(ang) * spd * 0.12;
      }
    }

    // Gravité sur flèche standard / bombe / ronces
    if (this.type !== "feather" && this.type !== "laser" && this.type !== "drill") {
      this.vy += 420 * dt;
    }

    const nextX = wrapX(this.x + this.vx * dt);
    const nextY = wrapY(this.y + this.vy * dt);

    // Ouverture de coffre à distance
    for (const ch of game.chests) {
      if (!ch.opened && toroidDist(nextX, nextY, ch.x + 16, ch.y + 12) < 24) {
        openChest(ch, this.owner);
        this.vx = -this.vx * 0.5;
        this.vy = -180;
        return;
      }
    }

    // Chute de lanterne suspendue
    for (const lan of game.lanterns) {
      if (!lan.fallen && toroidDist(nextX, nextY, lan.x + 10, lan.y + 12) < 20) {
        lan.fallen = true;
        lan.vy = 140;
      }
    }

    // Impact contre le décor solide
    const col = Math.floor(nextX / TILE);
    const row = Math.floor(nextY / TILE);
    const tile = getTileAt(col, row);

    if (tile === "#" || tile === "B") {
      if (this.type === "drill") {
        if (tile === "B") setTileAt(col, row, ".");
        this.x = nextX;
        this.y = nextY;
        spawnParticles(this.x, this.y, "#c084fc", 3, 90);
        return;
      }

      if (this.type === "laser" && this.bounces > 0) {
        this.bounces--;
        const prevCol = Math.floor(this.x / TILE);
        if (prevCol !== col) this.vx = -this.vx;
        else this.vy = -this.vy;
        spawnParticles(this.x, this.y, "#38bdf8", 8, 160);
        return;
      }

      this.x = nextX;
      this.y = nextY;
      this.onImpactEnvironment();
      return;
    }

    this.x = nextX;
    this.y = nextY;

    // Impact contre joueurs
    for (const p of game.players) {
      if (!p.alive) continue;
      if (p === this.owner && this.age < 0.16) continue;
      if (toroidDist(this.x, this.y, p.x + p.w / 2, p.y + p.h / 2) < 20) {
        if (p.dodgeTimer > 0) {
          // Capture auto si esquive en cours
          this.dead = true;
          p.quiver.push(this.type);
          sound.sfxCatch();
          return;
        }
        p.killOrDamage(this.owner);
        this.onImpactEntity();
        return;
      }
    }

    // Impact contre ennemis (Aventure)
    for (const en of game.enemies) {
      if (en.dead) continue;
      if (this.owner && this.owner.team === 2) continue; // Flèche ennemie ne tue pas les monstres
      if (toroidDist(this.x, this.y, en.x + en.w / 2, en.y + en.h / 2) < Math.max(en.w, en.h) * 0.55) {
        // Chevalier avec bouclier frontal
        if (en.type === "knight" && Math.sign(this.vx) !== en.facing && this.type !== "bomb" && this.type !== "drill") {
          this.vx = -this.vx * 0.6;
          this.vy = -160;
          sound.sfxShieldBreak();
          spawnParticles(this.x, this.y, "#cbd5e1", 8, 140);
          return;
        }
        const dmg = (this.type === "bomb" || this.type === "laser") ? 2 : 1;
        en.damage(dmg, this.owner, false);
        this.onImpactEntity();
        return;
      }
    }
  }

  onImpactEnvironment() {
    if (this.type === "bomb") {
      triggerExplosion(this.x, this.y, 92, this.owner);
      this.dead = true;
    } else if (this.type === "bramble") {
      game.hazards.push({ x: this.x, y: this.y, kind: "bramble", timer: 7.0, radius: 38 });
      this.dead = true;
    } else if (this.type === "laser") {
      this.dead = true;
    } else {
      this.stuck = true;
      this.vx = 0;
      this.vy = 0;
    }
  }

  onImpactEntity() {
    if (this.type === "bomb") {
      triggerExplosion(this.x, this.y, 92, this.owner);
      this.dead = true;
    } else if (this.type === "bramble") {
      game.hazards.push({ x: this.x, y: this.y, kind: "bramble", timer: 7.0, radius: 38 });
      this.dead = true;
    } else if (this.type === "drill" || this.type === "laser") {
      // Traverse la cible
    } else {
      this.stuck = true;
      this.vx = 0;
      this.vy = 0;
    }
  }
}

function triggerExplosion(x, y, radius, owner) {
  sound.sfxExplosion();
  game.shake = 12;
  game.hitstop = 0.05;
  spawnParticles(x, y, "#fb923c", 26, 320);
  spawnParticles(x, y, "#fef08a", 16, 220);

  // Détruire blocs friables proches
  const minC = Math.floor((x - radius) / TILE);
  const maxC = Math.floor((x + radius) / TILE);
  const minR = Math.floor((y - radius) / TILE);
  const maxR = Math.floor((y + radius) / TILE);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (getTileAt(c, r) === "B") {
        setTileAt(c, r, ".");
      }
    }
  }

  for (const p of game.players) {
    if (p.alive && toroidDist(x, y, p.x + p.w / 2, p.y + p.h / 2) <= radius) {
      p.killOrDamage(owner);
    }
  }
  for (const en of game.enemies) {
    if (!en.dead && toroidDist(x, y, en.x + en.w / 2, en.y + en.h / 2) <= radius + 16) {
      en.damage(3, owner, false);
    }
  }
}

/* =========================================================================
   9. ENNEMIS ET BOSS (8 NIVEAUX + 2 BOSS)
   ========================================================================= */
class Enemy {
  constructor(type, x, y) {
    this.type = type;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = Math.random() < 0.5 ? -1 : 1;
    this.dead = false;
    this.aiTimer = 0.6 + Math.random() * 0.8;
    this.flashTimer = 0;

    const mult = getDiffMult();

    if (type === "boss_colossus") {
      this.w = 64;
      this.h = 74;
      this.maxHp = Math.round(28 * mult.enemyHp);
      this.hp = this.maxHp;
      this.goldValue = 45;
    } else if (type === "boss_dragon") {
      this.w = 78;
      this.h = 68;
      this.maxHp = Math.round(40 * mult.enemyHp);
      this.hp = this.maxHp;
      this.goldValue = 80;
    } else if (type === "knight") {
      this.w = 26;
      this.h = 34;
      this.maxHp = 2;
      this.hp = 2;
      this.goldValue = 12;
    } else {
      this.w = 24;
      this.h = 26;
      this.maxHp = 1;
      this.hp = 1;
      this.goldValue = 7;
    }
  }

  update(dt) {
    if (this.dead) return;
    if (this.flashTimer > 0) this.flashTimer -= dt;
    this.aiTimer -= dt;

    const mult = getDiffMult().enemySpeed;
    const target = this.getNearestPlayer();
    const tx = target ? target.x + target.w / 2 : WIDTH / 2;
    const ty = target ? target.y + target.h / 2 : HEIGHT / 2;
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;

    if (this.type === "slime") {
      if (this.aiTimer <= 0) {
        this.aiTimer = 1.1 + Math.random() * 0.5;
        this.facing = tx > cx ? 1 : -1;
        this.vx = this.facing * 170 * mult;
        this.vy = -420;
      }
      this.vy += GRAVITY * dt;
      this.moveBasic(dt, false);
    } else if (this.type === "bat") {
      const ang = Math.atan2(ty - cy, tx - cx);
      this.vx = Math.cos(ang) * 145 * mult;
      this.vy = Math.sin(ang) * 145 * mult + Math.sin(game.time * 7) * 50;
      this.facing = this.vx >= 0 ? 1 : -1;
      this.moveBasic(dt, false);
    } else if (this.type === "ghost") {
      const ang = Math.atan2(ty - cy, tx - cx);
      this.vx = Math.cos(ang) * 115 * mult;
      this.vy = Math.sin(ang) * 115 * mult;
      this.facing = this.vx >= 0 ? 1 : -1;
      this.x = wrapX(this.x + this.vx * dt);
      this.y = wrapY(this.y + this.vy * dt);
    } else if (this.type === "archer" || this.type === "mage") {
      this.facing = tx > cx ? 1 : -1;
      this.vx = 0;
      this.vy += GRAVITY * dt;
      this.moveBasic(dt, false);
      if (this.aiTimer <= 0 && target) {
        this.aiTimer = (this.type === "mage" ? 2.1 : 2.4) / mult;
        const ang = Math.atan2(ty - cy, tx - cx);
        const spd = this.type === "mage" ? 440 : 540;
        const aType = this.type === "mage" ? "bolt" : "standard";
        game.arrows.push(new Arrow(cx + this.facing * 16, cy, Math.cos(ang) * spd, Math.sin(ang) * spd, aType, { team: 2 }));
        sound.sfxShoot();
      }
    } else if (this.type === "knight") {
      this.facing = tx > cx ? 1 : -1;
      this.vx = this.facing * 125 * mult;
      this.vy += GRAVITY * dt;
      this.moveBasic(dt, false);
    } else if (this.type === "boss_colossus") {
      this.facing = tx > cx ? 1 : -1;
      if (this.aiTimer <= 0) {
        this.aiTimer = 1.8 / mult;
        this.vx = this.facing * 240 * mult;
        this.vy = -480;
        // Salve de 3 flèches explosives/standard
        for (let spread = -0.28; spread <= 0.28; spread += 0.28) {
          const ang = Math.atan2(ty - cy, tx - cx) + spread;
          game.arrows.push(new Arrow(cx, cy, Math.cos(ang) * 480, Math.sin(ang) * 480, "standard", { team: 2 }));
        }
        sound.sfxShoot();
      }
      this.vy += GRAVITY * dt;
      this.moveBasic(dt, false);
    } else if (this.type === "boss_dragon") {
      // Vol sinusoïdal et tirs multiples
      this.facing = tx > cx ? 1 : -1;
      this.vx = Math.cos(game.time * 1.4) * 210 * mult;
      this.vy = Math.sin(game.time * 2.2) * 140 * mult;
      this.x = wrapX(this.x + this.vx * dt);
      this.y = Math.max(70, Math.min(480, this.y + this.vy * dt));

      if (this.aiTimer <= 0) {
        this.aiTimer = 1.65 / mult;
        const baseAng = Math.atan2(ty - cy, tx - cx);
        for (let k = -1; k <= 1; k++) {
          const a = baseAng + k * 0.22;
          const kind = k === 0 ? "bomb" : "bolt";
          game.arrows.push(new Arrow(cx, cy + 10, Math.cos(a) * 460, Math.sin(a) * 460, kind, { team: 2 }));
        }
        sound.sfxShoot();
      }
    }

    // Contact mortel avec les joueurs
    for (const p of game.players) {
      if (!p.alive) continue;
      if (Math.abs((this.x + this.w / 2) - (p.x + p.w / 2)) < (this.w + p.w) * 0.42 &&
          Math.abs((this.y + this.h / 2) - (p.y + p.h / 2)) < (this.h + p.h) * 0.42) {
        p.killOrDamage(null);
      }
    }
  }

  moveBasic(dt, ignoreWalls) {
    this.x = wrapX(this.x + this.vx * dt);
    if (!ignoreWalls && rectCollidesSolid(this.x, this.y, this.w, this.h, false)) {
      this.x = this.vx > 0
        ? Math.floor((this.x + this.w) / TILE) * TILE - this.w - 0.1
        : Math.floor(this.x / TILE + 1) * TILE + 0.1;
      this.vx = -this.vx;
      this.facing = -this.facing;
    }
    const prevBottom = this.y + this.h;
    this.y = wrapY(this.y + this.vy * dt);
    if (!ignoreWalls) {
      if (this.vy >= 0 && rectCollidesSolid(this.x, this.y, this.w, this.h, true, prevBottom, false)) {
        this.y = Math.floor((this.y + this.h) / TILE) * TILE - this.h - 0.1;
        this.vy = 0;
      } else if (this.vy < 0 && rectCollidesSolid(this.x, this.y, this.w, this.h, false)) {
        this.y = Math.floor(this.y / TILE + 1) * TILE + 0.1;
        this.vy = 0;
      }
    }
  }

  getNearestPlayer() {
    let best = null;
    let minD = 9999;
    for (const p of game.players) {
      if (!p.alive) continue;
      const d = toroidDist(this.x, this.y, p.x, p.y);
      if (d < minD) {
        minD = d;
        best = p;
      }
    }
    return best;
  }

  damage(amount, attacker, isStomp) {
    if (this.dead) return;
    this.hp -= amount;
    this.flashTimer = 0.14;
    game.hitstop = 0.04;
    game.shake = 6;
    sound.sfxHit();
    spawnParticles(this.x + this.w / 2, this.y + this.h / 2, "#ef4444", 12, 200);

    if (this.hp <= 0) {
      this.dead = true;
      if (attacker && attacker instanceof Archer) { attacker.kills++; if (!attacker.isAI && window.Salle) window.Salle.add("kills"); }
      // Faire tomber des écus d'or ramassables
      game.pickups.push({
        x: this.x + this.w / 2,
        y: this.y + this.h / 2,
        vy: -220,
        value: this.goldValue
      });
      spawnParticles(this.x + this.w / 2, this.y + this.h / 2, "#ffd166", 18, 250);
    }
  }
}

/* =========================================================================
   10. GESTION DU DÉCOR, COFFRES, LANTERNES ET CHARGEMENT D'ÉTAPE
   ========================================================================= */
function getTileAt(col, row) {
  const c = ((col % COLS) + COLS) % COLS;
  const r = ((row % ROWS) + ROWS) % ROWS;
  return game.grid[r] ? game.grid[r][c] : ".";
}

function setTileAt(col, row, val) {
  const c = ((col % COLS) + COLS) % COLS;
  const r = ((row % ROWS) + ROWS) % ROWS;
  if (game.grid[r]) game.grid[r][c] = val;
}

function rectCollidesSolid(x, y, w, h, checkOneWay, prevBottom = 0, dropThrough = false) {
  const minC = Math.floor(x / TILE);
  const maxC = Math.floor((x + w - 0.01) / TILE);
  const minR = Math.floor(y / TILE);
  const maxR = Math.floor((y + h - 0.01) / TILE);

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const t = getTileAt(c, r);
      if (t === "#" || t === "B") return true;
      if (checkOneWay && !dropThrough && t === "=") {
        const tileTop = ((r % ROWS + ROWS) % ROWS) * TILE;
        if (prevBottom <= tileTop + 10) return true;
      }
    }
  }
  return false;
}

function loadStage(stageIdx) {
  game.stageIndex = stageIdx;
  game.roundClock = 0;
  game.calmClock = 0;
  game.prevEnemyCount = 0;
  game.waveIndex = 0;
  game.arrows = [];
  game.enemies = [];
  game.chests = [];
  game.lanterns = [];
  game.hazards = [];
  game.pickups = [];
  game.particles = [];
  game.spawns.enemies = [];

  const stage = STAGES[stageIdx];
  game.grid = stage.map.map((rowStr) => rowStr.split(""));

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = game.grid[r][c];
      const px = c * TILE;
      const py = r * TILE;
      if (ch === "1") {
        game.spawns.p1 = { x: px + 8, y: py + 4 };
        game.grid[r][c] = ".";
      } else if (ch === "2") {
        game.spawns.p2 = { x: px + 8, y: py + 4 };
        game.grid[r][c] = ".";
      } else if (ch === "E") {
        game.spawns.enemies.push({ x: px + 8, y: py + 8 });
        game.grid[r][c] = ".";
      } else if (ch === "O") {
        game.spawns.boss = { x: px - 16, y: py - 34 };
        game.grid[r][c] = ".";
      } else if (ch === "C") {
        game.chests.push({ x: px + 4, y: py + 16, opened: false });
        game.grid[r][c] = ".";
      } else if (ch === "L") {
        game.lanterns.push({ x: px + 10, y: py, fallen: false, vy: 0 });
        game.grid[r][c] = ".";
      }
    }
  }

  if (game.spawns.enemies.length === 0) {
    game.spawns.enemies.push({ x: WIDTH / 2, y: 120 });
  }

  game.players.forEach((p) => p.resetForSpawn());

  if (game.mode.startsWith("adventure")) {
    spawnWave(0);
  }

  sound.startMusic(stage.isBoss);
  updateHud();
}

function spawnWave(waveIdx) {
  const stage = STAGES[game.stageIndex];
  const wave = stage.waves[waveIdx];
  if (!wave) return;

  let spIdx = 0;
  wave.forEach((group) => {
    for (let i = 0; i < group.count; i++) {
      if (group.type.startsWith("boss_")) {
        game.enemies.push(new Enemy(group.type, game.spawns.boss.x, game.spawns.boss.y));
      } else {
        const sp = game.spawns.enemies[spIdx % game.spawns.enemies.length];
        spIdx++;
        const offsetX = ((i % 3) - 1) * 55;
        game.enemies.push(new Enemy(group.type, wrapX(sp.x + offsetX), sp.y));
      }
    }
  });
}

function openChest(chest, opener) {
  chest.opened = true;
  sound.sfxCoin();
  spawnParticles(chest.x + 16, chest.y + 12, "#ffd166", 16, 180);

  const pool = ["bomb", "laser", "bramble", "drill", "feather", "bolt", "shield", "wings", "boots", "gold"];
  const loot = pool[Math.floor(Math.random() * pool.length)];

  if (!opener || !(opener instanceof Archer)) {
    opener = game.players[0];
  }

  if (loot === "shield") {
    opener.shield = true;
  } else if (loot === "wings") {
    opener.wings = true;
    opener.airJumps = 2;
  } else if (loot === "boots") {
    opener.boots = true;
  } else if (loot === "gold") {
    addGold(25);
  } else {
    opener.quiver.push(loot, loot);
  }
}

/* =========================================================================
   11. BOUCLE DE MISE À JOUR PRINCIPALE
   ========================================================================= */
function updateGame(dt, inputs) {
  game.time += dt;

  if (game.hitstop > 0) {
    game.hitstop -= dt;
    return;
  }
  if (game.shake > 0) {
    game.shake = Math.max(0, game.shake - 35 * dt);
  }
  if (game.banner && (game.banner.t -= dt) <= 0) game.banner = null;

  // Mise à jour des joueurs
  game.players.forEach((p, idx) => {
    const inp = idx === 0 ? inputs.p1 : inputs.p2;
    p.update(dt, inp);
  });

  // Coffres au contact
  for (const ch of game.chests) {
    if (ch.opened) continue;
    for (const p of game.players) {
      if (p.alive && toroidDist(ch.x + 16, ch.y + 12, p.x + p.w / 2, p.y + p.h / 2) < 30) {
        openChest(ch, p);
      }
    }
  }

  // Lanternes suspendues
  for (const lan of game.lanterns) {
    if (!lan.fallen) continue;
    lan.vy += GRAVITY * dt;
    lan.y += lan.vy * dt;
    const c = Math.floor((lan.x + 10) / TILE);
    const r = Math.floor((lan.y + 20) / TILE);
    if (getTileAt(c, r) === "#" || getTileAt(c, r) === "=" || lan.y > HEIGHT - 40) {
      game.hazards.push({ x: lan.x + 10, y: lan.y, kind: "fire", timer: 6.0, radius: 46 });
      sound.sfxExplosion();
      lan.y = -999;
      lan.fallen = false;
    }
  }

  // Zones dangereuses (Feu / Ronces)
  for (const hz of game.hazards) {
    hz.timer -= dt;
    for (const p of game.players) {
      if (p.alive && toroidDist(hz.x, hz.y, p.x + p.w / 2, p.y + p.h / 2) < hz.radius) {
        p.killOrDamage(null);
      }
    }
    for (const en of game.enemies) {
      if (!en.dead && toroidDist(hz.x, hz.y, en.x + en.w / 2, en.y + en.h / 2) < hz.radius) {
        en.damage(1, null, false);
      }
    }
  }
  game.hazards = game.hazards.filter((h) => h.timer > 0);

  // Écus d'or au sol
  for (const pk of game.pickups) {
    pk.vy += GRAVITY * 0.7 * dt;
    pk.y = wrapY(pk.y + pk.vy * dt);
    const c = Math.floor(pk.x / TILE);
    const r = Math.floor((pk.y + 10) / TILE);
    if (pk.vy > 0 && (getTileAt(c, r) === "#" || getTileAt(c, r) === "=")) {
      pk.y = r * TILE - 10;
      pk.vy = 0;
    }
    for (const p of game.players) {
      if (p.alive && toroidDist(pk.x, pk.y, p.x + p.w / 2, p.y + p.h / 2) < 32) {
        addGold(pk.value);
        sound.sfxCoin();
        pk.collected = true;
        break;
      }
    }
  }
  game.pickups = game.pickups.filter((pk) => !pk.collected);

  // Flèches
  game.arrows.forEach((ar) => ar.update(dt));
  game.arrows = game.arrows.filter((ar) => !ar.dead);
  // Never more than MAX_STUCK arrows left in the scenery: the oldest crumble away
  let stuckCount = 0;
  for (const ar of game.arrows) if (ar.stuck) stuckCount++;
  if (stuckCount > MAX_STUCK) {
    let drop = stuckCount - MAX_STUCK;
    for (const ar of game.arrows) if (drop > 0 && ar.stuck) { ar.dead = true; drop--; }
    game.arrows = game.arrows.filter((ar) => !ar.dead);
  }

  // Ennemis
  game.enemies.forEach((en) => en.update(dt));
  game.enemies = game.enemies.filter((en) => !en.dead);

  // Particules
  game.particles.forEach((pt) => {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 320 * dt;
    pt.life -= dt;
  });
  game.particles = game.particles.filter((pt) => pt.life > 0);

  // Gestion spécifique Aventure vs Versus
  if (game.mode.startsWith("adventure")) {
    handleAdventureRules(dt);
  } else {
    handleVersusRules(dt);
  }

  updateHud();
}

function handleAdventureRules(dt) {
  // The besiegers tire: no kill for 75 s and the remaining foes (bosses excepted) weaken, so a wave never stalls
  if (game.enemies.length !== game.prevEnemyCount) {
    game.prevEnemyCount = game.enemies.length;
    game.calmClock = 0;
  } else if (game.enemies.length > 0) {
    game.calmClock += dt;
    if (game.calmClock > 75) {
      game.calmClock = 65;
      game.banner = { text: "Les assiégeants faiblissent", t: 2.2 };
      game.enemies.forEach((en) => { if (!en.dead && !en.type.startsWith("boss_")) en.damage(1, null, false); });
    }
  }

  // Réanimation en coopération si un allié est debout
  if (game.players.length > 1) {
    const p0 = game.players[0];
    const p1 = game.players[1];
    if (!p0.alive && p1.alive && toroidDist(p0.x, p0.y, p1.x, p1.y) < 42) {
      const speed = p1.char.id === "jeanne" ? 1.0 : 0.7;
      p0.reviveProgress += speed * dt;
      if (p0.reviveProgress >= 1.0) {
        p0.alive = true;
        p0.invulnTimer = 2.0;
        p0.refillBaseQuiver();
        sound.sfxCatch();
        spawnParticles(p0.x + 12, p0.y + 16, "#4ade80", 20, 180);
      }
    }
    if (!p1.alive && p0.alive && toroidDist(p0.x, p0.y, p1.x, p1.y) < 42) {
      const speed = p0.char.id === "jeanne" ? 1.0 : 0.7;
      p1.reviveProgress += speed * dt;
      if (p1.reviveProgress >= 1.0) {
        p1.alive = true;
        p1.invulnTimer = 2.0;
        p1.refillBaseQuiver();
        sound.sfxCatch();
        spawnParticles(p1.x + 12, p1.y + 16, "#4ade80", 20, 180);
      }
    }
  }

  // Si tous les joueurs sont tombés, consommer une vie commune
  const anyAlive = game.players.some((p) => p.alive);
  if (!anyAlive) {
    if (game.sharedLives > 0) {
      game.sharedLives--;
      game.players.forEach((p) => {
        p.resetForSpawn();
        p.invulnTimer = 2.2;
      });
    } else {
      endAdventureStage(false);
      return;
    }
  }

  // Vague suivante ou fin d'étape
  if (game.enemies.length === 0) {
    const stage = STAGES[game.stageIndex];
    if (game.waveIndex + 1 < stage.waves.length) {
      game.waveIndex++;
      spawnWave(game.waveIndex);
    } else {
      endAdventureStage(true);
    }
  }
}

function handleVersusRules(dt) {
  const alivePlayers = game.players.filter((p) => p.alive);
  game.roundClock += dt;
  if (game.roundClock > ROUND_LIMIT && alivePlayers.length > 1) {
    // Nobody could break the other: the round is void, on to the next arena
    game.banner = { text: "Temps écoulé : manche nulle", t: 2.4 };
    sound.sfxShieldBreak();
    loadStage((game.stageIndex + 1) % STAGES.length);
    return;
  }
  if (alivePlayers.length <= 1) {
    game.roundResetTimer += dt;
    if (game.roundResetTimer >= 1.3) {
      game.roundResetTimer = 0;
      if (alivePlayers.length === 1) {
        game.roundScore[alivePlayers[0].slot]++;
        addGold(15);
      }
      if (game.roundScore[0] >= game.versusWinsNeeded || game.roundScore[1] >= game.versusWinsNeeded) {
        endVersusMatch();
      } else {
        // Manche suivante sur arène aléatoire
        const nextArena = (game.stageIndex + 1) % STAGES.length;
        loadStage(nextArena);
      }
    }
  }
}

function endAdventureStage(victory) {
  game.state = "end";
  sound.stopMusic();
  const stage = STAGES[game.stageIndex];

  const titleEl = document.getElementById("end-title");
  const subEl = document.getElementById("end-subtitle");
  const rewEl = document.getElementById("end-rewards");
  const nextBtn = document.getElementById("btn-end-next");

  if (victory) {
    addGold(stage.reward);
    window.Salle.add("stages");
    window.Salle.best("stage_max", stage.num, "max");
    if (stage.num + 1 > saveData.maxStageReached && stage.num < STAGES.length) {
      saveData.maxStageReached = stage.num + 1;
      persistSave();
    }
    titleEl.textContent = `Victoire : ${stage.name}`;
    subEl.textContent = stage.num === STAGES.length
      ? "Le Dragon de l'Abîme est vaincu. La Tour est sauvée !"
      : "Le secteur est sécurisé. Préparez l'ascension suivante.";
    rewEl.innerHTML = `Gain d'étape : <strong>+${stage.reward} écus d'or</strong><br/>Trésor total : <span class="gold-badge">${saveData.gold} écus d'or</span>`;
    nextBtn.textContent = stage.num < STAGES.length ? "Étape Suivante" : "Rejouer l'étape";
    nextBtn.onclick = () => {
      hideAllOverlays();
      game.state = "playing";
      const nextIdx = stage.num < STAGES.length ? game.stageIndex + 1 : 0;
      loadStage(nextIdx);
    };
  } else {
    titleEl.textContent = "Défaite sur le Rempart";
    subEl.textContent = "Toutes les vies communes ont été épuisées.";
    rewEl.innerHTML = `Écus conservés : <span class="gold-badge">${saveData.gold} écus d'or</span>`;
    nextBtn.textContent = "Réessayer l'étape";
    nextBtn.onclick = () => {
      hideAllOverlays();
      game.state = "playing";
      initSharedLives();
      loadStage(game.stageIndex);
    };
  }

  document.getElementById("screen-end").classList.remove("hidden");
}

function endVersusMatch() {
  game.state = "end";
  sound.stopMusic();
  const winner = game.roundScore[0] >= game.versusWinsNeeded ? game.players[0] : game.players[1];
  addGold(40);
  window.Salle.add("duels");
  if (winner === game.players[0]) window.Salle.add("duels_won");

  document.getElementById("end-title").textContent = `Triomphe de ${winner.char.name}`;
  document.getElementById("end-subtitle").textContent = `Score final : ${game.roundScore[0]} - ${game.roundScore[1]}`;
  document.getElementById("end-rewards").innerHTML = `Prime de tournoi : <strong>+40 écus d'or</strong><br/>Trésor total : <span class="gold-badge">${saveData.gold} écus d'or</span>`;

  const nextBtn = document.getElementById("btn-end-next");
  nextBtn.textContent = "Revanche";
  nextBtn.onclick = () => {
    hideAllOverlays();
    game.roundScore = [0, 0];
    game.state = "playing";
    loadStage(0);
  };

  document.getElementById("screen-end").classList.remove("hidden");
}
