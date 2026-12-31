#!/bin/bash
# Regenerates assets/ from a clean checkout of the game.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: tools/export/export.sh <path to lot716>" >&2
  exit 2
fi
GAME=$(cd "$1" && pwd)
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
if [ ! -d "$GAME/Lot716" ]; then
  echo "not a lot716 checkout: $GAME" >&2
  exit 1
fi
if [ -n "$(git -C "$GAME" status --porcelain -- Lot716/)" ]; then
  echo "refusing to export: uncommitted changes under Lot716" >&2
  exit 1
fi
COMMIT=$(git -C "$GAME" rev-parse HEAD)
BUILD=$(mktemp -d "${TMPDIR%/}/lot716-site-export.XXXXXX")
trap 'rm -rf "$BUILD"' EXIT

SOURCES=("$ROOT"/tools/export/*.swift)
for source in "$GAME"/Lot716/PixelKit/*.swift; do
  [ "$(basename "$source")" = "Dither.swift" ] || SOURCES+=("$source")
done
for name in ConditionsRoll FanArt FanRagdoll FlameArt Landing Lines LotArt LotLook SeededRandom SnowArt Snowbank Sound TableArt Theme TrayArt Tuning VehicleArt; do
  SOURCES+=("$GAME/Lot716/Game/$name.swift")
done

mkdir -p "$BUILD/modules" "$ROOT/assets"
swiftc -module-cache-path "$BUILD/modules" -o "$BUILD/export" "${SOURCES[@]}"
"$BUILD/export" "$GAME" "$ROOT/assets" "$COMMIT"
