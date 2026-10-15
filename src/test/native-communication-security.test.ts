import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261015170000_native_communication_foundation.sql", import.meta.url), "utf8");
const publicChat = readFileSync(new URL("../lib/customer-chat.functions.ts", import.meta.url), "utf8");
const teamMessenger = readFileSync(new URL("../components/messaging/TeamMessenger.tsx", import.meta.url), "utf8");

describe("native communications security contract", () => {
  it("removes dangerous client table privileges and limits support writes", () => {
    expect(migration).toContain("revoke truncate, references, trigger on all tables in schema public from anon, authenticated");
    expect(migration).toContain("revoke delete, update, truncate, references, trigger on table public.eloogo_support_conversations from authenticated");
    expect(migration).toContain("grant update (status, updated_at) on table public.eloogo_support_conversations to authenticated");
  });

  it("keeps anonymous visitor credentials server-only and rate limits message sends", () => {
    expect(migration).toContain("token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$')");
    expect(migration).toContain("revoke all on table public.tenant_chat_visitors from public, anon, authenticated");
    expect(migration).toContain("consume_tenant_chat_rate_limit");
    expect(migration).toContain("message_count + 1");
    expect(publicChat).toContain("crypto.subtle.digest");
    expect(publicChat).toContain('await import("@/integrations/supabase/client.server")');
    expect(publicChat).toContain('z.string().trim().min(1).max(2000)');
  });

  it("isolates internal threads to active participants and validates same-tenant recipients", () => {
    expect(migration).toContain("is_active_conversation_participant");
    expect(migration).toContain("participant_not_in_tenant");
    expect(migration).toContain("create_internal_conversation");
    expect(migration).toContain("c.type = 'internal_group'");
    expect(migration).toContain("revoke update, delete on table public.tenant_messages from authenticated");
    expect(migration).toContain("grant update (body, edited_at, deleted_at) on table public.tenant_messages to authenticated");
  });

  it("uses the existing in-app database and Supabase Realtime for team messages", () => {
    expect(teamMessenger).toContain('supabase.channel(');
    expect(teamMessenger).toContain('table: "tenant_messages"');
    expect(teamMessenger).toContain('db.rpc("create_internal_conversation"');
    expect(teamMessenger).toContain('can("messages.view")');
  });
});
