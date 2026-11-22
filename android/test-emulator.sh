#!/usr/bin/env bash
set -euo pipefail
export ANDROID_AVD_HOME="$PWD/build/android-avd"
export ANDROID_USER_HOME="$PWD/build/android-user"
mkdir -p build/android-checks "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME"
sdkmanager emulator "system-images;android-${RATITO_API};${RATITO_IMAGE};x86_64" >/dev/null
printf 'no\n' | avdmanager create avd --force -n ratito-test -k "system-images;android-${RATITO_API};${RATITO_IMAGE};x86_64" --device pixel_7 --path "$ANDROID_AVD_HOME/ratito-test.avd" > build/android-checks/avd.log 2>&1
python - <<'CONFIG'
import os
from pathlib import Path
path=Path(os.environ['ANDROID_AVD_HOME'])/'ratito-test.avd/config.ini'
lines=[line for line in path.read_text().splitlines() if not line.startswith('disk.dataPartition.size=')]
path.write_text('\n'.join(lines)+'\ndisk.dataPartition.size=4G\n')
CONFIG
cat "$ANDROID_AVD_HOME/ratito-test.ini" >> build/android-checks/avd.log
cp "$ANDROID_AVD_HOME/ratito-test.avd/config.ini" build/android-checks/avd-config.ini
grep -Fx "target=android-$RATITO_API" "$ANDROID_AVD_HOME/ratito-test.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds | tee -a build/android-checks/avd.log | grep -Fx ratito-test
memory=2048
if [[ "$RATITO_API" != 26 ]]; then memory=4096; fi
"$ANDROID_HOME/emulator/emulator" -avd ratito-test -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader -memory "$memory" -cores 2 > build/android-checks/emulator.log 2>&1 &
emulator_pid=$!
cleanup() {
  timeout 15 adb logcat -d > build/android-checks/logcat.txt 2>/dev/null || true
  timeout 10 adb emu kill >/dev/null 2>&1 || true
}
trap cleanup EXIT
sleep 2
kill -0 "$emulator_pid" || { cat build/android-checks/emulator.log; exit 1; }
timeout 180 adb wait-for-device
for attempt in $(seq 1 180); do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == '1' ]]; then break; fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = '1'
# adbd can close its connection while the freshly booted emulator settles.
# Retry that handshake only; app test failures are never retried here.
root_ready=false
for attempt in 1 2 3; do
  timeout 30 adb wait-for-device
  adb root >> build/android-checks/adb-root.txt 2>&1 || true
  timeout 30 adb wait-for-device
  if [[ "$(adb shell id -u 2>/dev/null | tr -d '\r')" == 0 ]]; then root_ready=true; break; fi
  sleep 2
done
test "$root_ready" = true
adb shell input keyevent 82
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
if ! adb shell getconf PAGE_SIZE > build/android-checks/page-size.txt; then
  adb shell cat /proc/self/smaps | awk '/KernelPageSize:/ && !size {size=$2*1024} END {if(size) print size; else exit 1}' > build/android-checks/page-size.txt
fi
if [[ "$RATITO_IMAGE" == *ps16k* ]]; then grep -q 16384 build/android-checks/page-size.txt; fi
adb shell df -h /data > build/android-checks/storage.txt
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell pm grant es.unratito.app android.permission.RECORD_AUDIO
adb shell pm grant es.unratito.app android.permission.POST_NOTIFICATIONS || true
adb shell svc wifi disable
adb shell svc data disable
adb logcat -c || true
set +e
timeout 900 adb shell am instrument -w -r -e class "$RATITO_TEST" es.unratito.app.test/androidx.test.runner.AndroidJUnitRunner | tee build/android-checks/tests.txt
result=${PIPESTATUS[0]}
adb logcat -d > build/android-checks/logcat.txt
adb pull /sdcard/Android/data/es.unratito.app/files/ build/android-checks/screenshots >/dev/null 2>&1
set -e
test "$result" = 0
grep -q '^OK (' build/android-checks/tests.txt
