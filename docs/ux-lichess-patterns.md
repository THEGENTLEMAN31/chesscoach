# Patterns UX extraits de Lichess pour Cavalel

> Étude de lecture du code source de [lila](https://github.com/lichess-org/lila), commit `67990e12d0f26ceab31c88a53ba50c37823e2089` (7 décembre 2026).
> Lichess est sous AGPL-3.0. Ce document ne recopie aucun code : il décrit des comportements, des hiérarchies et des états, avec les chemins de fichiers permettant de vérifier chaque affirmation. Aucun code AGPL n'est destiné au dépôt Cavalel.
> Les chemins cités sont relatifs à la racine de lila. Les comportements marqués « non vérifié » n'ont pas été tracés jusqu'au bout.

## Méthode et périmètre

Modules lus en priorité :

- `ui/analyse/src` : revue de partie, liste de coups, navigation, menu d'actions, réglages, aide clavier.
- `ui/puzzle/src` : boucle d'exercice, états de feedback, session, clavier.
- `ui/round/src` : partie en cours, table de jeu, menu du plateau, clavier.
- `ui/dasher/src` : panneau de préférences rapides et menu utilisateur.
- `ui/chart/src` : courbe d'avantage et interactions.
- `ui/keyboardMove/src` : saisie de coups au clavier.
- `ui/lib/src/view`, `ui/lib/css` : primitives partagées, dialogues, boutons, media queries.
- `ui/site/src` : barre de navigation, gestion globale des raccourcis.
- `ui/bits/src` : modules fonctionnels (appel, authentification, chat, etc.). Dans l'arbre actuel, ce ne sont pas les primitives UI partagées. Celles-ci vivent dans `ui/lib/src/view` et `ui/lib/css/component`.

Limite : l'interface NVUI (lecteur d'écran) existe dans `ui/analyse/src/view/nvuiView.ts`, `ui/puzzle/src/view/nvuiView.ts` et `ui/round/src/view/nvuiView.ts`, mais elle n'a pas été auditée ici.

---

## 1. Revue de partie (`ui/analyse`)

### a. Ce que fait Lichess et pourquoi c'est efficace

**Hiérarchie : le plateau d'abord, les outils ensuite.**

Le rendu principal (`ui/analyse/src/view/main.ts`) compose dans l'ordre : plateau, jauge d'évaluation, outils, contrôles, sous-plateau, clavier, entraînement, panneau latéral, chat. La position dans le DOM ne fixe pas la position visuelle : une grille CSS place les zones selon la largeur (`ui/analyse/css/_layout.scss`).

En une colonne (mobile portrait), l'ordre est : plateau, contrôles, clavier, outils, panneau latéral, sous-plateau, chat. En deux colonnes, le plateau et la jauge occupent la gauche, les outils la droite, les contrôles passent sous les outils, le sous-plateau reste sous le plateau. En trois colonnes (à partir de 1260 px), le panneau latéral apparaît à gauche.

Conséquence : le plateau et les contrôles de navigation restent au-dessus de la ligne de flottaison. Les informations secondaires (analyse moteur, partage, chat) descendent ou passent dans une colonne.

**Contrôles de navigation : quatre boutons, des états désactivés, et la répétition à l'appui long.**

`ui/analyse/src/view/controls.ts` rend quatre boutons : premier, précédent, suivant, dernier. Premier et précédent sont désactivés si le chemin courant est vide. Suivant est désactivé si le nœud courant n'a aucun enfant. Dernier est désactivé quand on est déjà sur le dernier coup de la ligne principale.

Le même fichier branche `addPointerListeners` : un clic déclenche l'action, un appui long sur précédent/suivant répète l'action via `repeater`. Cela permet de parcourir une longue partie sans cliquer dix fois, sans ajouter de bouton « lecture ».

Sur mobile, la barre de contrôles ajoute un onglet « moteur » qui affiche la barre d'évaluation et le score. Sur desktop, ce même moteur est dans les outils. La bascule est décidée par `displayColumns() === 1` (`ui/lib/src/device.ts`), donc par la même media query que la grille.

**Menu d'actions : tout ce qui est rare est caché derrière un seul bouton.**

`ui/analyse/src/view/actionMenu.ts` regroupe dans un panneau unique : retourner le plateau, éditeur de position, s'entraîner contre l'ordinateur, apprendre de ses erreurs, continuer la partie, créer une étude, éditeur d'analyse, effacer les données locales, réglages. Le menu est ouvert par le bouton hamburger de la barre de contrôles ou par la touche `h`.

Le mode « rejouer » n'apparaît que si la ligne principale dépasse quatre coups. Les vitesses de lecture (rapide, lente, temps réel, par perte de centipions) sont proposées dans une section séparée. C'est de la divulgation progressive : l'action principale reste « naviguer dans les coups », le reste est accessible en un clic.

**Sous-plateau : des onglets, un seul panneau visible.**

`modules/analyse/src/main/ui/ReplayUi.scala` rend une barre d'onglets : analyse ordinateur, temps par coup, crosstable, partage et export. Un seul panneau est actif. La hauteur du panneau est limitée à 30 vh en une colonne et 240 px à partir de deux colonnes (`ui/analyse/css/_round-underboard.scss`). La barre d'onglets est une rangée de boutons de largeur égale, sans défilement horizontal.

Quand aucune analyse n'existe, le panneau « analyse ordinateur » ne montre pas un vide : il propose deux actions, demander une analyse serveur ou analyser sur l'appareil. C'est un état vide avec appel à l'action, pas un espace mort.

**Liste de coups : colonne par défaut, inline en option, commentaires visibles.**

`ui/analyse/src/treeView/treeView.ts` choisit entre vue colonne et vue inline. Par défaut, `inline` est faux (`ui/analyse/src/settingsCtrl.ts`), donc la vue colonne est utilisée. Les commentaires sont affichés par défaut (`showComments = true` dans `ui/analyse/src/ctrl.ts`) et basculés par `shift+c`. Le mode « disclosure » (replier/déplier les variantes) est faux par défaut.

