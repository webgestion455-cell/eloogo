import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpRight, BadgeCheck, Bell, BriefcaseBusiness,
  ChartNoAxesCombined, Check, ChevronDown, CircleAlert, CircleHelp, Clock3, CreditCard,
  FileCheck2, FileText, Fingerprint, Globe2, Landmark, LayoutDashboard, LockKeyhole,
  LogOut, Menu, Plus, RefreshCw, Search, ShieldCheck, TrendingUp, UserRound, Wallet, X
} from "lucide-react";
import { invesTradeSupabase } from "@/integrations/supabase/investradeClient";
import { supabase } from "@/integrations/supabase/client";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { startInvesTradeEmailOtp, verifyInvesTradeEmailOtp } from "@/lib/otp.functions";
import { createInvesTradeDepositCheckout, getInvesTradeDepositMethods } from "@/lib/payments.functions";
import { toast } from "sonner";


export const Route = createFileRoute("/investrade")({
  head: () => ({
    meta: [
      { title: "InvesTrade — Espace d’investissement | ElooGo" },
      { name: "description", content: "Espace investisseur sécurisé : portefeuille, vérification, dépôts, retraits et suivi des demandes." },
    ],
  }),
  component: InvesTradePage,
});

type Section = "overview" | "portfolio" | "markets" | "orders" | "activity" | "deposit" | "withdraw" | "verification" | "admin";
type AnyRow = Record<string, any>;
const db = invesTradeSupabase as any;
const loadKycScript = (src: string) => new Promise<void>((resolve, reject) => { const existing = document.querySelector(`script[data-kyc-src="${src}"]`) as HTMLScriptElement | null; if (existing?.dataset.loaded === "true") return resolve(); if (existing) { existing.addEventListener("load", () => resolve(), { once: true }); existing.addEventListener("error", () => reject(new Error("KYC engine unavailable")), { once: true }); return; } const script = document.createElement("script"); script.src = src; script.async = true; script.dataset.kycSrc = src; script.onload = () => { script.dataset.loaded = "true"; resolve(); }; script.onerror = () => reject(new Error("KYC engine unavailable")); document.head.appendChild(script); });
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value || 0);
const dateLabel = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
function formatBirthDate(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + "/" + digits.slice(2);
  return digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4);
}
function birthDateToIso(value: string): string | null {
  const match = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(value.trim());
  if (!match) return null;
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return match[3] + "-" + match[2] + "-" + match[1];
}
const statusLabel: Record<string, string> = {
  not_started: "À compléter", not_configured: "À vérifier", submitted: "Reçu", submitted_order: "Reçu", pending: "En attente", under_review: "En cours d’examen", in_review: "En cours d’examen", needs_information: "Informations à fournir", in_progress: "En cours", executing: "Transmis au courtier", partially_filled: "Partiellement exécuté", executed: "Exécuté", execution_failed: "Échec d’exécution",
  verified: "Vérifié", confirmed: "Confirmé", approved: "Approuvé", paid: "Payé", rejected: "Refusé", failed: "Échec", cancelled: "Annulé",
};
const documentTypeLabels: Record<string, string> = { national_id: "Carte nationale d’identité", passport: "Passeport", residence_permit: "Titre de séjour", driver_license: "Permis de conduire" };
const statusClass: Record<string, string> = {
  verified: "bg-emerald-50 text-emerald-700", confirmed: "bg-emerald-50 text-emerald-700",
  paid: "bg-emerald-50 text-emerald-700", approved: "bg-blue-50 text-blue-700",
  under_review: "bg-amber-50 text-amber-700", in_review: "bg-amber-50 text-amber-700", needs_information: "bg-orange-50 text-orange-700",
  submitted: "bg-slate-100 text-slate-600", rejected: "bg-rose-50 text-rose-700",
  not_started: "bg-slate-100 text-slate-500", not_configured: "bg-slate-100 text-slate-500", pending: "bg-amber-50 text-amber-700", in_progress: "bg-amber-50 text-amber-700", executing: "bg-blue-50 text-blue-700", partially_filled: "bg-amber-50 text-amber-700", executed: "bg-emerald-50 text-emerald-700", execution_failed: "bg-rose-50 text-rose-700", failed: "bg-rose-50 text-rose-700", cancelled: "bg-slate-100 text-slate-500",
};

