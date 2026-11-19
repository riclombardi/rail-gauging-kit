#!/usr/bin/env bash
# Compila el instalador de Windows desde Linux, sin GitHub Actions (SPEC.md, sección 10). Usa cargo-xwin,
# que descarga las librerías de Windows de aka.ms y download.visualstudio.microsoft.com (el entorno de la
# sesión debe permitir esos dos servidores). Necesita: rustup target x86_64-pc-windows-msvc, cargo-xwin,
# LLVM (clang-cl, lld-link, llvm-rc), makensis y zip. Deja en salida/ el instalador y un zip con él.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="/usr/lib/llvm-18/bin:$PATH"
[ -f src-tauri/icons/icon.ico ] || npx tauri icon src-tauri/icono.svg > /dev/null
npx tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc
VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
mkdir -p salida
cp "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/free-rail-gauging_${VERSION}_x64-setup.exe" "salida/FreeRailGauging-Setup-${VERSION}.exe"
sha256sum "salida/FreeRailGauging-Setup-${VERSION}.exe"
# La app de Claude no ofrece descargar un .exe suelto: el instalador se envía dentro de un zip.
(cd salida && rm -f "FreeRailGauging-Setup-${VERSION}.zip" && zip -q "FreeRailGauging-Setup-${VERSION}.zip" "FreeRailGauging-Setup-${VERSION}.exe")
echo "salida/FreeRailGauging-Setup-${VERSION}.zip"