Un clic sur un coup saute à ce coup. La liste défile automatiquement pour centrer le coup actif, avec un throttle de 200 ms (`autoScroll` dans `treeView.ts`). Le survol n'est pas nécessaire pour naviguer.

**Menu contextuel des coups : les actions rares au bon endroit.**

`ui/analyse/src/treeView/contextMenu.ts` ouvre un menu au clic droit sur desktop, au double-clic ou à l'appui long sur tactile (`treeView.ts`). Actions : replier/déplier tout, élaguer, promouvoir une variante, en faire la ligne principale, forcer en variante, copier le PGN, supprimer à partir d'ici. Le menu n'affiche que les actions pertinentes pour le coup ciblé.

Détail intéressant : au survol de « copier » ou « supprimer », le menu devient transparent pour laisser voir l'effet de prévisualisation sur la liste. C'est une confirmation visuelle avant une action destructive, sans boîte de dialogue.

**Courbe d'évaluation : une lecture rapide, pas un graphique de laboratoire.**

`ui/chart/src/acpl.ts` trace la probabilité de gain, pas le score brut. L'axe Y est fixé à `[-1.05, 1.05]`, l'axe X est masqué. La ligne zéro est plus marquée que les autres. Le remplissage est blanc au-dessus de zéro et noir en dessous. Le coup courant est une ligne verticale (`plyLine` dans `ui/chart/src/index.ts`). Un clic sur la courbe saute au demi-coup correspondant via `pubsub.emit('analysis.chart.click', data.index)`.

Le tooltip affiche le numéro de coup, le SAN et l'évaluation. Les gaffes, erreurs et imprécisions sont colorées. Les coups joués en « blur » (mode streamer) apparaissent en carrés. Au survol d'un symbole du résumé d'erreurs, les points correspondants sont mis en évidence (`christmasTree`).

Pourquoi c'est efficace : la courbe répond à une question simple (« qui était mieux, quand ? »), pas à une question statistique. Pas d'axes, pas de grille, pas de légende. Le clic sert à naviguer, pas seulement à lire.

**États de chargement, vide, erreur.**

- Chargement : l'analyse serveur affiche un calque avec le nom du moteur et un spinner (`ui/analyse/src/serverSideUnderboard.ts`, `startAdvantageChart`). La courbe peut être mise à jour partiellement.
- Vide : deux appels à l'action pour lancer une analyse (serveur ou local), voir plus haut.
- Erreur : le champ PGN prend une classe d'erreur et un message avec icône d'avertissement (`ui/analyse/src/view/components.ts`). Le champ FEN utilise `setCustomValidity` pour signaler une FEN invalide.

**Clavier : parité complète et aide intégrée.**

`ui/analyse/src/keyboard.ts` couvre la navigation, le retournement, le menu, le moteur, les flèches, l'explorateur, l'éditeur de plateau, les commentaires, la notation inline, les variantes. `?` ouvre une boîte d'aide générée par `modules/web/src/main/ui/help.scala`. L'URL `#keyboard` ouvre la même aide au chargement.

La gestion globale (`ui/site/src/mousetrap.ts`) ignore les raccourcis quand le focus est dans `INPUT`, `SELECT`, `OPTION`, `TEXTAREA` ou un élément contenteditable, et quand un dialogue modal est ouvert. `esc` échappe au filtre des champs de saisie, mais pas à la fermeture des dialogues modaux. C'est un point à reprendre tel quel dans Cavalel.

### b. Références à vérifier

- `ui/analyse/src/view/main.ts` : composition de la page.
- `ui/analyse/src/view/components.ts` : plateau, sous-plateau, FEN/PGN, matériel.
- `ui/analyse/src/view/controls.ts` : boutons de navigation, appui long, onglet moteur mobile.
- `ui/analyse/src/view/actionMenu.ts` : menu d'actions, vitesses de relecture.
- `ui/analyse/src/keyboard.ts` : raccourcis et aide.
- `ui/analyse/src/view/settingsView.ts` : réglages, aide au survol, aide tactile.
- `ui/analyse/src/treeView/treeView.ts` : choix colonne/inline, autoscroll, menu contextuel.
- `ui/analyse/src/treeView/contextMenu.ts` : actions sur un coup.
- `ui/analyse/src/treeView/inlineView.ts` : rendu des variantes et commentaires.
- `modules/analyse/src/main/ui/ReplayUi.scala` : onglets du sous-plateau et états vides.
- `ui/analyse/css/_layout.scss` : grille responsive.
- `ui/analyse/css/_tools-mobile.scss` : réordonnancement mobile des outils.
- `ui/analyse/css/_round-underboard.scss` : hauteur des panneaux, onglets.
- `ui/chart/src/acpl.ts`, `ui/chart/src/index.ts` : courbe, tooltip, clic, ligne de coup.
- `ui/site/src/mousetrap.ts` : filtrage global des raccourcis.

### c. Ce qu'on devrait adapter dans Cavalel

Cavalel a déjà une page `web/src/pages/GameReview.tsx` avec un plateau, un panneau latéral de 380 px et une bascule « Moteur / Teste-toi ». Les patterns transposables :