function InvesTradePage() {
  const [section, setSection] = useState<Section>(() => {
    if (typeof window === "undefined") return "overview";
    const params = new URLSearchParams(window.location.search);
    const view = params.get("view");
    const allowed: Section[] = ["overview", "portfolio", "markets", "orders", "activity", "deposit", "withdraw", "verification", "admin"];
    if (view && allowed.includes(view as Section)) return view as Section;
    return params.has("deposit") ? "deposit" : "overview";
  });
  const [user, setUser] = useState<AnyRow | null>(null);
  const [profile, setProfile] = useState<AnyRow | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [ledger, setLedger] = useState<AnyRow[]>([]);
  const [deposits, setDeposits] = useState<AnyRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<AnyRow[]>([]);
  const [orders, setOrders] = useState<AnyRow[]>([]);
  const [positions, setPositions] = useState<AnyRow[]>([]);
  const [orderReservations, setOrderReservations] = useState<AnyRow[]>([]);
  const [kycRows, setKycRows] = useState<AnyRow[]>([]);
  const [adminQueues, setAdminQueues] = useState<{ deposits: AnyRow[]; withdrawals: AnyRow[]; orders: AnyRow[]; kyc: AnyRow[] }>({ deposits: [], withdrawals: [], orders: [], kyc: [] });
  const [authMode, setAuthMode] = useState<"login" | "signup">(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("auth") === "signup" ? "signup" : "login");
  const [authEmail, setAuthEmail] = useState("");
  const [authName, setAuthName] = useState("");
  const [authStep, setAuthStep] = useState(() => { if (typeof window === "undefined") return 1; const step = Number(new URLSearchParams(window.location.search).get("step") || 1); return Number.isInteger(step) ? Math.max(1, Math.min(5, step)) : 1; });
  const [authOtp, setAuthOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("auth") === "signup" && new URLSearchParams(window.location.search).get("step") === "5");
  const [authPhone, setAuthPhone] = useState("");
  const [authPhoneCountry, setAuthPhoneCountry] = useState("BJ");
  const [dialCodes, setDialCodes] = useState<Record<string, string>>({ BJ: "+229" });
  const [authCity, setAuthCity] = useState("");
  const [authRegion, setAuthRegion] = useState("");
  const [authPostalCode, setAuthPostalCode] = useState("");
  const [authDob, setAuthDob] = useState("");
  const [authAddress, setAuthAddress] = useState("");
  const [authCountry, setAuthCountry] = useState("BJ");
  const [authBusy, setAuthBusy] = useState(false);
  const [depositAmount, setDepositAmount] = useState("100");
  const [depositMethod, setDepositMethod] = useState("bank_transfer");
  const [depositReference, setDepositReference] = useState("");
  const [depositMethods, setDepositMethods] = useState<{fedapay:boolean;paypal:boolean;bank_transfer:boolean}>({fedapay:false,paypal:false,bank_transfer:true});
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMethod, setWithdrawMethod] = useState("bank_transfer");
  const [orderName, setOrderName] = useState("");
  const [orderSymbol, setOrderSymbol] = useState("");
  const [orderSide, setOrderSide] = useState("buy");
  const [orderQuantity, setOrderQuantity] = useState("1");
  const [orderType, setOrderType] = useState("limit");
  const [limitPrice, setLimitPrice] = useState("");
  const [orderAccepted, setOrderAccepted] = useState(false);
  const [kycType, setKycType] = useState("national_id");
  const [kycCountry, setKycCountry] = useState("BJ");
  const [kycLast4, setKycLast4] = useState("");
  const [kycFile, setKycFile] = useState<File | null>(null);
  const [kycBackFile, setKycBackFile] = useState<File | null>(null);
  const [kycVideoFile, setKycVideoFile] = useState<File | null>(null);
  const [kycOcrResult, setKycOcrResult] = useState<AnyRow|null>(null);
  const [kycOcrBusy, setKycOcrBusy] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [address, setAddress] = useState("");
  const [country, setCountry] = useState("BJ");
  const [risk, setRisk] = useState("balanced");
  const [adminBusy, setAdminBusy] = useState<string | null>(null);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const notify = (kind: "success" | "error" | "info", text: string) => {
    setNotice(null);
    if (kind === "success") toast.success(text);
    else if (kind === "error") toast.error(text);
    else toast.info(text);
  };

  useEffect(() => {
    // Keep the InvesTrade auth session, OAuth PKCE verifier and provider return
    // URLs on one origin. LocalStorage sessions are not shared by www and apex.
    if (window.location.hostname === "www.eloogo.app") {
      window.location.replace("https://eloogo.app" + window.location.pathname + window.location.search + window.location.hash);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get("payment_status");
    const legacyDepositStatus = params.get("deposit");
    if (!paymentStatus && !legacyDepositStatus) return;
    setSection("deposit");
    if (paymentStatus === "success" || legacyDepositStatus === "confirmed") notify("success", "Votre paiement a été confirmé. Le crédit de votre compte est en cours de mise à jour.");
    else if (paymentStatus === "cancelled" || legacyDepositStatus === "cancelled") notify("info", "Vous avez annulé le paiement. Aucun montant n’a été ajouté à votre compte.");
    else if (paymentStatus === "failed" || legacyDepositStatus === "failed") notify("error", "Le paiement n’a pas abouti. Aucun montant n’a été ajouté à votre compte.");
    else notify("info", "Votre paiement est en cours de confirmation. Votre solde sera actualisé dès validation.");
    params.delete("deposit");
    params.delete("payment_status");
    params.delete("payment_provider");
    params.delete("payment_reference");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
  }, []);

  useEffect(() => {
    let alive = true;
    // Subscribe before reading the initial session. If sign-in completes while
    // getSession() is still resolving, never let that older snapshot overwrite
    // the newer SIGNED_IN / SIGNED_OUT event.
    let authEventReceived = false;
    const { data } = db.auth.onAuthStateChange((_event: string, session: AnyRow) => {
      if (!alive) return;
      authEventReceived = true;
      setUser(session?.user ?? null);
      setAuthReady(true);
      // The InvesTrade client has now consumed the OAuth callback. Remove
      // credentials from the address bar and clear the cross-domain marker.
      if (session && typeof window !== "undefined" && window.location.hash) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.hash = "";
        window.history.replaceState(window.history.state, "", cleanUrl);
        document.cookie = "eloogo_investrade_oauth=; Domain=.eloogo.app; Path=/; Max-Age=0; SameSite=Lax; Secure";
      }
    });
    const boot = async () => {
      let { data: sessionData, error } = await db.auth.getSession();
      if (!alive) return;
      // Reuse an existing, authenticated ElooGo session when the visitor arrives
      // from the main SaaS. Both clients use the same Supabase project and JWT;
      // this prevents a platform administrator being silently treated as a new
      // investor simply because InvesTrade has its own persistence key.
      if (!error) {
        const { data: platformSession } = await supabase.auth.getSession();
        const platformUser = platformSession.session?.user;
        if (platformSession.session && platformUser) {
          const { data: adminRole } = await supabase.from("user_roles")
            .select("role").eq("user_id", platformUser.id).eq("role", "admin").maybeSingle();
          const currentTradeUserId = sessionData.session?.user?.id;
          if (adminRole?.role === "admin" && currentTradeUserId !== platformUser.id) {
            const bridged = await db.auth.setSession({
              access_token: platformSession.session.access_token,
              refresh_token: platformSession.session.refresh_token,
            });
            if (!bridged.error) {
              sessionData = { session: bridged.data.session, user: bridged.data.user } as typeof sessionData;
            }
          } else if (!sessionData.session && platformSession.session) {
            const bridged = await db.auth.setSession({
              access_token: platformSession.session.access_token,
              refresh_token: platformSession.session.refresh_token,
            });
            if (!bridged.error) {
              sessionData = { session: bridged.data.session, user: bridged.data.user } as typeof sessionData;
            }
          }
        }
      }
      if (!alive) return;
      if (!authEventReceived && !error) setUser(sessionData.session?.user ?? null);
      setAuthReady(true);
    };
    void boot();
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);

  // Detect country from IP only; no precise location permission is requested.
  useEffect(() => {
    let alive = true;
    void fetch("https://ipapi.co/json/").then(r => r.ok ? r.json() : null).then(data => {
      const code = String(data?.country_code || "").toUpperCase();
      if (!alive || !/^[A-Z]{2}$/.test(code)) return;
      setAuthCountry(code); setAuthPhoneCountry(code); setKycCountry(code);
      setCountry(current => current === "BJ" ? code : current);
    }).catch(() => undefined);
    void fetch("https://restcountries.com/v3.1/all?fields=cca2,idd").then(r => r.ok ? r.json() : []).then((rows: AnyRow[]) => {
      if (!alive || !Array.isArray(rows)) return;
      const map: Record<string,string> = { GB: "+44" };
      rows.forEach(row => { const root=row?.idd?.root||""; const suffix=row?.idd?.suffixes?.[0]||""; if(row?.cca2&&root) map[String(row.cca2).toUpperCase()]=root+suffix; });
      setDialCodes(map);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const loadWorkspace = useCallback(async (currentUser: AnyRow, quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      // Complete the trusted platform-admin bootstrap before reading membership.
      // Running both concurrently caused a race: roleResult could be empty even
      // though the authenticated ElooGo superadmin had just been provisioned.
      const { error: adminClaimError } = await db.rpc("investrade_claim_initial_admin");
      if (adminClaimError) throw adminClaimError;
      const { data: platformAdminRole, error: platformRoleError } = await db.from("user_roles")
        .select("role").eq("user_id", currentUser.id).eq("role", "admin").maybeSingle();
      if (platformRoleError) throw platformRoleError;
      const [profileResult, roleResult, ledgerResult, depositResult, withdrawalResult, orderResult, kycResult, positionResult, executionResult, reservationResult] = await Promise.all([
        db.from("investrade_profiles").select("*").eq("user_id", currentUser.id).maybeSingle(),
        db.from("investrade_admins").select("user_id").eq("user_id", currentUser.id),
        db.from("investrade_ledger_entries").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
        db.from("investrade_deposit_requests").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
        db.from("investrade_withdrawal_requests").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
        db.from("investrade_orders").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
        db.from("investrade_kyc_submissions").select("*").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
        db.from("investrade_positions").select("*").eq("user_id", currentUser.id).order("instrument_symbol"),
        db.from("investrade_order_executions").select("*").eq("user_id", currentUser.id),
        db.from("investrade_order_reservations").select("*").eq("user_id", currentUser.id),
      ]);
      if (profileResult.error) throw profileResult.error;
      let savedProfile = profileResult.data;
      if (!savedProfile) {
        const metadataName = String(currentUser.user_metadata?.full_name || "").trim();
        const parts = metadataName.split(/\s+/);
        const inserted = await db.from("investrade_profiles").insert({
          user_id: currentUser.id, first_name: parts[0] || "", last_name: parts.slice(1).join(" "), phone: currentUser.user_metadata?.phone || null, date_of_birth: currentUser.user_metadata?.date_of_birth || null, address: currentUser.user_metadata?.address || null, country_code: currentUser.user_metadata?.country_code || "BJ", onboarding_completed: Boolean(currentUser.user_metadata?.date_of_birth && currentUser.user_metadata?.address), risk_profile: "balanced",
        }).select("*").single();
        if (inserted.error) throw inserted.error;
        savedProfile = inserted.data;
      }
      setProfile(savedProfile);
      setFirstName(savedProfile.first_name || "");
      setLastName(savedProfile.last_name || "");
      setPhone(savedProfile.phone || "");
      setDateOfBirth(savedProfile.date_of_birth || "");
      setAddress(savedProfile.address || "");
      setCountry(savedProfile.country_code || "BJ");
      setRisk(savedProfile.risk_profile || "balanced");
      const hasInvesTradeAdminAccess = (roleResult.data || []).length > 0 || platformAdminRole?.role === "admin";
      setIsAdmin(hasInvesTradeAdminAccess);
      if (hasInvesTradeAdminAccess) {
        const currentPath = window.location.pathname.replace(/\/+$/, "");
        if (currentPath === "/investrade") {
          window.location.replace("/investrade/admin");
          return;
        }
      }
      setLedger(ledgerResult.data || []);
      setDeposits(depositResult.data || []);
      setWithdrawals(withdrawalResult.data || []);
      const executionByOrder = new Map((executionResult.data || []).map((row: AnyRow) => [row.order_id, row]));
      setOrders((orderResult.data || []).map((row: AnyRow) => ({ ...row, execution: executionByOrder.get(row.id) || null })));
      setPositions(positionResult.data || []);
      setOrderReservations(reservationResult.data || []);
      setKycRows(kycResult.data || []);
    } catch (error: any) {
      notify("error", "Votre espace n’a pas pu être actualisé. Veuillez réessayer.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const loadAdminQueues = useCallback(async () => {
    if (!isAdmin) return;
    const [d, w, o, k, e] = await Promise.all([
      db.from("investrade_deposit_requests").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_withdrawal_requests").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_orders").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_kyc_submissions").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("investrade_order_executions").select("*").order("submitted_at", { ascending: false }).limit(100),
    ]);
    const executionByOrder = new Map((e.data || []).map((row: AnyRow) => [row.order_id, row]));
    setAdminQueues({ deposits: d.data || [], withdrawals: w.data || [], orders: (o.data || []).map((row: AnyRow) => ({ ...row, execution: executionByOrder.get(row.id) || null })), kyc: k.data || [] });
  }, [isAdmin]);

  useEffect(() => {
    if (user) void loadWorkspace(user);
    else {
      setProfile(null); setIsAdmin(false); setLedger([]); setDeposits([]); setWithdrawals([]); setOrders([]); setPositions([]); setOrderReservations([]); setKycRows([]);
    }
  }, [user?.id, loadWorkspace]);

  useEffect(() => { if (user && isAdmin) void loadAdminQueues(); }, [user?.id, isAdmin, loadAdminQueues]);

  // Preserve the active dashboard view and exact signup step across refreshes.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("view") !== section) url.searchParams.set("view", section);
    if (!user) {
      url.searchParams.set("auth", authMode);
      if (authMode === "signup") url.searchParams.set("step", String(otpRequested ? 5 : authStep));
      else url.searchParams.delete("step");
    } else {
      url.searchParams.delete("auth");
      url.searchParams.delete("step");
    }
    window.history.replaceState(window.history.state, "", url);
  }, [section, authMode, authStep, otpRequested, user?.id]);
  useEffect(() => {
    if (!user) { setDepositMethods({ fedapay: false, paypal: false, bank_transfer: true }); return; }
    let active = true;
    void getInvesTradeDepositMethods().then(methods => {
      if (active) {
        setDepositMethods(methods);
        if (methods.fedapay) setDepositMethod(current => current === "bank_transfer" ? "fedapay" : current);
      }
    }).catch(() => {
      if (active) setDepositMethods({ fedapay: false, paypal: false, bank_transfer: true });
    });
    return () => { active = false; };
  }, [user?.id]);

  const balance = useMemo(() => ledger.reduce((sum, entry) => {
    const credit = ["deposit_credit", "adjustment_credit", "investment_credit"].includes(entry.entry_type);
    return sum + (credit ? Number(entry.amount) : -Number(entry.amount));
  }, 0), [ledger]);
  const reservedWithdrawals = useMemo(() => withdrawals.filter(row => ["submitted", "under_review", "approved"].includes(row.status)).reduce((sum, row) => sum + Number(row.amount), 0), [withdrawals]);
  const reservedOrders = useMemo(() => orderReservations.filter(row => ["reserved", "partially_settled"].includes(row.status)).reduce((sum, row) => sum + Math.max(0, Number(row.reserved_amount)-Number(row.settled_amount)), 0), [orderReservations]);
  const reserved = reservedWithdrawals + reservedOrders;
  const available = Math.max(0, balance - reserved);
  const pageTitles: Record<Section, string> = {
    overview: "Vue d’ensemble", portfolio: "Mon portefeuille", markets: "Marchés",
    orders: "Mes demandes", activity: "Activité du compte", deposit: "Dépôt de fonds",
    withdraw: "Retrait de fonds", verification: "Vérification d’identité", admin: "Centre de gestion",
  };

  const navGroups = [
    { title: "Investir", items: [
      { id: "overview" as Section, label: "Vue d’ensemble", icon: LayoutDashboard },
      { id: "portfolio" as Section, label: "Portefeuille", icon: Wallet },
      { id: "markets" as Section, label: "Explorer les marchés", icon: ChartNoAxesCombined },
      { id: "orders" as Section, label: "Mes demandes", icon: ArrowLeftRight },
    ] },
    { title: "Mon compte", items: [
      { id: "deposit" as Section, label: "Dépôts", icon: ArrowDownLeft },
      { id: "withdraw" as Section, label: "Retraits", icon: ArrowUpRight },
      { id: "activity" as Section, label: "Historique", icon: Clock3 },
      { id: "verification" as Section, label: "Identité & profil", icon: Fingerprint },
    ] },
  ];

  async function handleAuth(event?: FormEvent, submittedOtp?: string) {
    event?.preventDefault(); setAuthBusy(true); setNotice(null);
    try {
      if (!otpRequested) {
        const email = authEmail.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Saisissez une adresse e-mail valide.");
        if (authMode === "signup") {
          if (!authName.trim() || !authPhone.trim() || !authDob || !authAddress.trim() || !authCity.trim()) throw new Error("Complétez les informations obligatoires de votre inscription.");
          const birthIso = birthDateToIso(authDob);
          if (!birthIso) throw new Error("Saisissez une date de naissance valide au format JJ/MM/AAAA.");
          const birth = new Date(birthIso + "T00:00:00"), today = new Date();
          let age = today.getFullYear() - birth.getFullYear();
          if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
          if (!Number.isFinite(birth.getTime()) || age < 18) throw new Error("Vous devez avoir au moins 18 ans pour ouvrir un compte investisseur.");
        }
        const fullPhone = authPhone.trim().startsWith("+") ? authPhone.trim() : (dialCodes[authPhoneCountry] || "") + authPhone.trim().replace(/^0+/, "");
        const completeAddress = [authAddress.trim(), authCity.trim(), authRegion.trim(), authPostalCode.trim()].filter(Boolean).join(", ");
        const result = await startInvesTradeEmailOtp({ data: {
          email, mode: authMode, name: authMode === "signup" ? authName.trim() : undefined,
          phone: authMode === "signup" ? fullPhone : undefined,
          dateOfBirth: authMode === "signup" ? birthDateToIso(authDob) || undefined : undefined,
          address: authMode === "signup" ? completeAddress : undefined,
          countryCode: authMode === "signup" ? authCountry : undefined,
        } });
        if (!result.ok) {
          const messages: Record<string, string> = {
            rate_limited: "Veuillez patienter avant de demander un nouveau code.",
            account_exists: "Cette adresse possède déjà un compte. Connectez-vous plutôt.",
            provider_error: "Le code n’a pas pu être envoyé. Réessayez dans quelques instants.",
          };
          throw new Error(messages[result.reason] || "La demande de vérification n’a pas abouti.");
        }
        setOtpRequested(true); setAuthOtp(""); if (authMode === "signup") setAuthStep(5);
        notify("info", "Un code ElooGo vient d’être envoyé à votre adresse e-mail.");
      } else {
        const code = (submittedOtp ?? authOtp).trim();
        if (!/^\d{4}$/.test(code)) throw new Error("Saisissez le code à 4 chiffres reçu par e-mail.");
        const verified = await verifyInvesTradeEmailOtp({ data: { email: authEmail.trim().toLowerCase(), code } });
        if (!verified.ok) {
          const messages: Record<string, string> = {
            invalid: "Code incorrect. " + (verified.reason === "invalid" ? verified.left : 0) + " essai(s) restant(s).",
            too_many: "Trop d’essais. Demandez un nouveau code.",
            expired: "Code expiré. Demandez un nouveau code.",
            provider_error: "La vérification est momentanément indisponible.",
          };
          throw new Error(messages[verified.reason] || "La vérification n’a pas abouti.");
        }
        if (!verified.tokenHash) throw new Error("La vérification n’a pas abouti. Demandez un nouveau code.");
        // The ElooGo OTP is checked server-side first. This exchanges its one-time
        // session ticket; it does not send or verify a Supabase Auth OTP email.
        const { data, error } = await db.auth.verifyOtp({ token_hash: verified.tokenHash, type: "magiclink" });
        if (error || !data.user) throw new Error("Le code est valide, mais l’ouverture de session a échoué. Réessayez.");
        // Set the authenticated user immediately as well as listening for the
        // Supabase event, so the dashboard transition does not depend on callback timing.
        setUser(data.user);
        setAuthReady(true);
        if (authMode === "signup") {
          const names = authName.trim().split(/\s+/);
          const fullPhone = authPhone.trim().startsWith("+") ? authPhone.trim() : (dialCodes[authPhoneCountry] || "") + authPhone.trim().replace(/^0+/, "");
          const completeAddress = [authAddress.trim(), authCity.trim(), authRegion.trim(), authPostalCode.trim()].filter(Boolean).join(", ");
          const saved = await db.from("investrade_profiles").upsert({
            user_id: data.user.id, first_name: names[0] || "", last_name: names.slice(1).join(" "),
            phone: fullPhone || null, date_of_birth: birthDateToIso(authDob), address: completeAddress || null,
            country_code: authCountry, onboarding_completed: true, risk_profile: "balanced",
          }, { onConflict: "user_id" });
          if (saved.error) throw saved.error;
          notify("success", "Votre adresse e-mail est confirmée. Votre compte InvesTrade est prêt.");
        } else notify("success", "Code validé. Vous êtes connecté à votre espace investisseur.");
        setOtpRequested(false); setAuthOtp("");
      }
    } catch (error: any) { notify("error", "La validation n’a pas abouti. Vérifiez le code reçu puis réessayez."); }
    finally { setAuthBusy(false); }
  }

  async function handleResendAuthOtp() {
    setAuthBusy(true); setNotice(null);
    try {
      const fullPhone = authPhone.trim().startsWith("+") ? authPhone.trim() : (dialCodes[authPhoneCountry] || "") + authPhone.trim().replace(/^0+/, "");
      const completeAddress = [authAddress.trim(), authCity.trim(), authRegion.trim(), authPostalCode.trim()].filter(Boolean).join(", ");
      const result = await startInvesTradeEmailOtp({ data: {
        email: authEmail.trim().toLowerCase(), mode: authMode,
        name: authMode === "signup" ? authName.trim() : undefined,
        phone: authMode === "signup" ? fullPhone : undefined,
        dateOfBirth: authMode === "signup" ? birthDateToIso(authDob) || undefined : undefined,
        address: authMode === "signup" ? completeAddress : undefined,
        countryCode: authMode === "signup" ? authCountry : undefined,
      } });
      if (!result.ok) throw new Error(result.reason === "rate_limited" ? "Veuillez patienter avant de demander un nouveau code." : "Impossible de renvoyer le code.");
      notify("success", "Un nouveau code ElooGo vient d’être envoyé.");
    } catch (error: any) { notify("error", "Le nouveau code n’a pas pu être envoyé. Veuillez réessayer."); }
    finally { setAuthBusy(false); }
  }

  async function handleGoogleAuth() {
    setAuthBusy(true); setNotice(null);
    try {
      // Shared across eloogo.app and www.eloogo.app so the homepage can recover
      // the product callback even if Supabase falls back to its Site URL.
      document.cookie = "eloogo_investrade_oauth=1; Domain=.eloogo.app; Path=/; Max-Age=600; SameSite=Lax; Secure";
      const { error } = await db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "https://eloogo.app/investrade" } });
      if (error) throw error;
    } catch (error: any) {
      document.cookie = "eloogo_investrade_oauth=; Domain=.eloogo.app; Path=/; Max-Age=0; SameSite=Lax; Secure";
      notify("error", "La connexion avec Google n’a pas abouti. Veuillez réessayer.");
      setAuthBusy(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setLoading(true);
    const { data, error } = await db.from("investrade_profiles").update({
      first_name: firstName.trim(), last_name: lastName.trim(), phone: phone.trim() || null,
      date_of_birth: dateOfBirth || null, address: address.trim() || null,
      country_code: country, risk_profile: risk, onboarding_completed: true, updated_at: new Date().toISOString(),
    }).eq("user_id", user.id).select("*").single();
    setLoading(false);
    if (error) { notify("error", "Votre profil n’a pas pu être enregistré. Vérifiez vos informations puis réessayez."); return false; }
    setProfile(data); notify("success", "Votre profil investisseur a été enregistré."); return true;
  }

  async function submitKyc(event: FormEvent) {
    event.preventDefault();
    const isPassport = kycType === "passport";
    if (!user || !kycFile) return notify("error", "Ajoutez le recto ou la page d’identité de votre document.");
    if (!isPassport && !kycBackFile) return notify("error", "Ajoutez également le verso de votre document.");
    if (!kycVideoFile) return notify("error", "Enregistrez une courte vidéo selfie pour le contrôle de présence.");
    const validDoc = (file: File) => ["application/pdf", "image/jpeg", "image/png"].includes(file.type) && file.size <= 10 * 1024 * 1024;
    if (!validDoc(kycFile) || (kycBackFile && !validDoc(kycBackFile))) return notify("error", "Chaque face du document doit être un PDF, JPG ou PNG de 10 Mo maximum.");
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(kycVideoFile.type) || kycVideoFile.size > 30 * 1024 * 1024) return notify("error", "La vidéo selfie doit être au format MP4, WebM ou MOV et ne pas dépasser 30 Mo.");
    for (const file of [kycFile, ...(kycBackFile ? [kycBackFile] : [])]) {
      if (!file.type.startsWith("image/")) continue;
      try { const image = await createImageBitmap(file); const valid = image.width >= 600 && image.height >= 400; image.close(); if (!valid) return notify("error", "Une photo du document est trop petite. Reprenez-la avec une meilleure résolution."); }
      catch { return notify("error", "Une photo du document est illisible. Choisissez un JPG ou PNG valide."); }
    }
    setLoading(true);
    try {
      const folder = user.id + "/" + crypto.randomUUID();
      const uploadPrivate = async (file: File, suffix: string) => {
        const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
        const path = folder + "/" + suffix + "." + extension;
        const result = await db.storage.from("investrade-kyc").upload(path, file, { contentType: file.type, upsert: false });
        if (result.error) throw result.error;
        return path;
      };
      const frontPath = await uploadPrivate(kycFile, "document-front");
      const backPath = kycBackFile ? await uploadPrivate(kycBackFile, "document-back") : null;
      const videoPath = await uploadPrivate(kycVideoFile, "selfie-video");
      const inserted = await db.from("investrade_kyc_submissions").insert({
        user_id: user.id, document_type: kycType, country_code: kycCountry,
        document_last4: kycLast4.trim() || null, document_path: frontPath,
        automated_check_result: { ocr: kycOcrResult, capture_engine: "guided-camera-auto", capture_quality: "brightness-contrast-sharpness-stability", liveness: kycOcrResult?.liveness || { status: "not_confirmed" } },
        document_back_path: backPath, selfie_video_path: videoPath,
        capture_method: "guided_capture", automated_check_status: "not_configured",
        status: "submitted",
      });
      if (inserted.error) throw inserted.error;
      const profileUpdate = await db.from("investrade_profiles").update({ kyc_status: "submitted", updated_at: new Date().toISOString() }).eq("user_id", user.id);
      if (profileUpdate.error) throw profileUpdate.error;
      setKycFile(null); setKycBackFile(null); setKycVideoFile(null); setKycOcrResult(null);
      ["kyc-file", "kyc-back-file", "kyc-video-file"].forEach(id => { const input = document.getElementById(id) as HTMLInputElement | null; if (input) input.value = ""; });
      await loadWorkspace(user, true);
      notify("success", "Votre dossier complet a été transmis de manière sécurisée. Il attend le contrôle de conformité.");
    } catch (error: any) { notify("error", "Votre dossier n’a pas pu être transmis. Veuillez réessayer."); }
    finally { setLoading(false); }
  }

  async function submitDeposit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    const amount = Number(depositAmount);
    if (!Number.isFinite(amount) || amount < 100) return notify("error", "Le dépôt minimum est de 100 USD.");

    setLoading(true);
    if (depositMethod === "fedapay" || depositMethod === "paypal") {
      try {
        const result = await createInvesTradeDepositCheckout({ data: { amount, provider: depositMethod } });
        if (result.status === "redirect" && result.url) { window.location.assign(result.url); return; }
        setLoading(false);
        return notify("error", "Ce moyen de paiement n’est pas encore activé dans les paramètres de paiement ElooGo.");
      } catch (error: any) {
        setLoading(false);
        const code = String(error?.message || "");
        const message = code === "kyc_required"
          ? "Votre identité doit être vérifiée avant cette opération."
          : code === "phone_required"
            ? "Ajoutez un numéro de téléphone valide à votre profil pour utiliser FedaPay."
            : code === "fedapay_region_unsupported"
              ? "FedaPay n’est pas disponible pour le pays ou le numéro de téléphone renseigné."
              : code === "exchange_rate_unavailable"
                ? "Le taux de conversion USD/XOF est temporairement indisponible. Aucun paiement n’a été lancé."
                : code === "fedapay_transaction_failed"
                  ? "FedaPay a refusé la création de la transaction. Aucun paiement n’a été lancé."
                  : code === "fedapay_token_failed"
                    ? "La transaction a été créée, mais FedaPay n’a pas fourni le lien de paiement. Contactez l’assistance avant de réessayer."
                    : "Le prestataire de paiement n’a pas pu démarrer la transaction. Aucun montant n’a été débité.";
        return notify("error", message);
      }
    }
    const { error } = await db.from("investrade_deposit_requests").insert({
      user_id: user.id, amount, currency: "USD", payment_method: "bank_transfer",
      payment_reference: depositReference.trim() || null, status: "submitted",
    });
    setLoading(false);
    if (error) return notify("error", "Cette opération n’a pas pu être effectuée. Veuillez réessayer.");
    await loadWorkspace(user, true);
    notify("success", "Votre déclaration de virement a été enregistrée. Le solde sera crédité après contrôle des fonds reçus.");
    setSection("activity");
  }

  async function submitWithdrawal(event: FormEvent, payoutDetails: AnyRow = {}) {
    event.preventDefault();
    if (!user) return;
    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > available) return notify("error", "Le montant dépasse votre solde disponible.");
    const details = payoutDetails;
    if (!Object.values(details).some(value => typeof value === "string" && value.trim())) return notify("error", "Renseignez vos coordonnées de réception.");
    setLoading(true);
    const { error } = await db.rpc("investrade_submit_withdrawal", { p_amount: amount, p_payout_method: withdrawMethod, p_payout_details: details });
    setLoading(false);
    if (error) return notify("error", "Cette opération n’a pas pu être effectuée. Veuillez réessayer.");
    await loadWorkspace(user, true);
    notify("success", "Votre demande de retrait a bien été reçue. Le montant correspondant est réservé pendant son traitement.");
    setSection("activity");
  }

  async function submitOrder(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (!orderAccepted) return notify("error", "Vous devez accepter les conditions de soumission.");
    const quantity = Number(orderQuantity);
    if (!orderName.trim() || !orderSymbol.trim() || !Number.isFinite(quantity) || quantity <= 0) return notify("error", "Vérifiez l’instrument et la quantité.");
    if (orderType === "limit" && (!Number(limitPrice) || Number(limitPrice) <= 0)) return notify("error", "Indiquez un prix limite valide.");
    if (orderSide === "buy" && orderType === "market") return notify("info", "Pour un achat financé, choisissez un ordre à cours limité afin de réserver correctement les fonds.");
    setLoading(true);
    try {
      const { error } = await db.from("investrade_orders").insert({
        user_id: user.id, instrument_name: orderName.trim(), instrument_symbol: orderSymbol.trim().toUpperCase(),
        side: orderSide, order_type: orderType, quantity, limit_price: orderType === "limit" ? Number(limitPrice) : null,
        disclaimer_accepted: true, status: "submitted",
      });
      if (error) throw error;
      await loadWorkspace(user, true);
      notify("success", "Votre ordre a été enregistré et transmis à l’équipe InvesTrade pour examen.");
      setSection("orders");
    } catch (error) {
      console.error("[InvesTrade] order submission failed", error instanceof Error ? error.name : "unknown");
      notify("error", "L’ordre n’a pas pu être enregistré. Vérifiez votre connexion puis réessayez.");
    } finally {
      setLoading(false);
    }
  }

  async function adminAction(kind: "deposit" | "withdrawal" | "kyc" | "order", id: string, status: string) {
    if (!user || !isAdmin) return;
    setAdminBusy(id);
    const fn = kind === "deposit" ? "investrade_admin_review_deposit"
      : kind === "withdrawal" ? "investrade_admin_review_withdrawal"
      : kind === "kyc" ? "investrade_admin_review_kyc" : "investrade_admin_review_order";
    const arg = kind === "deposit" ? "p_request_id" : kind === "withdrawal" ? "p_request_id" : kind === "kyc" ? "p_submission_id" : "p_order_id";
    try {
      const { error } = await db.rpc(fn, { [arg]: id, p_status: status, p_note: null });
      if (error) throw error;
      await Promise.all([loadWorkspace(user, true), loadAdminQueues()]);
      notify("success", "La décision a été enregistrée.");
    } catch (error) {
      console.error("[InvesTrade] admin review failed", error instanceof Error ? error.name : "unknown");
      notify("error", "La décision n’a pas pu être enregistrée. Actualisez la page puis réessayez.");
    } finally {
      setAdminBusy(null);
    }
  }

  async function executeOrder(orderId: string, action: "execute" | "sync" = "execute") {
    if (!user || !isAdmin) return;
    setAdminBusy(orderId);
    try {
      const { data } = await db.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) throw new Error("Session administrateur expirée. Reconnectez-vous.");
      const response = await fetch("/api/investrade/execute-order", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ orderId, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages: Record<string,string> = {
          live_execution_disabled: "L’exécution réelle est verrouillée. Activez le mandat opérationnel et le contrôle de risque avant tout envoi au courtier.",
          order_must_be_approved_first: "Validez d’abord le dossier de cette instruction.",
          client_kyc_not_verified: "Le profil du client n’est pas vérifié.",
          order_already_submitted: "Cette instruction a déjà été transmise au courtier.",
          unsupported_alpaca_instrument: "Cet instrument n’est pas pris en charge par le courtier configuré.",
          limit_price_required_for_funded_buy: "Pour réserver correctement les fonds du client, les achats doivent être transmis avec un prix limite.",
          insufficient_client_position: "La quantité disponible dans le portefeuille du client est insuffisante pour cette vente.",
          manual_reconciliation_required: "Le dernier retour de Kraken doit être rapproché avant toute nouvelle tentative.",
          broker_status_reconciliation_required: "Le courtier a reçu l’ordre, mais son accusé doit être rapproché. Ne soumettez pas une seconde instruction.",
        };
        throw new Error(messages[result.error] || result.message || "Le courtier n’a pas confirmé l’opération.");
      }
      notify("success", action === "sync" ? "Le statut du courtier a été actualisé." : "L’instruction a été transmise au courtier. Son exécution reste en attente de confirmation.");
      await Promise.all([loadWorkspace(user, true), loadAdminQueues()]);
    } catch (error: any) { notify("error", error.message || "Le traitement de l’instruction a échoué."); }
    finally { setAdminBusy(null); }
  }

  async function openKycDocument(path: string) {
    const { data, error } = await db.storage.from("investrade-kyc").createSignedUrl(path, 300);
    if (error) return notify("error", "Cette opération n’a pas pu être effectuée. Veuillez réessayer.");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function refresh() {
    if (!user) return;
    setRefreshing(true);
    await loadWorkspace(user, true);
    if (isAdmin) await loadAdminQueues();
    setRefreshing(false);
  }

  if (!authReady) return <div className="investrade-premium flex min-h-screen items-center justify-center bg-white"><div className="flex items-center gap-3 text-sm text-slate-500"><RefreshCw className="animate-spin" size={17}/> Chargement sécurisé…</div></div>;
  if (!user) return <AuthScreen mode={authMode} setMode={(mode: "login" | "signup") => { setAuthMode(mode); setAuthStep(1); setOtpRequested(false); setAuthOtp(""); setNotice(null); }} step={authStep} setStep={setAuthStep} email={authEmail} setEmail={setAuthEmail} otp={authOtp} setOtp={setAuthOtp} otpRequested={otpRequested} onResend={handleResendAuthOtp} dialCodes={dialCodes} phoneCountry={authPhoneCountry} setPhoneCountry={setAuthPhoneCountry} city={authCity} setCity={setAuthCity} region={authRegion} setRegion={setAuthRegion} name={authName} setName={setAuthName} phone={authPhone} setPhone={setAuthPhone} dob={authDob} setDob={setAuthDob} address={authAddress} setAddress={setAuthAddress} country={authCountry} setCountry={setAuthCountry} busy={authBusy} onSubmit={handleAuth} onGoogle={handleGoogleAuth} notice={notice} postalCode={authPostalCode} setPostalCode={setAuthPostalCode} onVerify={(code: string) => void handleAuth(undefined, code)} onOtpInput={() => { if (notice) setNotice(null); }} onBack={() => { setOtpRequested(false); setAuthOtp(""); if (authMode === "signup") setAuthStep(4); setNotice(null); }} />;

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || user.email || "Investisseur";
  const pendingCount = deposits.filter(row => ["submitted", "under_review"].includes(row.status)).length
    + withdrawals.filter(row => ["submitted", "under_review", "approved"].includes(row.status)).length
    + orders.filter(row => ["submitted", "under_review"].includes(row.status)).length;
  const allActivity = [
    ...deposits.map(row => ({ ...row, kind: "Dépôt", amountSigned: Number(row.amount), reference: row.id })),
    ...withdrawals.map(row => ({ ...row, kind: "Retrait", amountSigned: -Number(row.amount), reference: row.id })),
    ...orders.map(row => ({ ...row, kind: row.side === "buy" ? "Instruction d’achat" : "Instruction de vente", amountSigned: null, reference: row.id })),
    ...ledger.map(row => ({ ...row, kind: "Mouvement comptable", amountSigned: ["deposit_credit", "adjustment_credit", "investment_credit"].includes(row.entry_type) ? Number(row.amount) : -Number(row.amount), reference: row.id })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  if (section === "deposit") return <DepositCheckout
    profile={profile} fullName={fullName} amount={depositAmount} setAmount={setDepositAmount}
    method={depositMethod} setMethod={setDepositMethod} reference={depositReference} setReference={setDepositReference}
    availableMethods={depositMethods} onSubmit={submitDeposit} loading={loading} notice={notice}
    onDismissNotice={() => setNotice(null)} onBack={() => { setNotice(null); setSection("overview"); }}
  />;

  return (
    <div className="investrade-premium min-h-screen bg-white text-[#17211f]">
      <header className="sticky top-0 z-40 border-b border-[#e8e6df] bg-[#fbfaf7]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1600px] items-center justify-between px-4 sm:px-6 lg:px-9">
          <a href="/investrade" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#15231f] text-[#e9c98d]"><TrendingUp size={21}/></span>
            <span><span className="block text-[17px] font-extrabold tracking-[-0.05em]">InvesTrade</span><span className="block text-[9px] font-bold uppercase tracking-[.23em] text-[#8d968d]">Votre espace financier</span></span>
          </a>
          <div className="hidden items-center gap-2 rounded-full border border-[#e8e6df] bg-white px-3 py-2 text-[11px] font-semibold text-[#68736c] lg:flex"><Globe2 size={14}/> Accès international <span className="mx-1 h-1 w-1 rounded-full bg-[#c7a46a]"/> USD</div>
          <div className="flex items-center gap-2">
            <button onClick={refresh} className="rounded-xl p-2.5 text-[#68736c] hover:bg-[#eeede7]" title="Actualiser"><RefreshCw size={17} className={refreshing ? "animate-spin" : ""}/></button>
            <span className="hidden h-8 w-px bg-[#e8e6df] sm:block"/>
            <div className="hidden text-right sm:block"><p className="text-xs font-bold">{fullName}</p><p className="text-[10px] text-[#8d968d]">{user.email}</p></div>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e8e4d8] text-xs font-bold text-[#394b40]">{(profile?.first_name?.[0] || user.email?.[0] || "I").toUpperCase()}</span>
            <button onClick={() => setMobileNav(!mobileNav)} className="rounded-xl p-2.5 text-[#68736c] hover:bg-[#eeede7] lg:hidden" aria-label="Menu">{mobileNav ? <X size={19}/> : <Menu size={19}/>}</button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[252px_minmax(0,1fr)]">
        <aside className={(mobileNav ? "fixed inset-y-[72px] left-0 z-30 block w-[290px] overflow-y-auto shadow-2xl " : "hidden ") + "border-r border-[#e8e6df] bg-[#fbfaf7] px-4 py-7 lg:sticky lg:top-[72px] lg:block lg:h-[calc(100vh-72px)] lg:shadow-none"}>
          <div className="mb-7 rounded-2xl bg-[#15231f] p-4 text-white">
            <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.16em] text-white/55">Espace investisseur</span><ShieldCheck size={16} className="text-[#d8bd87]"/></div>
            <p className="mt-3 text-sm font-semibold">{profile?.kyc_status === "verified" ? "Compte vérifié" : "Compte à compléter"}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#d8bd87]" style={{ width: profile?.kyc_status === "verified" ? "100%" : profile?.onboarding_completed ? "65%" : "25%" }}/></div>
            <p className="mt-2 text-[10px] text-white/55">{profile?.kyc_status === "verified" ? "Votre identité a été validée" : "Finalisez votre profil et votre identité"}</p>
          </div>
          {navGroups.map(group => <div key={group.title} className="mb-7"><p className="mb-2 px-3 text-[9px] font-extrabold uppercase tracking-[.2em] text-[#a1a69c]">{group.title}</p><nav className="space-y-1">{group.items.map(item => <button key={item.id} onClick={() => { setSection(item.id); setMobileNav(false); setNotice(null); }} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[12px] font-semibold transition " + (section === item.id ? "bg-[#15231f] text-white shadow-sm" : "text-[#66736a] hover:bg-[#efeee8] hover:text-[#1f2c25]")}><item.icon size={16} strokeWidth={1.8}/>{item.label}{item.id === "activity" && pendingCount > 0 && <span className="ml-auto rounded-full bg-[#e7ddc8] px-2 py-0.5 text-[9px] font-bold text-[#5f4d2e]">{pendingCount}</span>}</button>)}</nav></div>)}
          {isAdmin && <div className="mb-7"><p className="mb-2 px-3 text-[9px] font-extrabold uppercase tracking-[.2em] text-[#a1a69c]">Administration</p><button onClick={() => { window.location.assign("/investrade/admin"); setMobileNav(false); }} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[12px] font-semibold " + (section === "admin" ? "bg-[#15231f] text-white" : "text-[#66736a] hover:bg-[#efeee8]")}><BriefcaseBusiness size={16}/> Centre de gestion</button></div>}
          <div className="mt-10 rounded-2xl border border-[#e8e6df] p-4"><div className="flex items-center gap-2 text-[#536258]"><LockKeyhole size={15}/><span className="text-[11px] font-bold">Compte protégé</span></div><p className="mt-2 text-[10px] leading-5 text-[#92988f]">Vos documents d’identité sont conservés dans un espace privé. Les données financières sont isolées par compte.</p><button onClick={() => setSection("verification")} className="mt-3 text-[10px] font-bold text-[#35483c]">Voir la sécurité <ArrowUpRight size={12} className="ml-1 inline"/></button></div>
          <div className="mt-8 border-t border-[#e8e6df] pt-5"><button onClick={async () => { await db.auth.signOut(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[12px] font-semibold text-[#68736c] transition hover:bg-rose-50 hover:text-rose-700"><LogOut size={16}/> Déconnexion</button><p className="mt-4 px-3 text-[9px] leading-5 text-[#a0a49b]">© {new Date().getFullYear()} ElooGo InvesTrade<br/>Votre espace financier sécurisé.</p></div>
        </aside>

        <main className="min-w-0 px-4 pt-6 pb-24 sm:px-6 sm:py-8 lg:px-9 lg:py-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div><p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-[#9ba095]">{pageTitles[section]}</p><h1 className="mt-2 text-[26px] font-bold tracking-[-.055em] sm:text-[32px]">{pageTitles[section]}</h1><p className="mt-1 text-[12px] text-[#818a80]">Bonjour {profile?.first_name || "et bienvenue"}, retrouvez ici le suivi de votre compte.</p></div>
            {section === "overview" && <div className="flex gap-2"><button onClick={() => setSection("activity")} className="hidden items-center gap-2 rounded-xl border border-[#e3e1d9] bg-white px-4 py-2.5 text-[11px] font-bold text-[#536258] sm:flex"><Activity size={14}/> Activité</button><button onClick={() => { setNotice(null); setSection("deposit"); }} className="flex items-center gap-2 rounded-xl bg-[#a13d72] px-4 py-3 text-[12px] font-bold text-white shadow-sm transition hover:bg-[#87305f]"><Plus size={16}/> Ajouter des fonds</button></div>}
          </div>

          {section === "overview" && <Overview profile={profile} balance={balance} available={available} reserved={reserved} ledger={ledger} deposits={deposits} withdrawals={withdrawals} orders={orders} balanceVisible={balanceVisible} setBalanceVisible={setBalanceVisible} onNavigate={setSection} />}
          {section === "portfolio" && <Portfolio balance={balance} ledger={ledger} orders={orders} positions={positions} />}
          {section === "markets" && <Markets searchTerm={searchTerm} setSearchTerm={setSearchTerm} onCreate={() => setSection("orders")} />}
          {section === "orders" && <Orders orders={orders} name={orderName} setName={setOrderName} symbol={orderSymbol} setSymbol={setOrderSymbol} side={orderSide} setSide={setOrderSide} quantity={orderQuantity} setQuantity={setOrderQuantity} type={orderType} setType={setOrderType} limitPrice={limitPrice} setLimitPrice={setLimitPrice} accepted={orderAccepted} setAccepted={setOrderAccepted} onSubmit={submitOrder} loading={loading} />}
          {section === "activity" && <ActivityPanel rows={allActivity} />}
          {section === "deposit" && <DepositPanel profile={profile} amount={depositAmount} setAmount={setDepositAmount} method={depositMethod} setMethod={setDepositMethod} reference={depositReference} setReference={setDepositReference} availableMethods={depositMethods} onSubmit={submitDeposit} loading={loading} />}
          {section === "withdraw" && <WithdrawPanel profile={profile} available={available} amount={withdrawAmount} setAmount={setWithdrawAmount} method={withdrawMethod} setMethod={setWithdrawMethod} details={withdrawDetails} setDetails={setWithdrawDetails} onSubmit={submitWithdrawal} loading={loading} />}
          {section === "markets" && null}
          {section === "verification" && <VerificationPanel profile={profile} firstName={firstName} setFirstName={setFirstName} lastName={lastName} setLastName={setLastName} phone={phone} setPhone={setPhone} dateOfBirth={dateOfBirth} setDateOfBirth={setDateOfBirth} address={address} setAddress={setAddress} country={country} setCountry={setCountry} risk={risk} setRisk={setRisk} saveProfile={saveProfile} kycType={kycType} setKycType={setKycType} kycCountry={kycCountry} setKycCountry={setKycCountry} kycLast4={kycLast4} setKycLast4={setKycLast4} kycFile={kycFile} setKycFile={setKycFile} kycBackFile={kycBackFile} setKycBackFile={setKycBackFile} kycVideoFile={kycVideoFile} setKycVideoFile={setKycVideoFile} kycOcrResult={kycOcrResult} setKycOcrResult={setKycOcrResult} kycOcrBusy={kycOcrBusy} onKycSubmit={submitKyc} kycRows={kycRows} loading={loading} />}
          {section === "admin" && isAdmin && <AdminPanel queues={adminQueues} busyId={adminBusy} onAction={adminAction} onExecute={executeOrder} openDocument={openKycDocument} />}
          {section === "admin" && !isAdmin && <EmptyPanel title="Accès réservé" detail="Votre compte ne dispose pas des droits d’administration."/>}

          <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e3dc] py-6 text-[9px] text-[#a0a49b]"><span>© {new Date().getFullYear()} ElooGo InvesTrade · Tous droits réservés</span><div className="flex gap-4"><a href="/terms" className="hover:text-[#526056]">Conditions</a><a href="/privacy" className="hover:text-[#526056]">Confidentialité</a><a href="mailto:support@eloogo.app" className="hover:text-[#526056]">Assistance</a></div></footer>
        </main>
      </div>
      <nav aria-label="Navigation principale InvesTrade" className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e9e2e8] bg-white/95 px-1 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 shadow-[0_-8px_28px_rgba(35,24,33,0.08)] backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
          {[
            { id: "overview" as Section, label: "Accueil", icon: LayoutDashboard },
            { id: "portfolio" as Section, label: "Portefeuille", icon: Wallet },
            { id: "markets" as Section, label: "Marchés", icon: ChartNoAxesCombined },
            { id: "deposit" as Section, label: "Dépôt", icon: ArrowDownLeft },
            { id: "verification" as Section, label: "Identité", icon: Fingerprint },
          ].map(item => <button key={item.id} type="button" onClick={() => { setSection(item.id); setMobileNav(false); setNotice(null); }} aria-current={section === item.id ? "page" : undefined} className={"flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[9px] font-semibold transition " + (section === item.id ? "bg-[#f8edf3] text-[#a13d72]" : "text-[#788078] hover:bg-[#f7f5f3]")}>
            <item.icon size={18} strokeWidth={section === item.id ? 2.3 : 1.8}/>
            <span className="truncate">{item.label}</span>
          </button>)}
        </div>
      </nav>
      {loading && <div className="fixed bottom-[84px] right-4 z-50 flex items-center gap-2 rounded-full bg-[#15231f] px-4 py-2.5 text-[11px] font-semibold text-white shadow-xl lg:bottom-4"><RefreshCw size={13} className="animate-spin"/> Traitement…</div>}
    </div>
  );
}

const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const countryDisplayNames = new Intl.DisplayNames(["fr"], { type: "region" });
function countryFlag(code: string) {
  return code.toUpperCase().replace(/[A-Z]/g, letter => String.fromCodePoint(127397 + letter.charCodeAt(0)));
}
function CountryPicker({ value, onChange, label = "Rechercher un pays" }: { value: string; onChange: (value: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const countries = useMemo(() => countryCodes.map(code => ({ code, name: countryDisplayNames.of(code) || code })).sort((a,b) => a.name.localeCompare(b.name, "fr")), []);
  const filtered = countries.filter(country => (country.name + " " + country.code).toLocaleLowerCase("fr").includes(query.trim().toLocaleLowerCase("fr")));
  const selected = countries.find(country => country.code === value);
  return <div className="it-country-picker relative min-w-0">
    <button type="button" aria-expanded={open} onClick={() => { setOpen(true); setQuery(""); }} className="it-country-trigger flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border border-[#deded6] bg-white px-3 text-left text-sm text-[#243229]">
      <span className="flex min-w-0 items-center gap-2 truncate"><span aria-hidden="true">{selected ? countryFlag(selected.code) : "🌐"}</span><span className="truncate">{selected?.name || value || "Choisir un pays"}</span></span><ChevronDown size={16} className="shrink-0 text-[#89938d]"/>
    </button>
    {open && <div className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-white p-3 pt-[max(12px,env(safe-area-inset-top))] sm:items-center sm:bg-[#17131a]/35 sm:p-4" onClick={() => setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label={label} className="flex max-h-[calc(100dvh-24px)] w-full max-w-[420px] min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e8e1e7] bg-white shadow-2xl sm:max-h-[min(76vh,620px)]" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#f0ebef] px-4 py-3"><p className="text-sm font-semibold text-[#28212a]">{label}</p><button type="button" aria-label="Fermer" onClick={() => setOpen(false)} className="rounded-lg p-2 text-[#817681] hover:bg-[#f8f4f7]"><X size={17}/></button></div>
        <div className="border-b border-[#f0ebef] bg-white p-3"><div className="flex items-center gap-3 rounded-xl border border-[#ded8de] bg-white px-3 focus-within:border-[#bd568a] focus-within:ring-2 focus-within:ring-[#bd568a]/10"><Search size={16} className="shrink-0 text-[#9b929b]"/><input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder={label} className="h-12 min-w-0 flex-1 border-0 bg-white text-base text-[#211b22] outline-none placeholder:text-[#9b929b] focus:bg-white focus:ring-0"/></div></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">{filtered.length ? filtered.map(country=><button type="button" key={country.code} onClick={()=>{onChange(country.code);setOpen(false);setQuery("");}} className={"flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm hover:bg-[#fbedf4] "+(country.code===value?"bg-[#fbedf4] font-semibold text-[#9d3d70]":"text-[#3e3740]")}><span className="flex items-center gap-3"><span aria-hidden="true" className="text-lg">{countryFlag(country.code)}</span>{country.name}</span><span className="text-xs text-[#a69aa4]">{country.code}</span></button>) : <p className="px-3 py-8 text-center text-sm text-[#9a8e97]">Aucun pays trouvé.</p>}</div>
      </section>
    </div>}
  </div>;
}
function PhoneField({ value, onChange, country, onCountryChange, dialCodes }: AnyRow) {
  return <div className="it-phone-field grid grid-cols-[minmax(120px,.8fr)_minmax(0,1.2fr)] gap-2">
    <CountryPicker value={country} onChange={onCountryChange} label="Pays / indicatif"/>
    <div className="it-phone-input flex min-h-[46px] min-w-0 items-center gap-2 rounded-[10px] border border-[#dce5df] bg-white px-3 focus-within:border-[#b94d83] focus-within:ring-2 focus-within:ring-[#b94d83]/10">
      <span aria-label={"Indicatif téléphonique " + (dialCodes[country] || "non disponible")} className="inline-flex min-w-[76px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#f8f4f7] px-2 py-2 text-xs font-bold text-[#29212b]"><span aria-hidden="true">{countryFlag(country)}</span><span>{dialCodes[country] || "N/D"}</span></span>
      <input required type="tel" value={value} onChange={event=>onChange(event.target.value.replace(/[^0-9 ()-]/g, ""))} autoComplete="tel-national" placeholder="Numéro" className="h-10 min-w-0 w-full border-0 bg-transparent px-0 text-xs outline-none focus:ring-0"/>
    </div>
  </div>;
}
function AddressAutocomplete({ value, onChange, country, onSelect, placeholder = "Commencez à saisir votre adresse" }: AnyRow) {
  const [suggestions, setSuggestions] = useState<AnyRow[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const query = String(value || "").trim();
    if (query.length < 3) { setSuggestions([]); setOpen(false); setLoading(false); return; }
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        let items: AnyRow[] = [];
        if (country === "FR") {
          const response = await fetch("https://api-adresse.data.gouv.fr/search/?q=" + encodeURIComponent(query) + "&limit=7&autocomplete=1");
          if (!response.ok) throw new Error("address_lookup_failed");
          const data = await response.json();
          items = (data.features || []).map((feature: AnyRow) => {
            const p = feature.properties || {};
            const street = [p.housenumber, p.street || p.name].filter(Boolean).join(" ").trim();
            return { address: street || p.name || "", city: p.city || "", region: String(p.context || "").split(",").slice(1).join(",").trim(), postalCode: p.postcode || "", code: "FR", label: p.label || [street, p.postcode, p.city].filter(Boolean).join(" ") };
          });
        } else {
          const response = await fetch("https://photon.komoot.io/api/?q=" + encodeURIComponent(query) + "&limit=8&lang=fr");
          if (!response.ok) throw new Error("address_lookup_failed");
          const data = await response.json();
          items = (data.features || []).map((feature: AnyRow) => {
            const p = feature.properties || {};
            const street = [p.housenumber, p.street || (p.type === "street" ? p.name : "")].filter(Boolean).join(" ").trim();
            return { address: street || (p.type === "street" ? p.name : "") || "", city: p.city || p.locality || p.district || "", region: p.state || p.county || "", postalCode: p.postcode || "", code: String(p.countrycode || "").toUpperCase(), label: [street, p.postcode, p.city || p.locality || p.district, p.state || p.county, p.country].filter(Boolean).join(", ") };
          }).filter((item: AnyRow) => !item.code || item.code === country);
        }
        if (!active) return;
        const unique = items.filter((item: AnyRow, index: number) => item.label && items.findIndex((other: AnyRow) => other.label === item.label) === index).slice(0, 6);
        setSuggestions(unique);
        setOpen(unique.length > 0);
      } catch {
        if (active) { setSuggestions([]); setOpen(false); }
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [value, country]);
  return <div className="relative min-w-0">
    <div className="relative">
      <input value={value} onChange={event => { onChange(event.target.value); setOpen(true); }} onFocus={() => suggestions.length && setOpen(true)} autoComplete="address-line1" name="investrade-street-address" aria-autocomplete="list" aria-expanded={open} placeholder={placeholder} className={fieldClass}/>
      {loading && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-white px-2 py-1 text-[10px] text-[#756a75]">Recherche…</span>}
    </div>
    {open && suggestions.length > 0 && <div role="listbox" aria-label="Suggestions d’adresse" className="relative z-20 mt-2 max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-[#e8e1e7] bg-white p-1 shadow-lg">
      {suggestions.map((item, index) => <button type="button" role="option" aria-selected="false" key={item.label + index} onClick={() => { onChange(item.address || item.label); onSelect?.(item); setOpen(false); }} className="flex w-full items-start gap-3 rounded-lg border-b border-[#f3edf2] px-3 py-3 text-left last:border-0 hover:bg-[#fff7fb] focus:bg-[#fff7fb] focus:outline-none">
        <Globe2 size={16} className="mt-0.5 shrink-0 text-[#b94d83]"/>
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold leading-5 text-[#29212b]">{item.address || item.label}</span><span className="mt-1 block text-[11px] leading-4 text-[#716773]">{[item.postalCode, item.city, item.region].filter(Boolean).join(" · ")}</span></span>
        <ChevronDown size={14} className="mt-1 shrink-0 -rotate-90 text-[#a096a0]"/>
      </button>)}
    </div>}
    {open && !loading && suggestions.length === 0 && String(value || "").trim().length >= 3 && <p className="mt-2 rounded-lg border border-[#eee5ec] bg-[#faf7fa] px-3 py-2 text-[11px] text-[#827985]">Aucune adresse trouvée. Vous pouvez saisir l’adresse manuellement.</p>}
  </div>;
}
function AuthScreen(props: AnyRow) {
  const signup = props.mode === "signup";
  const steps = ["E-mail", "Identité", "Coordonnées", "Adresse", "Validation"];
  const next = () => props.setStep(Math.min(4, props.step + 1));
  const back = () => props.setStep(Math.max(1, props.step - 1));
  const showGoogle = !String(props.email || "").trim() && (!signup || props.step === 1);
  const otpStep = signup ? props.step === 5 : props.otpRequested;
  return <div className="investrade-premium min-h-screen bg-white lg:grid lg:grid-cols-[.92fr_1.08fr]">
    <aside className="investrade-auth-visual relative hidden min-h-screen overflow-hidden p-12 text-[#211b22] lg:flex lg:flex-col lg:justify-between xl:p-16">
      <div className="absolute -right-32 -top-24 h-[520px] w-[520px] rounded-full border border-[#eadfe8]"/><div className="absolute -right-12 top-20 h-[360px] w-[360px] rounded-full border border-white/10"/>
      <a href="/" className="relative flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fbedf4] text-[#b94d83]"><TrendingUp size={21}/></span><span className="text-lg font-bold tracking-tight">ElooGo <span className="font-normal text-[#8b828a]">/ InvesTrade</span></span></a>
      <div className="relative max-w-xl"><span className="text-[10px] font-semibold uppercase tracking-[.22em] text-[#b94d83]">Investir avec méthode</span><h1 className="mt-7 text-5xl font-semibold leading-[1.08] tracking-[-.06em] text-[#211b22] xl:text-6xl">Votre patrimoine mérite une expérience à sa hauteur.</h1><p className="mt-6 max-w-md text-sm leading-7 text-[#827985]">Un espace personnel pour suivre vos demandes, vérifier votre identité et garder une vision claire de vos opérations.</p><div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-[11px] text-[#66736c]"><span className="flex items-center gap-2"><ShieldCheck size={15} className="text-[#f1b7d1]"/> Accès sécurisé</span><span className="flex items-center gap-2"><Activity size={15} className="text-[#f1b7d1]"/> Suivi transparent</span><span className="flex items-center gap-2"><Globe2 size={15} className="text-[#f1b7d1]"/> Accès international</span></div></div>
      <p className="relative text-[10px] text-[#a096a0]">© {new Date().getFullYear()} ElooGo InvesTrade</p>
    </aside>
    <main className="it-auth-main flex min-h-screen min-w-0 items-start justify-center bg-white px-5 py-8 sm:px-10 lg:items-center lg:px-14">
      <div className="it-auth-card w-full max-w-[460px]">
        <a href="/" className="mb-8 flex items-center gap-3 lg:hidden"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fbedf4] text-[#b94d83]"><TrendingUp size={21}/></span><span className="text-lg font-bold">InvesTrade <span className="text-xs font-medium text-[#8b828a]">by ElooGo</span></span></a>
        <div className="mb-7"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#a58b9b]">{signup ? "OUVERTURE DE COMPTE" : "ESPACE CLIENT"}</p><h2 className="it-auth-title mt-3 text-[32px] font-semibold leading-tight tracking-[-.055em] text-[#211b22]">{signup ? "Commençons simplement." : "Heureux de vous revoir."}</h2><p className="mt-2 text-[13px] leading-6 text-[#827985]">{signup ? "Un parcours clair, sécurisé et sans mot de passe à mémoriser." : "Connectez-vous avec un code de validation envoyé par e-mail."}</p></div>
        {signup && <div className="mb-7"><div className="mb-3 flex items-center justify-between text-[10px] font-semibold text-[#827985]"><span>Étape {Math.min(props.step,5)} sur 5</span><span>{steps[Math.min(props.step,5)-1]}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#f2eaf0]"><div className="h-full rounded-full bg-[#b94d83] transition-all" style={{width:(Math.min(props.step,5)/5*100)+"%"}}/></div></div>}
        {props.notice && <div role="status" className="mb-5 rounded-xl border border-[#f0dce8] bg-[#fff7fb] px-4 py-3 text-xs leading-5 text-[#68495b]">{props.notice.text}</div>}
        {showGoogle && <><button type="button" onClick={props.onGoogle} disabled={props.busy} className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#e8dce5] bg-white px-4 py-3.5 text-[13px] font-semibold text-[#28212a] transition hover:bg-[#fff8fc] disabled:opacity-50"><GoogleMark/> Continuer avec Google</button><div className="my-5 flex items-center gap-3 text-[10px] text-[#a99ba5]"><span className="h-px flex-1 bg-[#eee5ec]"/>ou avec votre e-mail<span className="h-px flex-1 bg-[#eee5ec]"/></div></>}
        <form onSubmit={props.onSubmit} className="space-y-4">
          {(!signup || props.step===1) && <Field label="Adresse e-mail"><input required type="email" value={props.email} onChange={e=>props.setEmail(e.target.value)} autoComplete="email" placeholder="vous@exemple.com" readOnly={props.otpRequested} className={fieldClass}/></Field>}
          {signup && props.step===2 && <Field label="Nom et prénom"><input required autoFocus value={props.name} onChange={e=>props.setName(e.target.value)} autoComplete="name" placeholder="Votre nom complet" className={fieldClass}/></Field>}
          {signup && props.step===3 && <><Field label="Numéro de téléphone"><PhoneField value={props.phone} onChange={props.setPhone} country={props.phoneCountry} onCountryChange={props.setPhoneCountry} dialCodes={props.dialCodes}/></Field><Field label="Date de naissance"><input required type="text" inputMode="numeric" value={props.dob} onChange={e=>props.setDob(formatBirthDate(e.target.value))} autoComplete="bday" placeholder="JJ/MM/AAAA" maxLength={10} pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" className={fieldClass}/></Field><p className="text-[11px] leading-5 text-[#918692]">Vous devez avoir au moins 18 ans pour ouvrir un compte investisseur.</p></>}
          {signup && props.step===4 && <div className="space-y-3"><Field label="Pays de résidence"><CountryPicker value={props.country} onChange={props.setCountry}/></Field><Field label="Adresse"><AddressAutocomplete value={props.address} onChange={props.setAddress} country={props.country} onSelect={(parts: AnyRow)=>{props.setAddress(parts.address);if(parts.city)props.setCity(parts.city);if(parts.region)props.setRegion(parts.region);if(parts.postalCode)props.setPostalCode(parts.postalCode);}}/></Field><div className="it-auth-address-grid grid grid-cols-2 gap-3"><Field label="Ville"><input required value={props.city} onChange={e=>props.setCity(e.target.value)} autoComplete="address-level2" name="investrade-city" placeholder="Ville" className={fieldClass}/></Field><Field label="Région / Département"><input value={props.region} onChange={e=>props.setRegion(e.target.value)} autoComplete="address-level1" placeholder="Région / département" className={fieldClass}/></Field>{!["AO","AG","AW","BS","BZ","BJ","BW","BF","BI","CM","CF","TD","KM","CG","CD","CI","DJ","DM","GQ","ER","FJ","GM","GH","GD","GN","GY","HK","JM","KE","KI","KP","LY","MO","MW","ML","MR","MU","MS","NR","NU","PA","QA","RW","KN","LC","ST","SB","SO","SR","SY","TL","TG","TK","TO","TV","UG","AE","VU","YE","ZW"].includes(props.country) && <Field label="Code postal"><input value={props.postalCode} onChange={e=>props.setPostalCode(e.target.value)} autoComplete="postal-code" inputMode="numeric" placeholder="Code postal" className={fieldClass}/></Field>}</div></div>}

          {!otpStep && (signup ? <div className="flex gap-3">{props.step>1 && props.step<5 && <button type="button" onClick={back} className="w-[112px] rounded-xl border border-[#e8dce5] px-4 py-3.5 text-[12px] font-semibold text-[#62535f] hover:bg-[#fff8fc]">Retour</button>}{props.step<4 ? <button type="button" onClick={next} disabled={(props.step===1&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(props.email))||(props.step===2&&!props.name.trim())||(props.step===3&&(!props.phone.trim()||!props.dob))} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#b94d83] px-5 py-3.5 text-[12px] font-bold text-white hover:bg-[#963765] disabled:opacity-40">Continuer <ArrowUpRight size={15}/></button> : props.step===4 ? <button disabled={props.busy} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#b94d83] px-5 py-3.5 text-[12px] font-bold text-white hover:bg-[#963765] disabled:opacity-50">Envoyer le code <ArrowUpRight size={15}/></button> : <button disabled={props.busy||!props.otp||props.otp.length!==4} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#b94d83] px-5 py-3.5 text-[12px] font-bold text-white hover:bg-[#963765] disabled:opacity-50">Vérifier le code <ArrowUpRight size={15}/></button>}</div> : <button disabled={props.busy||(props.otpRequested&&String(props.otp||"").length!==4)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#b94d83] px-5 py-3.5 text-[12px] font-bold text-white hover:bg-[#963765] disabled:opacity-50">{props.otpRequested?"Vérifier et se connecter":"Se connecter"} <ArrowUpRight size={15}/></button>)}
        </form>
        {otpStep && <OtpPanel
          email={props.email}
          state={props.busy ? "checking" : props.notice?.kind === "error" ? "error" : "idle"}
          msg={props.notice?.text}
          title="Vérifiez votre adresse e-mail"
          description="Saisissez le code à 4 chiffres envoyé à"
          successTitle="Adresse e-mail confirmée"
          successDescription="Ouverture de votre espace investisseur…"
          onComplete={props.onVerify}
          onResend={props.onResend}
          onBack={props.onBack}
          onInput={props.onOtpInput}
          showBack={true}
        />}
        {!signup && !props.otpRequested && <p className="mt-7 text-center text-[12px] text-[#827985]">Vous n’avez pas encore de compte ? <button type="button" onClick={()=>props.setMode("signup")} className="font-bold text-[#a33f74] underline underline-offset-4">Créer un compte</button></p>}
        {signup && props.step === 1 && !props.otpRequested && <p className="mt-7 text-center text-[12px] text-[#827985]">Vous avez déjà un compte ? <button type="button" onClick={() => props.setMode("login")} className="font-bold text-[#a33f74] underline underline-offset-4">Se connecter</button></p>}
        <div className="mt-8 flex items-start gap-2 border-t border-[#eee5ec] pt-5 text-[10px] leading-5 text-[#a096a0]"><LockKeyhole size={14} className="mt-0.5 shrink-0"/> Vos informations sont protégées. La vérification d’identité est demandée uniquement avant un retrait.</div>
      </div>
    </main>
  </div>;
}
function GoogleMark(){return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#4CAF50" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z"/><path fill="#1976D2" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15.2l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>}

const fieldClass = "h-12 w-full rounded-xl border border-[#deded6] bg-white px-4 text-xs text-[#243229] outline-none transition placeholder:text-[#b0b5ac] focus:border-[#758b7b] focus:ring-2 focus:ring-[#758b7b]/10";
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="block"><span className="mb-2 block text-[10px] font-bold text-[#59665b]">{label}</span>{children}</label>; }
function Panel({ title, subtitle, children, action }: AnyRow) { return <section className="rounded-2xl border border-[#e6e4dc] bg-white p-5 shadow-[0_4px_24px_rgba(27,38,31,.025)] sm:p-6"><div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-bold tracking-tight">{title}</h2>{subtitle && <p className="mt-1 text-[10px] text-[#969d93]">{subtitle}</p>}</div>{action}</div>{children}</section>; }
function Metric({ label, value, note, icon: Icon, dark = false }: AnyRow) { return <div className={"rounded-2xl p-5 " + (dark ? "bg-[#15231f] text-white" : "border border-[#e6e4dc] bg-white")}><div className="flex items-center justify-between"><span className={"text-[10px] font-semibold " + (dark ? "text-white/55" : "text-[#879087]")}>{label}</span><Icon size={17} className={dark ? "text-[#dfc38d]" : "text-[#8a968c]"}/></div><p className="mt-4 text-[25px] font-bold tracking-[-.05em]">{value}</p><p className={"mt-1 text-[9px] " + (dark ? "text-white/45" : "text-[#a0a69e]")}>{note}</p></div>; }
function Pill({ status }: { status: string }) { return <span className={"inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold " + (statusClass[status] || "bg-slate-100 text-slate-600")}>{statusLabel[status] || "En cours de traitement"}</span>; }
function EmptyPanel({ title, detail }: { title: string; detail: string }) { return <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#deded6] bg-white px-6 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f1f0ea] text-[#8c988d]"><FileText size={21}/></span><h3 className="mt-4 text-sm font-bold">{title}</h3><p className="mt-2 max-w-md text-[11px] leading-5 text-[#969d93]">{detail}</p></div>; }

function Overview(p: AnyRow) {
  const recent = [...p.deposits.map((r: AnyRow) => ({ ...r, label: "Dépôt", signed: Number(r.amount) })), ...p.withdrawals.map((r: AnyRow) => ({ ...r, label: "Retrait", signed: -Number(r.amount) }))].sort((a,b) => +new Date(b.created_at)-+new Date(a.created_at)).slice(0,5);
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric dark label="Solde du compte" value={p.balanceVisible ? money(p.balance) : "••••••"} note="Total des opérations confirmées" icon={Wallet}/><Metric label="Disponible au retrait" value={p.balanceVisible ? money(p.available) : "••••"} note="Après réservation des demandes en cours" icon={Landmark}/><Metric label="Fonds réservés" value={p.balanceVisible ? money(p.reserved) : "••••"} note="Demandes de retrait non clôturées" icon={LockKeyhole}/><Metric label="Positions d’investissement" value="—" note="Aucune position exécutée" icon={ChartNoAxesCombined}/></div>
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.5fr_.85fr]">
      <Panel title="Votre situation financière" subtitle="Vue consolidée de vos mouvements réellement enregistrés"><div className="flex min-h-[215px] flex-col items-center justify-center rounded-xl border border-dashed border-[#e5e3dc] bg-[#faf9f6] px-5 text-center"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eeede6] text-[#829083]"><ChartNoAxesCombined size={20}/></span><p className="mt-3 text-xs font-bold">Votre suivi de portefeuille apparaîtra ici</p><p className="mt-1 max-w-sm text-[10px] leading-5 text-[#9ba197]">Votre évolution sera présentée dès que votre portefeuille disposera de données de valorisation confirmées.</p></div></Panel>
      <Panel title="Raccourcis" subtitle="Accédez directement à vos opérations"><div className="space-y-2"><Quick icon={ArrowDownLeft} title="Déclarer un dépôt" desc="Minimum 100 USD" onClick={() => p.onNavigate("deposit")}/><Quick icon={ArrowUpRight} title="Demander un retrait" desc="Selon le solde disponible" onClick={() => p.onNavigate("withdraw")}/><Quick icon={Fingerprint} title="Vérifier mon identité" desc="Obligatoire uniquement pour les retraits" onClick={() => p.onNavigate("verification")}/><Quick icon={Activity} title="Consulter l’activité" desc="Suivi et références" onClick={() => p.onNavigate("activity")}/></div></Panel>
    </div>
    <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_.85fr]"><Panel title="Derniers mouvements" subtitle="Dépôts et retraits confirmés ou en cours"><div className="space-y-3">{recent.length ? recent.map((r: AnyRow) => <div key={r.id} className="flex items-center gap-3 border-b border-[#f0efe9] pb-3 last:border-0"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f1f0ea] text-[#657469]">{r.label === "Dépôt" ? <ArrowDownLeft size={16}/> : <ArrowUpRight size={16}/>}</span><div className="min-w-0 flex-1"><p className="text-[11px] font-bold">{r.label}</p><p className="mt-1 text-[9px] text-[#9ba197]">{dateLabel(r.created_at)}</p></div><div className="text-right"><p className="text-xs font-bold">{money(r.signed)}</p><div className="mt-1"><Pill status={r.status}/></div></div></div>) : <EmptyPanel title="Aucun mouvement" detail="Vos opérations apparaîtront ici dès qu’elles auront été enregistrées."/ >}</div></Panel><Panel title="Mon compte" subtitle="Suivi de votre dossier"><div className="space-y-4"><StatusLine label="Profil investisseur" status={p.profile?.onboarding_completed ? "verified" : "not_started"}/><StatusLine label="Vérification d’identité" status={p.profile?.kyc_status || "not_started"}/><StatusLine label="Accès aux marchés" status="verified" detail="Disponible"/><StatusLine label="Opérations d’investissement" status="verified" detail="Disponibles"/></div><button onClick={() => p.onNavigate("verification")} className="mt-5 w-full rounded-xl border border-[#e4e2da] py-3 text-[10px] font-bold text-[#526056] hover:bg-[#faf9f6]">Compléter mon profil <ArrowUpRight size={13} className="ml-1 inline"/></button></Panel></div>
  </>;
}
function Quick(p: AnyRow) { return <button onClick={p.onClick} className="flex w-full items-center gap-3 rounded-xl border border-[#eeede7] p-3 text-left hover:bg-[#faf9f6]"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f0efe9] text-[#657469]"><p.icon size={16}/></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-bold">{p.title}</span><span className="mt-1 block text-[9px] text-[#9ba197]">{p.desc}</span></span><ArrowUpRight size={14} className="text-[#a2a79e]"/></button>; }
function StatusLine(p: AnyRow) { return <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-[#68746a]">{p.label}</span><span className="flex items-center gap-2"><span className="text-[9px] text-[#a0a69e]">{p.detail}</span><Pill status={p.status}/></span></div>; }
function Portfolio(p: AnyRow) { const costBasis=(p.positions||[]).reduce((sum: number,row: AnyRow)=>sum+Number(row.cost_basis||0),0); const realized=(p.positions||[]).reduce((sum: number,row: AnyRow)=>sum+Number(row.realized_pnl||0),0); return <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-3"><Metric label="Solde comptable" value={money(p.balance)} note="Mouvements confirmés" icon={Wallet}/><Metric label="Positions ouvertes" value={String((p.positions||[]).filter((r: AnyRow)=>Number(r.quantity)>0).length)} note="Positions issues des exécutions" icon={BriefcaseBusiness}/><Metric label="Coût de revient" value={money(costBasis)} note={"P&L réalisé : "+money(realized)} icon={TrendingUp}/></div><Panel title="Mes positions" subtitle="Quantités et prix moyens issus des confirmations du courtier"><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left"><thead><tr className="border-b border-[#eeede7] text-[9px] uppercase tracking-wider text-[#9ba197]"><th className="py-3">Instrument</th><th>Quantité</th><th>Prix moyen</th><th>Coût de revient</th><th>P&L réalisé</th></tr></thead><tbody>{(p.positions||[]).filter((r: AnyRow)=>Number(r.quantity)>0).map((r: AnyRow)=><tr key={r.instrument_symbol} className="border-b border-[#f3f2ed] text-[10px]"><td className="py-3"><b>{r.instrument_symbol}</b><span className="ml-2 text-[#929a90]">{r.instrument_name}</span></td><td>{Number(r.quantity).toLocaleString("fr-FR",{maximumFractionDigits:8})}</td><td>{money(Number(r.average_entry_price))}</td><td>{money(Number(r.cost_basis))}</td><td>{money(Number(r.realized_pnl))}</td></tr>)}</tbody></table>{!(p.positions||[]).some((r: AnyRow)=>Number(r.quantity)>0)&&<p className="py-7 text-center text-[10px] text-[#9ba197]">Aucune position confirmée à ce jour.</p>}</div></Panel><Panel title="Grand livre du compte" subtitle="Mouvements confirmés, crédités et débités"><ActivityTable rows={p.ledger}/></Panel></div>; }
function Markets(p: AnyRow) {
  const [category, setCategory] = useState("Tous");
  const [currency, setCurrency] = useState("USD");
  const [rates, setRates] = useState<Record<string, number>>({ USD: 1 });
  const [quotes, setQuotes] = useState<Record<string, AnyRow>>({});
  const [providers, setProviders] = useState<Record<string, string>>({});
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketUpdated, setMarketUpdated] = useState<string | null>(null);
  const [marketError, setMarketError] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<AnyRow | null>(null);
  const categories = ["Tous", "Crypto", "Devises", "ETF", "Actions", "Indices", "Matières premières", "Obligations"];
  const currencies = ["USD", "XOF", "EUR", "GBP", "CHF", "JPY", "CAD", "AUD", "CNY", "USDT", "BTC"];
  const assets: AnyRow[] = [
    {name:"Bitcoin",symbol:"BTC",type:"Crypto"},
    {name:"Ethereum",symbol:"ETH",type:"Crypto"},
    {name:"Tether",symbol:"USDT",type:"Crypto"},
    {name:"Solana",symbol:"SOL",type:"Crypto"},
    {name:"BNB",symbol:"BNB",type:"Crypto"},
    {name:"USD / XOF",symbol:"USD/XOF",type:"Devises",pair:"XOF"},
    {name:"EUR / USD",symbol:"EUR/USD",type:"Devises",pair:"EUR"},
    {name:"GBP / USD",symbol:"GBP/USD",type:"Devises",pair:"GBP"},
    {name:"USD / JPY",symbol:"USD/JPY",type:"Devises",pair:"JPY"},
    {name:"S&P 500 ETF",symbol:"SPY",type:"ETF"},
    {name:"Nasdaq 100 ETF",symbol:"QQQ",type:"ETF"},
    {name:"Vanguard Total Stock Market",symbol:"VTI",type:"ETF"},
    {name:"iShares Core MSCI World",symbol:"IWDA",type:"ETF"},
    {name:"Apple",symbol:"AAPL",type:"Actions"},
    {name:"Microsoft",symbol:"MSFT",type:"Actions"},
    {name:"NVIDIA",symbol:"NVDA",type:"Actions"},
    {name:"Amazon",symbol:"AMZN",type:"Actions"},
    {name:"S&P 500",symbol:"SPX",type:"Indices"},
    {name:"Nasdaq Composite",symbol:"IXIC",type:"Indices"},
    {name:"Or",symbol:"XAU",type:"Matières premières",providerSymbol:"XAU/USD"},
    {name:"Argent",symbol:"XAG",type:"Matières premières",providerSymbol:"XAG/USD"},
    {name:"Pétrole WTI",symbol:"WTI",type:"Matières premières"},
    {name:"Obligations américaines 10 ans",symbol:"US10Y",type:"Obligations"},
  ];
  const loadMarkets = useCallback(async () => {
    setMarketLoading(true);
    setMarketError("");
    try {
      const response = await fetch("/api/investrade/market-data", { cache: "no-store", headers: { Accept: "application/json" } });
      const data = await response.json();
      if (!response.ok) throw new Error("market_data_unavailable");
      setQuotes(data.quotes || {});
      setRates({ USD: 1, ...(data.rates || {}) });
      setProviders(data.providers || {});
      setMarketUpdated(data.updatedAt || new Date().toISOString());
      if (!Object.keys(data.quotes || {}).length && !Object.keys(data.rates || {}).length) {
        setMarketError("Les cotations sont momentanément indisponibles. Veuillez réessayer.");
      }
    } catch {
      setMarketError("Les données de marché sont momentanément indisponibles.");
    } finally {
      setMarketLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadMarkets();
    const timer = window.setInterval(() => { void loadMarkets(); }, 300000);
    return () => window.clearInterval(timer);
  }, [loadMarkets]);
  const format = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "—";
    if (currency === "BTC" || currency === "USDT") return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: currency === "BTC" ? 8 : 4 }).format(value * (rates[currency] || 0)) + " " + currency;
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: value * (rates[currency] || 1) < 1 ? 6 : 2 }).format(value * (rates[currency] || 1));
  };
  const visible = assets.filter(a => (category === "Tous" || a.type === category) && (a.name + " " + a.symbol).toLowerCase().includes(p.searchTerm.trim().toLowerCase()));
  const quote = (asset: AnyRow): number | null => {
    if (asset.type === "Devises") {
      if (asset.symbol === "USD/XOF") return rates.XOF || null;
      if (asset.symbol === "EUR/USD") return rates.EUR_USD || null;
      if (asset.symbol === "GBP/USD") return rates.GBP_USD || null;
      if (asset.symbol === "USD/JPY") return rates.JPY || null;
      return null;
    }
    return quotes[asset.symbol]?.priceUsd ?? quotes[asset.providerSymbol || ""]?.priceUsd ?? null;
  };
  const providerLabel = (asset: AnyRow) => {
    if (quotes[asset.symbol]?.source) return quotes[asset.symbol].source;
    if (quotes[asset.providerSymbol || ""]?.source) return quotes[asset.providerSymbol].source;
    return asset.type === "Crypto" ? "Kraken" : asset.type === "Devises" ? "Taux de change" : "—";
  };
  const displayQuote = (asset: AnyRow, value: number | null) => {
    if (value === null) return "Cours indisponible";
    if (asset.type === "Devises") {
      if (asset.symbol === "USD/XOF") return "1 USD = " + new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value) + " XOF";
      if (asset.symbol === "EUR/USD") return "1 EUR = " + value.toFixed(5) + " USD";
      if (asset.symbol === "GBP/USD") return "1 GBP = " + value.toFixed(5) + " USD";
      return "1 USD = " + value.toFixed(3) + " JPY";
    }
    return format(value);
  };
  const detailRecord = selectedAsset ? (quotes[selectedAsset.symbol] || quotes[selectedAsset.providerSymbol || ""] || null) : null;
  const detailPrice = selectedAsset ? quote(selectedAsset) : null;
  const detailRows = selectedAsset ? [
    ["Ouverture", detailRecord?.open],
    ["Plus haut", detailRecord?.high],
    ["Plus bas", detailRecord?.low],
    ["Clôture précédente", detailRecord?.previousClose],
    ["Variation", detailRecord?.change],
    ["Volume", detailRecord?.volume],
    ["Marché", detailRecord?.exchange],
    ["Fournisseur", detailRecord?.source || (selectedAsset.type === "Devises" ? "Taux de change" : "—")],
    ["Actualisation", detailRecord?.updatedAt ? dateLabel(detailRecord.updatedAt) : marketUpdated ? dateLabel(marketUpdated) : "—"],
  ].filter(([, value]) => value !== null && value !== undefined) : [];
  return <div className="space-y-4">
    <div className="rounded-2xl bg-[#15231f] p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><span className="text-[9px] font-bold uppercase tracking-[.2em] text-[#e2c58e]">Marchés internationaux</span><h2 className="mt-3 max-w-xl text-2xl font-semibold tracking-[-.04em] sm:text-3xl">Un univers d’investissement ouvert sur le monde.</h2><p className="mt-3 max-w-2xl text-[11px] leading-6 text-white/60">Cryptomonnaies, devises, ETF, actions, indices, matières premières et obligations réunis dans un seul espace.</p></div><div className="min-w-[145px]"><label className="mb-2 block text-[9px] font-semibold uppercase tracking-wider text-white/55">Devise d’affichage</label><select value={currency} onChange={e=>setCurrency(e.target.value)} className="h-10 w-full rounded-xl border border-white/15 bg-white/10 px-3 text-xs text-white outline-none">{currencies.map(c=><option key={c} value={c} className="text-[#17211f]">{c}</option>)}</select></div></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[9px] text-white/50">Devises</p><p className="mt-1 text-lg font-bold">XOF · USD · EUR · GBP</p></div><div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[9px] text-white/50">Actifs numériques</p><p className="mt-1 text-lg font-bold">BTC · ETH · USDT · SOL · BNB</p></div><div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-[9px] text-white/50">Marchés traditionnels</p><p className="mt-1 text-lg font-bold">ETF · Actions · Indices</p></div></div>
    </div>
    <Panel title="Marchés" subtitle={marketUpdated ? "Cours actualisés le " + dateLabel(marketUpdated) : "Cours et taux de marché"}>
      <div className="flex flex-col gap-3 sm:flex-row"><div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#e4e2da] px-3"><Search size={15} className="text-[#98a096]"/><input value={p.searchTerm} onChange={e=>p.setSearchTerm(e.target.value)} placeholder="Rechercher un actif ou un symbole…" className="h-11 min-w-0 flex-1 bg-transparent text-xs outline-none"/></div><button type="button" onClick={loadMarkets} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#e4e2da] px-4 text-[10px] font-bold text-[#526056]"><RefreshCw size={14} className={marketLoading?"animate-spin":""}/> Actualiser</button></div>
      <div className="mt-3 flex flex-wrap gap-2">{Object.entries(providers).map(([name,status])=><span key={name} className={"rounded-full px-2.5 py-1 text-[9px] font-bold "+(status==="connected"?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{name==="twelveData"?"Twelve Data":name==="alpaca"?"Alpaca":"Kraken"} · {status==="connected"?"Connecté":"Indisponible"}</span>)}</div>
      <div className="mt-4 flex gap-2 overflow-x-auto pb-2">{categories.map(c=><button key={c} type="button" onClick={()=>setCategory(c)} className={"shrink-0 rounded-full px-3.5 py-2 text-[10px] font-bold "+(category===c?"bg-[#15231f] text-white":"bg-[#f4f3ef] text-[#68736c] hover:bg-[#ebe9e2]")}>{c}</button>)}</div>
      {marketError && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[10px] text-amber-800">{marketError}</p>}
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[580px] text-left"><thead><tr className="border-b border-[#eeede7] text-[9px] uppercase tracking-wider text-[#9ba197]"><th className="py-3">Actif</th><th>Catégorie</th><th>Cotation</th><th>Source</th><th></th></tr></thead><tbody>{visible.map(a=>{const value=quote(a);const live=value!==null;return <tr key={a.symbol} className="border-b border-[#f3f2ed] text-[10px]"><td className="py-3"><p className="font-bold text-[#27352c]">{a.name}</p><p className="mt-0.5 text-[9px] text-[#9ba197]">{a.symbol}</p></td><td className="text-[#788078]">{a.type}</td><td className="font-semibold tabular-nums">{displayQuote(a,value)}</td><td><span className={"rounded-full px-2 py-1 text-[8px] font-bold "+(live?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500")}>{live?providerLabel(a):"—"}</span></td><td className="text-right"><button type="button" onClick={()=>setSelectedAsset(a)} className="rounded-lg border border-[#e5e3dc] px-3 py-2 text-[9px] font-bold text-[#526056] hover:bg-[#f8f7f3]">Détails</button></td></tr>})}</tbody></table>{!visible.length&&<p className="py-8 text-center text-xs text-[#9ba197]">Aucun actif ne correspond à votre recherche.</p>}</div>
      <p className="mt-4 text-[9px] leading-5 text-[#9ba197]">Les cotations sont indicatives et peuvent être différées selon les conditions de marché et les droits de diffusion.</p>
    </Panel>
    <Panel title="Convertisseur de devises" subtitle="Conversion indicative à partir des taux de change disponibles"><CurrencyConverter rates={rates}/></Panel>
    <Panel title="Accéder à un investissement" subtitle="Préparez vos instructions. Les contrôles de conformité restent applicables."><button onClick={p.onCreate} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#15231f] py-3 text-[11px] font-bold text-white"><Plus size={15}/> Préparer un ordre</button></Panel>
    {selectedAsset && <div className="fixed inset-0 z-[250] flex items-center justify-center bg-[#101b16]/65 p-3 backdrop-blur-sm" role="presentation" onClick={()=>setSelectedAsset(null)}>
      <section role="dialog" aria-modal="true" aria-labelledby="market-detail-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6" onClick={e=>e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#8b968d]">{selectedAsset.type}</p><h2 id="market-detail-title" className="mt-1 text-xl font-bold tracking-tight text-[#243229]">{selectedAsset.name}</h2><p className="mt-1 text-[11px] text-[#89938a]">{selectedAsset.symbol}</p></div><button type="button" onClick={()=>setSelectedAsset(null)} aria-label="Fermer" className="rounded-full border border-[#e8e9e4] p-2 text-[#657166] hover:bg-[#f5f6f2]"><X size={17}/></button></div>
        <div className="mt-5 rounded-xl bg-[#15231f] p-4 text-white"><p className="text-[9px] text-white/55">Dernière cotation disponible</p><p className="mt-1 text-2xl font-bold tabular-nums">{displayQuote(selectedAsset,detailPrice)}</p><div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-white/65"><span>{providerLabel(selectedAsset)}</span>{detailRecord?.changePercent!==null&&detailRecord?.changePercent!==undefined&&<span className={detailRecord.changePercent>=0?"text-emerald-300":"text-rose-300"}>{detailRecord.changePercent>=0?"+":""}{Number(detailRecord.changePercent).toFixed(2)} %</span>}</div></div>
        <div className="mt-4 grid grid-cols-2 gap-3">{detailRows.map(([label,value])=><div key={String(label)} className="rounded-xl border border-[#eceee8] p-3"><p className="text-[9px] text-[#8b968d]">{label}</p><p className="mt-1 break-words text-[11px] font-semibold text-[#29372e]">{typeof value==="number"?new Intl.NumberFormat("fr-FR",{maximumFractionDigits:6}).format(value):String(value)}</p></div>)}</div>
        {!detailRecord && <p className="mt-4 rounded-xl bg-[#f7f7f3] p-3 text-[10px] leading-5 text-[#788278]">Les informations détaillées de cet instrument ne sont pas encore fournies par les marchés connectés.</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setSelectedAsset(null)} className="rounded-xl border border-[#e5e8e1] px-4 py-3 text-[11px] font-semibold text-[#5c6a60]">Fermer</button><button type="button" onClick={()=>{p.setName(selectedAsset.name);p.setSymbol(selectedAsset.symbol);setSelectedAsset(null);p.onCreate();}} className="rounded-xl bg-[#15231f] px-4 py-3 text-[11px] font-bold text-white disabled:opacity-40">Préparer un ordre</button></div>
      </section>
    </div>}
  </div>;
}
function CurrencyConverter({ rates }: { rates: Record<string,number> }) {
  const [amount,setAmount]=useState("100");
  const [from,setFrom]=useState("USD");
  const [to,setTo]=useState("XOF");
  const codes=["USD","XOF","EUR","GBP","CHF","JPY","CAD","AUD","CNY","USDT","BTC"];
  const value=Number(amount);
  const converted=Number.isFinite(value)&&rates[from]&&rates[to]?value/rates[from]*rates[to]:null;
  return <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><Field label="Montant"><input type="number" min="0" step="any" value={amount} onChange={e=>setAmount(e.target.value)} className={fieldClass}/></Field><Field label="Devises"><div className="flex gap-2"><select value={from} onChange={e=>setFrom(e.target.value)} className={fieldClass}>{codes.map(c=><option key={c}>{c}</option>)}</select><select value={to} onChange={e=>setTo(e.target.value)} className={fieldClass}>{codes.map(c=><option key={c}>{c}</option>)}</select></div></Field><div className="rounded-xl bg-[#f5f4ef] px-4 py-3"><p className="text-[9px] text-[#8d968d]">Montant converti</p><p className="mt-1 text-sm font-bold text-[#26352c]">{converted===null?"—":new Intl.NumberFormat("fr-FR",{maximumFractionDigits:2}).format(converted)+" "+to}</p></div></div>;
}
function Orders(p: AnyRow) { return <div className="space-y-4"><Panel title="Nouvelle demande d’investissement" subtitle="Saisissez les caractéristiques de votre instruction d’investissement"><form onSubmit={p.onSubmit} className="grid gap-4 md:grid-cols-2"><Field label="Nom de l’instrument"><input required value={p.name} onChange={e=>p.setName(e.target.value)} placeholder="Nom de l’actif ou du fonds" className={fieldClass}/></Field><Field label="Symbole"><input required value={p.symbol} onChange={e=>p.setSymbol(e.target.value)} placeholder="Ex. : symbole officiel" className={fieldClass}/></Field><Field label="Type d’opération"><select value={p.side} onChange={e=>p.setSide(e.target.value)} className={fieldClass}><option value="buy">Achat</option><option value="sell">Vente</option></select></Field><Field label="Modalité souhaitée"><select value={p.type} onChange={e=>p.setType(e.target.value)} className={fieldClass}><option value="market">Au marché (indicatif)</option><option value="limit">À cours limité</option></select></Field><Field label="Quantité"><input required type="number" min="0.00000001" step="any" value={p.quantity} onChange={e=>p.setQuantity(e.target.value)} className={fieldClass}/></Field>{p.type==="limit" && <Field label="Prix limite indicatif (USD)"><input required type="number" min="0.00000001" step="any" value={p.limitPrice} onChange={e=>p.setLimitPrice(e.target.value)} className={fieldClass}/></Field>}<div className="md:col-span-2 rounded-xl border border-[#e9e2d2] bg-[#fbf8f0] p-4 text-[10px] leading-5 text-[#796744]">Vous pouvez soumettre et suivre une instruction avant la validation de votre identité. Pour un achat financé, utilisez un ordre à cours limité. Les retraits restent réservés aux comptes vérifiés ; toute exécution est confirmée par l’intermédiaire concerné.</div><label className="flex items-start gap-2 text-[10px] leading-5 text-[#657166] md:col-span-2"><input type="checkbox" checked={p.accepted} onChange={e=>p.setAccepted(e.target.checked)} className="mt-0.5"/> Je comprends que ma demande doit être examinée et qu’aucun rendement n’est garanti.</label><div className="md:col-span-2"><button disabled={p.loading} className="w-full rounded-xl bg-[#15231f] py-3.5 text-[11px] font-bold text-white disabled:opacity-40">{p.loading?"Transmission…":"Envoyer ma demande"}</button></div></form></Panel><Panel title="Mes demandes" subtitle="Historique de vos instructions"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead><tr className="border-b border-[#eeede7] text-[9px] uppercase tracking-wider text-[#9ba197]"><th className="py-3">Instrument</th><th>Type</th><th>Quantité</th><th>Date</th><th>Statut</th></tr></thead><tbody>{p.orders.map((r: AnyRow) => <tr key={r.id} className="border-b border-[#f3f2ed] text-[10px]"><td className="py-4"><b>{r.instrument_symbol}</b><span className="ml-2 text-[#929a90]">{r.instrument_name}</span></td><td>{r.side==="buy"?"Achat":"Vente"} · {r.order_type==="limit"?"Limite":"Marché"}</td><td>{r.quantity}</td><td>{dateLabel(r.created_at)}</td><td><div className="flex flex-col items-start gap-1"><Pill status={r.status}/>{r.execution?.broker_order_id&&<span className="text-[9px] text-[#89938b]">{r.execution.broker} · {r.execution.filled_quantity||0}/{r.quantity} exécuté(s)</span>}</div></td></tr>)}</tbody></table>{!p.orders.length && <p className="py-7 text-center text-[10px] text-[#9ba197]">Aucune instruction pour le moment.</p>}</div></Panel></div>; }
function ActivityPanel(p: AnyRow) { return <Panel title="Historique complet" subtitle="Dépôts, retraits, instructions et écritures du compte"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead><tr className="border-b border-[#eeede7] text-[9px] uppercase tracking-wider text-[#9ba197]"><th className="py-3">Opération</th><th>Référence</th><th>Montant</th><th>Date</th><th>Statut</th></tr></thead><tbody>{p.rows.map((r: AnyRow) => <tr key={r.kind + r.id} className="border-b border-[#f3f2ed] text-[10px]"><td className="py-4 font-bold">{r.kind}</td><td className="font-mono text-[#8d968c]">{String(r.reference).slice(0,8).toUpperCase()}</td><td>{r.amountSigned === null ? "—" : money(r.amountSigned)}</td><td>{dateLabel(r.created_at)}</td><td><Pill status={r.status}/></td></tr>)}</tbody></table>{!p.rows.length && <EmptyPanel title="Aucune activité enregistrée" detail="Vos demandes et mouvements seront visibles dans cet historique."/ >}</div></Panel>; }
function ActivityTable(p: AnyRow) { return <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left"><thead><tr className="border-b border-[#eeede7] text-[9px] uppercase tracking-wider text-[#9ba197]"><th className="py-3">Libellé</th><th>Type</th><th>Montant</th><th>Date</th></tr></thead><tbody>{p.rows.map((r: AnyRow) => <tr key={r.id} className="border-b border-[#f3f2ed] text-[10px]"><td className="py-3">{r.description || r.reference_type}</td><td>{r.entry_type === "credit" ? "Crédit" : r.entry_type === "debit" ? "Débit" : "Opération"}</td><td>{money(r.amount)}</td><td>{dateLabel(r.created_at)}</td></tr>)}</tbody></table>{!p.rows.length && <p className="py-8 text-center text-[10px] text-[#9ba197]">Aucun mouvement comptable.</p>}</div>; }
function DepositCheckout(p: AnyRow) {
  const methods = [
    { id: "fedapay", title: "FedaPay", detail: "Mobile Money et cartes bancaires", icon: <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fbedf4] text-[#a13d72]"><CreditCard size={20}/></span> },
    { id: "paypal", title: "PayPal", detail: "Paiement international", icon: <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef4ff] text-[#1769aa]"><Globe2 size={20}/></span> },
    { id: "bank_transfer", title: "Virement bancaire", detail: "Validation manuelle après réception", icon: <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f0ed] text-[#29212b]"><Landmark size={20}/></span> },
  ].filter(item => p.availableMethods?.[item.id] === true);
  return <div className="investrade-premium min-h-screen bg-[#faf9fa] text-[#211b22]">
    <header className="border-b border-[#eee7ed] bg-white">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
        <a href="/investrade" className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#211b22] text-[#f2b7d2]"><TrendingUp size={19}/></span><span className="text-[15px] font-extrabold tracking-[-.04em]">InvesTrade</span></a>
        <span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#8b818a]"><LockKeyhole size={13}/> Paiement sécurisé</span>
      </div>
    </header>
    <main className="mx-auto max-w-2xl px-4 py-5 sm:px-6 sm:py-8">
      <button type="button" onClick={p.onBack} className="mb-5 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-[12px] font-semibold text-[#786d78] hover:bg-white"><ArrowLeft size={15}/> Retour</button>
      <div className="mb-5">
        <p className="text-[9px] font-extrabold uppercase tracking-[.18em] text-[#a13d72]">CAISSE INVESTRADE</p>
        <h1 className="mt-1 text-[26px] font-bold tracking-[-.05em]">Ajouter des fonds</h1>
      </div>
      {p.notice && <div role="status" className={"mb-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px] " + (p.notice.kind === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : p.notice.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-900")}><CircleAlert size={14}/><span className="flex-1 leading-5">{p.notice.text}</span><button type="button" onClick={p.onDismissNotice} aria-label="Fermer"><X size={14}/></button></div>}
      <form onSubmit={p.onSubmit} className="rounded-2xl border border-[#eee7ed] bg-white p-4 shadow-[0_8px_28px_rgba(40,24,36,.04)] sm:p-6">
        <label className="mb-2 block text-[11px] font-bold text-[#665c66]" htmlFor="it-deposit-amount">Montant à déposer</label>
        <div className="flex items-center rounded-xl border border-[#e7dfe6] bg-[#fdfbfd] px-3 focus-within:border-[#b94d83] focus-within:ring-2 focus-within:ring-[#b94d83]/10"><span className="text-[18px] font-semibold text-[#9b8c99]">$</span><input id="it-deposit-amount" required type="number" min="100" max="1000000" step=".01" value={p.amount} onChange={e=>p.setAmount(e.target.value)} className="min-w-0 flex-1 border-0 bg-transparent px-3 py-3.5 text-[21px] font-bold text-[#211b22] outline-none focus:ring-0"/><span className="text-[10px] font-semibold text-[#9b8c99]">USD</span></div>
        <p className="mt-1.5 text-[10px] text-[#9b8c99]">Minimum 100 USD</p>
        <div className="mb-3 mt-6 flex items-center justify-between"><h2 className="text-[13px] font-bold">Moyen de paiement</h2><span className="text-[9px] text-[#9b8c99]">{methods.length} disponible(s)</span></div>
        <div className="space-y-2">
          {methods.map(item=><button key={item.id} type="button" onClick={()=>p.setMethod(item.id)} aria-pressed={p.method===item.id} className={"flex w-full items-center gap-3 rounded-xl border p-3 text-left transition "+(p.method===item.id?"border-[#b94d83] bg-[#fff7fb]":"border-[#eee7ed] bg-white hover:bg-[#fdfafd]")}>
            {item.icon}<span className="min-w-0 flex-1"><span className="block text-[12px] font-bold text-[#29212b]">{item.title}</span><span className="mt-0.5 block text-[10px] text-[#817682]">{item.detail}</span></span><span className={"flex h-[18px] w-[18px] items-center justify-center rounded-full border "+(p.method===item.id?"border-[#a13d72] bg-[#a13d72] text-white":"border-[#d9d0d8]")}>{p.method===item.id&&<Check size={11}/>}</span>
          </button>)}
        </div>
        {methods.length===0&&<p className="rounded-xl bg-[#faf7fa] p-3 text-[11px] text-[#857785]">Aucun moyen de paiement n’est actuellement disponible.</p>}
        {p.method==="bank_transfer"&&<div className="mt-3"><label className="mb-1.5 block text-[10px] font-bold text-[#665c66]" htmlFor="it-bank-reference">Référence du virement (facultatif)</label><input id="it-bank-reference" value={p.reference} onChange={e=>p.setReference(e.target.value)} placeholder="Référence bancaire" className={fieldClass}/></div>}
        {p.profile?.kyc_status!=="verified"&&<p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-5 text-amber-900">Vous pouvez déposer et utiliser votre compte sans attendre la vérification d’identité. Celle-ci sera exigée uniquement pour les retraits.</p>}
        <div className="mt-5 flex items-center justify-between border-t border-[#f0ebef] pt-4"><span className="text-[11px] text-[#817682]">Total à déposer</span><strong className="text-[18px]">{money(Number(p.amount)||0)}</strong></div>
        <button type="submit" disabled={p.loading||!methods.some(item=>item.id===p.method)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#211b22] px-4 py-3.5 text-[11px] font-bold text-white transition hover:bg-[#963765] disabled:cursor-not-allowed disabled:opacity-40">{p.loading?"Préparation…":p.method==="bank_transfer"?"Enregistrer le virement":<>Payer avec {p.method==="fedapay"?"FedaPay":"PayPal"} <ArrowUpRight size={14}/></>}</button>
        <p className="mt-3 text-center text-[9px] leading-4 text-[#a196a1]">Crédit après confirmation du paiement. Les retraits nécessitent une identité vérifiée.</p>
      </form>
    </main>
  </div>;
}

function DepositPanel(p: AnyRow) {
  const providers = [
    { id: "fedapay", title: "FedaPay", detail: "Mobile Money et cartes en Afrique", mark: <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#f4e8ef"/><path d="M9 23V9h14v4H14v2h7v4h-7v4z" fill="#b94d83"/></svg> },
    { id: "paypal", title: "PayPal", detail: "Paiement international sécurisé", mark: <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#eef4ff"/><path d="M11 7h9c5 0 7 3 6 7-1 5-4 7-9 7h-3l-1 5H8zm5 4-1 6h3c2 0 3-1 4-3 0-2-1-3-3-3z" fill="#1769aa"/></svg> },
    { id: "bank_transfer", title: "Virement bancaire", detail: "Transfert manuel avec vérification", mark: <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#f2f0ed"/><path d="M5 13 16 6l11 7v2H5zm2 4h3v8H7zm7 0h4v8h-4zm9 0h3v8h-3zM5 27h22v2H5z" fill="#29212b"/></svg> },
  ].filter(provider => p.availableMethods?.[provider.id] === true);
  return <div className="grid min-w-0 gap-4 xl:grid-cols-[1.2fr_.8fr]">
    <Panel title="Ajouter des fonds" subtitle="Dépôt minimum : 100 USD">
      <form onSubmit={p.onSubmit} className="min-w-0 space-y-4">
        <Field label="Montant à déposer (USD)"><input required type="number" min="100" max="1000000" step=".01" value={p.amount} onChange={e=>p.setAmount(e.target.value)} className={fieldClass}/></Field>
        <Field label="Moyen de paiement">
          <div className="it-payment-options grid min-w-0 gap-2">
            {providers.map(provider=><button key={provider.id} type="button" onClick={()=>p.setMethod(provider.id)} aria-pressed={p.method===provider.id} className={"flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition "+(p.method===provider.id?"border-[#b94d83] bg-[#fff6fa] ring-2 ring-[#b94d83]/10":"border-[#eee5ec] bg-white hover:bg-[#fcf8fa]")}>
              <span className="shrink-0">{provider.mark}</span><span className="min-w-0"><span className="block truncate text-xs font-bold text-[#29212b]">{provider.title}</span><span className="mt-1 block text-[9px] leading-4 text-[#928692]">{provider.detail}</span></span>
            </button>)}
          </div>
        </Field>
        {!p.availableMethods?.fedapay && !p.availableMethods?.paypal && <p className="rounded-xl border border-[#eee5ec] bg-[#faf7fa] p-3 text-[10px] leading-5 text-[#857785]">Les paiements en ligne apparaîtront ici dès que les identifiants marchands auront été validés. Le virement bancaire reste disponible.</p>}
        {p.method==="bank_transfer" && <Field label="Référence du virement (facultatif)"><input value={p.reference} onChange={e=>p.setReference(e.target.value)} placeholder="Référence bancaire" className={fieldClass}/></Field>}
        {p.method==="fedapay" && <p className="rounded-xl bg-[#fff6fa] p-3 text-[11px] leading-5 text-[#76546a]">FedaPay convertit le montant en XOF au taux de change obtenu au moment du paiement. Le crédit de votre portefeuille reste comptabilisé en USD.</p>}
        {p.method==="paypal" && <p className="rounded-xl bg-[#f4f7fc] p-3 text-[11px] leading-5 text-[#56647a]">Vous serez redirigé vers PayPal pour autoriser le paiement en USD. Votre portefeuille sera crédité après confirmation du paiement.</p>}
        <button disabled={p.loading||!methods.some(item=>item.id===p.method)} className="w-full rounded-xl bg-[#211b22] px-4 py-3.5 text-[12px] font-bold text-white transition hover:bg-[#963765] disabled:opacity-40">{p.loading?"Préparation sécurisée…":p.method==="bank_transfer"?"Enregistrer mon virement":"Continuer vers "+(p.method==="fedapay"?"FedaPay":"PayPal")}</button>
        {p.profile?.kyc_status!=="verified"&&<p className="text-[10px] leading-5 text-[#9a7b45]">Votre dépôt sera crédité après confirmation du paiement. La vérification d’identité est requise uniquement pour les retraits.</p>}
      </form>
    </Panel>
    <Panel title="Protection des dépôts" subtitle="Confirmation et comptabilisation">
      <div className="space-y-5"><Step n="01" title="Paiement sécurisé" detail="Le paiement est traité par le prestataire choisi."/><Step n="02" title="Confirmation serveur" detail="ElooGo vérifie la référence, le montant et la devise auprès du prestataire."/><Step n="03" title="Crédit individuel" detail="Le portefeuille InvesTrade est crédité uniquement après confirmation réelle."/></div>
      <div className="mt-6 rounded-xl bg-[#f8f5f7] p-4 text-[10px] leading-5 text-[#857785]">Les fonds sont attribués au compte investisseur concerné. Aucun partage avec des administrateurs ou d’autres clients.</div>
    </Panel>
  </div>;
}
function WithdrawPanel(p: AnyRow) {
  const [holder, setHolder] = useState("");
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [operator, setOperator] = useState("");
  const [phone, setPhone] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const details = p.method === "mobile_money"
      ? { titulaire: holder.trim(), operateur: operator.trim(), telephone: phone.trim() }
      : { titulaire: holder.trim(), banque: bank.trim(), iban: account.trim() };
    p.onSubmit(event, details);
  };
  return <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
    <Panel title="Demande de retrait" subtitle="Votre demande sera traitée dans la limite du solde disponible">
      <div className="mb-5 rounded-xl bg-[#15231f] p-5 text-white"><p className="text-[10px] text-white/55">Montant disponible</p><p className="mt-2 text-3xl font-bold tracking-tight">{money(p.available)}</p></div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Montant à retirer (USD)"><input required type="number" min=".01" max={p.available} step=".01" value={p.amount} onChange={e => p.setAmount(e.target.value)} className={fieldClass}/></Field>
        <Field label="Mode de versement"><select value={p.method} onChange={e => p.setMethod(e.target.value)} className={fieldClass}><option value="bank_transfer">Virement bancaire</option><option value="mobile_money">Mobile Money</option></select></Field>
        <Field label="Nom complet du titulaire"><input required value={holder} onChange={e=>setHolder(e.target.value)} autoComplete="name" placeholder="Nom figurant sur le compte" className={fieldClass}/></Field>
        {p.method === "mobile_money" ? <>
          <Field label="Opérateur Mobile Money"><input required value={operator} onChange={e=>setOperator(e.target.value)} placeholder="Ex. : MTN, Moov, Airtel…" className={fieldClass}/></Field>
          <Field label="Numéro de téléphone"><input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} autoComplete="tel" placeholder="Numéro associé au portefeuille" className={fieldClass}/></Field>
        </> : <>
          <Field label="Nom de la banque"><input required value={bank} onChange={e=>setBank(e.target.value)} placeholder="Banque bénéficiaire" className={fieldClass}/></Field>
          <Field label="IBAN ou numéro de compte"><input required value={account} onChange={e=>setAccount(e.target.value)} autoComplete="off" placeholder="Coordonnées du compte bénéficiaire" className={fieldClass}/></Field>
        </>}
        <button disabled={p.loading || p.profile?.kyc_status !== "verified" || p.available <= 0} className="w-full rounded-xl bg-[#15231f] py-3.5 text-[11px] font-bold text-white disabled:opacity-40">{p.loading ? "Envoi en cours…" : "Envoyer ma demande"}</button>
        {p.profile?.kyc_status !== "verified" && <p className="text-[10px] text-[#9a7b45]">La vérification de votre identité est nécessaire avant tout retrait.</p>}
      </form>
    </Panel>
    <Panel title="Votre retrait en toute sécurité" subtitle="Suivi et protection de votre solde">
      <div className="space-y-4"><StatusLine label="Solde disponible" status={p.available > 0 ? "verified" : "not_started"}/><StatusLine label="Identité vérifiée" status={p.profile?.kyc_status || "not_started"}/><StatusLine label="Examen de la demande" status="under_review"/></div>
      <p className="mt-6 text-[10px] leading-5 text-[#8d968c]">Le montant demandé est réservé pendant l’examen de votre demande. Le versement est effectué après validation par notre équipe.</p>
    </Panel>
  </div>;
}
function Step(p: AnyRow) { return <div className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f0efe9] text-[9px] font-bold text-[#657469]">{p.n}</span><div><p className="text-[11px] font-bold">{p.title}</p><p className="mt-1 text-[10px] leading-5 text-[#969d93]">{p.detail}</p></div></div>; }
function VerificationPanel(p: AnyRow) {
 const [step,setStep]=useState(()=>p.profile?.first_name&&p.profile?.last_name&&p.profile?.phone&&p.profile?.date_of_birth&&p.profile?.address?1:0);
 const [cameraOpen,setCameraOpen]=useState(false);
 const [cameraKind,setCameraKind]=useState<"front"|"back"|"selfie">("front");
 const [cameraError,setCameraError]=useState("");
 const [quality,setQuality]=useState("En attente de la caméra");
 const [recording,setRecording]=useState(false);
 const goodFramesRef=useRef(0);
 const captureLockRef=useRef(false);
 const lastFrameRef=useRef<number[]>([]);
 const autoCaptureTimerRef=useRef<number|null>(null);
 const faceLandmarkerRef=useRef<any>(null);
 const videoRef=useRef<HTMLVideoElement|null>(null);
 const streamRef=useRef<MediaStream|null>(null);
 const recorderRef=useRef<MediaRecorder|null>(null);
 const chunksRef=useRef<Blob[]>([]);
 const isPassport=p.kycType==="passport";
 const stopCamera=()=>{streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;setCameraOpen(false);setRecording(false);goodFramesRef.current=0;captureLockRef.current=false;if(autoCaptureTimerRef.current!==null)window.clearTimeout(autoCaptureTimerRef.current);autoCaptureTimerRef.current=null;};
 useEffect(()=>()=>{streamRef.current?.getTracks().forEach(track=>track.stop());},[]);
 const startCamera=async(kind:"front"|"back"|"selfie")=>{
   stopCamera();setCameraKind(kind);setCameraError("");setQuality("Ouverture de la caméra…");goodFramesRef.current=0;lastFrameRef.current=[];
   try{
     const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:kind==="selfie"?"user":"environment",width:{ideal:1920},height:{ideal:1080}}});
     streamRef.current=stream;setCameraOpen(true);
     requestAnimationFrame(()=>{if(videoRef.current){videoRef.current.srcObject=stream;void videoRef.current.play();}});
     setQuality("Placez le document dans le cadre");
   }catch(e:any){setCameraOpen(true);setCameraError(e?.name==="NotAllowedError"?"Autorisez l’accès à la caméra dans votre navigateur.":"Caméra indisponible. Vérifiez qu’elle n’est pas utilisée par une autre application.");}
 };
 const assessFrame=()=>{
   const video=videoRef.current;if(!video||video.videoWidth<640)return false;
   const canvas=document.createElement("canvas");canvas.width=160;canvas.height=100;
   const ctx=canvas.getContext("2d");if(!ctx)return false;ctx.drawImage(video,0,0,160,100);
   const data=ctx.getImageData(0,0,160,100).data;let sum=0,sum2=0;
   for(let i=0;i<data.length;i+=4){const lum=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];sum+=lum;sum2+=lum*lum;}
   const avg=sum/16000,variance=sum2/16000-avg*avg;
   if(avg<48){setQuality("Trop sombre — augmentez la lumière");return false;}
   if(avg>228){setQuality("Image surexposée — réduisez les reflets");return false;}
   if(variance<240){goodFramesRef.current=0;setQuality("Document peu contrasté — rapprochez et stabilisez");return false;}
   const gray=new Float32Array(160*100);for(let y=0;y<100;y++)for(let x=0;x<160;x++){const k=(y*160+x)*4;gray[y*160+x]=.2126*data[k]+.7152*data[k+1]+.0722*data[k+2];}let sharpness=0;for(let y=1;y<99;y++)for(let x=1;x<159;x++){const k=y*160+x;const lap=4*gray[k]-gray[k-1]-gray[k+1]-gray[k-160]-gray[k+160];sharpness+=lap*lap;}sharpness/=158*98;if(sharpness<18){goodFramesRef.current=0;setQuality("Image floue — rapprochez le document et stabilisez le téléphone");return false;}
   const sample:number[]=[];for(let y=10;y<90;y+=10)for(let x=10;x<150;x+=10){const k=(y*160+x)*4;sample.push((data[k]+data[k+1]+data[k+2])/3);}
   let motion=0;if(lastFrameRef.current.length===sample.length){for(let i=0;i<sample.length;i++)motion+=Math.abs(sample[i]-lastFrameRef.current[i]);motion/=sample.length;}lastFrameRef.current=sample;
   if(motion>18){goodFramesRef.current=0;setQuality("Stabilisez le document dans le cadre…");return false;}
   goodFramesRef.current++;setQuality(goodFramesRef.current>24?"Document stable — capture automatique…":"Détection du document et stabilisation…");return goodFramesRef.current>24;
 };
 const captureDocument=()=>{
   const video=videoRef.current;if(!video||!assessFrame()||captureLockRef.current)return;
   captureLockRef.current=true;
   const canvas=document.createElement("canvas");canvas.width=video.videoWidth;canvas.height=video.videoHeight;
   const ctx=canvas.getContext("2d");if(!ctx)return;ctx.drawImage(video,0,0);
   canvas.toBlob(blob=>{if(!blob)return;const file=new File([blob],"investrade-"+cameraKind+"-"+Date.now()+".jpg",{type:"image/jpeg"});
     if(cameraKind==="front")p.setKycFile(file);else p.setKycBackFile(file);
     if(cameraKind==="front")p.setKycOcrBusy(true);
     void (async()=>{let worker:any=null;try{await loadKycScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");worker=await (window as any).Tesseract.createWorker("eng+fra");const result=await worker.recognize(file);const confidence=Number(result.data.confidence||0);const raw=String(result.data.text||"");const normalized=(v:string)=>v.toLocaleLowerCase("fr").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]/g,"");if(cameraKind==="front"){const doc=normalized(raw);const first=normalized(p.firstName||"");const last=normalized(p.lastName||"");const dob=String(p.dateOfBirth||"");const parts=dob.split("-");const variants=parts.length===3?[dob,parts.reverse().join("/"),parts.reverse().join("-"),parts[2]+parts[1]+parts[0]]:[dob];p.setKycOcrResult((prev:any)=>({...prev,confidence,engine:"Tesseract OCR",nameMatch:Boolean(first&&last&&doc.includes(first)&&doc.includes(last)),dobMatch:variants.some(v=>v&&doc.includes(normalized(v))),frontOcr:true}));}else{p.setKycOcrResult((prev:any)=>({...prev,backConfidence:confidence,backOcr:true}));}}catch{if(cameraKind==="front")p.setKycOcrResult((prev:any)=>({...prev,ocrError:true}));}finally{if(worker)await worker.terminate().catch(()=>{});if(cameraKind==="front")p.setKycOcrBusy(false);}})();
     setQuality("Capture automatique réussie — lecture OCR en cours");stopCamera();
   },"image/jpeg",.94);
 };
 const beginRecording=()=>{
   const stream=streamRef.current;if(!stream)return;
   if(typeof MediaRecorder==="undefined"){setCameraError("L’enregistrement vidéo n’est pas pris en charge par ce navigateur.");return;}
   chunksRef.current=[];const mime=["video/webm;codecs=vp9","video/webm","video/mp4"].find(x=>MediaRecorder.isTypeSupported(x));
   const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);recorderRef.current=recorder;
   recorder.ondataavailable=e=>{if(e.data.size)chunksRef.current.push(e.data);};
   recorder.onstop=()=>{const blob=new Blob(chunksRef.current,{type:recorder.mimeType||"video/webm"});const ext=blob.type.includes("mp4")?"mp4":"webm";p.setKycVideoFile(new File([blob],"investrade-selfie-"+Date.now()+"."+ext,{type:blob.type}));recorderRef.current=null;stopCamera();};
   recorder.start(500);setRecording(true);setQuality("Enregistrement en cours — regardez la caméra");
   window.setTimeout(()=>{if(recorder.state==="recording")recorder.stop();},8000);
 };
 useEffect(()=>{
   if(!cameraOpen||cameraKind!=="selfie"||!streamRef.current)return;
   let cancelled=false, raf=0, stableFrames=0, lastVideoTime=-1;
   const boot=async()=>{
     try{
       await loadKycScript("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.js");
       const Vision=(window as any).vision;
       const vision=await Vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
       const detector=await Vision.FaceLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",delegate:"GPU"},runningMode:"VIDEO",numFaces:1,outputFaceBlendshapes:true});
       if(cancelled){detector.close();return;} faceLandmarkerRef.current=detector;
       const scan=()=>{if(cancelled)return;const video=videoRef.current;if(video&&video.readyState>=2&&video.currentTime!==lastVideoTime){lastVideoTime=video.currentTime;try{const result=detector.detectForVideo(video,performance.now());const hasFace=Boolean(result.faceLandmarks?.length);stableFrames=hasFace?stableFrames+1:0;const blend=result.faceBlendshapes?.[0]?.categories||[];const left=blend.find((x:any)=>x.categoryName==="eyeBlinkLeft")?.score||0;const right=blend.find((x:any)=>x.categoryName==="eyeBlinkRight")?.score||0;if(hasFace&&(left>.55||right>.55)){p.setKycOcrResult((prev:any)=>({...prev,liveness:{faceDetected:true,blinkDetected:true,engine:"MediaPipe Face Landmarker"}}));setQuality("Clignement détecté — continuez à regarder la caméra");}if(stableFrames>=12&&!recording&&recorderRef.current?.state!=="recording"){setQuality("Visage détecté — enregistrement automatique, clignez des yeux");beginRecording();}else if(!recording)setQuality(hasFace?"Visage détecté — gardez la tête dans le cadre":"Centrez votre visage dans l’ovale…");}catch{stableFrames=0;}}raf=requestAnimationFrame(scan);};
       raf=requestAnimationFrame(scan);
     }catch{setCameraError("La caméra n’a pas pu démarrer correctement. Vérifiez votre connexion et réessayez.");}
   };
   void boot();
   return ()=>{cancelled=true;cancelAnimationFrame(raf);faceLandmarkerRef.current?.close();faceLandmarkerRef.current=null;};
 },[cameraOpen,cameraKind]);
 const nextStep=(event:FormEvent)=>{event.preventDefault();setStep(x=>x+1);};
 const profileComplete=Boolean(p.firstName.trim()&&p.lastName.trim()&&p.phone.trim()&&p.dateOfBirth&&p.address.trim()&&p.country);
 const captureTile=(title:string,file:File|null,onClick:()=>void)=> <button type="button" onClick={onClick} className="flex min-h-[118px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#cbd8cf] bg-[#f8fbf9] p-4 text-center transition hover:border-[#176b55] hover:bg-[#f1f7f3]"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#176b55] shadow-sm"><Fingerprint size={20}/></span><span className="mt-2 text-xs font-semibold text-[#27372e]">{title}</span><span className="mt-1 max-w-full break-all text-[10px] text-[#849188]">{file?"Capture effectuée · "+(file.size/1024).toFixed(0)+" Ko":"Ouvrir la caméra"}</span></button>;
 return <div className="mx-auto max-w-4xl space-y-7">
 <div className="rounded-3xl bg-[#15231f] p-6 text-white sm:p-8"><div className="flex items-center gap-2 text-[#e2c58e]"><ShieldCheck size={18}/><span className="text-[10px] font-bold uppercase tracking-[.2em]">Vérification sécurisée</span></div><h2 className="mt-3 text-2xl font-semibold tracking-tight">Vérifions votre identité</h2><p className="mt-2 max-w-2xl text-xs leading-6 text-white/65">Un parcours guidé, étape par étape. Vos informations de profil seront rapprochées des éléments du document par l’équipe de conformité.</p><div className="mt-6 flex items-center gap-2"><span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px]">Chiffré</span><span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px]">Caméra uniquement</span><span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px]">Revue humaine</span></div></div>
 <div className="grid grid-cols-4 gap-2">{["Profil","Document","Visage","Envoi"].map((x:string,i:number)=><div key={x}><div className={"h-1 rounded-full "+(i<=step?"bg-[#176b55]":"bg-[#e8eeea]")}/><p className={"mt-2 text-[10px] "+(i===step?"font-bold text-[#176b55]":"text-[#929e95]")}>{i+1}. {x}</p></div>)}</div>
 {step===0&&<Panel title="Vos informations personnelles" subtitle="Nous les utilisons pour comparer les données déclarées à celles de votre pièce."><form onSubmit={async e=>{e.preventDefault();if(!profileComplete)return;const saved=await p.saveProfile(e);if(saved)setStep(1);}} className="grid gap-4 sm:grid-cols-2"><Field label="Prénom(s)"><input required value={p.firstName} onChange={e=>p.setFirstName(e.target.value)} autoComplete="given-name" className={fieldClass}/></Field><Field label="Nom de famille"><input required value={p.lastName} onChange={e=>p.setLastName(e.target.value)} autoComplete="family-name" className={fieldClass}/></Field><Field label="Téléphone"><input required type="tel" value={p.phone} onChange={e=>p.setPhone(e.target.value)} autoComplete="tel" className={fieldClass}/></Field><Field label="Date de naissance"><input required type="date" value={p.dateOfBirth} onChange={e=>p.setDateOfBirth(e.target.value)} className={fieldClass}/></Field><Field label="Pays de résidence"><CountryPicker value={p.country} onChange={p.setCountry}/></Field><Field label="Adresse complète"><input required value={p.address} onChange={e=>p.setAddress(e.target.value)} autoComplete="street-address" className={fieldClass}/></Field><div className="sm:col-span-2"><button className="rounded-xl bg-[#176b55] px-6 py-3 text-[11px] font-bold text-white">Enregistrer et continuer</button></div></form></Panel>}
 {step===1&&<Panel title="Choisissez votre pièce officielle" subtitle="Sélectionnez le document original que vous présenterez à la caméra."><div className="grid gap-3 sm:grid-cols-2"><Field label="Type de document"><select value={p.kycType} onChange={e=>{p.setKycType(e.target.value);p.setKycFile(null);p.setKycBackFile(null);}} className={fieldClass}><option value="national_id">Carte nationale d’identité</option><option value="passport">Passeport</option><option value="residence_permit">Titre de séjour</option><option value="driver_license">Permis de conduire</option></select></Field><Field label="Pays émetteur"><CountryPicker value={p.kycCountry} onChange={p.setKycCountry}/></Field></div><div className="mt-5 grid gap-3 sm:grid-cols-2">{captureTile(isPassport?"Page d’identité du passeport":"Recto du document",p.kycFile,()=>void startCamera("front"))}{!isPassport&&captureTile("Verso du document",p.kycBackFile,()=>void startCamera("back"))}</div><p className="mt-4 text-[10px] leading-5 text-[#839087]">Les fichiers importés depuis la galerie ne sont pas acceptés. La capture s’effectue directement depuis la caméra de votre appareil.</p><div className="mt-5 flex gap-3"><button onClick={()=>setStep(0)} className="rounded-xl border border-[#e0e7e2] px-5 py-3 text-[11px] font-semibold">Retour</button><button disabled={!p.kycFile||(!isPassport&&!p.kycBackFile)||p.kycOcrBusy} onClick={()=>setStep(2)} className="rounded-xl bg-[#176b55] px-6 py-3 text-[11px] font-bold text-white disabled:opacity-40">Continuer</button></div></Panel>}
 {step===2&&<Panel title="Confirmation de présence" subtitle="La caméra frontale vous guide pendant une courte séquence vidéo."><div className="rounded-2xl bg-[#f5f8f6] p-5"><div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full border-2 border-dashed border-[#b8cabe] bg-white text-[#176b55]"><UserRound size={58}/></div><p className="mt-4 text-center text-sm font-semibold text-[#25372d]">Placez votre visage au centre</p><p className="mt-2 text-center text-[10px] leading-5 text-[#829087]">Retirez lunettes de soleil et couvre-visage. Centrez votre visage, regardez la caméra et clignez des yeux lorsque le cadrage est stable.</p></div><div className="mt-4">{captureTile("Enregistrer la vidéo selfie",p.kycVideoFile,()=>void startCamera("selfie"))}</div><div className="mt-5 flex gap-3"><button onClick={()=>setStep(1)} className="rounded-xl border border-[#e0e7e2] px-5 py-3 text-[11px] font-semibold">Retour</button><button disabled={!p.kycVideoFile} onClick={()=>setStep(3)} className="rounded-xl bg-[#176b55] px-6 py-3 text-[11px] font-bold text-white disabled:opacity-40">Continuer</button></div></Panel>}
 {step===3&&<Panel title="Vérifiez votre dossier" subtitle="Relisez les éléments avant l’envoi sécurisé."><div className="space-y-3 rounded-2xl bg-[#f5f8f6] p-5 text-xs"><p>Identité déclarée : <b>{p.firstName} {p.lastName}</b></p><p>Date de naissance : <b>{p.dateOfBirth}</b></p><p>Document : <b>{documentTypeLabels[p.kycType] || "Pièce officielle"} · {countryDisplayNames.of(p.kycCountry) || p.kycCountry}</b></p><p>Recto / page : <b>{p.kycFile?"Capturé":"Manquant"}</b></p>{!isPassport&&<p>Verso : <b>{p.kycBackFile?"Capturé":"Manquant"}</b></p>}<p>Vidéo de présence : <b>{p.kycVideoFile?"Enregistrée":"Manquante"}</b></p><p>Lecture du document : <b>{p.kycOcrBusy?"En cours…":p.kycOcrResult?.frontOcr?`Terminée · ${Math.round(p.kycOcrResult.confidence)} %`:"En attente"}</b></p><p>Correspondance du nom : <b>{p.kycOcrResult?.frontOcr?(p.kycOcrResult.nameMatch?"Détectée":"À vérifier manuellement"):"Non analysée"}</b></p><p>Correspondance de naissance : <b>{p.kycOcrResult?.frontOcr?(p.kycOcrResult.dobMatch?"Détectée":"À vérifier manuellement"):"Non analysée"}</b></p><p>Contrôle de présence : <b>{p.kycOcrResult?.liveness?.blinkDetected?"Effectué":"À confirmer"}</b></p></div><p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[10px] leading-5 text-amber-900">Votre dossier sera examiné par notre équipe. La lecture automatique du document constitue une aide au contrôle et ne remplace pas la vérification de votre identité par un agent habilité.</p><label className="mt-4 flex items-start gap-3 text-[11px] leading-5 text-[#65746a]"><input required type="checkbox" className="mt-1 accent-[#176b55]"/> Je certifie que les informations et le document présentés m’appartiennent.</label><div className="mt-5 flex gap-3"><button type="button" onClick={()=>setStep(2)} className="rounded-xl border border-[#e0e7e2] px-5 py-3 text-[11px] font-semibold">Retour</button><button type="button" disabled={p.loading} onClick={()=>void p.onKycSubmit({preventDefault(){}} as FormEvent)} className="rounded-xl bg-[#176b55] px-6 py-3 text-[11px] font-bold text-white disabled:opacity-40">{p.loading?"Envoi sécurisé…":"Transmettre au contrôle"}</button></div></Panel>}
 {cameraOpen&&<div className="fixed inset-0 z-[300] flex items-center justify-center bg-[#101b16]/95 p-3 sm:p-6"><div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#e9eee9] px-5 py-4"><div><p className="text-sm font-bold text-[#1b2b23]">{cameraKind==="selfie"?"Capture vidéo du visage":cameraKind==="back"?"Capture du verso":"Capture du recto"}</p><p className="mt-1 text-[10px] text-[#859188]">Capture directe depuis votre appareil</p></div><button onClick={stopCamera} className="rounded-full p-2 hover:bg-[#f2f5f2]"><X size={18}/></button></div><div className="relative aspect-[4/3] bg-black"><video ref={videoRef} autoPlay muted playsInline onTimeUpdate={cameraKind==="selfie"?undefined:()=>{if(assessFrame()&&goodFramesRef.current>24&&!captureLockRef.current)captureDocument();}} className="h-full w-full object-cover"/><div className={"pointer-events-none absolute inset-5 rounded-2xl border-2 border-dashed "+(cameraKind==="selfie"?"left-[27%] right-[27%] rounded-[48%] border-white/80":"border-white/80")}/>{cameraKind!=="selfie"&&<div className="pointer-events-none absolute inset-x-[8%] top-[25%] h-[50%] rounded-xl border border-[#c8e2cf]/80"/>}</div><div className="space-y-3 p-5"><div className="flex items-center gap-2 text-[11px] font-semibold text-[#33463a]"><span className={"h-2.5 w-2.5 rounded-full "+(quality.startsWith("Éclairage et contraste")?"bg-emerald-500":"bg-amber-400")}/>{cameraError||quality}</div>{cameraKind==="selfie"&&<p className="text-[10px] leading-5 text-[#849188]">Gardez le visage dans l’ovale. Gardez votre visage dans le cadre et suivez les indications à l’écran.</p>}<div className="flex gap-2">{cameraKind==="selfie"?<button disabled={!streamRef.current||recording} onClick={beginRecording} className="flex-1 rounded-xl bg-[#176b55] py-3 text-xs font-bold text-white disabled:opacity-40">{recording?"Enregistrement…":"Commencer l’enregistrement"}</button>:<div className="flex-1 rounded-xl bg-[#176b55]/10 py-3 text-center text-xs font-bold text-[#176b55]">Capture automatique en cours…</div>}<button onClick={stopCamera} className="rounded-xl border border-[#e1e8e2] px-4 py-3 text-xs font-semibold">Annuler</button></div></div></div></div>}
 <div className="border-t border-[#e8eeea] pt-5"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#27372e]">Historique de vérification</p><Pill status={p.profile?.kyc_status||"not_started"}/></div>{p.kycRows.length?p.kycRows.map((r:AnyRow)=><div key={r.id} className="mt-3 rounded-xl border border-[#edf1ee] p-3 text-[10px]"><div className="flex justify-between gap-3"><span>{documentTypeLabels[r.document_type] || "Pièce officielle"} · {dateLabel(r.created_at)}</span><Pill status={r.status}/></div><p className="mt-2 text-[#849188]">État du contrôle : {r.automated_check_status==="completed"?"Terminé":r.automated_check_status==="failed"?"À reprendre":"Examen par notre équipe"}</p></div>):<p className="mt-3 text-[11px] text-[#9aa59e]">Aucun dossier transmis.</p>}</div>
 </div>;
}
export function AdminPanel(p: AnyRow) { return <div className="space-y-4"><div className="rounded-2xl bg-[#15231f] p-5 text-white"><div className="flex items-center gap-2"><BriefcaseBusiness size={17} className="text-[#e2c58e]"/><p className="text-sm font-bold">Gestion des opérations InvesTrade</p></div><p className="mt-2 text-[10px] leading-5 text-white/55">Consultez les demandes reçues et assurez leur traitement après les vérifications nécessaires.</p></div><AdminQueue title="Vérifications d’identité" rows={p.queues.kyc} busyId={p.busyId} actions={[["in_review","Prendre en charge"],["needs_information","Demander des informations"],["verified","Approuver"],["rejected","Rejeter"]]} onAction={(id: string,s: string)=>p.onAction("kyc",id,s)} extra={(r: AnyRow)=><div className="flex flex-wrap gap-2"><button onClick={()=>p.openDocument(r.document_path)} className="rounded-lg border border-[#e4e2da] px-2 py-1 text-[9px] font-bold"><FileText size={12} className="mr-1 inline"/>Recto / page</button>{r.document_back_path&&<button onClick={()=>p.openDocument(r.document_back_path)} className="rounded-lg border border-[#e4e2da] px-2 py-1 text-[9px] font-bold">Verso</button>}{r.selfie_video_path&&<button onClick={()=>p.openDocument(r.selfie_video_path)} className="rounded-lg border border-[#e4e2da] px-2 py-1 text-[9px] font-bold">Vidéo selfie</button>}<span className="rounded-lg bg-slate-50 px-2 py-1 text-[9px] font-semibold text-slate-700">Lecture du document : {r.automated_check_result?.ocr?.frontOcr?Math.round(r.automated_check_result.ocr.confidence)+" %":"À effectuer"}</span><span className={"rounded-lg px-2 py-1 text-[9px] font-semibold "+(r.automated_check_result?.ocr?.nameMatch?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-800")}>Nom : {r.automated_check_result?.ocr?.frontOcr?(r.automated_check_result.ocr.nameMatch?"Correspondance":"À contrôler"):"À contrôler"}</span><span className={"rounded-lg px-2 py-1 text-[9px] font-semibold "+(r.automated_check_result?.ocr?.dobMatch?"bg-emerald-50 text-emerald-800":"bg-amber-50 text-amber-800")}>Naissance : {r.automated_check_result?.ocr?.frontOcr?(r.automated_check_result.ocr.dobMatch?"Correspondance":"À contrôler"):"À contrôler"}</span><span className="rounded-lg bg-slate-50 px-2 py-1 text-[9px] font-semibold text-slate-700">Présence : {r.automated_check_result?.liveness?.blinkDetected?"Confirmée":"À vérifier"}</span><span className="rounded-lg bg-amber-50 px-2 py-1 text-[9px] font-semibold text-amber-800">Comparaison du visage : examen par notre équipe</span></div>}/><AdminQueue title="Déclarations de dépôt" rows={p.queues.deposits} busyId={p.busyId} actions={[["under_review","Examiner"],["confirmed","Confirmer reçu"],["rejected","Refuser"]]} onAction={(id: string,s: string)=>p.onAction("deposit",id,s)} detail={(r: AnyRow)=>money(r.amount)+" · "+(r.payment_method==="fedapay"?"FedaPay":r.payment_method==="paypal"?"PayPal":"Virement bancaire")+" · "+(r.payment_reference || "Sans référence")}/><AdminQueue title="Demandes de retrait" rows={p.queues.withdrawals} busyId={p.busyId} actions={[["under_review","Examiner"],["approved","Approuver"],["paid","Marquer payé"],["rejected","Refuser"]]} onAction={(id: string,s: string)=>p.onAction("withdrawal",id,s)} detail={(r: AnyRow)=>money(r.amount)+" · "+(r.payout_method==="mobile_money"?"Mobile Money":"Virement bancaire")+" · "+formatPayoutDetails(r.payout_details)}/><AdminQueue title="Demandes d’investissement" rows={p.queues.orders} busyId={p.busyId} actions={[["under_review","Examiner"],["approved","Valider dossier"],["rejected","Refuser"]]} onAction={(id: string,s: string)=>p.onAction("order",id,s)} extra={(r: AnyRow)=><div className="flex flex-wrap gap-2">{r.status==="approved" && <button disabled={p.busyId===r.id} onClick={()=>p.onExecute(r.id,"execute")} className="rounded-lg bg-[#15231f] px-3 py-2 text-[9px] font-bold text-white disabled:opacity-40">Transmettre au courtier</button>}{r.execution?.broker_order_id && ["accepted","partially_filled"].includes(r.execution.status) && <button disabled={p.busyId===r.id} onClick={()=>p.onExecute(r.id,"sync")} className="rounded-lg border border-[#e4e2da] px-3 py-2 text-[9px] font-bold disabled:opacity-40">Actualiser l’exécution</button>}{r.execution?.status && <span className="rounded-lg bg-slate-50 px-2 py-2 text-[9px] font-semibold text-slate-600">Courtier : {r.execution.broker} · {r.execution.status}</span>}</div>} detail={(r: AnyRow)=>(r.side==="buy"?"Achat":"Vente")+" · "+r.quantity+" "+r.instrument_symbol+(r.execution?.broker_order_id?" · Réf. "+r.execution.broker_order_id:"")+(r.executed_quantity>0?" · Exécuté "+r.executed_quantity+" à "+money(Number(r.average_fill_price||0)):"")}/></div>; }
function formatPayoutDetails(value: AnyRow) { const labels: Record<string,string> = { titulaire: "Titulaire", banque: "Banque", iban: "IBAN", account_name: "Titulaire", account_number: "Numéro de compte", bank_name: "Banque", phone: "Téléphone", operator: "Opérateur", wallet: "Portefeuille" }; return Object.entries(value || {}).filter(([,v]) => typeof v === "string" && v.trim()).map(([k,v]) => (labels[k] || "Coordonnée") + " : " + String(v)).join(" · ") || "Coordonnées communiquées"; }
function AdminQueue(p: AnyRow) { return <Panel title={p.title} subtitle={p.rows.length+" demande(s)"}><div className="space-y-3">{p.rows.length ? p.rows.map((r: AnyRow) => <div key={r.id} className="rounded-xl border border-[#eeede7] p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold">Dossier client</p><p className="mt-1 break-all text-[9px] text-[#929a90]">{p.detail ? p.detail(r) : (documentTypeLabels[r.document_type] || "Pièce officielle")+" · "+(countryDisplayNames.of(r.country_code) || r.country_code)}</p><p className="mt-1 text-[9px] text-[#a2a79e]">{dateLabel(r.created_at)}</p></div><Pill status={r.status}/></div><div className="mt-3 flex flex-wrap items-center gap-2">{p.extra && p.extra(r)}{p.actions.filter((a: string[])=>a[0]!==r.status && (a[0]!=="paid" || r.status==="approved") && !(p.title==="Déclarations de dépôt" && ["fedapay","paypal"].includes(r.payment_method) && a[0]==="confirmed")).map((a: string[]) => <button key={a[0]} disabled={p.busyId===r.id} onClick={()=>p.onAction(r.id,a[0])} className="rounded-lg border border-[#e4e2da] px-2.5 py-2 text-[9px] font-bold text-[#59665b] hover:bg-[#f7f6f1] disabled:opacity-40">{a[1]}</button>)}</div></div>) : <p className="py-6 text-center text-[10px] text-[#a0a69e]">Aucune demande à traiter pour le moment.</p>}</div></Panel>; }
