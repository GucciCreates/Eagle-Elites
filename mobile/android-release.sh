#!/bin/bash
# Makes the signed file that is uploaded to Google Play. Needs android-key.sh first.
#   bash mobile/android-release.sh
set -euo pipefail
cd "$(dirname "$0")"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export EE_KEY_FILE="${EE_KEY_DIR:-$HOME/Eagles Elite keys}/eagles-elite-android.jks"
[ -f "$EE_KEY_FILE" ] || { echo "No key yet. Run: bash mobile/android-key.sh"; exit 1; }
EE_KEY_PASSWORD="$(security find-generic-password -a eagles-elite -s "${EE_KEY_ITEM:-Eagles Elite Android key}" -w)"
export EE_KEY_PASSWORD
npm run sync
(cd android && ./gradlew bundleRelease --console=plain -q)
OUT=android/app/build/outputs/bundle/release/app-release.aab
"$JAVA_HOME/bin/jarsigner" -verify "$OUT" | grep -q "jar verified" || { echo "The file is not signed."; exit 1; }
echo "Ready for Google Play: mobile/$OUT"
