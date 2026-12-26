#!/bin/sh
# Alle Kamerapositionen parallel: sh tools/dart-test/run.sh [würfe] [-v]
cd "$(dirname "$0")" || exit 1
for c in "schräg links" "rechts unten" "von unten" "stark" "frontal" "weit"; do node accuracy.mjs "${1:-10}" "$c" $2 | grep -v Gesamt & done; wait
