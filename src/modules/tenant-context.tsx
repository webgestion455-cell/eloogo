import { createContext, useContext } from "react";
import { can } from "./registry";

export type Tenant = {
  id: string; slug: string; name: string; sector: string; plan_code: string; currency: string; locale: string;
  timezone: string; date_format: string; phone?: string; email?: string; address?: string; city?: string; country?: string;
  enabled_modules: string[]; settings: Record<string, unknown>; created_at: string;
};

export type TenantCtx = { tenant: Tenant; role: string; perms: string[]; can: (p: string) => boolean };

const Ctx = createContext<TenantCtx | null>(null);
export const TenantProvider = Ctx.Provider;

export function useTenant(): TenantCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTenant outside tenant layout");
  return v;
}

export function makeCtx(tenant: Tenant, role: string, perms: string[]): TenantCtx {
  return { tenant, role, perms, can: (p) => can(perms, p) };
}
