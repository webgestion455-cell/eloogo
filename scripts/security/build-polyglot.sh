#!/usr/bin/env bash
set -euo pipefail

# Keep Erlang/Elixir locale deterministic in the Cloudflare build environment.
export LANG=C.UTF-8
export LC_ALL=C.UTF-8
export ELIXIR_ERL_OPTIONS="+fnu"

bun install --frozen-lockfile

if [[ "${ELOOGO_SKIP_ELIXIR_BUILD:-0}" == "1" ]]; then
  echo "Skipping Elixir compilation in the main Worker build; eloogo-elixir has its own deployment pipeline."
else
  # Build a user-local Erlang/Elixir toolchain: Cloudflare's build image is
  # intentionally unprivileged, so no apt install or external hosting is needed.
  if ! command -v mix >/dev/null 2>&1 || ! mix --version 2>/dev/null | grep -Eq '1\.(17|18|19)'; then
    mkdir -p "$HOME/.local/bin"
    curl -fsSL https://raw.githubusercontent.com/kerl/kerl/master/kerl -o "$HOME/.local/bin/kerl"
    chmod +x "$HOME/.local/bin/kerl"
    export PATH="$HOME/.local/bin:$PATH"
    export KERL_CONFIGURE_OPTIONS="--without-javac --without-wx --without-odbc --without-debugger --without-observer --without-megaco --without-ssh --without-diameter --without-snmp --without-eldap --without-ftp --without-tftp"
    export KERL_BUILD_DOCS=no
    kerl build 26.2.5.5 26.2.5.5
    kerl install 26.2.5.5 "$HOME/.local/otp"
    # Kerl's activation script expects unset variables to be permitted.
    set +u
    source "$HOME/.local/otp/activate"
    set -u
  
    ELIXIR_VERSION="1.17.3"
    mkdir -p "$HOME/.local/elixir"
    curl -fsSL "https://github.com/elixir-lang/elixir/releases/download/v${ELIXIR_VERSION}/elixir-otp-26.zip" -o /tmp/elixir.zip
    unzip -q -o /tmp/elixir.zip -d "$HOME/.local/elixir"
    export PATH="$HOME/.local/elixir/bin:$PATH"
  fi
  
  mix --version
  (cd services/eloogo-elixir && mix local.hex --force && MIX_ENV=prod mix deps.get)
  python3 scripts/security/patch-beamflare.py
  (cd services/eloogo-elixir && MIX_ENV=prod mix deps.compile beamflare --force && MIX_ENV=prod mix beamflare.build)

  if [[ "${ELOOGO_BUILD_ELIXIR_ONLY:-0}" == "1" ]]; then
    echo "Elixir-only build completed; handing off to the eloogo-elixir deployment."
    exit 0
  fi
fi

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
node scripts/security/patch-secure-core-wasm-worker.mjs
node scripts/security/check-wasm-worker-bundle.mjs
bunx tsc --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --skipLibCheck --strict src/lib/server/runtime-bindings.ts src/lib/server/elixir-events.ts src/lib/server/distributed-jobs.ts src/lib/server/fraud-assessment.server.ts
bun run test
