#!/usr/bin/env bash
set -euo pipefail

bun install --frozen-lockfile

# Install Erlang and a matching precompiled Elixir toolchain in Cloudflare Workers Builds.
if ! command -v mix >/dev/null 2>&1 || ! mix --version 2>/dev/null | grep -Eq '1\.(17|18|19)'; then
  if command -v apt-get >/dev/null 2>&1; then
    if [ "$(id -u)" -eq 0 ]; then
      apt-get update
      apt-get install -y erlang-base erlang-dev erlang-crypto erlang-inets erlang-ssl erlang-parsetools erlang-tools unzip
    elif command -v sudo >/dev/null 2>&1; then
      sudo -n apt-get update
      sudo -n apt-get install -y erlang-base erlang-dev erlang-crypto erlang-inets erlang-ssl erlang-parsetools erlang-tools unzip
    else
      echo "Elixir build requires Erlang packages; package installation privileges are unavailable."
      exit 1
    fi
  else
    echo "Elixir build requires an Erlang-enabled build image."
    exit 1
  fi

  OTP_RELEASE="$(erl -noshell -eval 'io:format("~s", [erlang:system_info(otp_release)]), halt().' | tr -d '\r\n')"
  ELIXIR_VERSION="1.19.4"
  mkdir -p "$HOME/.local/elixir"
  curl -fsSL "https://github.com/elixir-lang/elixir/releases/download/v${ELIXIR_VERSION}/elixir-otp-${OTP_RELEASE}.zip" -o /tmp/elixir.zip
  unzip -q -o /tmp/elixir.zip -d "$HOME/.local/elixir"
  export PATH="$HOME/.local/elixir/bin:$PATH"
fi

mix --version
(cd services/eloogo-elixir && mix local.hex --force && MIX_ENV=prod mix deps.get && MIX_ENV=prod mix beamflare.build)

mkdir -p "$HOME/.local"
curl -fsSL https://go.dev/dl/go1.24.0.linux-amd64.tar.gz -o /tmp/go1.24.0.linux-amd64.tar.gz
tar -C "$HOME/.local" -xzf /tmp/go1.24.0.linux-amd64.tar.gz
export PATH="$HOME/.local/go/bin:$HOME/.local/bin:$HOME/.alire/bin:$PATH"

curl -LsSf https://astral.sh/uv/install.sh | sh
curl -fsSL https://github.com/alire-project/alire/releases/download/v2.1.1/alr-2.1.1-bin-x86_64-linux.zip -o /tmp/alr.zip
mkdir -p "$HOME/.local/alire"
unzip -q /tmp/alr.zip -d "$HOME/.local/alire"
export PATH="$HOME/.local/alire/bin:$HOME/.alire/bin:$PATH"
alr -n install gnat_native gprbuild gnatprove
export PATH="$HOME/.alire/bin:$PATH"

uv python install 3.13

curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --target wasm32-unknown-unknown
export PATH="$HOME/.cargo/bin:$PATH"

cargo test --manifest-path crates/eloogo-secure-core/Cargo.toml
cargo install wasm-pack --locked
bun run secure-core:build:wasm
bun run security:check

(cd services/fraud-python && PYTHONPATH=src uv run --no-project --python 3.13 python -m unittest discover -s tests && uv run --no-project --python 3.13 --with workers-py pywrangler --version)

cd services/distributed-go
go mod tidy
go test ./...
mkdir -p build
go run github.com/syumai/workers-go/cmd/workers-assets-gen -mode=go
GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w" -o ./build/app.wasm .
cd ../..

gnatprove -P ada/secure-invariants/eloogo_secure_invariants.gpr --mode=prove --level=2 --report=all
uv run --no-project --python 3.13 --with workers-py pywrangler --version

bun run build
bunx tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --skipLibCheck --strict src/lib/server/runtime-bindings.ts src/lib/server/elixir-events.ts src/lib/server/distributed-jobs.ts src/lib/server/fraud-assessment.server.ts
bun run test