1. **Une barre de navigation de coups unique**, sous le plateau, avec premier, précédent, suivant, dernier, plus un bouton menu. Réutiliser le même composant dans la revue, l'entraînement et la partie. États désactivés explicites, appui long pour répéter.
2. **Un menu d'actions pour tout ce qui est rare** : retourner, copier la PGN, exporter, mode quiz, réglages d'affichage. Ne pas laisser ces actions dans le flux principal.
3. **Des onglets sous le plateau** pour « Analyse », « Coups », « Partage » si la page grandit. Un seul panneau visible, hauteur plafonnée, état vide avec bouton.
4. **La liste de coups comme navigation principale** : clic pour sauter, coup actif centré, commentaires basculables, menu contextuel sur un coup pour copier ou revenir à la position. Le composant `MoveList.tsx` existe déjà, il peut porter ces interactions.
5. **La courbe d'éval comme contrôle de navigation** : clic pour sauter au coup, ligne verticale du coup courant, tooltip avec SAN et éval, zéro marqué. `EvalCurve.tsx` possède déjà le clic, le crosshair et la ligne de sélection. La différence avec Lichess est assumée : Cavalel garde des axes et des marqueurs par classification. Ne pas copier la courbe sans axes, mais conserver le clic et la ligne de position.
6. **Trois états explicites** pour l'analyse : chargement avec libellé, vide avec « Lancer l'analyse », erreur avec message et réessai. Aujourd'hui `GameReview.tsx` affiche un panneau d'erreur pour l'analyse, mais le vide et le chargement méritent d'être traités comme des composants dédiés.
7. **Les raccourcis clavier** : `ArrowLeft/Right` existent déjà en mode moteur. Ajouter `j/k`, `Home/End`, `f`, `h`, `?`, et ignorer les inputs. Ajouter un dialogue d'aide.
8. **Le mode mobile** : masquer la jauge verticale si elle prend trop de place, afficher une barre d'éval compacte dans la barre de contrôles, réordonner les outils pour que le moteur passe avant la liste de coups.

### d. Ce qu'il ne faut pas reprendre

- La grille à trois colonnes avec panneau latéral à gauche, chat, études, relais, multi-échiquiers. Cavalel est un coach personnel, pas une plateforme de diffusion.
- Le système complet de variantes, glyphs 1 à 8, annotations de position, mode disclosure, étude collaborative. La complexité de `InlineView` et `ColumnView` est liée à l'ampleur de Lichess.
- Le pipeline d'analyse serveur, le cache cloud, les analyses partielles, les blurs de streamer. Cavalel analyse en local avec un moteur WASM.
- Les réglages d'affichage par utilisateur au nombre de treize. Garder trois ou quatre réglages utiles.
- Chart.js et son écosystème de plugins. Cavalel a déjà une couche de charts maison basée sur visx et motion.

---

## 2. Exercice (`ui/puzzle`)

### a. Ce que fait Lichess et pourquoi c'est efficace

**Une seule action principale : jouer le coup.**

La grille mobile (`ui/puzzle/css/_layout.scss`) empile : plateau, contrôles, outils, session, panneau latéral, clavier. La liste de coups est masquée en une colonne (`&__moves { display: none; }`) et réapparaît à partir de deux colonnes. Le plateau reste le centre de l'écran.

La barre de contrôles contient quatre boutons de navigation et un bouton menu. Elle ne contient pas « suivant » comme action principale : c'est le feedback qui propose de continuer après la résolution.

**Le feedback change d'état au même endroit.**

`ui/puzzle/src/view/feedback.ts` rend un panneau qui remplace son contenu selon `lastFeedback` :

- `init` : pièce de roi, « your turn », « find the best move for white/black », bouton indice et bouton solution.
- `good` : coche, « best move », « keep going ».
- `fail` : croix, « not the move », « try something else », boutons indice et solution.
- `win` : panneau `after` avec « puzzle complete », bouton « continue training », vote, lien « play against computer » (`ui/puzzle/src/view/after.ts`).

Le panneau ne se déplace pas, ne s'ouvre pas en modal, et garde la même position sous le plateau. L'utilisateur n'a pas à chercher où est le résultat.

**La solution est retardée, puis progressive.**

`ui/puzzle/src/ctrl.ts` (`initiate`) rend les boutons de solution disponibles après 4 secondes en mode classé et 2 secondes en mode non classé. Le bouton indice devient plein quand l'indice est affiché, vide sinon (`feedback.ts`). Le bouton solution reste secondaire, en style `button-empty`.

Après un échec, `applyProgress` repasse en mode `try`, rend la solution disponible, envoie le résultat et revient au coup précédent après 300 ms (instantané en mode aveugle). Après une réussite, le mode passe à `view`, le plateau est verrouillé, et le puzzle suivant est chargé si l'option « auto-next » est active.

**Les informations sensibles sont masquées pendant la recherche.**

Dans `ui/puzzle/src/view/side.ts`, l'identifiant du puzzle et sa note sont remplacés par un libellé « hidden » tant que le mode est `play` et qu'il ne s'agit pas d'une série. Le bouton « classé » est désactivé dès le premier coup ou dès qu'un indice a été affiché. La difficulté et l'auto-next sont dans le panneau latéral, pas dans le flux de résolution.

**La session est visible en permanence.**

`ui/puzzle/src/view/main.ts` affiche une bande de résultats : de petits carrés colorés pour les puzzles précédents, le courant mis en évidence, un lien pour recommencer. `ui/puzzle/src/session.ts` stocke jusqu'à 100 résultats pendant une heure. C'est un indicateur de progression immédiat, sans graphique.

**Le clavier couvre la boucle complète.**

`ui/puzzle/src/keyboard.ts` : flèches et `j/k` pour naviguer, `Home/End`, `n` pour le puzzle suivant, `f` pour retourner, `h` pour le menu, `l` pour le moteur, `space` pour jouer le meilleur coup ou activer le moteur, `?` pour l'aide, `G` pour un easter egg.

La saisie de coups (`ui/keyboardMove/src`) accepte SAN, UCI et ICCF. Elle gère les ambiguïtés (roque, promotion, capture), affiche une erreur visuelle et joue un son quand la saisie est invalide. Des commandes textuelles existent : `resign`, `draw`, `clock`, `who`, `next`, `upv`, `downv`, `help`. La touche `m` donne le focus au champ.

**États de chargement et d'erreur.**

- Le puzzle suivant est préparé via un `Deferred` (`next: Deferred<PuzzleData | ReplayEnd>`) et la page est réinitialisée par `initiate`. Je n'ai pas trouvé de squelette de chargement dédié dans les vues lues : l'interface reste sur l'ancien puzzle jusqu'à la résolution.
- Erreur : quand il n'y a plus de puzzle, `sendResult` affiche une alerte « No more puzzles available! Try another theme. » puis redirige vers `/training/themes`.
- Échec de coup : le coup est annulé, le feedback passe à `fail`, un son est joué.

