type ServiceBinding = {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
};

type RuntimeBindings = {
  DISTRIBUTED_ENGINE?: ServiceBinding;
  ELIXIR_ENGINE?: ServiceBinding;
  FRAUD_ENGINE?: ServiceBinding;
  INTELLIGENCE_ENGINE?: ServiceBinding;
  GROQ_API_KEY?: string;
};

type RuntimeServiceName = "DISTRIBUTED_ENGINE" | "ELIXIR_ENGINE" | "FRAUD_ENGINE" | "INTELLIGENCE_ENGINE";

let runtimeBindings: RuntimeBindings | undefined;

/** Set once per Worker request; bindings are deployment-scoped and stable in an isolate. */
export function configureRuntimeBindings(env: unknown): void {
  if (env && typeof env === "object") {
    runtimeBindings = env as RuntimeBindings;
  }
}

export function getRuntimeService(name: RuntimeServiceName): ServiceBinding | null {
  return runtimeBindings?.[name] ?? null;
}

/** Secrets are read only on the server and are never serialized to the client. */
export function getRuntimeSecret(name: "GROQ_API_KEY"): string | null {
  const value = runtimeBindings?.[name];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
