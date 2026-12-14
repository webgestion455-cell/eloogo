//go:build js && wasm

package main

import (
	"net/http"

	"github.com/syumai/workers-go"
)

func main() {
	http.HandleFunc("/health", health)
	http.HandleFunc("/v1/jobs/prepare", prepareJob)
	http.HandleFunc("/", notFound)
	workers.Serve(nil)
}
