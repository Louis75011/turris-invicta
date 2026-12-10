"use strict";

/* =========================================================================
   12. RENDU PIXEL-ART PROCÉDURAL SUR CANVAS (4:3, 960x720)
   ========================================================================= */
function renderGame() {
  const stage = STAGES[game.stageIndex] || STAGES[0];
  ctx.save();

  if (game.shake > 0) {
    const sx = (Math.random() - 0.5) * game.shake;
    const sy = (Math.random() - 0.5) * game.shake;
    ctx.translate(sx, sy);
  }

  // Fond architectural (vitraux et pierres d'arrière-plan)
  ctx.fillStyle = stage.theme.sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  drawBackgroundArchitecture(stage.theme);

  // Tuiles du niveau
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = game.grid[r]?.[c];
      const px = c * TILE;
      const py = r * TILE;
      if (t === "#") {
        ctx.fillStyle = stage.theme.stone;
        ctx.fillRect(px, py, TILE, TILE);
        ctx.strokeStyle = "rgba(0,0,0,0.45)";
        ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(px + 2, py + 2, TILE - 4, 4);
      } else if (t === "=") {
        ctx.fillStyle = stage.theme.trim;
        ctx.fillRect(px, py, TILE, 10);
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(px, py + 10, TILE, 4);
      } else if (t === "B") {
        ctx.fillStyle = "#8c4a27";
        ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        ctx.strokeStyle = "#f59e0b";
        ctx.beginPath();
        ctx.moveTo(px + 6, py + 6);
        ctx.lineTo(px + TILE - 6, py + TILE - 6);
        ctx.moveTo(px + TILE - 6, py + 6);
        ctx.lineTo(px + 6, py + TILE - 6);
        ctx.stroke();
      }
    }
  }

  // Coffres
  for (const ch of game.chests) {
    ctx.fillStyle = ch.opened ? "#5c4033" : "#b45309";
    ctx.fillRect(ch.x, ch.y, 32, 24);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.strokeRect(ch.x, ch.y, 32, 24);
    if (!ch.opened) {
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(ch.x + 13, ch.y + 8, 6, 8);
    }
  }

  // Lanternes suspendues
  for (const lan of game.lanterns) {
    if (lan.y < 0) continue;
    if (!lan.fallen) {
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(lan.x + 10, 0);
      ctx.lineTo(lan.x + 10, lan.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#f97316";
    ctx.fillRect(lan.x + 3, lan.y, 14, 18);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(lan.x + 6, lan.y + 4, 8, 10);
  }

  // Zones dangereuses (Feu / Ronces)
  for (const hz of game.hazards) {
    ctx.fillStyle = hz.kind === "fire" ? "rgba(239, 68, 68, 0.55)" : "rgba(22, 163, 74, 0.65)";
    ctx.beginPath();
    ctx.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Écus d'or au sol
  for (const pk of game.pickups) {
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(pk.x, pk.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#9c6f14";
    ctx.stroke();
  }

  // Ennemis et Boss
  for (const en of game.enemies) {
    drawEnemy(en);
  }

  // Joueurs / Archers
  for (const p of game.players) {
    drawArcher(p);
  }

  // Flèches
  for (const ar of game.arrows) {
    drawArrow(ar);
  }

  // Particules
  for (const pt of game.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  // Message bref au centre (manche nulle)
  if (game.banner) {
    ctx.globalAlpha = Math.min(1, game.banner.t * 2);
    ctx.fillStyle = "rgba(5, 9, 18, 0.75)";
    ctx.fillRect(WIDTH / 2 - 250, HEIGHT / 2 - 34, 500, 68);
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 28px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(game.banner.text, WIDTH / 2, HEIGHT / 2 + 10);
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawBackgroundArchitecture(theme) {
  // Colonnes et vitraux ogivaux
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  for (let x = 140; x < WIDTH; x += 260) {
    ctx.fillRect(x, 40, 36, HEIGHT - 80);
    // Vitrail
    ctx.fillStyle = theme.window;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(x + 95, 190, 32, Math.PI, 0);
    ctx.lineTo(x + 127, 310);
    ctx.lineTo(x + 63, 310);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  }
}

function drawArcher(p) {
  if (!p.alive) {
    // Bannière de réanimation au sol
    ctx.fillStyle = p.outfit.primary;
    ctx.fillRect(p.x + 4, p.y + 18, 16, 16);
    ctx.strokeStyle = "#ffd166";
    ctx.strokeRect(p.x + 4, p.y + 18, 16, 16);
    if (p.reviveProgress > 0) {
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(p.x - 4, p.y + 8, 32 * p.reviveProgress, 5);
    }
    return;
  }

  if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }

  const x = Math.round(p.x);
  const y = Math.round(p.y);

  // Cape
  ctx.fillStyle = p.outfit.cape;
  ctx.fillRect(p.facing > 0 ? x - 3 : x + 9, y + 10, 18, 22);

  // Corps / Tunique
  ctx.fillStyle = p.outfit.primary;
  ctx.fillRect(x + 4, y + 12, 16, 16);

  // Ceinture / Ornement
  ctx.fillStyle = p.outfit.secondary;
  ctx.fillRect(x + 4, y + 21, 16, 4);

  // Jambes
  ctx.fillStyle = "#1e293b";
  const step = Math.abs(p.vx) > 20 ? Math.sin(game.time * 18) * 3 : 0;
  ctx.fillRect(x + 5, y + 28, 5, 6 + step);
  ctx.fillRect(x + 14, y + 28, 5, 6 - step);

  // Tête
  ctx.fillStyle = p.char.skin;
  ctx.fillRect(x + 5, y + 1, 14, 12);

  // Cheveux / Casque / Cimier
  ctx.fillStyle = p.char.hair;
  ctx.fillRect(x + 4, y, 16, 5);
  ctx.fillStyle = p.char.crest;
  ctx.fillRect(x + 8, y - 3, 8, 3);

  // Yeux
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(p.facing > 0 ? x + 14 : x + 7, y + 5, 2, 3);

  // Arc bandé
  const cx = x + p.w / 2;
  const cy = y + 17;
  const ang = Math.atan2(p.aimY, p.aimX);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.strokeStyle = p.drawingBow ? "#ffd166" : "#d97706";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(8, 0, 11, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();

  // Flèche prête sur l'arc
  if (p.drawingBow && p.quiver.length > 0) {
    const topType = p.quiver[p.quiver.length - 1];
    const spec = ARROW_TYPES[topType] || ARROW_TYPES.standard;
    ctx.strokeStyle = spec.color;
    ctx.beginPath();
    ctx.moveTo(-2, 0);
    ctx.lineTo(20, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Bouclier sacré actif
  if (p.shield) {
    ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, y + p.h / 2, 23, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Indicateur flottant du nombre de flèches
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`J${p.slot + 1} (${p.quiver.length})`, cx, y - 8);

  ctx.globalAlpha = 1;
}

function drawEnemy(en) {
  const x = Math.round(en.x);
  const y = Math.round(en.y);

  if (en.flashTimer > 0) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, y, en.w, en.h);
    return;
  }

  if (en.type === "slime") {
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(x + en.w / 2, y + en.h * 0.65, en.w / 2, Math.PI, 0);
    ctx.lineTo(x + en.w, y + en.h);
    ctx.lineTo(x, y + en.h);
    ctx.closePath();
    ctx.fill();
  } else if (en.type === "bat") {
    ctx.fillStyle = "#7e22ce";
    const wingY = Math.sin(game.time * 22) * 5;
    ctx.fillRect(x + 6, y + 6, 12, 12);
    ctx.fillRect(x - 4, y + 6 + wingY, 10, 5);
    ctx.fillRect(x + 18, y + 6 + wingY, 10, 5);
  } else if (en.type === "ghost") {
    ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
    ctx.fillRect(x + 2, y + 2, en.w - 4, en.h - 2);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 7, y + 8, 3, 3);
    ctx.fillRect(x + 14, y + 8, 3, 3);
  } else if (en.type === "knight") {
    ctx.fillStyle = "#475569";
    ctx.fillRect(x + 3, y + 2, 20, 30);
    // Bouclier frontal
    ctx.fillStyle = "#cbd5e1";
    const sx = en.facing > 0 ? x + 20 : x - 2;
    ctx.fillRect(sx, y + 6, 6, 22);
  } else if (en.type === "boss_colossus" || en.type === "boss_dragon") {
    ctx.fillStyle = en.type === "boss_colossus" ? "#b45309" : "#6b21a8";
    ctx.fillRect(x, y, en.w, en.h);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, en.w, en.h);

    // Yeux du boss
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(x + 16, y + 18, 10, 8);
    ctx.fillRect(x + en.w - 26, y + 18, 10, 8);

    // Barre de vie du Boss en haut de l'arène
    const barW = 460;
    const bx = (WIDTH - barW) / 2;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(bx, 18, barW, 14);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(bx, 18, barW * Math.max(0, en.hp / en.maxHp), 14);
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, 18, barW, 14);
  } else {
    // Archer squelette / Mage
    ctx.fillStyle = en.type === "mage" ? "#2563eb" : "#e2e8f0";
    ctx.fillRect(x + 4, y + 2, 16, 24);
  }
}

function drawArrow(ar) {
  const spec = ARROW_TYPES[ar.type] || ARROW_TYPES.standard;
  const ang = ar.stuck ? 0 : Math.atan2(ar.vy, ar.vx);

  ctx.save();
  ctx.translate(ar.x, ar.y);
  ctx.rotate(ang);

  ctx.strokeStyle = spec.color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(12, 0);
  ctx.stroke();

  ctx.fillStyle = spec.tip;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(9, -4);
  ctx.lineTo(9, 4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
