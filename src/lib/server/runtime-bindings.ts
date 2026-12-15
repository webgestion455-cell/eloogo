import { recordRuntimeEvent } from "./runtime-audit";

type ServiceBinding = {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
};

type RuntimeBindings = {
  DISTRIBUTED_ENGINE?: ServiceBinding;
  ELIXIR_ENGINE?: ServiceBinding;
  FRAUD_ENGINE?: ServiceBinding;
  INTELLIGENCE_ENGINE?: ServiceBinding;
  GEMINI_API_KEY?: string;
};

type RuntimeServiceName = "DISTRIBUTED_ENGINE" | "ELIXIR_ENGINE" | "FRAUD_ENGINE" | "INTELLIGENCE_ENGINE";

let runtimeBindings: RuntimeBindings | undefined;
const RUNTIME_ENV_KEY = "__ELOOGO_WORKER_RUNTIME_ENV__";
function sharedRuntimeBindings(): RuntimeBindings | undefined {
  const shared = (globalThis as any)[RUNTIME_ENV_KEY] as RuntimeBindings | undefined;
  return shared && typeof shared === "object" ? shared : runtimeBindings;
}

/** Bindings and secrets are scoped to the active Worker request environment. */
export function configureRuntimeBindings(env: unknown): void {
  if (env && typeof env === "object") {
    runtimeBindings = env as RuntimeBindings;
    (globalThis as any)[RUNTIME_ENV_KEY] = runtimeBindings;
  }
}

export function getRuntimeService(name: RuntimeServiceName, context: { tenantId?: string | null; actorId?: string | null } = {}): ServiceBinding | null {
  const service = sharedRuntimeBindings()?.[name];
  if (!service) return null;
  return {
    async fetch(input: Request | string, init?: RequestInit): Promise<Response> {
      const startedAt = Date.now();
      const requestUrl = input instanceof Request ? input.url : String(input);
      let response: Response;
      try {
        response = await service.fetch(input, init);
      } catch (error) {
        await recordRuntimeEvent({
          tenantId: context.tenantId,
          actorId: context.actorId,
          category: "internal_service",
          action: "worker_service.fetch",
          targetType: "worker_service",
          targetId: name,
          outcome: "failure",
          durationMs: Date.now() - startedAt,
          details: {
            binding: name,
            route: safePath(requestUrl),
            error_type: error instanceof Error ? error.name : "unknown",
          },
        }).catch((auditError) => console.error("[ElooGo service audit] persistence failed", auditError));
        throw error;
      }
      await recordRuntimeEvent({
        tenantId: context.tenantId,
        actorId: context.actorId,
        category: "internal_service",
        action: "worker_service.fetch",
        targetType: "worker_service",
        targetId: name,
        outcome: response.ok ? "success" : response.status === 401 || response.status === 403 ? "denied" : "failure",
        statusCode: response.status,
        durationMs: Date.now() - startedAt,
        details: { binding: name, route: safePath(requestUrl), response_status: response.status },
      }).catch((auditError) => console.error("[ElooGo service audit] persistence failed", auditError));
      return response;
    },
  };
}

function safePath(value: string): string {
  try { return new URL(value).pathname.slice(0, 240); }
  catch { return value.slice(0, 240); }
}

/** Secrets are read only on the server and are never serialized to the client. */
export function getRuntimeSecret(name: "GEMINI_API_KEY"): string | null {
  const value = sharedRuntimeBindings()?.[name];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
