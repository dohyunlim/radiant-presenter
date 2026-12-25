#!/usr/bin/env bash
# ==============================================================================
# Radiant Presenter — Local macOS Universal (.dmg & .app) 1-Click Builder
# Supports Apple Silicon (M1/M2/M3/M4) & Intel Macs (macOS 11.0 Big Sur+)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKSPACE_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
INSTALLER_DIR="$WORKSPACE_ROOT/installer"

echo "=============================================================="
echo " [Radiant Presenter] macOS Universal (.dmg) 설치 파일 빌더"
echo "=============================================================="

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "[안내] 이 스크립트는 macOS에서 직접 빌드할 때 사용합니다."
  echo "       Windows PC에서는 PowerShell에서 아래 스크립트를 실행해 클라우드 Mac 빌더로 .dmg를 생성하세요:"
  echo "       powershell -ExecutionPolicy Bypass -File .\\system\\build-macos-installer.ps1"
  exit 1
fi

rustup target add aarch64-apple-darwin x86_64-apple-darwin

cd "$SCRIPT_DIR"
if [[ ! -d "node_modules" ]]; then
  npm ci
fi

npx tsc --noEmit
npx vite build
npx tauri build --target universal-apple-darwin --bundles dmg,app

VERSION="$(node -p "require('./package.json').version")"
BUNDLE_DIR="$SCRIPT_DIR/src-tauri/target/universal-apple-darwin/release/bundle"
mkdir -p "$INSTALLER_DIR"

DMG_SRC="$(find "$BUNDLE_DIR/dmg" -maxdepth 1 -name "*.dmg" | head -n 1)"
if [[ -z "$DMG_SRC" ]]; then
  echo "[오류] 빌드된 .dmg 파일을 찾을 수 없습니다."
  exit 1
fi

DEST_DMG="$INSTALLER_DIR/Radiant Presenter_${VERSION}_universal.dmg"
cp -f "$DMG_SRC" "$DEST_DMG"
codesign --force --sign - "$DEST_DMG" || true

echo ""
echo "[완료] macOS Universal 설치 파일이 생성되었습니다:"
echo "  -> $DEST_DMG"
