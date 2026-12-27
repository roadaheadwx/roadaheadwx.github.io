#!/bin/bash
# Opens the app as Android Auto does (host/CarHost.java) on a running emulator, in the form that Google Play hands out: host.sh <host.apk> <picture folder>
app=io.github.roadaheadwx.roadahead bad=0; adb root > /dev/null; sleep 4; adb wait-for-device
shot() { adb exec-out cat /data/data/$app/files/car.png > "$P/car-$1.png"; }   # what is on the car's screen, at most 5 seconds old
adb uninstall $app > /dev/null; adb install "$1"
round() {   # name, what has to be in the log, for how many seconds at most
  adb shell am force-stop $app; adb logcat -c; adb shell am start -W -n $app/.CarHost > /dev/null
  for i in $(seq $(($3 / 3))); do sleep 3; [ $i = 3 ] && adb emu geo fix -116.2024 43.6151 > /dev/null; adb logcat -d -s 'CarHost:*' | grep -q "$2" && break; done
  sleep 7; shot $1; log=$(adb logcat -d -s 'CarHost:*'); crash=$(adb logcat -d -b crash | grep -A12 "$app")
  if grep -q "$2" <<< "$log" && ! grep -q BROKEN <<< "$log" && [ -z "$crash" ]; then echo "ok   the car opens the app: $1"; else echo "BAD  the car opens the app: $1"; bad=1; adb logcat -d | grep -A12 -E "W Binder  :|AndroidRuntime" | head -60; echo "$crash" | head -30; fi
  echo "$log" | cut -c1-200 | tail -45
}
P=$2
round new 'with [0-9]* rows' 45   # never opened on the phone, nothing allowed
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $app android.permission.$p; done; adb emu geo fix -116.2023 43.6150 > /dev/null
round trip 'toast Overhead' 120
# No answer from the map's server in a place not seen before, as with poor service: the map is empty, and fills when the server is there again
ips=$(getent ahosts tiles.openfreemap.org | awk '{print $1}' | sort -u); wall() { for i in $ips; do case $i in *:*) adb shell ip6tables $1 OUTPUT -d $i -j DROP;; *) adb shell iptables $1 OUTPUT -d $i -j DROP;; esac; done; }
adb emu geo fix -117.4260 47.6588 > /dev/null; wall -I; adb shell am force-stop $app; adb shell am start -W -n $app/.CarHost > /dev/null; sleep 45; shot dead-zone; wall -D
for i in $(seq 15); do sleep 5; shot service-back; [ $(stat -c %s "$P/car-service-back.png") -gt 90000 ] && break; done
a=$(stat -c %s "$P/car-dead-zone.png") b=$(stat -c %s "$P/car-service-back.png"); if [ $a -lt 60000 ] && [ $b -gt 90000 ]; then echo "ok   the map comes back after a dead zone: $a, then $b bytes after $((i * 5)) s"; else echo "BAD  the map comes back after a dead zone: $a, then $b bytes"; bad=1; fi
exit $bad
