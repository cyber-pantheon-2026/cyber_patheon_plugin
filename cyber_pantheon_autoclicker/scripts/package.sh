#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="${ROOT_DIR}/extension"
DIST_DIR="${ROOT_DIR}/dist"

VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('${EXT_DIR}/manifest.json','utf8')).version)")"
OUT_ZIP="${DIST_DIR}/cyber-pantheon-autoclicker-v${VERSION}.zip"

# Pre-flight manifest sanity check (minimal permissions, no host_permissions, CWS field length limits)
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync('${EXT_DIR}/manifest.json', 'utf8'));
if (m.manifest_version !== 3) throw new Error('Expected manifest_version 3');
if (m.host_permissions) throw new Error('Unexpected host_permissions in production manifest');
if (!m.name || m.name.length > 45) throw new Error('manifest name exceeds Chrome Web Store 45-char limit: ' + (m.name || '').length);
if (m.short_name && m.short_name.length > 12) throw new Error('manifest short_name exceeds 12-char limit: ' + m.short_name.length);
if (!m.description || m.description.length > 132) throw new Error('manifest description exceeds Chrome Web Store 132-char limit: ' + (m.description || '').length);
const allowed = new Set(['activeTab', 'scripting', 'storage', 'notifications']);
for (const p of m.permissions || []) {
  if (!allowed.has(p)) throw new Error('Disallowed permission: ' + p);
}
console.log('[OK] Manifest V3 verified: version=' + m.version + ', desc=' + m.description.length + '/132 chars, permissions=' + JSON.stringify(m.permissions));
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
