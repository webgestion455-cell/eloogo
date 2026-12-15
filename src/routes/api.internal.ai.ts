import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizeAuthenticatedSession, authorizeTenantPermission } from "@/lib/server/authorization";
import { getRuntimeService } from "@/lib/server/runtime-bindings";
import { listMarketplaceProducts } from "@/modules/marketplace/catalog.service.server";

const requestSchema = z.object({
  tenantId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  context: z.enum(["general", "dashboard", "marketplace", "live_chat"]).default("general"),
});
const noStore = { "Cache-Control": "no-store" };
const money = (value: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value) + " FCFA";

function summarizeAudit(rows: any[]) {
  const byActor = new Map<string, number>();
  const byAction = new Map<string, number>();
  const byEntity = new Map<string, number>();
  for (const row of rows) {
    const actor = row.actor_id ?? "acteur inconnu";
    byActor.set(actor, (byActor.get(actor) ?? 0) + 1);
    byAction.set(row.action ?? "action inconnue", (byAction.get(row.action ?? "action inconnue") ?? 0) + 1);
    byEntity.set(row.entity ?? "entité inconnue", (byEntity.get(row.entity ?? "entité inconnue") ?? 0) + 1);
  }
  const repeatedActors = [...byActor.entries()].filter(([, count]) => count >= 5).sort((a,b) => b[1]-a[1]);
  const repeatedActions = [...byAction.entries()].sort((a,b) => b[1]-a[1]).slice(0,8);
  return {
    total_events: rows.length,
    repeated_actor_ids: repeatedActors.map(([actor_id, event_count]) => ({ actor_id, event_count })),
    actions: repeatedActions.map(([action, event_count]) => ({ action, event_count })),
    entities: [...byEntity.entries()].sort((a,b) => b[1]-a[1]).slice(0,8).map(([entity,event_count])=>({entity,event_count})),
    note: "Les répétitions sont des signaux à examiner, pas une preuve de fraude ou de faute.",
  };
}