### b. Références à vérifier

- `ui/puzzle/src/ctrl.ts` : machine à états (`init`, `play`, `try`, `view`), délais, auto-next, envoi du résultat.
- `ui/puzzle/src/view/main.ts` : grille, contrôles, session.
- `ui/puzzle/src/view/feedback.ts` : panneaux initial, bon, échec.
- `ui/puzzle/src/view/after.ts` : panneau de fin, vote, continuation.
- `ui/puzzle/src/view/side.ts` : informations masquées, difficulté, classé, auto-next.
- `ui/puzzle/src/view/tree.ts` : liste de coups et glyphes de résultat.
- `ui/puzzle/src/session.ts` : stockage de session.
- `ui/puzzle/src/keyboard.ts` : raccourcis.
- `ui/puzzle/css/_layout.scss` : ordre mobile et masquage de la liste de coups.
- `ui/puzzle/css/_session.scss` : bande de résultats.
- `ui/keyboardMove/src/keyboardMove.ts`, `keyboardSubmit.ts`, `exports.ts` : saisie clavier.

### c. Ce qu'on devrait adapter dans Cavalel

`web/src/pages/Training.tsx` a déjà une boucle quiz avec `revealed`, `autoNextQuiz` (1,6 s) et un état de score. Les patterns à ajouter :

1. **Un panneau de feedback fixe** sous le plateau, avec trois états : « À toi », « Bon coup », « Pas le coup ». Symbole, titre court, phrase d'action. Pas de modal, pas de toast.
2. **Un bouton « Continuer » explicite** après la réussite, même si l'auto-next existe. L'utilisateur doit pouvoir lire le résultat avant d'enchaîner.
3. **Retarder la solution** de 2 secondes, avec un bouton indice distinct du bouton solution. Le bouton solution reste secondaire.
4. **Masquer les métadonnées pendant la recherche** : concept, gravité, note de l'exercice. Les afficher dans le feedback après résolution.
5. **Une bande de session** : 8 à 12 derniers résultats, vert/rouge, courant mis en évidence. Plus lisible qu'un compteur « 3/5 » seul.
6. **Le clavier** : flèches et `j/k`, `n` pour l'exercice suivant, `h` pour les filtres, `?` pour l'aide. Ajouter `m` pour la saisie SAN si le champ est activé.
7. **Les filtres derrière un bouton** : `filtersOpen` existe déjà. Garder un seul panneau dépliable, avec les chips actuelles.
8. **Un état vide** pour « aucun exercice pour ce filtre », avec un bouton pour élargir le filtre.

### d. Ce qu'il ne faut pas reprendre

- Le classement Elo, les séries, le vote, le mode aveugle, la voix, le mode streamer, les variantes Crazyhouse.
- La difficulté par écart de points et le formulaire de difficulté. Cavalel choisit ses exercices dans les erreurs réelles de l'utilisateur.
- Le stockage de 100 résultats. Dix suffisent pour la mémoire de session.
- Le lien « play against computer » et l'analyse post-puzzle. Hors périmètre du coach.

---

## 3. Tableau de bord et panneau utilisateur (`ui/dasher`, puzzle dashboard)

### a. Ce que fait Lichess et pourquoi c'est efficace

**Le dasher est un panneau de réglages rapides, pas un tableau de bord analytique.**

`ui/dasher/src/dasher.ts` charge le panneau à la demande, affiche un spinner pendant le chargement, puis rend le mode par défaut `links`. `ui/dasher/src/ctrl.ts` définit les modes : liens, langue, son, thème, plateau, pièces. Chaque mode est un panneau qui remplace le contenu.

Le panneau fait 225 px de large (`ui/dasher/css/_dasher.scss`). Le mode `links` montre le profil, la boîte de réception, les préférences, le mode coach, le mode streamer, la déconnexion, puis des sous-menus pour langue, son, thème, plateau, pièces, et un accès au mode zen. Chaque sous-panneau a un en-tête avec une flèche de retour (`header` dans `ui/dasher/src/util.ts`).

Les réglages s'appliquent immédiatement, sans bouton « Enregistrer ». Les écritures sont regroupées par un debounce de 1 seconde (`PaneCtrl.postPref` dans `ui/dasher/src/interfaces.ts`). En cas d'échec, un message « Failed to save … » est annoncé (`site.announce`).

Pourquoi c'est efficace : le panneau est petit, hiérarchisé, et ne quitte jamais la page. Un seul niveau de profondeur, un retour évident, aucun formulaire long.

**Le vrai tableau de bord d'entraînement est ailleurs.**

`ui/puzzle/src/puzzle.dashboard.ts` initialise un graphique radar des performances. `ui/puzzle/css/_dashboard.scss` montre une rangée de métriques (flex), qui passe en colonne sous 650 px, un sélecteur de période, et un état vide centré (`.puzzle-dashboard__empty`). C'est une page de synthèse, pas un panneau de réglages.

### b. Références à vérifier

- `ui/dasher/src/dasher.ts` : chargement paresseux, spinner, rendu.
- `ui/dasher/src/ctrl.ts` : modes et navigation interne.
- `ui/dasher/src/links.ts` : menu utilisateur.
- `ui/dasher/src/util.ts` : en-tête avec retour.
- `ui/dasher/src/interfaces.ts` : debounce des préférences, gestion d'échec.
- `ui/dasher/src/theme.ts` : exemple de panneau de réglages.
- `ui/dasher/css/_dasher.scss` : largeur et styles.
- `ui/puzzle/src/puzzle.dashboard.ts` : radar.
- `ui/puzzle/css/_dashboard.scss` : métriques, responsive, état vide.

### c. Ce qu'on devrait adapter dans Cavalel

