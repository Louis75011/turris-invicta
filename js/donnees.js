"use strict";

const WIDTH = 960;
const HEIGHT = 720;
const TILE = 40; // Grille 24 x 18 tuiles
const COLS = 24;
const ROWS = 18;
const GRAVITY = 1520;
const MAX_FALL = 740;
const MAX_QUIVER = 8; // arrows picked up from the scenery stop at this count
const MAX_STUCK = 36; // arrows left in the scenery, the oldest crumble

const SAVE_KEY = "turris_invicta_save_v1";

const CHARACTERS = [
  {
    id: "marcus",
    name: "Marcus Valerius",
    title: "Légionnaire de Rome",
    cost: 0,
    skin: "#e5b887",
    hair: "#3b2314",
    crest: "#c92a2a",
    perkText: "Équilibre martial : +1 flèche dans le carquois de base (4 flèches).",
    bonusArrows: 1,
    speedMult: 1.0,
    startShield: false,
    favArrow: "standard"
  },
  {
    id: "jeanne",
    name: "Jeanne d'Arc",
    title: "Pucelle d'Orléans",
    cost: 0,
    skin: "#f3cfb3",
    hair: "#5c3818",
    crest: "#2b6cb0",
    perkText: "Étendard d'Orléans : réanimation des alliés 40% plus rapide.",
    bonusArrows: 0,
    speedMult: 1.04,
    startShield: false,
    favArrow: "feather"
  },
  {
    id: "sebastien",
    name: "Saint Sébastien",
    title: "Centurion Prétorien",
    cost: 140,
    skin: "#dfb183",
    hair: "#261810",
    crest: "#d97706",
    perkText: "Maître de l'arc : décochage rapide et fenêtre de capture élargie.",
    bonusArrows: 0,
    speedMult: 1.05,
    startShield: false,
    favArrow: "laser"
  },
  {
    id: "godefroy",
    name: "Godefroy de Bouillon",
    title: "Avoué du Saint-Sépulcre",
    cost: 260,
    skin: "#e8be94",
    hair: "#7c5832",
    crest: "#e2e8f0",
    perkText: "Rempart croisé : commence chaque étape avec un Bouclier sacré.",
    bonusArrows: 0,
    speedMult: 0.96,
    startShield: true,
    favArrow: "bomb"
  },
  {
    id: "roland",
    name: "Roland de Roncevaux",
    title: "Preux Paladin",
    cost: 420,
    skin: "#ecc29c",
    hair: "#8c4a27",
    crest: "#eab308",
    perkText: "Fureur d'Oliphant : vitesse de course accrue et écrasement dévastateur.",
    bonusArrows: 0,
    speedMult: 1.12,
    startShield: false,
    favArrow: "drill"
  },
  {
    id: "clara",
    name: "Sœur Clara",
    title: "Hospitalière de l'Ordre",
    cost: 600,
    skin: "#f6d7be",
    hair: "#4a2c18",
    crest: "#38a169",
    perkText: "Grâce hospitalière : octroie +1 vie commune supplémentaire au groupe, comme une plume de phénix gardée en réserve.",
    bonusArrows: 0,
    speedMult: 1.02,
    startShield: false,
    favArrow: "bolt"
  }
];

const OUTFITS = [
  {
    id: "militia",
    name: "Tunique de Milice",
    cost: 0,
    primary: "#3b5284",
    secondary: "#8c6239",
    cape: "#24365c",
    desc: "Tenue réglementaire en lin renforcé et cuir bouilli."
  },
  {
    id: "imperial",
    name: "Manteau Pourpre Impérial",
    cost: 110,
    primary: "#8b1e24",
    secondary: "#e8a820",
    cape: "#631217",
    desc: "Cape pourpre bordée d'or des officiers de la Garde."
  },
  {
    id: "crusader",
    name: "Armure de Croisé",
    cost: 220,
    primary: "#cbd5e1",
    secondary: "#b8292f",
    cape: "#f8fafc",
    desc: "Cotte de mailles argentée frappée de la croix."
  },
  {
    id: "monastic",
    name: "Capuce Monastique",
    cost: 340,
    primary: "#5c4033",
    secondary: "#d6c7b2",
    cape: "#3e2a20",
    desc: "Bure sombre et capuche discrète des veilleurs d'abbaye."
  },
  {
    id: "triumph",
    name: "Cuirasse Dorée du Triomphe",
    cost: 520,
    primary: "#eab308",
    secondary: "#1e3a8a",
    cape: "#1d4ed8",
    desc: "Armure d'apparat forgée pour les vainqueurs du Rempart."
  }
];

const UPGRADES = [
  {
    id: "quiver_plus",
    name: "Carquois d'Appoint (+1 Flèche)",
    cost: 120,
    desc: "Ajoute 1 flèche standard supplémentaire au départ de chaque manche."
  },
  {
    id: "start_feather",
    name: "Dotation : Flèche Plume",
    cost: 180,
    desc: "Démarre chaque étape avec une Flèche Plume rectiligne en tête du carquois."
  },
  {
    id: "start_bomb",
    name: "Dotation : Feu Grégeois",
    cost: 250,
    desc: "Démarre chaque étape avec une Flèche Explosive dans le carquois."
  },
  {
    id: "gold_magnet",
    name: "Bourse Bénie (+25% Écus)",
    cost: 300,
    desc: "Augmente de 25% tous les gains d'écus d'or en combat et dans les coffres."
  }
];

const ARROW_TYPES = {
  standard: { label: "Standard", color: "#f4ebd9", tip: "#94a3b8" },
  bomb:     { label: "Feu Grégeois", color: "#fb923c", tip: "#ef4444" },
  laser:    { label: "Rayon Solaire", color: "#38bdf8", tip: "#e0f2fe" },
  bramble:  { label: "Épines", color: "#4ade80", tip: "#15803d" },
  drill:    { label: "Tarière", color: "#c084fc", tip: "#7e22ce" },
  feather:  { label: "Plume", color: "#fde047", tip: "#fef08a" },
  bolt:     { label: "Foudre", color: "#60a5fa", tip: "#ffffff" }
};

const VERSUS_VARIANTS = [
  { id: "infiniteArrows", label: "Carquois Infini" },
  { id: "startShield", label: "Bouclier au Départ" },
  { id: "lowGravity", label: "Gravité Céleste" },
  { id: "triggerCorpses", label: "Explosion à l'Élimination" },
  { id: "fastArrows", label: "Flèches Véloces" },
  { id: "allBomb", label: "Pluie de Feu Grégeois" }
];

/* =========================================================================
   2. SAUVEGARDE LOCALE & PARAMÈTRES
   ========================================================================= */
const defaultSave = () => ({
  gold: 80,
  unlockedChars: ["marcus", "jeanne"],
  unlockedOutfits: ["militia"],
  unlockedUpgrades: [],
  maxStageReached: 1,
  p1Char: "marcus",
  p1Outfit: "militia",
  p2Char: "jeanne",
  p2Outfit: "militia",
  stageStars: {}
});
