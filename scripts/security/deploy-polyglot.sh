#!/usr/bin/env bash
set -euo pipefail

# This Workers Builds project owns only the public ElooGo Worker.
# The Go and Python services are deployed by their own dedicated Worker builds.
bunx wrangler deploy
