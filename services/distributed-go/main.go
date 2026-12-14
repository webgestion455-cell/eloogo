package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"

	"github.com/syumai/workers-go"
)

type prepareRequest struct {
	TaskType       string \`json:"task_type"\`
	TenantScope    string \`json:"tenant_scope"\`
	IdempotencyKey string \`json:"idempotency_key"\`
	PayloadDigest  string \`json:"payload_digest"\`
}

type prepareResponse struct {
	Accepted bool   \`json:"accepted"\`
	JobID    string \`json:"job_id"\`
	Status   string \`json:"status"\`
}

var (
	keyPattern    = regexp.MustCompile(\`^[A-Za-z0-9_.-]{16,128}$\`)
	digestPattern = regexp.MustCompile(\`^[a-f0-9]{64}$\`)
	allowedTasks  = map[string]bool{
		"marketplace.checkout":       true,
		"marketplace.payment.retry":  true,
		"delivery.quote.refresh":     true,
		"notification.dispatch":      true,
	}
)

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func prepareJob(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method_not_allowed"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16*1024)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	var input prepareRequest
	if err := decoder.Decode(&input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_job_envelope"})
		return
	}
	if !allowedTasks[input.TaskType] ||
		strings.TrimSpace(input.TenantScope) == "" ||
		len(input.TenantScope) > 128 ||
		!keyPattern.MatchString(input.IdempotencyKey) ||
		!digestPattern.MatchString(input.PayloadDigest) {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "job_policy_rejected"})
		return
	}
	canonical := strings.Join([]string{
		"eloogo-job-v1",
		input.TaskType,
		input.TenantScope,
		input.IdempotencyKey,
		input.PayloadDigest,
	}, "\n")
	sum := sha256.Sum256([]byte(canonical))
	writeJSON(w, http.StatusAccepted, prepareResponse{
		Accepted: true,
		JobID:    hex.EncodeToString(sum[:]),
		Status:   "prepared",
	})
}

func health(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method_not_allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"service": "eloogo-distributed-go", "status": "ok"})
}

func main() {
	http.HandleFunc("/health", health)
	http.HandleFunc("/v1/jobs/prepare", prepareJob)
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = io.WriteString(w, "not_found")
	})
	workers.Serve(nil)
}