1. **Un panneau de réglages en feuille latérale** (ou `Sheet` mobile) avec des sections courtes : Apparence, Plateau, Analyse, Compte. Chaque section a un en-tête et un retour. Application immédiate, pas de bouton Enregistrer.
2. **Un indicateur d'état de synchronisation** dans le panneau, comme le ping de Lichess : « synchronisé », « en attente », « hors ligne ». Cavalel a déjà `sync_queue`, ce serait sa place.
3. **Un tableau de bord avec 3 ou 4 indicateurs** : Elo actuel, parties analysées, précision moyenne, série d'exercices. Une seule courbe ou un seul radar. Un sélecteur de période. Un état vide avec « Importer une partie ».
4. **Des transitions immédiates** : basculer un réglage doit se voir tout de suite, même si l'écriture réseau arrive après. En cas d'échec, revenir à l'état précédent et afficher un message.
5. **Un seul niveau de profondeur** : le panneau principal liste les sections, chaque section est un écran avec retour. Pas de sous-sous-menu.

### d. Ce qu'il ne faut pas reprendre

- Les options de thème, de plateau, de pièces, de son, de langue, de pièces 3D. Cavalel a un thème clair/sombre et un plateau unique.
- Le radar de performances si les données sont trop rares. Un graphique vide ou faux est pire qu'un indicateur textuel.
- Le ping serveur et les détails d'infrastructure.
- La largeur fixe de 225 px. Utiliser une largeur fluide avec un maximum.

---

## 4. Partie en cours (`ui/round`)

### a. Ce que fait Lichess et pourquoi c'est efficace

**Le plateau domine, la table autour.**

`ui/round/src/view/main.ts` compose : bascule mode aveugle, plateau, barre vocale éventuelle, différences de matériel, table (joueurs, horloges, boutons), différences de matériel, saisie clavier. La table est le panneau de contexte : nom, classement, horloge, actions.

Les horloges sont dans la table, pas dans le plateau. Les différences de matériel sont des bandes fines au-dessus et en dessous du plateau. Le reste est masqué.

**Les actions de partie sont contextuelles.**

`ui/round/src/view/table.ts` affiche les boutons disponibles selon l'état : abandonner, proposer une nulle, prendre une revanche, suivre le tournoi, etc. Quand une question est en attente (proposition de nulle, revanche), `prompt` remplace les boutons par deux actions, oui et non, avec le texte de la question au centre. C'est une confirmation inline, pas un modal.

**Chargement.**

`isLoading` affiche une icône `ddloader` à la place des boutons. Pas de skeleton de plateau : le plateau reste visible, seule la zone d'action indique l'attente.

**Mobile.**

`ui/round/src/view/boardMenu.ts` adapte le menu au portrait tactile : option « afficher l'horloge à gauche », masquage du mode streamer et de la saisie clavier, vibration si disponible. Le menu reste un panneau qui se ferme au clic extérieur (`boardMenu` dans `ui/lib/src/view/boardMenu.ts`).

**Clavier.**

`ui/round/src/keyboard.ts` : flèches et `j/k` pour revoir les coups, `Home/End`, `f` pour retourner, `z` pour le mode zen, `h` pour le menu, `?` pour l'aide, `m` pour la saisie clavier, `F` et `G` pour des easter eggs. La navigation dans les coups est la même que dans l'analyse et les puzzles.

### b. Références à vérifier

- `ui/round/src/view/main.ts` : composition.
- `ui/round/src/view/table.ts` : joueurs, horloges, actions, question inline, loader.
- `ui/round/src/view/boardMenu.ts` : menu adapté au mobile.
- `ui/round/src/keyboard.ts` : raccourcis.
- `ui/lib/src/view/boardMenu.ts` : fermeture au clic extérieur.
- `ui/round/src/ctrl.ts` : états de partie.

### c. Ce qu'on devrait adapter dans Cavalel

Cavalel n'est pas un site de jeu en direct, mais le pattern de « partie en cours » peut servir pour le mode quiz ou une partie contre le moteur :

1. **Plateau dominant, contexte autour** : joueurs, horloge, statut. Pas de panneau d'analyse pendant le jeu.
2. **Confirmation inline** pour les actions destructives ou les propositions : remplacer les boutons par oui/non, avec la question au centre.
3. **Un loader local** : seule la zone d'action montre l'attente, le plateau reste stable.
4. **Un menu de plateau** pour retourner, masquer les coordonnées, activer la saisie clavier. Fermeture au clic extérieur.
5. **La même barre de navigation de coups** que la revue, pour revoir la partie après coup.

### d. Ce qu'il ne faut pas reprendre

- Les liens tournoi, suisse, revanche, takeback, abandon, berserk. Hors périmètre.
- Le mode zen, le mode aveugle, les easter eggs.
- La gestion de partie en temps réel par sockets, les premoves, les clocks serveur.
- La table complexe avec classements et titres.

---

## 5. Navigation mobile et breakpoints

### a. Ce que fait Lichess et pourquoi c'est efficace

**Un seul modèle de colonnes, calculé en CSS.**

`ui/lib/css/layout/_vars.scss` définit une variable CSS `---display-columns` à 1, 2 ou 3 selon trois media queries :

- une colonne : largeur maximale 800 px et orientation portrait (`mq-is-col1`).
- deux colonnes : largeur minimale 800 px ou orientation paysage (`mq-at-least-col2`).
- trois colonnes : largeur minimale 1260 px (`mq-at-least-col3`).

Les valeurs sont dans `ui/lib/css/abstract/_variables.scss` (`$small: 800px`, `$x-large: 1260px`). Les media queries sont dans `ui/lib/css/abstract/_media-queries.scss`.

Le JavaScript ne devine pas la largeur : `displayColumns()` lit la valeur calculée de `---display-columns` sur `body`, la met en cache, et invalide le cache au redimensionnement (`ui/lib/src/device.ts`). CSS et JS partagent donc la même source de vérité.

**La navigation principale bascule à 1020 px.**

