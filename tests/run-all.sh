#!/usr/bin/env bash
# Browser tests for Prop Studio (Chrome/Chromium through Playwright, with touch emulation).
# Needs: node 18+, `npm i playwright` (and `npx playwright install chromium`), run from the repo root.
#   bash tests/run-all.sh
set -e
mkdir -p tests/out
npx --yes http-server -p 8123 -s -c-1 . &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1
for t in export touch ops files offline; do echo "== $t"; node tests/$t.test.mjs; done
