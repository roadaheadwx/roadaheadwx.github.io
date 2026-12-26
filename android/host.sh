#!/bin/bash
# Opens the app as Android Auto does (host/CarHost.java) on a running emulator, in the form that Google Play hands out: host.sh <host.apk> <picture folder>
app=io.github.roadaheadwx.roadahead bad=0
adb uninstall $app > /dev/null; adb install "$1"
round() {   # name, what has to be in the log, for how many seconds at most
  adb shell am force-stop $app; adb logcat -c; adb shell am start -W -n $app/.CarHost > /dev/null
  for i in $(seq $(($3 / 3))); do sleep 3; [ $i = 3 ] && adb emu geo fix -116.2024 43.6151 > /dev/null; adb logcat -d -s 'CarHost:*' | grep -q "$2" && break; done
  sleep 3; adb exec-out screencap -p > "$P/car-$1.png"; log=$(adb logcat -d -s 'CarHost:*'); crash=$(adb logcat -d -b crash | grep -A12 "$app")
  if grep -q "$2" <<< "$log" && ! grep -q BROKEN <<< "$log" && [ -z "$crash" ]; then echo "ok   the car opens the app: $1"; else echo "BAD  the car opens the app: $1"; bad=1; adb logcat -d | grep -A12 -E "W Binder  :|AndroidRuntime" | head -60; echo "$crash" | head -30; fi
  echo "$log" | cut -c1-200 | tail -45
}
P=$2
round new 'with [0-9]* rows' 45   # never opened on the phone, nothing allowed
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $app android.permission.$p; done; adb emu geo fix -116.2023 43.6150 > /dev/null
round trip DIRECTIONS 120
exit $bad