async function handle(request: Request) {
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405 });
  try {
    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const body = requestSchema.parse(await request.json());
    const db = supabaseAdmin as any;
    let session: { userId: string; aal: number } | null = null;

    // The public catalogue is read-only and already exposes only published, verified listings.
    if (body.context !== "marketplace") {
      if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
      session = await authorizeAuthenticatedSession(db, token);
      if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    if ((body.context === "dashboard" || body.context === "live_chat") && !body.tenantId) {
      return Response.json({ error: "tenant_required" }, { status: 400, headers: noStore });
    }

    let tenant: any = null;
    if (body.tenantId) {
      const { data, error } = await db.from("tenants").select("id,name,sector,status,locale,currency,timezone").eq("id", body.tenantId).maybeSingle();
      if (error || !data || data.status !== "active") return Response.json({ error: "tenant_unavailable" }, { status: 404 });
      tenant = data;
      if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
      const { data: membership, error: membershipError } = await db.from("tenant_members")
        .select("id").eq("tenant_id", body.tenantId).eq("user_id", session.userId).maybeSingle();
      const { data: ownerTenant } = await db.from("tenants").select("id").eq("id", body.tenantId).eq("created_by", session.userId).maybeSingle();
      if (membershipError || (!membership && !ownerTenant)) return Response.json({ error: "forbidden" }, { status: 403 });
    }

    const engine = getRuntimeService("INTELLIGENCE_ENGINE");
    if (!engine) return Response.json({ error: "intelligence_engine_unavailable" }, { status: 503 });
    const engineResponse = await engine.fetch(new Request("https://intelligence.internal/v1/ai/intent", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: body.message, context: body.context }),
    }));
    if (!engineResponse.ok) return Response.json({ error: "intent_analysis_failed" }, { status: 503 });
    const intent = await engineResponse.json() as Record<string, any>;

    if (intent.intent === "marketplace_search") {
      const catalog = await listMarketplaceProducts({ query: intent.query || body.message, limit: 48 });
      const budget = Number(intent.filters?.max_price ?? 0);
      const items = catalog.items.flatMap((product: any) => {
        const variants = (product.variants ?? []).filter((variant: any) => {
          const price = Number(variant.price_minor ?? product.price_minor ?? 0);
          const stock = Array.isArray(variant.inventory) ? variant.inventory.reduce((n: number, x: any) => n + Math.max(0, Number(x.quantity_available ?? 0) - Number(x.quantity_reserved ?? 0)), 0) : null;
          return (!budget || price <= budget) && (stock === null || stock > 0);
        });
        if (!variants.length) return [];
        const cheapest = variants.sort((a: any,b: any) => Number(a.price_minor ?? product.price_minor)-Number(b.price_minor ?? product.price_minor))[0];
        const price = Number(cheapest.price_minor ?? product.price_minor);
        return [{
          id: product.id, title: product.title, description: product.short_description ?? product.description ?? null,
          price_minor: price, currency: product.currency, store: product.store?.name ?? null,
          store_slug: product.store?.slug ?? null, product_url: `/marketplace/products/${product.id}`,
          store_url: product.store?.slug ? `/marketplace/stores/${product.store.slug}` : null,
          variant: cheapest.title ?? null, media: (product.media ?? []).slice(0,1),
        }];
      }).slice(0,12);
      return Response.json({
        assistant: "ElooGo Intelligence", status: "answered", intent,
        answer: items.length
          ? `J’ai trouvé ${items.length} article(s) correspondant à votre recherche${budget ? ` dans votre budget de ${money(budget)}` : ""}. Les prix et boutiques proviennent du catalogue publié.`
          : `Je n’ai trouvé aucun article publié et vérifié correspondant exactement à cette recherche${budget ? ` sous ${money(budget)}` : ""}. Essayez un autre terme ou un budget différent.`,
        products: items, source: "marketplace_live_catalogue",
      }, { headers: noStore });
    }

    if (body.context === "dashboard" && tenant) {
      if (!token || !session || !(await authorizeTenantPermission(db, token, session.userId, tenant.id, "audit.view"))) {
        return Response.json({ error: "forbidden", required_permission: "audit.view" }, { status: 403, headers: noStore });
      }
      const days = Math.min(365, Math.max(1, Number(intent.filters?.period_days ?? 30)));
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const { data: events, error, count: eventCount } = await db.from("audit_logs")
        .select("id,actor_id,action,entity,details,created_at", { count: "exact" })
        .eq("tenant_id", tenant.id).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(500);
      if (error) {
        console.error("[ElooGo AI] audit query failed", error);
        return Response.json({ error: "audit_data_unavailable" }, { status: 503, headers: noStore });
      }
      const actorIds = [...new Set((events ?? []).map((event: any) => event.actor_id).filter(Boolean))];
      const { data: profiles } = actorIds.length
        ? await db.from("profiles").select("id,full_name").in("id", actorIds.slice(0,500))
        : { data: [] };
      const names = new Map((profiles ?? []).map((profile: any) => [profile.id, profile.full_name]));
      const timeline = (events ?? []).map((event: any) => ({
        id: event.id, actor_id: event.actor_id, actor_name: names.get(event.actor_id) ?? "Utilisateur non identifié",
        action: event.action, entity: event.entity, details: event.details,
        timestamp: event.created_at,
      }));
      return Response.json({
        assistant: "ElooGo Intelligence", status: "answered", intent,
        answer: `Analyse de ${timeline.length} événement(s) d’audit sur les ${days} derniers jours pour ${tenant.name}. Les horodatages ci-dessous sont ceux enregistrés par la base de données.`,
        analysis: summarizeAudit(timeline), events: timeline, total_events_available: eventCount ?? events?.length ?? 0, events_truncated: (eventCount ?? events?.length ?? 0) > 500,
        source: "tenant_audit_logs", period_days: days,
      }, { headers: noStore });
    }

    if (body.context === "live_chat" && tenant) {
      const knowledge = {
        product: "ElooGo est une plateforme SaaS multi-secteurs avec gestion d'activité, espaces d'équipe, tableaux de bord, Marketplace, Live Chat et outils de suivi selon les modules activés.",
        privacy: "Les données privées d'une organisation ne sont accessibles qu'aux membres autorisés de cette organisation.",
        support: "Pour une demande nécessitant une action sur un compte, une commande ou une donnée privée, l'assistant doit vérifier le contexte et les permissions avant toute intervention.",
      };
      return Response.json({
        assistant: "ElooGo Intelligence", status: "grounded_assistance", intent,
        answer: `Je suis l’assistant ElooGo de ${tenant.name}. Je peux vous orienter sur les fonctionnalités de la plateforme et traiter les demandes métier lorsque les outils autorisés sont disponibles. Pour éviter toute erreur, je ne prétends pas avoir effectué une action sans confirmation du système.`,
        knowledge, tenant: { name: tenant.name, sector: tenant.sector },
      }, { headers: noStore });
    }

    return Response.json({
      assistant: "ElooGo Intelligence", status: "knowledge_boundary", intent,
      answer: "Je peux analyser les données et outils ElooGo raccordés. Pour une question générale qui nécessite une connaissance encyclopédique ou une génération libre, aucun grand modèle externe n’est actuellement configuré : je préfère le signaler plutôt que fabriquer une réponse.",
    }, { headers: noStore });
  } catch (error) {
    if (error instanceof z.ZodError) return Response.json({ error: "invalid_request" }, { status: 400 });
    console.error("[ElooGo AI] request failed", error);
    return Response.json({ error: "assistant_unavailable" }, { status: 500, headers: noStore });
  }
}

export const Route = createFileRoute("/api/internal/ai")({
  server: { handlers: { POST: ({ request }) => handle(request) } },
});
