#!/bin/bash
# Builds the Android app with the Android SDK's own tools, on Linux or in Git Bash: build.sh <out.apk> <version code> <keystore> <alias> [debug]
# The keystore's password is in KEY_PASSWORD. The page's files go into the app.
set -euo pipefail
win=; command -v cygpath > /dev/null && win=1; p() { if [ $win ]; then cygpath -m "$1"; else echo "$1"; fi; }
out=$(p "$(realpath -m "$1")") code=$2 store=$(p "$(realpath "$3")") alias=$4
cd "$(dirname "$0")"
sdk=$(p "$ANDROID_HOME"); tools=$(ls -d "$sdk"/build-tools/3[5-9]* | sort -V | tail -1); jar=$(ls "$sdk"/platforms/android-3[5-9]*/android.jar | sort -V | head -1); bat=${win:+.bat}
work=$(p "$(mktemp -d)"); trap 'rm -rf "$work"' EXIT; mkdir "$work/gen" "$work/classes" "$work/assets"
(cd ..; git ls-files | grep -vE '^(\.github|android|tests|docs)/|^(collect|keyed|stretch)\.js$|^(oregon|miles)\.json$|^\.gitignore$' | xargs -I{} cp {} "$work/assets/")
"$tools/aapt2" compile --dir res -o "$work/res.zip"
"$tools/aapt2" link -o "$work/app.apk" -I "$jar" --manifest AndroidManifest.xml -A "$work/assets" --java "$work/gen" --min-sdk-version 26 --target-sdk-version 35 \
  --version-code "$code" --version-name "0.$code" ${5:+--debug-mode} "$work/res.zip"
javac -Xlint:-options -Xlint:-deprecation --release 17 -cp "$jar" -d "$work/classes" $(find src "$work/gen" -name '*.java')
"$tools/d8$bat" --release --min-api 26 --lib "$jar" --output "$work" $(find "$work/classes" -name '*.class')
(cd "$work" && jar uf app.apk classes.dex)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
"$tools/apksigner$bat" sign --ks "$store" --ks-key-alias "$alias" --ks-pass env:KEY_PASSWORD --out "$out" "$work/aligned.apk"
"$tools/apksigner$bat" verify --print-certs "$out"