`$topnav-visible: 1020px`. En dessous, la barre de navigation horizontale est remplacée par un bouton hamburger et un panneau latéral (`ui/lib/css/header/_topnav-hidden.scss`). Le panneau est fixé sous l'en-tête, occupe toute la hauteur, avec une largeur maximale de 80 %, bloque le défilement du corps (`topBar.ts`), ajoute un masque sur le reste de la page, et se referme via le hamburger ou le masque. L'icône hamburger s'anime en croix.

Au-dessus de 1020 px, les sections de navigation sont visibles, avec des menus déroulants au survol ou au clic (`_topnav-visible.scss`). Sur tactile, le clic sur une section ouvre le menu au lieu de suivre le lien (`topBar.ts`).

**Les sous-navigations deviennent des rangées défilantes.**

`ui/lib/css/component/_subnav.scss` : sous 800 px, la sous-navigation est une rangée horizontale avec défilement, barre de défilement masquée, élément actif souligné. C'est le pattern à reprendre pour les onglets secondaires.

**En-tête collant.**

`ui/lib/css/header/_header.scss` définit un en-tête sticky avec une classe `scrolled` (fond, bordure, ombre) et une classe `hide` (translation vers le haut). Je n'ai pas tracé le code qui déclenche `hide` ; seule la règle CSS est vérifiée.

### b. Références à vérifier

- `ui/lib/css/layout/_vars.scss` : `---display-columns`.
- `ui/lib/css/abstract/_media-queries.scss` : définitions des colonnes.
- `ui/lib/css/abstract/_variables.scss` : valeurs 800, 1020, 1260.
- `ui/lib/src/device.ts` : lecture et cache de `---display-columns`.
- `ui/site/src/topBar.ts` : ouverture du menu, blocage du scroll, fermeture.
- `ui/lib/css/header/_topnav-hidden.scss` : panneau mobile.
- `ui/lib/css/header/_topnav-visible.scss` : navigation desktop.
- `ui/lib/css/component/_subnav.scss` : sous-navigation défilante.

### c. Ce qu'on devrait adapter dans Cavalel

`web/src/components/Layout.tsx` a déjà une barre latérale desktop et une barre inférieure mobile à cinq éléments. Les patterns à ajouter :

1. **Une seule source de breakpoints** : déclarer les zones dans le CSS (variables ou classes Tailwind), et exposer un hook React qui lit la même valeur, plutôt que de multiplier les `window.innerWidth`.
2. **Trois zones plutôt que deux** : barre inférieure sur mobile, rail compact sur tablette, barre latérale complète sur desktop. Aujourd'hui le seuil `md` fait tout basculer d'un coup.
3. **Cinq éléments maximum dans la barre inférieure** : Aujourd'hui, Parties, Entraînement, Progression, Profil. Les réglages et la déconnexion restent dans l'en-tête.
4. **Des sous-onglets défilants** pour les filtres d'entraînement, les onglets d'analyse, les périodes de progression. Masquer la barre de défilement, souligner l'actif, garder la cible tactile à 44 px.
5. **Un menu mobile plein écran** si la navigation grandit : fond opaque, blocage du scroll, fermeture au clic, icône qui devient croix. Le pattern de `topBar.ts` est solide.
6. **Respecter les zones sûres** : `pb-[env(safe-area-inset-bottom)]` est déjà présent, à conserver.

### d. Ce qu'il ne faut pas reprendre

- La navigation à 1020 px avec menus déroulants au survol. Cavalel a peu de sections, une barre latérale suffit.
- La grille à trois colonnes et le panneau latéral gauche.
- Le modèle « tout est piloté par des media queries SCSS globales ». En React/Tailwind, préférer des variantes locales et un petit nombre de tokens.
- Le masquage de l'en-tête au scroll si cela fait sauter la navigation. Cavalel a une barre inférieure fixe, c'est plus prévisible.

---

## 6. Primitives UI partagées (`ui/lib`, `ui/bits`)

### a. Ce que fait Lichess et pourquoi c'est efficace

**Les primitives sont dans `ui/lib/src/view`, pas dans `ui/bits`.**

`ui/lib/src/view/index.ts` réexporte les briques : `boardMenu`, `controls`, `dialog`, `dialogs`, `mountApp`, `snabbdom`, `snabbdomElements`, `miniBoard`. `ui/lib/css/component` contient les styles de bouton, de dialogue, de toggle, de spinner, de menu de plateau, de touche clavier, etc.

`ui/bits/src` contient des modules fonctionnels : appel, authentification, captcha, chat public, formulaire de tournoi, éditeur de markdown, etc. Ce n'est pas une bibliothèque de composants génériques.

**Le dialogue natif, avec des options explicites.**

`ui/lib/src/view/dialog.ts` utilise `<dialog>`. Les options couvrent : modal ou non, fermeture au clic extérieur ou à n'importe quel clic, bouton de fermeture, piège de focus, actions avec sélecteur et valeur de retour, contenu HTML ou URL, hooks d'ouverture et de fermeture. C'est une primitive complète, mais l'API reste lisible.

**Le toggle est un checkbox déguisé.**

`ui/lib/src/view/cmn-toggle.ts` rend un `input[type=checkbox]` avec un label, un état désactivé, et un rôle bouton. Le libellé peut être à côté (`cmnToggleWrap`) ou seul. C'est accessible au clavier et au lecteur d'écran sans JavaScript supplémentaire.

**Le spinner a un libellé.**

`ui/lib/src/view/controls.ts` rend un spinner avec `aria-label="loading"`. Le même module fournit `copyMeInput`, les hooks de range, et le toggle de préférence.

**Le menu de plateau se ferme au clic extérieur.**

`ui/lib/src/view/boardMenu.ts` combine un bouton de bascule et un panneau qui s'ouvre, avec `onClickAway` pour fermer. Le panneau est un composant, pas une page.

**L'aide des réglages s'adapte au périphérique.**

