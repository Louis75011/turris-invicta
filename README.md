# Turris Invicta : Les Archers du Rempart

Simili de *TowerFall Ascension* : des archers défendent la tour dans une arène toroïdale. On sort par un bord de l'écran, on rentre par l'autre, et les flèches aussi.

**Jouer : https://turris-invicta.vercel.app**

Hommage amateur, gratuit et sans lien avec les auteurs de *TowerFall Ascension*. Une salle parmi [La salle de jeux](https://salle-de-jeux-louis.vercel.app).

## Modes

- **Aventure** : 10 étapes (huit niveaux et deux boss), seul, avec un compagnon IA, ou à deux en coopération sur le même écran. Les alliés tombés se relèvent en restant près d'eux.
- **Duel en arène** : un joueur contre l'IA, ou deux joueurs. Premier à 5 manches, six variantes : carquois infini, bouclier au départ, gravité céleste, explosion à l'élimination, flèches véloces, pluie de feu grégeois.
- **Armurerie** : 80 écus d'or au départ ; six archers, cinq tenues et quatre dotations de départ à débloquer. Sauvegarde dans le navigateur (et code de sauvegarde dans le menu Pause).

## Le jeu

- Arène 4:3 de 960 x 720, grille de 24 x 18 tuiles de 40 px, espace toroïdal.
- Carquois de 3 flèches, flèches spéciales : Feu Grégeois, Rayon Solaire, Épines, Tarière, Plume, Foudre.
- Saut mural, esquive, capture de flèche, écrasement (sauter sur la tête).

## Commandes

| Action | Joueur 1 | Joueur 2 | Manette |
|---|---|---|---|
| Déplacer, viser | ZQSD ou WASD (flèches en solo) | Flèches | Stick gauche ou croix |
| Sauter, saut mural | Espace | Entrée ou M | A |
| Bander l'arc, tirer (relâcher) | E ou G | K ou Ctrl droit | X ou gâchette droite |
| Esquiver, capturer une flèche | Maj gauche ou R | L ou 0 du pavé | B ou gâchettes |
| Pause | Échap | Échap | Start |
| Plein écran | F | F | |

Les manettes virtuelles du Steam Deck sont écartées quand une vraie manette est présente.

## Menu Pause commun

`js/socle.js` est le menu commun de la salle de jeux : volumes (musique, bruitages), difficulté à trois niveaux (vies communes, points de vie et vitesse des ennemis), plein écran, commandes, records, code de sauvegarde, « Comment jouer » (tutoriel en bulles à la première partie), retour au titre et retour à la salle de jeux.

## Développement

Pas d'étape de compilation : HTML, CSS et JavaScript simples, sans dépendance.

```
index.html, css/style.css
js/donnees.js     catalogues (archers, tenues, dotations, flèches, variantes)
js/sauvegarde.js  sauvegarde locale
js/audio.js       synthétiseur Web Audio
js/niveaux.js     les 10 étapes et leurs vagues
js/entrees.js     clavier et manettes
js/moteur.js      physique toroïdale, archers, flèches, ennemis, boss, IA
js/rendu.js       rendu pixel-art sur canevas
js/interface.js   écrans, armurerie, tableau de bord
js/jeu.js         menu Pause commun, tutoriel, boucle
js/socle.js       menu commun de la salle de jeux
outils/controle.mjs   contrôle dans un navigateur invisible et muet
outils/captures.mjs   captures du portail
```

```
node outils/controle.mjs
```

Le contrôle (Playwright, Chromium sans fenêtre, sans son) passe tous les écrans, joue au clavier et à une manette simulée, fait jouer des aventures et des duels entiers à l'IA, mesure la fluidité et exige zéro erreur de console.

## Licence

MIT, voir `LICENSE`.
