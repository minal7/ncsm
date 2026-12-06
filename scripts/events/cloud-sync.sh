#!/usr/bin/env bash
set -euo pipefail
git rev-parse HEAD
if ! command -v pdftoppm >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends poppler-utils
fi
npm ci --no-audit --no-fund
npm run events:sync -- --write --region "$(node -p 'require("./scripts/events/active-region.json")')"
