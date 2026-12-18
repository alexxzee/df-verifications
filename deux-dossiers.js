// Fichier de la formation : ne pas modifier.
'use strict';

// Pose, à côté de df-commandes, un second dossier de travail df-commandes-b,
// pour faire travailler deux agents en même temps sans qu'ils se gênent.
//   npm run deux-dossiers              pose ../df-commandes-b
//   npm run deux-dossiers -- retirer   retire ../df-commandes-b
// Aucun commit n'est créé : les deux dossiers partent de l'état actuel des
// fichiers, mis dans l'index ; git diff montre ensuite, dans chaque dossier,
// ce que son agent a changé depuis la pose. Le second dossier est un worktree
// git sur la branche dossier-b ; ses node_modules sont un lien vers ceux de
// df-commandes (rien à réinstaller), exclus de git par une ligne du fichier
// d'exclusion local du dépôt, que le retrait enlève.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DOSSIER_B = '../df-commandes-b';
const BRANCHE = 'dossier-b';
// Le .gitignore dit node_modules/ : un lien node_modules n'est pas un dossier
// pour git, et git add -A l'ajouterait dans le second dossier. D'où cette
// ligne, posée dans .git/info/exclude (commun aux deux dossiers).
const MARQUE = '# npm run deux-dossiers : lien node_modules du second dossier';
const EXCLUSION = '/node_modules';

// Commandes jouées avant de connaître l'arbre : met l'état actuel dans l'index.
function commandesAvant() {
  return [
    ['git', ['add', '-A']],
    ['git', ['write-tree']],
  ];
}

// Commandes qui créent le second dossier à partir de l'arbre écrit.
function commandesPoser(arbre) {
  return [
    ['git', ['worktree', 'add', '--no-checkout', '-B', BRANCHE, DOSSIER_B, 'HEAD']],
    ['git', ['-C', DOSSIER_B, 'read-tree', '-u', '--reset', arbre]],
  ];
}

// Commande qui donne le chemin du fichier d'exclusion local (lue, pas affichée).
function commandeExclusion() {
  return ['git', ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']];
}

// Texte du fichier d'exclusion avec la ligne du lien (inchangé si elle y est).
function ajouterExclusion(texte) {
  if (texte.split(/\r?\n/).includes(MARQUE)) return texte;
  const debut = texte === '' || texte.endsWith('\n') ? texte : `${texte}\n`;
  return `${debut}${MARQUE}\n${EXCLUSION}\n`;
}

// Texte du fichier d'exclusion sans la ligne du lien ni sa marque.
function retirerExclusion(texte) {
  const lignes = texte.split('\n');
  const i = lignes.findIndex((ligne) => ligne.replace(/\r$/, '') === MARQUE);
  if (i === -1) return texte;
  const n = lignes[i + 1] !== undefined && lignes[i + 1].replace(/\r$/, '') === EXCLUSION ? 2 : 1;
  lignes.splice(i, n);
  return lignes.join('\n');
}

function exclure(transformer) {
  const fichier = jouer(...commandeExclusion(), { lire: true });
  const texte = fs.existsSync(fichier) ? fs.readFileSync(fichier, 'utf8') : '';
  const nouveau = transformer(texte);
  if (nouveau === texte) return;
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(fichier, nouveau);
}

// Commandes qui retirent le second dossier (le lien node_modules est supprimé avant).
function commandesRetirer() {
  return [
    ['git', ['worktree', 'remove', '--force', DOSSIER_B]],
    ['git', ['branch', '-D', BRANCHE]],
    ['git', ['reset', '-q']],
  ];
}

// Commandes dont l'échec n'arrête pas le retrait (branche déjà supprimée).
const TOLEREES = new Set(['branch']);

function jouer(programme, args, options = {}) {
  const resultat = spawnSync(programme, args, {
    stdio: options.lire ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
  });
  if (resultat.status !== 0 && !options.tolerer) process.exit(resultat.status ?? 1);
  return options.lire ? resultat.stdout.trim() : '';
}

function refuserDansSecondDossier() {
  if (fs.existsSync('.git') && fs.lstatSync('.git').isFile()) {
    console.log('Ce dossier est déjà un second dossier de travail.');
    console.log('Lancez la commande dans df-commandes.');
    process.exit(1);
  }
}

function poser() {
  refuserDansSecondDossier();
  if (fs.existsSync(DOSSIER_B)) {
    console.log(`${path.resolve(DOSSIER_B)} existe déjà.`);
    console.log('Pour repartir de zéro : npm run deux-dossiers -- retirer');
    process.exit(1);
  }
  const [ajout, ecriture] = commandesAvant();
  jouer(...ajout);
  const arbre = jouer(...ecriture, { lire: true });
  for (const [programme, args] of commandesPoser(arbre)) jouer(programme, args);
  if (fs.existsSync('node_modules')) {
    exclure(ajouterExclusion);
    fs.symlinkSync(path.resolve('node_modules'), path.join(DOSSIER_B, 'node_modules'), 'junction');
  }
  console.log('');
  console.log(`Second dossier posé : ${path.resolve(DOSSIER_B)} (branche ${BRANCHE}).`);
  console.log(`Ouvrez-le dans une seconde fenêtre : code ${DOSSIER_B}`);
}

function retirer() {
  refuserDansSecondDossier();
  // Le lien d'abord : sous Windows, supprimer le dossier à travers une jonction
  // pourrait vider les node_modules de df-commandes.
  const lien = path.join(DOSSIER_B, 'node_modules');
  try {
    if (fs.lstatSync(lien).isSymbolicLink()) fs.unlinkSync(lien);
  } catch (erreur) {
    if (erreur.code !== 'ENOENT') throw erreur;
  }
  // Dossier déjà effacé à la main : son retrait peut échouer sans gêner la suite.
  const existait = fs.existsSync(DOSSIER_B);
  for (const [programme, args] of commandesRetirer()) {
    const tolerer = TOLEREES.has(args[0]) || (args[0] === 'worktree' && !existait);
    jouer(programme, args, { tolerer });
  }
  if (!existait) spawnSync('git', ['worktree', 'prune'], { stdio: 'inherit' });
  exclure(retirerExclusion);
  console.log('Second dossier retiré ; df-commandes est inchangé.');
}

if (require.main === module) {
  const action = process.argv[2];
  if (action === undefined) poser();
  else if (action === 'retirer') retirer();
  else {
    console.log(`Action inconnue : ${action}. Sans argument pour poser, ou : retirer`);
    process.exit(1);
  }
}

module.exports = {
  commandesAvant, commandesPoser, commandesRetirer, commandeExclusion,
  ajouterExclusion, retirerExclusion, DOSSIER_B, BRANCHE, MARQUE, EXCLUSION,
};