`ui/analyse/src/view/settingsView.ts` : au survol sur desktop, une vidéo ou une image explicative remplace le panneau d'aide. Sur tactile, un bouton d'information ouvre un dialogue avec la même vidéo. Les médias sont préchargés pour éviter les sauts de mise en page. C'est un bon pattern de découverte progressive des réglages.

### b. Références à vérifier

- `ui/lib/src/view/index.ts` : exports des primitives.
- `ui/lib/src/view/dialog.ts` : dialogue natif et options.
- `ui/lib/src/view/cmn-toggle.ts` : toggle accessible.
- `ui/lib/src/view/controls.ts` : spinner, copie, range.
- `ui/lib/src/view/boardMenu.ts` : menu de plateau, fermeture au clic extérieur.
- `ui/lib/src/view/stepwiseScroll.ts` : défilement par étapes.
- `ui/lib/css/component/_button.scss`, `_fbt.scss`, `_dialog.scss`, `_keyboard.scss` : styles.
- `ui/analyse/src/view/settingsView.ts` : aide au survol et au tactile.
- `ui/bits/src` : inventaire des modules fonctionnels.

### c. Ce qu'on devrait adapter dans Cavalel

Créer ou consolider dans `web/src/components/ui.tsx` :

1. `Button` avec variantes primaire, secondaire, fantôme, danger, et état désactivé. Le fichier existe déjà ; ajouter une variante `ghost` et un état `loading`.
2. `IconButton` avec libellé accessible obligatoire, cible 44 px sur mobile, 32 px sur desktop.
3. `Dialog` basé sur `<dialog>`, avec `modal`, `onClose`, `closeOnOutsideClick`, piège de focus, bouton de fermeture.
4. `Sheet` pour les panneaux mobiles, avec en-tête et retour.
5. `Toggle` basé sur un checkbox et un label, état désactivé.
6. `Kbd` pour les touches, avec un style cohérent dans les dialogues d'aide.
7. `Spinner` avec `aria-label`, `EmptyState` avec icône, titre, phrase et action, `InlineError` avec icône, message et bouton réessayer.
8. `Tabs` avec un seul panneau actif, `role="tablist"`, `role="tab"`, `aria-selected`, navigation au clavier.
9. `BoardMenu` avec bouton de bascule et fermeture au clic extérieur.
10. `useHotkeys` qui ignore les inputs, les zones contenteditable et les dialogues ouverts, et qui documente les raccourcis dans un dialogue d'aide.

### d. Ce qu'il ne faut pas reprendre

- Snabbdom, `hl`, jQuery, les icônes en police. Cavalel est en React et Tailwind.
- Le rendu serveur des panneaux du sous-plateau. Cavalel est une SPA.
- Le système de médias d'aide avec des vidéos WebM. Quelques captures ou infobulles suffisent.
- La bibliothèque de styles globale et les variables SCSS. Utiliser les tokens Tailwind et les variables CSS déjà présentes.

---

## Ce qui reste incertain

- Le déclencheur exact de la classe `hide` de l'en-tête collant n'a pas été tracé. Seule la règle CSS est vérifiée.
- Le comportement du dasher sur téléphone n'a pas été vérifié. Le panneau est dimensionné pour un menu desktop.
- Le chargement du puzzle suivant n'a pas de squelette dédié dans les fichiers lus. Il repose sur un `Deferred` et une réinitialisation.
- L'accessibilité clavier du menu contextuel desktop n'a pas été vérifiée. Le menu est ouvert par clic droit, double-clic ou appui long.
- L'interface NVUI n'a pas été auditée.

---

## 10 règles concrètes pour le design system Cavalel

1. **Une action principale par écran, le plateau d'abord.** Le plateau et la navigation de coups restent au-dessus de la ligne de flottaison. Les outils secondaires descendent ou se cachent derrière un bouton.
2. **Un composant unique de navigation de coups**, réutilisé dans la revue, l'exercice et la partie. Quatre boutons, états désactivés, appui long pour répéter, même raccourcis.
3. **Un seul point de vérité pour les breakpoints.** Déclarer les zones en CSS, exposer un hook React qui lit la même valeur, éviter les `window.innerWidth` dispersés.
4. **Divulgation progressive en deux niveaux maximum.** Barre d'actions visible, puis un menu ou des onglets. Pas de sous-sous-menu, pas de formulaire de dix réglages.
5. **Trois états explicites pour chaque zone asynchrone** : chargement avec libellé, vide avec appel à l'action, erreur avec message et réessai. Jamais un espace blanc.
6. **Feedback en place, jamais en modal.** Symbole, titre court, phrase d'action, son optionnel. Le panneau ne se déplace pas entre les états.
7. **Parité clavier systématique** : flèches et `j/k`, `Home/End`, `f`, `h`, `?`, `m` pour la saisie. Les raccourcis ignorent les inputs, les zones éditables et les dialogues ouverts.
8. **Préférences persistées localement et appliquées immédiatement.** Écriture différée, retour visuel immédiat, retour arrière et message si l'écriture échoue.
9. **Animer l'interface, pas les données.** 150 ms pour les transitions, pas d'animation sur les mises à jour de courbe, respect de `prefers-reduced-motion`.
10. **L'état visible doit être dans l'URL** quand il compte : coup courant, exercice, onglet, période. Le rechargement et le bouton retour doivent retrouver la même vue.

---

## Table des raccourcis observés

Légende : `Analyse` = revue de partie, `Puzzle` = exercice, `Partie` = round. Les raccourcis sont globaux et ignorés dans les champs de saisie et les dialogues modaux (`ui/site/src/mousetrap.ts`).

