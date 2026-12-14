#!/usr/bin/env bash
set -euo pipefail

# Workers Builds pins WRANGLER_CI_OVERRIDE_NAME to the single Worker attached
# to this build project. Remove that override for the two auxiliary Workers so
# Wrangler honors their own names and the service bindings can resolve them.
env -u WRANGLER_CI_OVERRIDE_NAME bunx wrangler deploy --config services/distributed-go/wrangler.toml
(
  cd services/fraud-python
  env -u WRANGLER_CI_OVERRIDE_NAME "$HOME/.local/bin/uv" run --no-project --python 3.13 --with workers-py pywrangler deploy --config wrangler.toml
)

# The final deployment belongs to this Workers Builds project: the main ElooGo Worker.
bunx wrangler deploy
