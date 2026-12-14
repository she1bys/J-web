#!/usr/bin/env bash
# Builds tuckzed. for Mac (one app for Apple silicon and Intel Macs) and puts it on the site:
#   apps/launcher/public/download/tuckzed-mac.dmg            what people download
#   apps/launcher/public/download/tuckzed-mac.app.tar.gz     what installed apps update themselves from
#   apps/launcher/src/catalog/desktopAppMac.ts               its version and size, for the site
# Runs on a Mac (Apple's tools only run there): GitHub builds it, .github/workflows/mac-app.yml.
set -euo pipefail
cd "$(dirname "$0")/src-tauri"
root="$(cd ../.. && pwd)"
target=universal-apple-darwin

rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null
# (TAURI: how to run Tauri's command line; `cargo install tauri-cli` gives `cargo tauri`)
${TAURI:-cargo tauri} build --target "$target" --bundles app,dmg

version="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
out="target/$target/release/bundle"
dl="$root/apps/launcher/public/download"
mkdir -p "$dl"
cp "$(ls -t "$out"/dmg/*.dmg | head -1)" "$dl/tuckzed-mac.dmg"
# (no ._ files of Finder's in it)
COPYFILE_DISABLE=1 tar -czf "$dl/tuckzed-mac.app.tar.gz" -C "$out/macos" tuckzed.app
size="$(du -k "$dl/tuckzed-mac.dmg" | cut -f1)"
mb="$(awk -v k="$size" 'BEGIN { printf "%.1f", k / 1024 }')"
cat > "$root/apps/launcher/src/catalog/desktopAppMac.ts" <<TS
// Written by desktop/build-mac.sh when it builds the app: don't change by hand.
export const DESKTOP_APP_MAC: { version: string; file: string; sizeMb: string } | null = { version: "$version", file: "tuckzed-mac.dmg", sizeMb: "$mb" };
TS
echo "tuckzed. for Mac $version: apps/launcher/public/download/tuckzed-mac.dmg ($mb MB)"
