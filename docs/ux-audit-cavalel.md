# Audit UX Cavalel — 7 décembre 2026

Méthode : session réelle sur la prod (`thegentleman31`), captures Playwright en
390×844 et 1440×900, mesure de la hauteur de page et des appels API, lecture du
code des pages concernées. Aucune donnée modifiée.

## Ce qui marche déjà

À ne pas casser dans la refonte :

- les tokens de couleur sont centralisés (`web/src/styles.css`) et les contrastes
  passent : `muted` sur `surface-2` = **8,18:1**, `subtle` = **4,97:1** ;
- le focus clavier est visible (`:focus-visible`, anneau 2 px) ;
- les états vides sont écrits et utiles (« Aucune partie analysée », « Aucune
  bévue pour ce concept ») ;
- les performances ne sont pas le problème : `/api/stats` 0,46 s, 200 parties
  0,20 s, `/api/profile` 0,20 s ;
- la navigation mobile (5 onglets + réglages) est claire et atteignable au pouce ;
- la revue de partie a déjà le bon réflexe : un basculeur `Moteur / Teste-toi`
  en haut, et une barre d'éval collée à l'échiquier.

## Mesures

Hauteur réelle des pages (écrans de 844 px en mobile, 900 px en desktop) :

| Page | Mobile | Desktop | Cartes | Boutons |
|---|---:|---:|---:|---:|
| Aujourd'hui | 2,5 écrans | 1,7 | 7 | 5 |
| **Parties** | **19,9 écrans** | **18,5** | **200** | 10 |
| Entraînement | 1,7 | 1,5 | 3 | 4 |
| Progression | 1,6 | 1,3 | 4 | 9 |
| Profil | 1,9 | 1,3 | 6 | 6 |
| Réglages | 2,2 | 1,6 | 6 | 25 |
| Revue de partie | 2,6 | — | 11 | 5 |

## Frictions, par gravité

### P0 — casse le parcours ou trompe l'utilisateur

1. **Entraînement : la solution est affichée avant la réponse.**
   Le panneau de droite liste `Suite de la partie` avec `(1) Ra1 — meilleur :
   d1a1` avant tout coup joué. Sur desktop il est visible à côté de l'échiquier,
   sur mobile il suffit de faire défiler. Constaté en capture et dans le code :
   le bloc `exercise.line` n'est pas conditionné par `revealed`
   (`web/src/pages/Training.tsx:560`).
2. **Parties : 200 cartes rendues d'un bloc, sans pagination ni recherche.**
   16 786 px de haut sur mobile, 19,9 écrans, alors que le titre annonce
   5 505 parties. Aucun champ pour chercher un adversaire ou une ouverture.
   Pour retrouver une partie précise, il faut scroller.
3. **Landing : « Voir une analyse d'exemple » mène à `/login`.**
   La promesse du bouton est fausse (`web/src/pages/Landing.tsx:146`). Soit on
   affiche une vraie analyse publique, soit on renomme le bouton.
4. **Entraînement : l'échiquier ne tient pas dans l'écran desktop.**
   À 1440×900, l'échiquier fait plus de 700 px de haut ; le bouton `Suivant` et
   le contexte de l'exercice passent sous la ligne de flottaison
   (`lg:grid-cols-[minmax(0,1fr)_380px]`, `Training.tsx:430`).

### P1 — frictions fortes et répétées

5. **Entraînement : pas de notion de session.** « 6 positions aujourd'hui »,
   `Suivant` boucle à l'infini (`next()` revient à l'index 0, `Training.tsx:238`),
   aucun écran de fin, aucun « Passer », aucun indice. On ne sait pas quand on a
   terminé.
6. **Entraînement : métadonnées avant la réponse.** « Coup 13 · abrownmd vs
   THEGENTLEMAN31 · 1-0 · Indian Defense · 21 nov. » occupe le panneau latéral
   avant que l'exercice soit résolu. C'est du bruit, et le nom de l'adversaire
   n'aide pas à trouver le coup.
7. **Revue de partie : la liste des coups est enterrée.** Elle est sous les
   « 3 moments clés », sous les variantes. Sur mobile il faut ~1,5 écran de
   scroll pour voir les coups, alors que c'est l'outil de navigation principal.
8. **Revue de partie : navigation clavier incomplète.** Seulement `←` et `→`
   (`GameReview.tsx:298`). Pas de `↑/↓`, `Début/Fin`, espace, ni retournement de
   l'échiquier. Et aucune aide affichée.
9. **Progression : en-tête illisible.** Deux rangées de filtres, puis
   `Rapide 1629 ↗ +37 sur 100 parties record 1629 objectif 2000` sur une seule
   ligne, et `Rapide` répété deux fois (bouton de filtre + statistique).
   « record 1629 » n'est pas libellé.
10. **Progression : consigne tactile fausse.** « Survole une partie pour le
    détail » sur mobile, où le survol n'existe pas (`Progression.tsx:107`,
    `EloChart.tsx:363`).
11. **Profil : valeurs incohérentes avec le Dashboard.** Filtre par défaut
    « Toutes cadences » → Elo récent 1423, progression « — », alors que le
    Dashboard affiche Rapide 1629 et +40. Deux écrans, deux vérités.
12. **Échiquier inaccessible au clavier.** `react-chessboard` est utilisé sans
    mode clavier : impossible de déplacer une pièce sans souris ou tactile
    (`web/src/components/Board.tsx`).
13. **Connexion : page orpheline.** Aucun logo, aucun lien de retour au site,
    formulaire perdu au milieu d'un grand vide (capture 1440×900).

### P2 — polish, à traiter après

14. Dashboard : 7 cartes, dont « Ma forme » et « Cadences » qui redisent des
    choses déjà présentes dans la courbe et la liste. La carte Elo réserve
    ~240 px pour deux chiffres.
15. Digest : un pavé de texte généré à la demande, sans mise en forme (liste,
    chiffres clés). Il est en bas de page, donc invisible.
16. Réglages : 25 boutons sur une page, et le réglage « Affichage des pertes »
    (niche) côtoie la suppression de compte.
17. Les tailles `text-[11px]` et `text-xs` sont partout : lisible sur desktop,
    limite sur mobile.
18. Aucune recherche globale (partie, ouverture, adversaire) ni palette de
    commandes.

## Cibles mesurables pour la refonte

1. Parties : 50 cartes max par écran, recherche adversaire/ouverture, retour à
   la même position de scroll après ouverture d'une partie.
2. Entraînement : solution masquée jusqu'à `revealed` ; session de 10 exercices
   avec écran de fin ; `Passer` et `Indice` explicites.
3. Entraînement desktop : échiquier + bouton d'action visibles sans scroll en
   1440×900.
4. Revue : liste des coups visible sans scroll en mobile ; raccourcis `← → ↑ ↓
   Home End Espace F` avec une aide.
5. Aujourd'hui : 1 seule action principale (« Reprendre l'entraînement »), et
   l'ensemble tient en 2 écrans mobile.
6. Progression : un seul niveau de filtres, une seule ligne de stats libellées,
   interaction tactile (tap) au lieu du survol.
7. Profil : même cadence par défaut que le Dashboard.
8. Échiquier : coups au clavier (sélection de case + saisie SAN/UCI).

## Écrans à refondre en premier (proposition)

1. **Entraînement** : P0 solution visible + échiquier desktop + session.
2. **Parties** : P0 200 cartes + recherche.
3. **Revue de partie** : P1 navigation et hiérarchie.

Le Dashboard vient ensuite : il est globalement sain, mais il doit devenir le
point d'entrée d'une session, pas un tableau de bord de sept cartes.
