#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="${1:?usage: pack-results.sh <name>}"
python3 -m zipfile -c "$HOME/${NAME}.zip" results
cp "$HOME/${NAME}.zip" /mnt/c/Users/Admin/Downloads/
echo "packed: ${NAME}.zip"
