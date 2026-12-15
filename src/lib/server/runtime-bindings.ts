type ServiceBinding = {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
};

type RuntimeBindings = {
  DISTRIBUTED_ENGINE?: ServiceBinding;
  ELIXIR_ENGINE?: ServiceBinding;
  FRAUD_ENGINE?: ServiceBinding;
  INTELLIGENCE_ENGINE?: ServiceBinding;
};

let runtimeBindings: RuntimeBindings | undefined;

/** Set once per Worker request; bindings are deployment-scoped and stable in an isolate. */
export function configureRuntimeBindings(env: unknown): void {
  if (env && typeof env === "object") {
    runtimeBindings = env as RuntimeBindings;
  }
}

export function getRuntimeService(name: keyof RuntimeBindings): ServiceBinding | null {
  return runtimeBindings?.[name] ?? null;
}
