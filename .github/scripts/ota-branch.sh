#!/usr/bin/env bash
# Petits utilitaires pour la branche « ota » (fichiers des mises à jour sans réinstallation).
#   ota-branch.sh read <runtime>                 → affiche l'empreinte native enregistrée (ou rien)
#   ota-branch.sh publish <runtime> <dossier>    → remplace la mise à jour publiée pour <runtime>
#   ota-branch.sh fingerprint <runtime> <hash>   → enregistre l'empreinte native de <runtime>
set -euo pipefail
cmd=$1; runtime=$2
repo_url="https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"
work=$(mktemp -d)

checkout() {
  if git clone -q --depth 1 --branch ota "$repo_url" "$work" 2>/dev/null; then :; else
    git init -q -b ota "$work"
  fi
}

push() {
  cd "$work"
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  # Branche sans historique : on ne garde que la dernière version (le dépôt ne grossit pas).
  git checkout -q --orphan publish
  git add -A
  git commit -qm "$1"
  git push -q -f "$repo_url" publish:ota
}

case "$cmd" in
  read)
    checkout
    cat "$work/$runtime/fingerprint.txt" 2>/dev/null || true
    ;;
  publish)
    src=$3
    checkout
    mkdir -p "$work/$runtime"
    find "$work/$runtime" -mindepth 1 -maxdepth 1 ! -name fingerprint.txt -exec rm -rf {} +
    cp -R "$src/$runtime/." "$work/$runtime/"
    push "Mise à jour $runtime"
    ;;
  fingerprint)
    checkout
    mkdir -p "$work/$runtime"
    echo "$3" > "$work/$runtime/fingerprint.txt"
    push "Empreinte native $runtime"
    ;;
esac
