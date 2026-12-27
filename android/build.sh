#!/bin/bash
# Builds the Android app with the Android SDK's own tools, on Linux or in Git Bash: build.sh <out.apk or out.aab> <version code> <keystore> <alias> [debug|host]
# An .aab is the form that Google Play wants; it needs Google's bundletool, whose place is in BUNDLETOOL
# The keystore's password is in KEY_PASSWORD. The page's files go into the app. Python gets the libraries for Android Auto (libs.txt)
set -euo pipefail
win=; command -v cygpath > /dev/null && win=1; p() { if [ $win ]; then cygpath -m "$1"; else echo "$1"; fi; }
out=$(p "$(realpath -m "$1")") code=$2 store=$(p "$(realpath "$3")") alias=$4
cd "$(dirname "$0")"
more=; dbg=; case ${5:-} in debug) more=trial dbg=1;; host) more=host;; esac   # host: as released, with a stand-in for Android Auto in it
sdk=$(p "$ANDROID_HOME"); tools=$(ls -d "$sdk"/build-tools/3[5-9]* | sort -V | tail -1); jar=$(ls "$sdk"/platforms/android-3[6-9]*/android.jar | sort -V | head -1); bat=${win:+.bat}; py=$(command -v python3 || command -v python); [ $win ] && py=python
work=$(p "$(mktemp -d)"); trap 'rm -rf "$work"' EXIT; mkdir "$work/gen" "$work/classes" "$work/assets"
libs=$("$py" libs.py "$(p "$PWD")/libs" ${dbg:+debug} | tr -d '\r')
(cd ..; git ls-files | grep -vE '^(\.github|android|tests|docs|worker)/|^(collect|keyed|stretch|liesmake|camsmake)\.js$|^(oregon|miles)\.json$|^\.gitignore$|^load-.*w\.webp$' | xargs -I{} cp {} "$work/assets/")
"$tools/aapt2" compile --dir res -o "$work/res.zip"
sep=:; [ $win ] && sep=';'; path=$jar extra= sets= jars= rules=
for l in $libs; do
  path="$path$sep${l}classes.jar"; jars="$jars ${l}classes.jar"
  [ -e "${l}proguard.txt" ] && rules="$rules --pg-conf ${l}proguard.txt"
  if [ -n "$(ls "${l}res" 2>/dev/null)" ]; then n=$(basename "$l"); "$tools/aapt2" compile --dir "${l}res" -o "$work/$n.zip"; sets="$sets -R $work/$n.zip"; extra="$extra:$(grep -o 'package="[^"]*"' "${l}AndroidManifest.xml" | head -1 | cut -d'"' -f2)"; fi
done
manifest=AndroidManifest.xml; if [ $more ]; then manifest=$work/AndroidManifest.xml; sed "/<!-- Android Auto -->/r $more/part.xml" AndroidManifest.xml > "$manifest"; fi
bundle=; [[ $out == *.aab ]] && bundle=1
"$tools/aapt2" link ${bundle:+--proto-format} -o "$work/app.apk" -I "$jar" --manifest "$manifest" -A "$work/assets" --java "$work/gen" --extra-packages "${extra#:}" --auto-add-overlay --min-sdk-version 26 --target-sdk-version 36 \
  --proguard "$work/keep.txt" --version-code "$code" --version-name "0.$code" ${dbg:+--debug-mode} "$work/res.zip" $sets
javac -Xlint:-options -Xlint:-deprecation --release 17 -cp "$path" -d "$work/classes" $(find src $more "$work/gen" -name '*.java')
(cd "$work/classes" && jar cf ../own.jar .)
if [ $dbg ]; then java -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$jar" --output "$work" "$work/own.jar" $jars
else   # only what is used of the libraries
  printf '%s\n' '-dontobfuscate' '-dontwarn **' '-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod' '-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }' '-keep class androidx.car.app.** { *; }' > "$work/rules.txt"
  java -cp "$tools/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$jar" --pg-conf "$work/keep.txt" --pg-conf "$work/rules.txt" $rules --output "$work" "$work/own.jar" $jars 2> "$work/r8.txt" || { cat "$work/r8.txt"; exit 1; }
fi
# The car library reads this at its start, from beside the classes: without it no car gets an answer
mkdir "$work/beside"; for l in $libs; do case $l in */app/) (cd "$work/beside" && jar xf "$l/classes.jar" car-app-api.level);; esac; done; [ -s "$work/beside/car-app-api.level" ]
if [ $bundle ]; then
  mkdir -p "$work/base/manifest" "$work/base/dex"; (cd "$work/base" && jar xf ../app.apk && mv AndroidManifest.xml manifest/ && mv ../classes*.dex dex/ && cp -r ../beside root && jar cMf ../base.zip *)
  rm -f "$out"; java -jar "$BUNDLETOOL" build-bundle --modules="$work/base.zip" --output="$out"
  jarsigner -keystore "$store" -storepass:env KEY_PASSWORD -sigalg SHA256withRSA -digestalg SHA-256 "$out" "$alias" > /dev/null; jarsigner -verify "$out"; java -jar "$BUNDLETOOL" validate --bundle="$out" > /dev/null; exit
fi
(cd "$work" && jar uf app.apk classes*.dex -C beside car-app-api.level)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
"$tools/apksigner$bat" sign --ks "$store" --ks-key-alias "$alias" --ks-pass env:KEY_PASSWORD --out "$out" "$work/aligned.apk"
"$tools/apksigner$bat" verify --print-certs "$out"
