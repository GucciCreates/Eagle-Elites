#!/bin/bash
# Makes the key that signs the Android app for Google Play. Run once, in your own Terminal:
#   bash mobile/android-key.sh            asks in the Terminal
#   bash mobile/android-key.sh --window   asks in a normal Mac window
# You type the password. It goes into this Mac's Keychain, never into the project.
set -euo pipefail
DIR="${EE_KEY_DIR:-$HOME/Eagles Elite keys}"
KEY="$DIR/eagles-elite-android.jks"
ITEM="${EE_KEY_ITEM:-Eagles Elite Android key}"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home}"

if [ -e "$KEY" ]; then
  echo "There is already a key at: $KEY"
  echo "Nothing was changed."
  exit 1
fi

WINDOW="${1:-}"
NOTE=""
# ask "question": the answer lands in ANSWER and is never printed.
ask() {
  if [ "$WINDOW" = "--window" ]; then
    ANSWER="$(osascript - "$NOTE$1" <<'APPLESCRIPT' 2>/dev/null
on run argv
  activate
  return text returned of (display dialog (item 1 of argv) default answer "" with hidden answer with title "Eagles Elite: Android key" buttons {"Cancel", "OK"} default button "OK" cancel button "Cancel" with icon note)
end run
APPLESCRIPT
)" || { echo "Cancelled. No key was made."; exit 1; }
  else
    [ -z "$NOTE" ] || echo "$NOTE"
    read -r -s -p "$1 " ANSWER || exit 1; echo
  fi
  NOTE=""
}
again() { NOTE="$1 "; }
while true; do
  ask "Choose a password for the Android key: 12 characters or more, no spaces."
  EE_PW="$ANSWER"
  if [ "${#EE_PW}" -lt 12 ]; then again "That was ${#EE_PW} characters. It needs 12 or more."; continue; fi
  if [[ "$EE_PW" =~ [^[:graph:]] || "$EE_PW" == *[\"\'\\]* ]]; then again "Leave out spaces, quote marks and backslashes."; continue; fi
  ask "Type the same password again."
  [ "$EE_PW" = "$ANSWER" ] && break
  again "The two were different."
done
export EE_PW

mkdir -p "$DIR"
chmod 700 "$DIR"
"$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KEY" -storetype PKCS12 -alias eagles-elite \
  -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=Eagles Elite, C=PK" \
  -storepass:env EE_PW -keypass:env EE_PW 2>/dev/null || { rm -f "$KEY"; echo "The key could not be made."; exit 1; }
chmod 600 "$KEY"
# Through security's own input, so the password never shows in the list of running programs.
printf 'add-generic-password -U -a eagles-elite -s "%s" -w "%s"\n' "$ITEM" "$EE_PW" | security -i >/dev/null

echo
echo "Done. The key is at: $KEY"
echo "Now keep two copies somewhere safe, away from this Mac:"
echo "  1. the key file"
echo "  2. the password"