| Contexte | Touche | Action | Source |
|---|---|---|---|
| Analyse, Puzzle, Partie | `←` ou `k` | Coup précédent | `ui/analyse/src/keyboard.ts`, `ui/puzzle/src/keyboard.ts`, `ui/round/src/keyboard.ts` |
| Analyse, Puzzle, Partie | `→` ou `j` | Coup suivant | mêmes fichiers |
| Analyse, Puzzle, Partie | `↑`, `0` ou `Home` | Premier coup | mêmes fichiers |
| Analyse, Puzzle, Partie | `↓`, `$` ou `End` | Dernier coup | mêmes fichiers |
| Analyse | `shift` + `←` ou `k` | Branche précédente | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` + `→` ou `j` | Branche suivante | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` + `↑` / `↓` | Ligne précédente / suivante | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` (appui seul) | Variante sélectionnée suivante | `ui/analyse/src/keyboard.ts` |
| Analyse | `ctrl` (appui seul) | Afficher / masquer la variante courante | `ui/analyse/src/keyboard.ts` |
| Analyse, Puzzle, Partie | `f` | Retourner le plateau | `ui/analyse/src/keyboard.ts`, `ui/puzzle/src/keyboard.ts`, `ui/round/src/keyboard.ts` |
| Analyse, Puzzle, Partie | `h` | Ouvrir / fermer le menu | mêmes fichiers |
| Analyse, Puzzle, Partie | `?` | Aide clavier | mêmes fichiers, `modules/web/src/main/ui/help.scala` |
| Analyse, Puzzle | `l` | Activer / désactiver le moteur local | `ui/analyse/src/keyboard.ts`, `ui/puzzle/src/keyboard.ts` |
| Analyse, Puzzle | `space` | Jouer le meilleur coup, sinon activer le moteur | mêmes fichiers |
| Analyse, Puzzle | `x` | Mode menace | mêmes fichiers |
| Analyse | `e` | Explorateur d'ouvertures / finales | `ui/analyse/src/keyboard.ts` |
| Analyse | `b` | Éditeur de position | `ui/analyse/src/keyboard.ts` |
| Analyse | `z` | Activer / désactiver toute l'analyse | `ui/analyse/src/keyboard.ts` |
| Analyse | `a` | Flèches du meilleur coup | `ui/analyse/src/keyboard.ts` |
| Analyse | `v` | Flèches de variante | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` + `c` | Afficher / masquer les commentaires | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` + `i` | Notation inline | `ui/analyse/src/keyboard.ts` |
| Analyse | `shift` + `space` | Jouer le premier coup de l'explorateur | `ui/analyse/src/keyboard.ts` |
| Analyse, Partie | `c` | Focus sur le chat (si présent) | `ui/lib/src/chat/discussion.ts` |
| Puzzle | `n` | Puzzle suivant | `ui/puzzle/src/keyboard.ts` |
| Puzzle, Partie | `z` | Mode zen | `ui/puzzle/src/keyboard.ts`, `ui/round/src/keyboard.ts` |
| Partie | `F` | Easter egg « yeet » | `ui/round/src/keyboard.ts` |
| Puzzle, Partie | `G` | Easter egg « googly eyes » | `ui/puzzle/src/keyboard.ts`, `ui/round/src/keyboard.ts` |
| Saisie clavier | `m` | Donner le focus au champ de saisie | `ui/keyboardMove/src/keyboardMove.ts` |
| Saisie clavier | `e2e4`, `5254`, `Nc3` | Jouer un coup en UCI, ICCF ou SAN | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `O-O`, `O-O-O` | Roque | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `c8=Q` | Promotion | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `R@b4` | Pose de pièce (Crazyhouse) | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `/` | Focus sur le chat | `ui/keyboardMove/src/keyboardMove.ts` |
| Saisie clavier | `clock` | Lire les horloges | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `who` | Lire le nom de l'adversaire | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `draw` | Proposer ou accepter la nulle | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `resign` | Abandonner | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `next` | Puzzle suivant | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `upv` / `downv` | Voter pour / contre le puzzle | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Saisie clavier | `help` ou `?` | Aide de saisie | `ui/keyboardMove/src/keyboardSubmit.ts` |
| Étude | `d` | Commenter la position | `modules/web/src/main/ui/help.scala` |
| Étude | `g` | Annoter avec des glyphes | `modules/web/src/main/ui/help.scala` |
| Étude | `n` / `p` | Chapitre suivant / précédent | `modules/web/src/main/ui/help.scala` |
| Étude | `1` à `8` | Basculer les glyphes | `modules/web/src/main/ui/help.scala` |
| Étude | `shift` + `1` à `8` | Basculer les annotations de position | `modules/web/src/main/ui/help.scala` |
| Étude | `ctrl` + `shift` + `1` à `8` | Basculer les annotations d'observation | `modules/web/src/main/ui/help.scala` |
| Étude | `ctrl` + `z` | Annuler les changements de flèches | `modules/web/src/main/ui/help.scala` |
| Étude | `shift` + `s` | Rechercher | `modules/web/src/main/ui/help.scala` |
| Étude | `shift` + `h` | Modifier l'étude | `modules/web/src/main/ui/help.scala` |
| Étude | `shift` + `e` | Modifier le chapitre | `modules/web/src/main/ui/help.scala` |
| Étude | `shift` + `n` | Nouveau chapitre | `modules/web/src/main/ui/help.scala` |

### Interactions souris et tactile observées

| Contexte | Geste | Effet | Source |
|---|---|---|---|
| Analyse, Puzzle, Partie | Molette sur le plateau | Coup précédent / suivant, désactivé sur tactile et si la préférence est off | `ui/analyse/src/view/components.ts`, `ui/puzzle/src/view/main.ts`, `ui/round/src/view/main.ts` |
| Analyse | Clic sur un coup | Sauter à ce coup | `ui/analyse/src/treeView/treeView.ts` |
| Analyse | Clic droit, double-clic ou appui long sur un coup | Menu contextuel | `ui/analyse/src/treeView/treeView.ts` |
| Analyse | Clic sur la courbe d'éval | Sauter au demi-coup | `ui/chart/src/acpl.ts` |
| Analyse | Survol d'un symbole du résumé d'erreurs | Mettre en évidence les points | `ui/chart/src/acpl.ts` |
| Puzzle | Clic sur un résultat de session | Rejouer ce puzzle | `ui/puzzle/src/view/main.ts` |
