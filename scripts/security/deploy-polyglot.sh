#!/usr/bin/env bash
set -euo pipefail

bunx wrangler deploy --config services/distributed-go/wrangler.toml
"$HOME/.local/bin/uv" run --no-project --python 3.13 --with workers-py pywrangler deploy --config services/fraud-python/wrangler.toml
bunx wrangler deploy
