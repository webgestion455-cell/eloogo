import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Mail, Send, Plus, Search, Loader2, ArrowLeft, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupportRichComposer } from "@/components/support/SupportRichComposer";

export const Route = createFileRoute("/_authenticated/app/$slug/customer-email")({
  head: () => ({ meta: [{ title: "E-mails clients — ElooGo" }, { name: "description", content: "Conversations e-mail professionnelles avec les clients de votre entreprise." }] }),
  component: TenantCustomerEmail,
});

type Conversation = { id: string; tenant_id: string; customer_name: string; customer_email: string; subject: string; status: "open" | "closed"; last_message_at: string; last_message_preview: string | null; created_at: string };
type Message = { id: string; conversation_id: string; tenant_id: string; sender_id: string | null; sender_type: "business" | "customer"; sender_name: string; sender_avatar_url: string | null; body_html: string; body_text: string; delivery_status: string; created_at: string };
const fallbackBusiness = "https://eloogo.app/avatars/business.svg";
const fallbackCustomer = "https://eloogo.app/avatars/eloogo-support.svg";

function TenantCustomerEmail() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [compose, setCompose] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);

  async function request(path: string, init?: RequestInit) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Session expirée. Reconnectez-vous.");
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(init?.headers || {}) } });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "La demande a échoué.");
    return result;
  }

  const conversations = useQuery({
    queryKey: ["tenant-customer-email-conversations", tenant.id],
    refetchInterval: 10000,
    queryFn: async () => (await request("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id))).conversations as Conversation[],
  });
  const selected = (conversations.data ?? []).find((item) => item.id === selectedId) ?? null;
  const messages = useQuery({
    queryKey: ["tenant-customer-email-messages", tenant.id, selectedId],
    enabled: Boolean(selectedId),
    refetchInterval: 5000,
    queryFn: async () => (await request("/api/internal/tenant-customer-email?tenantId=" + encodeURIComponent(tenant.id) + "&conversationId=" + encodeURIComponent(selectedId!))).messages as Message[],
  });
  if (!can("messages.manage")) return <Forbidden />;

  const filtered = (conversations.data ?? []).filter((item) => !search || [item.customer_name, item.customer_email, item.subject, item.last_message_preview].some((value) => (value || "").toLowerCase().includes(search.toLowerCase())));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!body.replace(/<[^>]*>/g, "").trim() || sending) return;
    setSending(true);
    try {
      if (compose) {
        await request("/api/internal/tenant-customer-email", { method: "POST", body: JSON.stringify({ action: "start", tenantId: tenant.id, customerName, customerEmail, subject, bodyHtml: body }) });
        setCompose(false); setCustomerName(""); setCustomerEmail(""); setSubject(""); setBody(""); setResetKey((value) => value + 1);
        await qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] });
        toast.success("E-mail envoyé au client.");
      } else if (selected) {
        await request("/api/internal/tenant-customer-email", { method: "POST", body: JSON.stringify({ action: "reply", tenantId: tenant.id, conversationId: selected.id, bodyHtml: body }) });
        setBody(""); setResetKey((value) => value + 1);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] }),
          qc.invalidateQueries({ queryKey: ["tenant-customer-email-messages", tenant.id, selected.id] }),
        ]);
        toast.success("Réponse envoyée par e-mail.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible d’envoyer le message.");
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-messages", tenant.id, selectedId] });
      await qc.invalidateQueries({ queryKey: ["tenant-customer-email-conversations", tenant.id] });
    } finally { setSending(false); }
  }

  return <div className="animate-rise max-w-full min-w-0">
    <PageHeader title="E-mails clients" desc="Écrivez à vos clients depuis ElooGo. Vos e-mails utilisent un format professionnel avec le nom, la photo de profil et la signature de l’agent connecté." actions={<Button onClick={() => { setSelectedId(null); setCompose(true); setBody(""); setSubject(""); }}><Plus className="mr-2 h-4 w-4"/>Nouveau message</Button>} />
    <section className="flex min-h-[min(72dvh,760px)] min-w-0 flex-col overflow-hidden rounded-2xl border bg-background shadow-sm md:flex-row">
      <aside className={(selected && !compose ? "hidden md:flex" : "flex") + " w-full min-w-0 flex-col border-b md:w-[310px] md:shrink-0 md:border-b-0 md:border-r"}>
        <div className="flex items-center gap-2 border-b p-3"><Search className="h-4 w-4 text-muted-foreground"/><Input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Rechercher une conversation…" aria-label="Rechercher une conversation"/></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {conversations.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin"/></div>}
          {conversations.isError && <div className="p-4 text-sm text-destructive"><p>Impossible de charger les conversations.</p><Button className="mt-2" variant="outline" size="sm" onClick={()=>void conversations.refetch()}><RefreshCw className="mr-2 h-3.5 w-3.5"/>Réessayer</Button></div>}
          {filtered.map((item)=><button key={item.id} onClick={()=>{setSelectedId(item.id);setCompose(false);setBody("");}} className={"w-full border-b p-3 text-left hover:bg-muted/50 "+(selectedId===item.id&&!compose?"bg-muted":"")}>
            <div className="flex items-center gap-2"><span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted"><img src={fallbackCustomer} alt="" className="h-full w-full object-cover"/></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.customer_name || item.customer_email}</p><p className="truncate text-xs text-muted-foreground">{item.customer_email}</p></div></div>
            <p className="mt-2 truncate text-xs font-medium">{item.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.last_message_preview || "Aucun aperçu"}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(item.last_message_at).toLocaleString("fr-FR")}</p>
          </button>)}
          {!conversations.isLoading && !filtered.length && <p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation. Cliquez sur « Nouveau message » pour écrire à un client.</p>}
        </div>
      </aside>
      <div className={(selected || compose ? "flex" : "hidden md:flex") + " min-h-[480px] min-w-0 flex-1 flex-col"}>
        {compose ? <>
          <header className="flex items-center gap-3 border-b p-4"><Button variant="ghost" size="icon" className="md:hidden" onClick={()=>setCompose(false)} aria-label="Retour"><ArrowLeft className="h-4 w-4"/></Button><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="h-5 w-5"/></span><div><h2 className="font-semibold">Nouveau message</h2><p className="text-xs text-muted-foreground">Le client pourra répondre directement à l’e-mail reçu.</p></div></header>
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <label className="grid gap-1 text-sm font-medium">Adresse e-mail du client<Input type="email" required maxLength={320} value={customerEmail} onChange={(e)=>setCustomerEmail(e.target.value)} placeholder="client@exemple.com"/></label>
            <label className="grid gap-1 text-sm font-medium">Nom du client (facultatif)<Input maxLength={120} value={customerName} onChange={(e)=>setCustomerName(e.target.value)} placeholder="Nom et prénom"/></label>
            <label className="grid gap-1 text-sm font-medium">Objet<Input required maxLength={180} value={subject} onChange={(e)=>setSubject(e.target.value)} placeholder="Objet du message"/></label>
            <div className="min-h-[180px]"><p className="mb-2 text-sm font-medium">Message</p><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={sending}/></div>
            <div className="mt-auto flex justify-end border-t pt-3"><Button type="submit" disabled={sending || !body.replace(/<[^>]*>/g, "").trim()}>{sending?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}{sending?"Envoi…":"Envoyer l’e-mail"}</Button></div>
          </form>
        </> : selected ? <>
          <header className="flex items-center gap-3 border-b p-4"><Button variant="ghost" size="icon" className="md:hidden" onClick={()=>setSelectedId(null)} aria-label="Retour"><ArrowLeft className="h-4 w-4"/></Button><span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted"><img src={fallbackCustomer} alt="" className="h-full w-full object-cover"/></span><div className="min-w-0"><h2 className="truncate font-semibold">{selected.customer_name || selected.customer_email}</h2><p className="break-all text-xs text-muted-foreground">{selected.customer_email} · {selected.subject}</p></div></header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {messages.isLoading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin"/></div>}
            {messages.isError && <p className="p-4 text-sm text-destructive">Impossible de charger les messages. Réessayez.</p>}
            {(messages.data ?? []).map((message)=>{const mine=message.sender_type==="business";const avatar=message.sender_avatar_url && /^https:\/\//i.test(message.sender_avatar_url)?message.sender_avatar_url:(mine?fallbackBusiness:fallbackCustomer);return <article key={message.id} className="border-b px-4 py-5 last:border-b-0"><div className="flex min-w-0 items-start gap-3"><img src={avatar} alt="" className="h-10 w-10 shrink-0 rounded-xl border object-cover"/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-x-2"><strong className="break-words text-sm">{message.sender_name}</strong><span className="text-[10px] uppercase tracking-wide text-muted-foreground">{mine?tenant.name:"CLIENT"}</span></div><time className="mt-0.5 block text-[11px] text-muted-foreground">{new Date(message.created_at).toLocaleString("fr-FR")}</time><div className="mt-3 break-words font-serif text-sm leading-7 text-foreground" dangerouslySetInnerHTML={{__html: message.body_html.startsWith("[[ELOOGO_HTML_V1]]:")?message.body_html.slice("[[ELOOGO_HTML_V1]]:".length):message.body_text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>")}}/><p className="mt-2 text-[10px] text-muted-foreground">{message.delivery_status==="sent"?"E-mail envoyé":message.delivery_status==="received"?"Réponse reçue par e-mail":message.delivery_status==="failed"?"Échec d’envoi":"En cours"}</p></div></div></article>})}
          </div>
          {selected.status==="open" ? <form onSubmit={submit} className="shrink-0 space-y-3 border-t p-3 sm:p-4"><SupportRichComposer onChange={setBody} resetKey={resetKey} disabled={sending}/><div className="flex justify-end"><Button type="submit" disabled={sending||!body.replace(/<[^>]*>/g,"").trim()}>{sending?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<Send className="mr-2 h-4 w-4"/>}{sending?"Envoi…":"Répondre par e-mail"}</Button></div></form> : <p className="border-t p-4 text-center text-xs text-muted-foreground">Conversation clôturée.</p>}
        </> : <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><Mail className="h-9 w-9"/><p className="mt-3 text-sm">Sélectionnez une conversation ou démarrez un nouveau message.</p></div>}
      </div>
    </section>
  </div>;
}
