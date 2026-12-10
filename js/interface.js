"use strict";

/* =========================================================================
   13. INTERFACE, MENUS, ARMURERIE ET NAVIGATION
   ========================================================================= */
function hideAllOverlays() {
  document.querySelectorAll(".overlay").forEach((el) => el.classList.add("hidden"));
}

function showOverlay(id) {
  hideAllOverlays();
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove("hidden");
    const firstBtn = el.querySelector("button:not(:disabled)");
    el.querySelectorAll("button").forEach((b) => b.classList.remove("focused"));
    if (firstBtn) firstBtn.classList.add("focused");
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

// Menu navigation shared by keyboard arrows and pad (focus ring on the visible overlay)
function menuFocusables() {
  const overlay = document.querySelector(".overlay:not(.hidden)");
  return overlay ? Array.from(overlay.querySelectorAll("button:not(:disabled)")) : [];
}

function moveMenuFocus(dir) {
  const list = menuFocusables();
  if (!list.length) return;
  let idx = list.findIndex((el) => el.classList.contains("focused"));
  if (idx < 0) idx = 0;
  list[idx].classList.remove("focused");
  idx = (idx + dir + list.length) % list.length;
  list[idx].classList.add("focused");
  list[idx].focus();
}

function updateHud() {
  const diffMap = { facile: "Facile", normal: "Normal", difficile: "Difficile" };
  const diffText = diffMap[window.Salle.difficulty()] || "Normal";

  document.getElementById("hud-gold").textContent = String(saveData.gold);
  document.getElementById("menu-gold").textContent = `${saveData.gold} écus d'or`;
  document.getElementById("shop-gold").textContent = `${saveData.gold} écus d'or`;
  document.getElementById("hud-diff").textContent = diffText;
  document.getElementById("menu-diff-label").textContent = diffText;
  document.getElementById("menu-progress").textContent = `Étape ${saveData.maxStageReached} / ${STAGES.length}`;

  const stage = STAGES[game.stageIndex] || STAGES[0];
  document.getElementById("hud-mode-title").textContent = game.mode.startsWith("adventure") ? "Aventure" : "Duel en Arène";
  document.getElementById("hud-stage").textContent = game.mode.startsWith("adventure")
    ? `${stage.num} / ${STAGES.length}`
    : `Manche ${game.roundScore[0] + game.roundScore[1] + 1}`;
  document.getElementById("hud-lives").textContent = game.mode.startsWith("adventure")
    ? String(game.sharedLives)
    : `Objectif ${game.versusWinsNeeded}`;
  document.getElementById("hud-enemies").textContent = String(game.enemies.length);

  const p1 = game.players[0];
  if (p1) {
    document.getElementById("hud-p1-name").textContent = p1.char.name;
    document.getElementById("hud-p1-arrows").textContent = String(p1.quiver.length);
    const top1 = p1.quiver[p1.quiver.length - 1];
    document.getElementById("hud-p1-arrow-type").textContent = top1 ? (ARROW_TYPES[top1]?.label || top1) : "Vide";
    document.getElementById("hud-p1-shield").textContent = p1.shield ? "Bouclier sacré" : "Aucune";
    document.getElementById("hud-p1-score").textContent = game.mode.startsWith("versus")
      ? `${game.roundScore[0]} pts`
      : `${p1.kills} élim.`;
  }

  const p2 = game.players[1];
  if (p2) {
    document.getElementById("hud-p2-name").textContent = p2.char.name + (p2.isAI ? " (IA)" : "");
    document.getElementById("hud-p2-status").textContent = p2.alive ? "Actif" : "À réanimer";
    document.getElementById("hud-p2-arrows").textContent = String(p2.quiver.length);
    const top2 = p2.quiver[p2.quiver.length - 1];
    document.getElementById("hud-p2-arrow-type").textContent = top2 ? (ARROW_TYPES[top2]?.label || top2) : "Vide";
    document.getElementById("hud-p2-score").textContent = game.mode.startsWith("versus")
      ? `${game.roundScore[1]} pts`
      : `${p2.kills} élim.`;
  } else {
    document.getElementById("hud-p2-name").textContent = "Allié / J2";
    document.getElementById("hud-p2-status").textContent = "Solo";
    document.getElementById("hud-p2-arrows").textContent = "-";
    document.getElementById("hud-p2-arrow-type").textContent = "-";
    document.getElementById("hud-p2-score").textContent = "-";
  }
}

/* =========================================================================
   14. ÉCRAN DE PRÉPARATION (SETUP)
   ========================================================================= */
let selectedStartStageIdx = 0;

function openSetup(mode) {
  game.mode = mode;
  game.state = "setup";
  selectedStartStageIdx = Math.min(saveData.maxStageReached - 1, STAGES.length - 1);

  const isSolo = mode === "adventure-solo";
  const isVersus = mode.startsWith("versus");

  document.getElementById("setup-heading").textContent = isVersus
    ? "Préparation du Duel en Arène"
    : "Préparation de l'Expédition";

  document.getElementById("p2-setup-box").classList.toggle("hidden", isSolo);
  document.getElementById("p2-setup-title").textContent = mode === "adventure-ai"
    ? "Compagnon IA (Allié)"
    : mode === "versus-ai"
      ? "Adversaire IA"
      : "Joueur 2 (Flèches ou Manette 2)";

  document.getElementById("setup-adventure-stages").classList.toggle("hidden", isVersus);
  document.getElementById("setup-versus-variants").classList.toggle("hidden", !isVersus);

  refreshSetupSelectors();
  renderStageGrid();
  renderVariantGrid();
  showOverlay("screen-setup");
}

function refreshSetupSelectors() {
  const unlockedChars = CHARACTERS.filter((c) => saveData.unlockedChars.includes(c.id));
  const unlockedOutfits = OUTFITS.filter((o) => saveData.unlockedOutfits.includes(o.id));

  const c1 = unlockedChars.find((c) => c.id === saveData.p1Char) || unlockedChars[0];
  const o1 = unlockedOutfits.find((o) => o.id === saveData.p1Outfit) || unlockedOutfits[0];
  saveData.p1Char = c1.id;
  saveData.p1Outfit = o1.id;

  document.getElementById("p1-char-name").textContent = c1.name;
  document.getElementById("p1-outfit-name").textContent = o1.name;
  document.getElementById("p1-char-perk").textContent = c1.perkText;

  const c2 = unlockedChars.find((c) => c.id === saveData.p2Char) || unlockedChars[unlockedChars.length > 1 ? 1 : 0];
  const o2 = unlockedOutfits.find((o) => o.id === saveData.p2Outfit) || unlockedOutfits[0];
  saveData.p2Char = c2.id;
  saveData.p2Outfit = o2.id;

  document.getElementById("p2-char-name").textContent = c2.name;
  document.getElementById("p2-outfit-name").textContent = o2.name;
  document.getElementById("p2-char-perk").textContent = c2.perkText;
}

function cycleOption(list, currentId, dir) {
  const idx = list.findIndex((item) => item.id === currentId);
  const nextIdx = (idx + dir + list.length) % list.length;
  return list[nextIdx].id;
}

function renderStageGrid() {
  const grid = document.getElementById("stage-selector-grid");
  grid.innerHTML = "";
  STAGES.forEach((st, idx) => {
    const unlocked = st.num <= saveData.maxStageReached;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "stage-btn" + (st.isBoss ? " boss" : "") + (idx === selectedStartStageIdx ? " primary" : "");
    btn.disabled = !unlocked;
    btn.innerHTML = `<strong>Étape ${st.num}</strong><span>${st.name.replace(/^\d+\.\s*/, "")}</span>`;
    btn.onclick = () => {
      selectedStartStageIdx = idx;
      renderStageGrid();
    };
    grid.appendChild(btn);
  });
}

function renderVariantGrid() {
  const grid = document.getElementById("variant-selector-grid");
  grid.innerHTML = "";
  VERSUS_VARIANTS.forEach((v) => {
    const div = document.createElement("div");
    div.className = "variant-item" + (game.variants[v.id] ? " active" : "");
    div.innerHTML = `<span>${v.label}</span><strong>${game.variants[v.id] ? "OUI" : "NON"}</strong>`;
    div.onclick = () => {
      game.variants[v.id] = !game.variants[v.id];
      renderVariantGrid();
    };
    grid.appendChild(div);
  });
}

function initSharedLives() {
  let lives = getDiffMult().lives;
  if (game.players.some((p) => p.char.id === "clara")) {
    lives += 1;
  }
  game.sharedLives = lives;
}

function launchConfiguredMatch() {
  game.players = [];
  game.roundScore = [0, 0];

  const p1 = new Archer(0, saveData.p1Char, saveData.p1Outfit, false, 1);
  game.players.push(p1);

  if (game.mode !== "adventure-solo") {
    const p2IsAI = game.mode === "adventure-ai" || game.mode === "versus-ai";
    const p2Team = game.mode.startsWith("versus") ? 2 : 1;
    const p2 = new Archer(1, saveData.p2Char, saveData.p2Outfit, p2IsAI, p2Team);
    game.players.push(p2);
  }

  initSharedLives();
  hideAllOverlays();
  game.state = "playing";
  loadStage(game.mode.startsWith("versus") ? 0 : selectedStartStageIdx);
  window.Salle.firstGuide("match", guideSteps("partie")).catch(() => {});
}

/* =========================================================================
   15. ARMURERIE & BOUTIQUE (DÉBLOCAGES)
   ========================================================================= */
let activeShopTab = "chars";

function openShop() {
  game.state = "shop";
  updateHud();
  renderShopItems();
  showOverlay("screen-shop");
}

function renderShopItems() {
  const container = document.getElementById("shop-items-container");
  container.innerHTML = "";

  if (activeShopTab === "chars") {
    CHARACTERS.forEach((c) => {
      const owned = saveData.unlockedChars.includes(c.id);
      const card = document.createElement("div");
      card.className = "shop-card" + (owned ? " owned" : "");
      card.innerHTML = `
        <div>
          <div class="shop-card-header">
            <span>${c.name}</span>
            <span>${owned ? "Débloqué" : c.cost + " écus"}</span>
          </div>
          <div style="font-size: 11.5px; color: #ffd166; margin: 2px 0 6px;">${c.title}</div>
          <div class="shop-card-desc">${c.perkText}</div>
        </div>
      `;
      const btn = document.createElement("button");
      btn.type = "button";
      if (owned) {
        btn.textContent = "Disponible";
        btn.disabled = true;
      } else {
        btn.className = "primary";
        btn.textContent = `Recruter (${c.cost} écus)`;
        btn.disabled = saveData.gold < c.cost;
        btn.onclick = () => {
          if (saveData.gold >= c.cost) {
            saveData.gold -= c.cost;
            saveData.unlockedChars.push(c.id);
            persistSave();
            sound.sfxCoin();
            updateHud();
            renderShopItems();
          }
        };
      }
      card.appendChild(btn);
      container.appendChild(card);
    });
  } else if (activeShopTab === "outfits") {
    OUTFITS.forEach((o) => {
      const owned = saveData.unlockedOutfits.includes(o.id);
      const card = document.createElement("div");
      card.className = "shop-card" + (owned ? " owned" : "");
      card.innerHTML = `
        <div>
          <div class="shop-card-header">
            <span>${o.name}</span>
            <span>${owned ? "Acquise" : o.cost + " écus"}</span>
          </div>
          <div style="display:flex; gap:6px; margin: 6px 0;">
            <span style="width:18px; height:18px; background:${o.primary}; border:1px solid #fff; display:inline-block;"></span>
            <span style="width:18px; height:18px; background:${o.secondary}; border:1px solid #fff; display:inline-block;"></span>
            <span style="width:18px; height:18px; background:${o.cape}; border:1px solid #fff; display:inline-block;"></span>
          </div>
          <div class="shop-card-desc">${o.desc}</div>
        </div>
      `;
      const btn = document.createElement("button");
      btn.type = "button";
      if (owned) {
        btn.textContent = "Dans le vestiaire";
        btn.disabled = true;
      } else {
        btn.className = "primary";
        btn.textContent = `Acquérir (${o.cost} écus)`;
        btn.disabled = saveData.gold < o.cost;
        btn.onclick = () => {
          if (saveData.gold >= o.cost) {
            saveData.gold -= o.cost;
            saveData.unlockedOutfits.push(o.id);
            persistSave();
            sound.sfxCoin();
            updateHud();
            renderShopItems();
          }
        };
      }
      card.appendChild(btn);
      container.appendChild(card);
    });
  } else {
    UPGRADES.forEach((u) => {
      const owned = saveData.unlockedUpgrades.includes(u.id);
      const card = document.createElement("div");
      card.className = "shop-card" + (owned ? " owned" : "");
      card.innerHTML = `
        <div>
          <div class="shop-card-header">
            <span>${u.name}</span>
            <span>${owned ? "Active" : u.cost + " écus"}</span>
          </div>
          <div class="shop-card-desc" style="margin-top:6px;">${u.desc}</div>
        </div>
      `;
      const btn = document.createElement("button");
      btn.type = "button";
      if (owned) {
        btn.textContent = "Dotation permanente";
        btn.disabled = true;
      } else {
        btn.className = "primary";
        btn.textContent = `Débloquer (${u.cost} écus)`;
        btn.disabled = saveData.gold < u.cost;
        btn.onclick = () => {
          if (saveData.gold >= u.cost) {
            saveData.gold -= u.cost;
            saveData.unlockedUpgrades.push(u.id);
            persistSave();
            sound.sfxCoin();
            updateHud();
            renderShopItems();
          }
        };
      }
      card.appendChild(btn);
      container.appendChild(card);
    });
  }
}

/* =========================================================================
   16. LIAISON DES ÉVÉNEMENTS DOM ET BOUCLE ANIMATION
   ========================================================================= */
document.querySelectorAll("#screen-title [data-action]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const act = btn.dataset.action;
    if (act === "setup-adventure-solo") openSetup("adventure-solo");
    else if (act === "setup-adventure-ai") openSetup("adventure-ai");
    else if (act === "setup-adventure-coop") openSetup("adventure-coop");
    else if (act === "setup-versus-ai") openSetup("versus-ai");
    else if (act === "setup-versus-2p") openSetup("versus-2p");
    else if (act === "open-shop") openShop();
    else if (act === "open-controls") {
      game.state = "controls";
      showOverlay("screen-controls");
    } else if (act === "guide") window.Salle.guide(guideSteps());
    else if (act === "toggle-fullscreen") toggleFullscreen();
  });
});

