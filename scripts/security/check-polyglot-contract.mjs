import { readFileSync } from "node:fs";

const files = {
  go: "services/distributed-go/job.go",
  goEntry: "services/distributed-go/main.go",
  python: "services/fraud-python/src/fraud_model.py",
  pythonEntry: "services/fraud-python/src/entry.py",
  adaSpec: "ada/secure-invariants/eloogo_financial_invariants.ads",
  adaBody: "ada/secure-invariants/eloogo_financial_invariants.adb",
  elixir: "services/eloogo-elixir/lib/eloogo_elixir_worker.ex",
  elixirMix: "services/eloogo-elixir/mix.exs",
  elixirBinding: "src/lib/server/elixir-events.ts",
  tsBindings: "src/lib/server/runtime-bindings.ts",
  distributed: "src/lib/server/distributed-jobs.ts",
  fraud: "src/lib/server/fraud-assessment.server.ts",
  reviewRoute: "src/routes/api.internal.fraud-review.ts",
  migration: "supabase/migrations/20261214103000_polyglot_fraud_assessments.sql",
  reviewMigration: "supabase/migrations/20261214104500_atomic_fraud_assessment_review.sql",
  docs: "docs/architecture/eloogo-polyglot-runtime.md",
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, path]) => [key, readFileSync(path, "utf8")]),
);

const requirements = [
  ["goEntry", "workers.Serve(nil)"],
  ["goEntry", "/v1/jobs/prepare"],
  ["go", "payload_digest"],
  ["go", "sha256.Sum256"],
  ["python", "score_transaction"],
  ["python", "MODEL_VERSION"],
  ["python", "review_required"],
  ["pythonEntry", "score_transaction"],
  ["adaSpec", "pragma SPARK_Mode (On)"],
  ["adaSpec", "Checked_Line_Total"],
  ["adaSpec", "Checked_Add"],
  ["adaBody", "return Unit_Price * Long_Long_Integer (Quantity)"],
  ["adaBody", "return Left + Right"],
  ["elixir", "use Beamflare.Worker"],
  ["elixir", "/v1/events/prepare"],
  ["elixir", "marketplace.checkout"],
  ["elixir", "valid_digest?"],
  ["elixirMix", "{:beamflare,"],
  ["elixirBinding", "ELIXIR_ENGINE"],
  ["elixirBinding", "ELIXIR_EVENT_RESPONSE_INVALID"],
  ["tsBindings", "ELIXIR_ENGINE"],
  ["distributed", "prepareElixirEvent(input)"],
  ["tsBindings", "DISTRIBUTED_ENGINE"],
  ["tsBindings", "FRAUD_ENGINE"],
  ["distributed", "DISTRIBUTED_ENGINE_UNAVAILABLE"],
  ["fraud", "MARKETPLACE_FRAUD_REVIEW_REQUIRED"],
  ["fraud", "assessment_key"],
  ["reviewRoute", "authorizePlatformAdmin"],
  ["reviewRoute", "validateSecureAuditEvent"],
  ["reviewRoute", "resolve_fraud_assessment"],
  ["reviewMigration", "security definer"],
  ["reviewMigration", "insert into public.secure_core_audit_events"],
  ["migration", "enable row level security"],
  ["migration", "force row level security"],
  ["migration", "risk_score between 0 and 100"],
  ["migration", "fraud_assessment_review_consistency"],
  ["docs", "Elixir / AtomVM"],
  ["docs", "PostgreSQL"],
];

const missing = requirements.filter(([key, fragment]) =>
  !source[key].toLowerCase().includes(fragment.toLowerCase()),
);

if (missing.length) {
  console.error("ElooGo polyglot contract check failed:");
  for (const [key, fragment] of missing) console.error(" - " + key + ": missing " + fragment);
  process.exit(1);
}

console.log("ElooGo polyglot contract checks passed (" + requirements.length + " controls).");
