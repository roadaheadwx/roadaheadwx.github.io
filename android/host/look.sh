app=io.github.roadaheadwx.roadahead; adb root; sleep 4; adb wait-for-device; adb install host.apk; mkdir -p pictures
allow() { for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $app android.permission.$p; done; }; allow; adb emu geo fix -116.2023 43.6150
shot() { adb exec-out cat /data/data/$app/files/car.png > pictures/$1.png; }
go() {  # name, night, sleep (before|after|no), more
  adb shell input keyevent 224; adb shell wm dismiss-keyguard; adb shell cmd uimode night $2; adb shell am force-stop $app; adb shell rm -f /data/data/$app/files/car.png; adb logcat -c
  adb shell am start -W -n $app/.CarHost --ei wait 5000 $4 > /dev/null; [ $3 = before ] && adb shell input keyevent 223; sleep 32; [ $3 = after ] && { adb shell input keyevent 223; sleep 20; }
  echo "=== $1"; adb shell dumpsys power | grep -m1 mWakefulness=; adb shell dumpsys display | grep -E "mDisplayName=|mState=|mBlanks|state (ON|OFF)" | cut -c1-200 | sort | uniq | head -12
  shot $1; adb logcat -d > pictures/$1.txt; adb logcat -d -s CarHost:* RoadAhead:* | cut -c1-200 | grep -v answered | tail -40
}
go awake-dark yes no
go asleep-first yes before
go asleep-later yes after
go awake-light no no
go small-light no no "--ei wide 800 --ei tall 480 --ei dots 160"
go large-dense yes no "--ei wide 1920 --ei tall 1080 --ei dots 240"
# No answer from the map's server for the first 50 seconds after a new install, as with poor service; then it is there again
adb shell pm clear $app; allow
ips=$(getent ahosts tiles.openfreemap.org | awk '{print $1}' | sort -u); for i in $ips; do case $i in *:*) adb shell ip6tables -I OUTPUT -d $i -j DROP;; *) adb shell iptables -I OUTPUT -d $i -j DROP;; esac; done
go no-tiles yes no
adb shell iptables -F OUTPUT; adb shell ip6tables -F OUTPUT; sleep 75; shot tiles-back
true
