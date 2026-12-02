#!/bin/sh
# Zip the extension files (no tests, no scripts) into dist/.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json | head -n 1)
out="dist/odoo-pos-demo-loader-${version}.zip"
mkdir -p dist
rm -f "$out"
zip -q -r "$out" manifest.json service_worker.js allowlist.js popup.html popup.css popup.js page LICENSE
echo "Wrote $out"
