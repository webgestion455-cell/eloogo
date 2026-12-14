#!/usr/bin/env bash
set -euo pipefail

bunx wrangler deploy --config services/distributed-go/wrangler.toml
(cd services/fraud-python && "$HOME/.local/bin/uv" run --no-project --python 3.13 --with workers-py pywrangler deploy --config wrangler.toml)
bunx wrangler deploy
