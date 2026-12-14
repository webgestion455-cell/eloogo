#!/usr/bin/env bash
set -euo pipefail

# Cloudflare Workers Builds binds this deployment context to the public
# Worker "eloogo". It must never attempt to deploy the separate
# "eloogo-elixir" Worker from this context: Cloudflare enforces the bound
# Worker name. The dedicated Workers Builds configuration for
# "eloogo-elixir" builds and deploys that service independently.
#
# This pipeline is therefore responsible only for the public ElooGo Worker.
bunx wrangler deploy
