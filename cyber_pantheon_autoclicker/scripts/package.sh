#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="${ROOT_DIR}/extension"
DIST_DIR="${ROOT_DIR}/dist"

VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('${EXT_DIR}/manifest.json','utf8')).version)")"
OUT_ZIP="${DIST_DIR}/cyber-pantheon-autoclicker-v${VERSION}.zip"

# Pre-flight manifest sanity check (minimal permissions, no host_permissions)
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync('${EXT_DIR}/manifest.json', 'utf8'));
if (m.manifest_version !== 3) throw new Error('Expected manifest_version 3');
if (m.host_permissions) throw new Error('Unexpected host_permissions in production manifest');
const allowed = new Set(['activeTab', 'scripting', 'storage', 'notifications']);
for (const p of m.permissions || []) {
  if (!allowed.has(p)) throw new Error('Disallowed permission: ' + p);
}
console.log('[OK] Manifest V3 verified: version=' + m.version + ', permissions=' + JSON.stringify(m.permissions));
"

mkdir -p "${DIST_DIR}"
rm -f "${OUT_ZIP}"

(
  cd "${EXT_DIR}"
  zip -r -9 "${OUT_ZIP}" . \
    -x "*.DS_Store" \
    -x "__MACOSX/*" \
    -x "*.map"
)

echo "[OK] Packaged clean Chrome Web Store archive:"
echo "     ${OUT_ZIP}"
unzip -l "${OUT_ZIP}"
