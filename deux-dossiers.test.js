// Teste deux-dossiers.js (npm run deux-dossiers), qui pose à côté de
// df-commandes un second dossier de travail df-commandes-b, et le retire.
// Les tests n'exécutent aucune commande git : ils vérifient les listes de
// commandes préparées.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  commandesAvant, commandesPoser, commandesRetirer, commandeExclusion,
  ajouterExclusion, retirerExclusion, DOSSIER_B, BRANCHE, MARQUE,
} = require('./deux-dossiers.js');

// Nom et place du second dossier.
// Attendu : ../df-commandes-b, sur la branche dossier-b.
// Pourquoi : la fiche et la commande d'ouverture (code ../df-commandes-b) citent ce
// chemin ; la branche ne s'appelle pas b1-dossier-b, pour ne pas la confondre
// avec l'étape de reprise du même nom.
test('le second dossier est ../df-commandes-b, sur la branche dossier-b', () => {
  assert.equal(DOSSIER_B, '../df-commandes-b');
  assert.equal(BRANCHE, 'dossier-b');
});

// Commandes jouées avant la création.
// Attendu : git add -A, puis git write-tree (dont la sortie donne l'arbre).
// Pourquoi : l'état actuel des fichiers, même non commité, devient le point de
// départ commun des deux dossiers, sans créer de commit.
test('la pose met l’état actuel dans l’index sans commit', () => {
  assert.deepEqual(commandesAvant(), [
    ['git', ['add', '-A']],
    ['git', ['write-tree']],
  ]);
});

// Commandes de création, pour l'arbre « abc123 ».
// Attendu : un worktree sans extraction sur la branche dossier-b, puis l'arbre
// posé dans ses fichiers et son index.
// Pourquoi : le second dossier part du même état que le premier ; git diff y
// montre ensuite le seul travail de son agent.
test('la pose crée le worktree puis y pose l’arbre', () => {
  assert.deepEqual(commandesPoser('abc123'), [
    ['git', ['worktree', 'add', '--no-checkout', '-B', 'dossier-b', '../df-commandes-b', 'HEAD']],
    ['git', ['-C', '../df-commandes-b', 'read-tree', '-u', '--reset', 'abc123']],
  ]);
});

// Commandes de retrait.
// Attendu : worktree retiré, branche supprimée, index de df-commandes remis sur le dernier commit.
// Pourquoi : on revient à l'état d'avant la pose, sans toucher aux fichiers de df-commandes.
test('le retrait supprime le worktree, la branche et remet l’index', () => {
  assert.deepEqual(commandesRetirer(), [
    ['git', ['worktree', 'remove', '--force', '../df-commandes-b']],
    ['git', ['branch', '-D', 'dossier-b']],
    ['git', ['reset', '-q']],
  ]);
});

// Chemin du fichier d'exclusion local.
// Attendu : git rev-parse --path-format=absolute --git-path info/exclude.
// Pourquoi : ce fichier est commun aux deux dossiers ; git en donne le chemin
// absolu, quel que soit le dossier où la commande est lancée.
test('le chemin du fichier d’exclusion vient de git', () => {
  assert.deepEqual(commandeExclusion(),
    ['git', ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']]);
});

// Ajout de la ligne du lien node_modules, sur un fichier d'exclusion par défaut.
// Attendu : le texte d'origine, puis la marque et /node_modules ; un second
// ajout ne change rien.
// Pourquoi : le .gitignore dit node_modules/, qui n'exclut pas un lien ;
// sans cette ligne, git add -A ajouterait le lien dans le second dossier.
test('l’exclusion du lien s’ajoute une seule fois', () => {
  const origine = '# git ls-files --others --exclude-from=.git/info/exclude\n';
  const ajoute = ajouterExclusion(origine);
  assert.equal(ajoute, `${origine}${MARQUE}\n/node_modules\n`);
  assert.equal(ajouterExclusion(ajoute), ajoute);
  assert.equal(ajouterExclusion('a'), `a\n${MARQUE}\n/node_modules\n`);
});

// Retrait de la ligne du lien.
// Attendu : le fichier revient à son texte d'origine ; sans la marque, rien ne change.
// Pourquoi : le retrait remet df-commandes dans l'état d'avant la pose, sans
// toucher aux lignes que le participant aurait écrites.
test('le retrait de l’exclusion rend le fichier d’origine', () => {
  const origine = '# git ls-files\n*.log\n';
  assert.equal(retirerExclusion(ajouterExclusion(origine)), origine);
  assert.equal(retirerExclusion(origine), origine);
});
