type ServiceBinding = {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
};

type RuntimeBindings = {
  DISTRIBUTED_ENGINE?: ServiceBinding;
  ELIXIR_ENGINE?: ServiceBinding;
  FRAUD_ENGINE?: ServiceBinding;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

type WorkerProcess = {
  env?: Record<string, string | undefined>;
};

let runtimeBindings: RuntimeBindings | undefined;

/**
 * Keep the request-scoped Worker bindings available to server-only modules.
 * Cloudflare exposes bindings on the fetch env object; copying the two
 * Supabase values into process.env before SSR imports server modules makes
 * the generated Supabase server client deterministic in Workers as well.
 */
export function configureRuntimeBindings(env: unknown): void {
  if (!env || typeof env !== "object") return;

  runtimeBindings = env as RuntimeBindings;
  const source = env as Record<string, unknown>;
  const workerProcess = (globalThis as typeof globalThis & { process?: WorkerProcess }).process;
  const processEnv = workerProcess?.env;

  if (!processEnv) return;

  for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] as const) {
    const value = source[name];
    if (typeof value === "string" && value.trim().length > 0) {
      processEnv[name] = value;
    }
  }
}

export function getRuntimeService(name: keyof Pick<
  RuntimeBindings,
  "DISTRIBUTED_ENGINE" | "ELIXIR_ENGINE" | "FRAUD_ENGINE"
>): ServiceBinding | null {
  return runtimeBindings?.[name] ?? null;
}
