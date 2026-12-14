#!/usr/bin/env bash
# Builds tuckzed. for Windows (an NSIS installer) and puts it on the site, at
# apps/launcher/public/download/tuckzed-setup.exe, with its version and size in
# apps/launcher/src/catalog/desktopApp.ts. Runs on Windows, or on Linux / macOS by cross-building
# (see README.md for what that needs).
set -euo pipefail
cd "$(dirname "$0")/src-tauri"
root="$(cd ../.. && pwd)"
target=x86_64-pc-windows-msvc

if [[ "$(uname -s)" == MINGW* || "$(uname -s)" == MSYS* || "${OS:-}" == Windows_NT ]]; then
  cargo tauri build --target "$target" --bundles nsis
else
  cargo tauri build --runner cargo-xwin --target "$target" --bundles nsis
fi

version="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
setup="$(ls -t target/$target/release/bundle/nsis/*-setup.exe | head -1)"
mkdir -p "$root/apps/launcher/public/download"
cp "$setup" "$root/apps/launcher/public/download/tuckzed-setup.exe"
size="$(du -k "$setup" | cut -f1)"
mb="$(awk -v k="$size" 'BEGIN { printf "%.1f", k / 1024 }')"
cat > "$root/apps/launcher/src/catalog/desktopApp.ts" <<TS
// Written by desktop/build-windows.sh when it builds the installer: don't change by hand.
export const DESKTOP_APP = { version: "$version", file: "tuckzed-setup.exe", sizeMb: "$mb" } as const;
TS
echo "tuckzed. for Windows $version: apps/launcher/public/download/tuckzed-setup.exe ($mb MB)"
