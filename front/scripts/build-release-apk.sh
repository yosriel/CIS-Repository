#!/usr/bin/env bash
set -euo pipefail

front_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
signing_dir="${NOVABANK_SIGNING_DIR:-${HOME}/.config/novabank-cis/android-signing}"
keystore="${signing_dir}/cis-release.p12"
password_file="${signing_dir}/cis-release.pass"
api_url="${EXPO_PUBLIC_API_URL:-}"
sdk_dir="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"

if [[ -z "$api_url" || "$api_url" != https://* ]]; then
  echo "Configura EXPO_PUBLIC_API_URL con la URL HTTPS del backend." >&2
  exit 2
fi
if [[ ! -r "$keystore" || ! -r "$password_file" ]]; then
  echo "No se encuentra la clave CIS en ${signing_dir}." >&2
  exit 2
fi
if [[ -z "$sdk_dir" ]]; then
  echo "Configura ANDROID_HOME o ANDROID_SDK_ROOT." >&2
  exit 2
fi

build_tools="${sdk_dir}/build-tools/36.0.0"
for tool in apksigner zipalign aapt; do
  if [[ ! -x "${build_tools}/${tool}" ]]; then
    echo "Falta Android Build Tool ${tool} en ${build_tools}." >&2
    exit 2
  fi
done

version="$(node -e 'process.stdout.write(require(process.argv[1]).expo.version)' "${front_dir}/app.json")"
release_apk="${front_dir}/android/app/build/outputs/apk/release/app-release.apk"
output_apk="${front_dir}/dist/NovaBank-CIS-${version}-firma-CIS.apk"

export NOVABANK_RELEASE=1
export EXPO_PUBLIC_API_URL="$api_url"
export JAVA_HOME="${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")}"

"${front_dir}/android/gradlew" --no-daemon -p "${front_dir}/android" assembleRelease

if [[ ! -s "$release_apk" ]]; then
  echo "Gradle no generó el APK release esperado." >&2
  exit 1
fi

signing_password="$(cat "$password_file")"
export NOVABANK_CIS_SIGNING_PASS="$signing_password"
unset signing_password
trap 'unset NOVABANK_CIS_SIGNING_PASS' EXIT
mkdir -p "${front_dir}/dist"

"${build_tools}/apksigner" sign \
  --ks "$keystore" \
  --ks-type PKCS12 \
  --ks-key-alias novabank-cis \
  --ks-pass env:NOVABANK_CIS_SIGNING_PASS \
  --key-pass env:NOVABANK_CIS_SIGNING_PASS \
  --out "$output_apk" \
  "$release_apk"

"${build_tools}/apksigner" verify --print-certs "$output_apk" |
  grep -F 'Signer #1 certificate SHA-256 digest: 844d96180b8578a0aec2942d8be0ade3db9ab812771c12065d1005262bb2d4ee'
"${build_tools}/zipalign" -c -v 4 "$output_apk" | tail -n 1
"${build_tools}/aapt" dump badging "$output_apk" | grep -F "package: name='com.novira.novabank' versionName='${version}'"
sha256sum "$output_apk"
printf 'APK listo: %s\n' "$output_apk"
