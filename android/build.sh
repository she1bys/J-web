#!/usr/bin/env bash
# Builds tuckzed. for Android (a signed APK) and puts it on the site:
#   apps/launcher/public/download/tuckzed.apk     the app
#   apps/launcher/public/download/android.json    what installed apps read to update themselves
#   apps/launcher/src/catalog/androidApp.ts       its version and size, for the site's download button
# Needs the Android SDK (ANDROID_HOME) and Java 17+, and the release key, from the environment:
#   ANDROID_KEYSTORE           path to the .jks file (or ANDROID_KEYSTORE_BASE64: the file, base64)
#   ANDROID_KEYSTORE_PASSWORD  its password
# The key is never in the repository: an APK signed with another key can't update the installed app.
set -euo pipefail
cd "$(dirname "$0")"
root="$(cd .. && pwd)"

if [[ -z "${ANDROID_KEYSTORE:-}" && -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  export ANDROID_KEYSTORE="$(mktemp -d)/tuckzed-release.jks"
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$ANDROID_KEYSTORE"
fi
if [[ -z "${ANDROID_KEYSTORE:-}" || -z "${ANDROID_KEYSTORE_PASSWORD:-}" ]]; then
  echo "The release key is missing: set ANDROID_KEYSTORE (or ANDROID_KEYSTORE_BASE64) and ANDROID_KEYSTORE_PASSWORD (see android/README.md)." >&2
  exit 1
fi

./gradlew --no-daemon -q assembleRelease

code="$(sed -n 's/^def appVersionCode = \([0-9]*\)/\1/p' app/build.gradle)"
name="$(sed -n 's/^def appVersionName = "\(.*\)"/\1/p' app/build.gradle)"
apk=app/build/outputs/apk/release/app-release.apk
dl="$root/apps/launcher/public/download"
mkdir -p "$dl"
cp "$apk" "$dl/tuckzed.apk"
size="$(stat -c %s "$apk" 2>/dev/null || stat -f %z "$apk")"
sha="$( (sha256sum "$apk" 2>/dev/null || shasum -a 256 "$apk") | cut -d' ' -f1)"
mb="$(awk -v b="$size" 'BEGIN { printf "%.1f", b / 1048576 }')"
notes="$(cat release-notes.txt 2>/dev/null | tr '\n' ' ' | sed 's/ *$//; s/\\/\\\\/g; s/"/\\"/g')"

cat > "$dl/android.json" <<JSON
{
  "versionCode": $code,
  "versionName": "$name",
  "url": "https://tuckzed.com/download/tuckzed.apk?v=$code",
  "sha256": "$sha",
  "size": $size,
  "notes": "$notes"
}
JSON
cat > "$root/apps/launcher/src/catalog/androidApp.ts" <<TS
// Written by android/build.sh when it builds the app: don't change by hand.
export const ANDROID_APP: { version: string; versionCode: number; file: string; sizeMb: string } | null = { version: "$name", versionCode: $code, file: "tuckzed.apk", sizeMb: "$mb" };
TS
echo "tuckzed. for Android $name ($code): apps/launcher/public/download/tuckzed.apk ($mb MB)"
