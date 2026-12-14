#!/usr/bin/env bash
set -euo pipefail

# Workers Builds pins WRANGLER_CI_OVERRIDE_NAME to the connected project
# (eloogo). The Elixir service is a separate Worker, so remove that override
# only for this first deployment; otherwise Wrangler uploads it as "eloogo"
# and the main Worker cannot resolve the eloogo-elixir service binding.
env -u WRANGLER_CI_OVERRIDE_NAME bunx wrangler deploy --config services/eloogo-elixir/wrangler.jsonc

# Keep the CI-provided name for the public ElooGo Worker deployment.
bunx wrangler deploy
