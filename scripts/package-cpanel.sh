#!/usr/bin/env bash
# Gera a pasta/zip pronta a subir para o cPanel (Dominios.pt).
# Uso:  bash scripts/package-cpanel.sh            (API em /api, mesmo domínio)
#       VITE_API_URL=https://dominio.pt/api bash scripts/package-cpanel.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/cpanel-upload"
API_URL="${VITE_API_URL:-/api}"

echo "▶ Build do frontend (VITE_API_URL=$API_URL)…"
(cd "$ROOT" && VITE_API_URL="$API_URL" npm run build)

echo "▶ A montar $OUT …"
rm -rf "$OUT"
mkdir -p "$OUT/public_html/api"

# Frontend (inclui .htaccess e assets)
cp -a "$ROOT/dist/." "$OUT/public_html/"

# API PHP (sem config.php real; só o exemplo)
cp -a "$ROOT/server/api/." "$OUT/public_html/api/"
rm -f "$OUT/public_html/api/config.php"

# Esquema SQL + guia (para importar / consultar; NÃO vão para public_html)
cp "$ROOT/server/schema.sql" "$OUT/schema.sql"
cp "$ROOT/DEPLOY_CPANEL.md" "$OUT/DEPLOY_CPANEL.md"

if command -v zip >/dev/null 2>&1; then
  (cd "$OUT" && rm -f ../royal-sweets-cpanel-upload.zip && zip -qr ../royal-sweets-cpanel-upload.zip .)
  echo "✔ Zip: $ROOT/royal-sweets-cpanel-upload.zip"
fi
echo "✔ Pasta pronta: $OUT"
