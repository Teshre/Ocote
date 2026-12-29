#!/usr/bin/env bash
# update-cask.sh — Escribe una versión y su sha256 en el cask de Homebrew.
#
# Uso: scripts/update-cask.sh <tag> <archivo.dmg> <ruta/al/ocote.rb>
#
# No descarga ni publica nada: eso lo hace .github/workflows/homebrew.yml.
# Si el cask ya tiene una versión más nueva, no lo toca.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "Uso: $0 <tag> <archivo.dmg> <cask.rb>" >&2
  exit 2
fi
tag=$1 dmg=$2 cask=$3

version=${tag#v}
if ! [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Versión no válida para Homebrew: $tag" >&2
  exit 1
fi
if ! [ -s "$dmg" ]; then
  echo "No existe el .dmg o está vacío: $dmg" >&2
  exit 1
fi

current=$(sed -nE 's/^  version "([^"]+)"$/\1/p' "$cask")
if [ "$current" != "$version" ] &&
   [ "$(printf '%s\n' "$current" "$version" | sort -V | tail -n1)" = "$current" ]; then
  echo "El cask ya está en $current, más nueva que $version. Sin cambios."
  exit 0
fi

sha=$(sha256sum "$dmg" | cut -d' ' -f1)
sed -i -E \
  -e "s/^  version \"[^\"]*\"$/  version \"$version\"/" \
  -e "s/^  sha256 \"[^\"]*\"$/  sha256 \"$sha\"/" "$cask"

# Si alguien cambió el formato del cask, sed no reemplaza nada: mejor fallar.
if ! grep -qxF "  version \"$version\"" "$cask" || ! grep -qxF "  sha256 \"$sha\"" "$cask"; then
  echo "No se encontraron las líneas version y sha256 en $cask" >&2
  exit 1
fi
echo "Cask en $version ($sha)"
