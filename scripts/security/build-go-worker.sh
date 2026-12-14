#!/usr/bin/env bash
set -euo pipefail

mkdir -p "$HOME/.local"
curl -fsSL https://go.dev/dl/go1.24.0.linux-amd64.tar.gz -o /tmp/go1.24.0.linux-amd64.tar.gz
tar -C "$HOME/.local" -xzf /tmp/go1.24.0.linux-amd64.tar.gz
export PATH="$HOME/.local/go/bin:$HOME/.local/bin:$PATH"

cd services/distributed-go
go mod tidy
go test ./...
mkdir -p build
go run github.com/syumai/workers-go/cmd/workers-assets-gen -mode=go
GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w" -o ./build/app.wasm .
