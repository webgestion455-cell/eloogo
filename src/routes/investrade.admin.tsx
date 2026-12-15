import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, BriefcaseBusiness, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { invesTradeSupabase } from "@/integrations/supabase/investradeClient";
import { supabase } from "@/integrations/supabase/client";
import { AdminPanel } from "./investrade";

export const Route = createFileRoute("/investrade/admin")({
  head: () => ({ meta: [{ title: "InvesTrade — Administration | ElooGo" }] }),
  component: InvesTradeAdminPage,
});

type Row = Record<string, any>;
const db = invesTradeSupabase as any;
const emptyQueues = { deposits: [], withdrawals: [], orders: [], kyc: [] };

function InvesTradeAdminPage() {
  const [user, setUser] = useState<Row | null>(null);
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [queues, setQueues] = useState<any>(emptyQueues);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (window.location.hostname === "www.eloogo.app") {
      window.location.replace("https://eloogo.app" + window.location.pathname + window.location.search + window.location.hash);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const boot = async () => {
      let { data, error } = await db.auth.getSession();
      if (!alive) return;
      if (!error) {
        const { data: platformSession } = await supabase.auth.getSession();
        const platformUser = platformSession.session?.user;
        if (platformSession.session && platformUser) {
          const { data: adminRole } = await supabase.from("user_roles")
            .select("role").eq("user_id", platformUser.id).eq("role", "admin").maybeSingle();
          const currentTradeUserId = data.session?.user?.id;
          if (adminRole?.role === "admin" && currentTradeUserId !== platformUser.id) {
            const bridged = await db.auth.setSession({
              access_token: platformSession.session.access_token,
              refresh_token: platformSession.session.refresh_token,
            });
            if (!bridged.error) data = { session: bridged.data.session, user: bridged.data.user } as typeof data;
          } else if (!data.session) {
            const bridged = await db.auth.setSession({
              access_token: platformSession.session.access_token,
              refresh_token: platformSession.session.refresh_token,
            });
            if (!bridged.error) data = { session: bridged.data.session, user: bridged.data.user } as typeof data;
          }
        }
      }
      if (alive) { setUser(data.session?.user ?? null); setReady(true); }
    };
    void boot();
    const { data } = db.auth.onAuthStateChange((_event: string, session: Row) => {
      if (alive) setUser(session?.user ?? null);
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);

  async function loadQueues() {
    const [d, w, o, k] = await Promise.all([
      db.from("investrade_deposit_requests").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_withdrawal_requests").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_orders").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_kyc_submissions").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    const error = d.error || w.error || o.error || k.error;
    if (error) throw error;
    setQueues({ deposits: d.data || [], withdrawals: w.data || [], orders: o.data || [], kyc: k.data || [] });
  }

  useEffect(() => {
    let alive = true;
    if (!user) { setAllowed(false); setQueues(emptyQueues); return; }
    void (async () => {
      try {
        const { error: claimError } = await db.rpc("investrade_claim_initial_admin");
        if (claimError) throw claimError;
        const [membershipResult, platformRoleResult] = await Promise.all([
          db.from("investrade_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
          supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle(),
        ]);
        if (membershipResult.error) throw membershipResult.error;
        if (platformRoleResult.error) throw platformRoleResult.error;
        if (!alive) return;
        // ElooGo platform admins are authorized for the InvesTrade backoffice
        // even if the product-specific membership row needs to be repaired.
        const membership = Boolean(membershipResult.data?.user_id) || platformRoleResult.data?.role === "admin";
        setAllowed(membership);
        if (membership) await loadQueues();
      } catch (error: any) {
        if (alive) setMessage("La vérification des autorisations n’a pas abouti. Veuillez actualiser la page ou contacter l’assistance.");
      }
    })();
    return () => { alive = false; };
  }, [user?.id]);

  async function adminAction(kind: "deposit" | "withdrawal" | "kyc" | "order", id: string, status: string) {
    setBusyId(id);
    setMessage("");
    const fn = kind === "deposit" ? "investrade_admin_review_deposit"
      : kind === "withdrawal" ? "investrade_admin_review_withdrawal"
      : kind === "kyc" ? "investrade_admin_review_kyc" : "investrade_admin_review_order";
    const arg = kind === "kyc" ? "p_submission_id" : kind === "order" ? "p_order_id" : "p_request_id";
    try {
      const { error } = await db.rpc(fn, { [arg]: id, p_status: status, p_note: null });
      if (error) throw error;
      await loadQueues();
      setMessage("La décision a été enregistrée.");
    } catch (error) {
      console.error("[InvesTrade Admin] review failed", error instanceof Error ? error.name : "unknown");
      setMessage("La décision n’a pas pu être enregistrée. Actualisez la page puis réessayez.");
    } finally {
      setBusyId(null);
    }
  }

  async function openDocument(path: string) {
    const { data, error } = await db.storage.from("investrade-kyc").createSignedUrl(path, 300);
    if (error) { setMessage("Le document ne peut pas être ouvert pour le moment. Veuillez réessayer."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  if (!ready) return <div className="investrade-premium flex min-h-screen items-center justify-center"><RefreshCw size={17} className="animate-spin"/> <span className="ml-2 text-sm">Vérification sécurisée…</span></div>;
  if (!user) return <div className="investrade-premium flex min-h-screen items-center justify-center px-5"><div className="max-w-md text-center"><ShieldCheck size={32} className="mx-auto text-[#b94d83]"/><h1 className="mt-4 text-xl font-bold">Administration InvesTrade</h1><p className="mt-2 text-sm text-slate-500">Connectez-vous avec votre compte autorisé pour accéder à cet espace.</p><a href="/investrade" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#b94d83] px-5 py-3 text-sm font-semibold text-white">Accéder à InvesTrade</a></div></div>;
  if (!allowed) return <div className="investrade-premium flex min-h-screen items-center justify-center px-5"><div className="max-w-md text-center"><ShieldCheck size={32} className="mx-auto text-[#b94d83]"/><h1 className="mt-4 text-xl font-bold">Accès administrateur requis</h1><p className="mt-2 text-sm text-slate-500">Votre compte ne dispose pas des autorisations nécessaires pour accéder à cet espace.</p><a href="/investrade" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold"><ArrowLeft size={15}/> Retour à mon espace</a></div></div>;

  return <div className="investrade-premium min-h-screen bg-[#fbf9fb] text-[#211b22]">
    <header className="sticky top-0 z-40 border-b border-[#eee5ec] bg-white/95 backdrop-blur">
      <div className="mx-auto flex min-h-[66px] max-w-[1500px] items-center justify-between gap-3 px-4 sm:px-7">
        <div className="flex min-w-0 items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#211b22] text-[#f1b7d1]"><BriefcaseBusiness size={19}/></span><div className="min-w-0"><p className="truncate text-sm font-bold">InvesTrade</p><p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#a17a91]">Administration InvesTrade</p></div></div>
        <div className="flex items-center gap-3"><span className="hidden max-w-[220px] truncate text-xs text-slate-500 sm:block">{user.email}</span><a href="/investrade" className="inline-flex items-center gap-2 rounded-lg border border-[#eee5ec] px-3 py-2 text-xs font-semibold"><ArrowLeft size={14}/> Espace client</a><button onClick={() => void db.auth.signOut()} aria-label="Déconnexion" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700"><LogOut size={17}/></button></div>
      </div>
    </header>
    <main className="mx-auto max-w-[1500px] px-4 py-7 sm:px-7 sm:py-9">
      <div className="mb-7"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#a17a91]">Espace réservé à l’équipe habilitée</p><h1 className="mt-2 text-2xl font-bold tracking-tight">Gestion InvesTrade</h1><p className="mt-1 text-xs text-slate-500">Suivi et traitement des vérifications d’identité, des dépôts, des retraits et des demandes d’investissement.</p></div>
      {message && <div role="status" className="mb-5 rounded-xl border border-[#f0dce8] bg-[#fff7fb] px-4 py-3 text-xs text-[#68495b]">{message}</div>}
      <AdminPanel queues={queues} busyId={busyId} onAction={adminAction} openDocument={openDocument}/>
    </main>
  </div>;
}
