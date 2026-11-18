#!/usr/bin/env bash
# Construye el kit de prueba de entorno:
#   1. descarga Node.js oficial para Windows y comprueba su suma SHA-256;
#   2. compila Zenity para Windows desde su código fuente, en una versión fijada
#      (Go verifica el módulo contra sum.golang.org);
#   3. genera el instalador por usuario con NSIS, el zip portable y el kit completo.
#
# Requisitos: bash, curl, unzip, zip, go (>= 1.21, descarga solo la versión que pida Zenity) y makensis.
# Resultado en prueba-entorno/salida/. Las descargas se guardan en prueba-entorno/.cache/.
set -Eeuo pipefail

NODE_VERSION=v26.13.1
ZENITY_VERSION=v0.10.15

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE="$DIR/.cache"
OBRA="$DIR/build"
SALIDA="$DIR/salida"
VERSION_KIT="$(sed -n "s/^const VERSION = '\(.*\)';/\1/p" "$DIR/app/servidor.mjs")"
[[ -n "$VERSION_KIT" ]] || { echo "No se encuentra VERSION en app/servidor.mjs" >&2; exit 1; }

echo "Kit $VERSION_KIT · Node $NODE_VERSION · Zenity $ZENITY_VERSION"
rm -rf "${OBRA:?}" "${SALIDA:?}"
mkdir -p "$CACHE" "$OBRA/carga/node" "$OBRA/carga/zenity" "$SALIDA"

# ---------- 1. Node.js ----------
ZIP_NODE="node-$NODE_VERSION-win-x64.zip"
if [[ ! -f "$CACHE/$ZIP_NODE" ]]; then
  curl -sSfL -o "$CACHE/$ZIP_NODE" "https://nodejs.org/dist/$NODE_VERSION/$ZIP_NODE"
fi
curl -sSfL -o "$CACHE/SHASUMS256-$NODE_VERSION.txt" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
(cd "$CACHE" && grep " $ZIP_NODE\$" "SHASUMS256-$NODE_VERSION.txt" | sha256sum -c --quiet -)
unzip -q -o -j "$CACHE/$ZIP_NODE" "node-$NODE_VERSION-win-x64/node.exe" "node-$NODE_VERSION-win-x64/LICENSE" \
  -d "$OBRA/carga/node"

# ---------- 2. Zenity ----------
export GOPATH="$CACHE/go" GOFLAGS=-mod=mod
FUENTE="$(go mod download -json "github.com/ncruces/zenity@$ZENITY_VERSION" | sed -n 's/^\s*"Dir": "\(.*\)",$/\1/p')"
cp -r "$FUENTE" "$OBRA/zenity-fuente"
chmod -R u+w "$OBRA/zenity-fuente"
(
  cd "$OBRA/zenity-fuente/cmd/zenity"
  printf 'package main\n\nconst tag = "%s"\n' "$ZENITY_VERSION" > tag.go
  # Recurso de Windows con la información de versión, como en el build.sh original de Zenity.
  go run github.com/josephspurrier/goversioninfo/cmd/goversioninfo "-product-version=${ZENITY_VERSION#v}"
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -ldflags="-s -w" -trimpath -o "$OBRA/carga/zenity/zenity.exe"
)
cp "$OBRA/zenity-fuente/LICENSE" "$OBRA/carga/zenity/LICENSE"

# ---------- 3. Paquetes ----------
cp -r "$DIR/app" "$OBRA/carga/app"
cp "$DIR/instalador.nsi" "$OBRA/"
makensis -V2 -DVERSION="$VERSION_KIT" -DCARGA="$OBRA/carga" -DSALIDA="$SALIDA" "$OBRA/instalador.nsi"

PORTABLE="$OBRA/portable/GalibosPrueba"
mkdir -p "$PORTABLE"
cp -r "$OBRA/carga/." "$PORTABLE/"
cp "$DIR/iniciar.cmd" "$DIR/LEEME.txt" "$PORTABLE/"
(cd "$OBRA/portable" && zip -q -r -9 "$SALIDA/GalibosPrueba-portable-$VERSION_KIT.zip" GalibosPrueba)

cp "$DIR/LEEME.txt" "$SALIDA/"
(cd "$SALIDA" && zip -q -9 "GalibosPrueba-kit-$VERSION_KIT.zip" LEEME.txt \
  "GalibosPrueba-Setup-$VERSION_KIT.exe" "GalibosPrueba-portable-$VERSION_KIT.zip")

echo
ls -l "$SALIDA"
(cd "$SALIDA" && sha256sum ./*.exe ./*.zip)