// Sélecteurs Setup
document.getElementById("p1-char-prev").onclick = () => {
  const list = CHARACTERS.filter((c) => saveData.unlockedChars.includes(c.id));
  saveData.p1Char = cycleOption(list, saveData.p1Char, -1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p1-char-next").onclick = () => {
  const list = CHARACTERS.filter((c) => saveData.unlockedChars.includes(c.id));
  saveData.p1Char = cycleOption(list, saveData.p1Char, 1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p1-outfit-prev").onclick = () => {
  const list = OUTFITS.filter((o) => saveData.unlockedOutfits.includes(o.id));
  saveData.p1Outfit = cycleOption(list, saveData.p1Outfit, -1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p1-outfit-next").onclick = () => {
  const list = OUTFITS.filter((o) => saveData.unlockedOutfits.includes(o.id));
  saveData.p1Outfit = cycleOption(list, saveData.p1Outfit, 1);
  persistSave();
  refreshSetupSelectors();
};

document.getElementById("p2-char-prev").onclick = () => {
  const list = CHARACTERS.filter((c) => saveData.unlockedChars.includes(c.id));
  saveData.p2Char = cycleOption(list, saveData.p2Char, -1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p2-char-next").onclick = () => {
  const list = CHARACTERS.filter((c) => saveData.unlockedChars.includes(c.id));
  saveData.p2Char = cycleOption(list, saveData.p2Char, 1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p2-outfit-prev").onclick = () => {
  const list = OUTFITS.filter((o) => saveData.unlockedOutfits.includes(o.id));
  saveData.p2Outfit = cycleOption(list, saveData.p2Outfit, -1);
  persistSave();
  refreshSetupSelectors();
};
document.getElementById("p2-outfit-next").onclick = () => {
  const list = OUTFITS.filter((o) => saveData.unlockedOutfits.includes(o.id));
  saveData.p2Outfit = cycleOption(list, saveData.p2Outfit, 1);
  persistSave();
  refreshSetupSelectors();
};

document.getElementById("btn-setup-back").onclick = () => {
  game.state = "title";
  showOverlay("screen-title");
};
document.getElementById("btn-setup-start").onclick = launchConfiguredMatch;

// Onglets Armurerie
document.querySelectorAll(".shop-tab-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".shop-tab-btn").forEach((b) => b.classList.remove("primary"));
    btn.classList.add("primary");
    activeShopTab = btn.dataset.tab;
    renderShopItems();
  };
});
document.getElementById("btn-shop-back").onclick = () => {
  game.state = "title";
  showOverlay("screen-title");
};
document.getElementById("btn-reset-save").onclick = () => {
  window.Salle.confirm("Effacer la progression, les écus d'or et tous les achats de l'armurerie ?", { ok: "Effacer", cancel: "Garder" }).then((ok) => {
    if (!ok) return;
    saveData = defaultSave();
    persistSave();
    updateHud();
    renderShopItems();
  });
};

document.getElementById("btn-controls-back").onclick = () => {
  game.state = "title";
  showOverlay("screen-title");
};

// Boutons HUD
document.getElementById("btn-hud-pause").onclick = () => window.Salle.open();
document.getElementById("btn-hud-fs").onclick = toggleFullscreen;
document.getElementById("btn-hud-guide").onclick = () => window.Salle.guide(guideSteps());

document.getElementById("btn-end-menu").onclick = () => {
  sound.stopMusic();
  game.state = "title";
  updateHud();
  showOverlay("screen-title");
};

