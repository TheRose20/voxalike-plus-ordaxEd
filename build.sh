#!/usr/bin/env bash
# Сборка Voxalike+OrdaxEd:
#   dist/voxalike-plus-ordaxed-chrome-vX.zip   — Chrome / Edge / Яндекс / Opera / Brave
#   dist/voxalike-plus-ordaxed-firefox-vX.xpi  — Firefox 128+ (без подписи: временная загрузка / Developer Edition)

#   extension-build/                           — распакованная папка для «Загрузить распакованное»
set -euo pipefail
cd "$(dirname "$0")"
VER=$(node -p "require('./extension/manifest.json').version")
command -v zip >/dev/null || { echo 'Не найдена утилита zip: установите её перед сборкой.' >&2; exit 1; }

for f in src/vxp-{bg,fx,room,lobby,lobby-shared,lobby-roles,lobby-role-chat,mod-library,mod-library-settings,denoise.src}.js scripts/build-main.js; do node --check "$f"; done
for f in extension/popup*.js src/vxp-storage-host.js scripts/make-firefox-manifest.js scripts/write-build-info.js; do node --check "$f"; done
[ -f src/vxp-main/ui-controls.css ] || { echo 'Не найден src/vxp-main/ui-controls.css.' >&2; exit 1; }
[ -f src/vxp-lobby.css ] || { echo 'Не найден src/vxp-lobby.css.' >&2; exit 1; }
[ -f src/vxp-bg.css ] || { echo 'Не найден src/vxp-bg.css.' >&2; exit 1; }

rm -rf dist build && mkdir -p dist build/chrome build/firefox
for d in chrome firefox; do
  cp -rp extension/icons extension/popup* build/$d/
  cp -p src/vxp-storage-host.js build/$d/
  cp README.md build/$d/README.md
  cp scripts/build-agents.md build/$d/AGENTS.md
  node scripts/build-main.js "build/$d/vxp-main.js"
  node --check "build/$d/vxp-main.js"
  for f in bg fx room lobby lobby-shared lobby-roles lobby-role-chat mod-library mod-library-settings; do cp -p "src/vxp-$f.js" "build/$d/vxp-$f.js"; done
  cp -p src/vxp-main/ui-controls.css "build/$d/ui-controls.css"
  cp -p src/vxp-lobby.css src/vxp-mod-library.css src/vxp-bg.css "build/$d/"
  node scripts/embed-models.js "build/$d/vxp-denoise.js"
  node --check "build/$d/vxp-denoise.js"
done
cp -p extension/manifest.json build/chrome/manifest.json
node scripts/make-firefox-manifest.js extension/manifest.json build/firefox/manifest.json
node scripts/write-build-info.js build/chrome/BUILD-INFO.json build/firefox/BUILD-INFO.json


# Воспроизводимые архивы: фиксированное время и порядок файлов
find build -exec touch -h -t 202601010000 {} +
zip_repro() { (cd "$1" && find . -type f | LC_ALL=C sort | zip -qrX "../../dist/$2" -@); }
zip_repro build/chrome  "voxalike-plus-ordaxed-chrome-v${VER}.zip"
zip_repro build/firefox "voxalike-plus-ordaxed-firefox-v${VER}.xpi"

rm -rf extension-build && cp -rp build/chrome extension-build && rm -rf build
echo "Built v${VER}:"; ls -la dist
