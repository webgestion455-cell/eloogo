package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPrepareJobDeterministic(t *testing.T) {
	body := `{"task_type":"marketplace.checkout","tenant_scope":"tenant-1","idempotency_key":"checkout-key-123456","payload_digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}`
	call := func() string {
		req := httptest.NewRequest(http.MethodPost, "/v1/jobs/prepare", strings.NewReader(body))
		rec := httptest.NewRecorder()
		prepareJob(rec, req)
		if rec.Code != http.StatusAccepted {
			t.Fatalf("expected 202, got %d: %s", rec.Code, rec.Body.String())
		}
		return rec.Body.String()
	}
	if first, second := call(), call(); first != second {
		t.Fatalf("job id must be deterministic: %q != %q", first, second)
	}
}

func TestPrepareJobRejectsUnknownTask(t *testing.T) {
	body := `{"task_type":"arbitrary.command","tenant_scope":"tenant-1","idempotency_key":"checkout-key-123456","payload_digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}`
	req := httptest.NewRequest(http.MethodPost, "/v1/jobs/prepare", strings.NewReader(body))
	rec := httptest.NewRecorder()
	prepareJob(rec, req)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422, got %d", rec.Code)
	}
}
