#!/usr/bin/env bash
set -euo pipefail

# Deploy the private Elixir/AtomVM service before the public ElooGo Worker.
# Go and Python remain independently deployed Workers.
bunx wrangler deploy --config services/eloogo-elixir/wrangler.jsonc
bunx wrangler deploy
