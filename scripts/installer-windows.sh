#!/usr/bin/env bash
# Builds the Windows installer from Linux, without GitHub Actions (SPEC.md, section 10). It uses cargo-xwin,
# which downloads the Windows libraries from aka.ms and download.visualstudio.microsoft.com (the session
# environment must allow those two servers). It needs: rustup target x86_64-pc-windows-msvc, cargo-xwin,
# LLVM (clang-cl, lld-link, llvm-rc) and makensis. It leaves the installer in output/.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="/usr/lib/llvm-18/bin:$PATH"
[ -f src-tauri/icons/icon.ico ] || npx tauri icon src-tauri/icon.svg > /dev/null
npx tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc
VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
mkdir -p output
cp "src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/Rail Gauging Kit_${VERSION}_x64-setup.exe" "output/RailGaugingKit-Setup-${VERSION}.exe"
sha256sum "output/RailGaugingKit-Setup-${VERSION}.exe"
echo "output/RailGaugingKit-Setup-${VERSION}.exe"
