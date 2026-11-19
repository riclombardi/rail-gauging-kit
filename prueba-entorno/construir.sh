#!/usr/bin/env bash
# Construye el kit de prueba de entorno:
#   1. descarga Node.js oficial para Windows y comprueba su suma SHA-256;
#   2. genera el instalador por usuario con NSIS.
#
# Requisitos: bash, curl, unzip y makensis.
# Resultado en prueba-entorno/salida/. Las descargas se guardan en prueba-entorno/.cache/.
set -Eeuo pipefail

NODE_VERSION=v26.13.1

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE="$DIR/.cache"
OBRA="$DIR/build"
SALIDA="$DIR/salida"
VERSION_KIT="$(sed -n "s/^const VERSION = '\(.*\)';/\1/p" "$DIR/app/servidor.mjs")"
[[ -n "$VERSION_KIT" ]] || { echo "No se encuentra VERSION en app/servidor.mjs" >&2; exit 1; }

echo "Kit $VERSION_KIT · Node $NODE_VERSION"
rm -rf "${OBRA:?}" "${SALIDA:?}"
mkdir -p "$CACHE" "$OBRA/carga/node" "$SALIDA"

# ---------- 1. Node.js ----------
ZIP_NODE="node-$NODE_VERSION-win-x64.zip"
if [[ ! -f "$CACHE/$ZIP_NODE" ]]; then
  curl -sSfL -o "$CACHE/$ZIP_NODE" "https://nodejs.org/dist/$NODE_VERSION/$ZIP_NODE"
fi
curl -sSfL -o "$CACHE/SHASUMS256-$NODE_VERSION.txt" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
(cd "$CACHE" && grep " $ZIP_NODE\$" "SHASUMS256-$NODE_VERSION.txt" | sha256sum -c --quiet -)
unzip -q -o -j "$CACHE/$ZIP_NODE" "node-$NODE_VERSION-win-x64/node.exe" "node-$NODE_VERSION-win-x64/LICENSE" \
  -d "$OBRA/carga/node"

# ---------- 2. Instalador ----------
cp -r "$DIR/app" "$OBRA/carga/app"
cp "$DIR/instalador.nsi" "$OBRA/"
makensis -V2 -DVERSION="$VERSION_KIT" -DCARGA="$OBRA/carga" -DSALIDA="$SALIDA" "$OBRA/instalador.nsi"

echo
ls -l "$SALIDA"
(cd "$SALIDA" && sha256sum ./*.exe)
