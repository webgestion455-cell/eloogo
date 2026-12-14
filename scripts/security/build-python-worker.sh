#!/usr/bin/env bash
set -euo pipefail

curl -LsSf https://astral.sh/uv/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
uv python install 3.13

cd services/fraud-python
PYTHONPATH=src uv run --no-project --python 3.13 python -m unittest discover -s tests
uv run --no-project --python 3.13 --with workers-py pywrangler --version
