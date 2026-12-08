import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownLeft, ArrowUpRight, ArrowRight, Bell, ChartNoAxesCombined,
  ChevronDown, CircleHelp, Clock3, CreditCard, Download, Eye, EyeOff,
  FileText, Globe2, LayoutDashboard, LockKeyhole, Menu, Plus, Search,
  ShieldCheck, TrendingUp, Wallet, X
} from "lucide-react";

export const Route = createFileRoute("/investrade")({
  head: () => ({
    meta: [
      { title: "InvesTrade — Investir avec clarté | ElooGo" },
      { name: "description", content: "Votre espace d’investissement ElooGo InvesTrade : portefeuille, marchés, dépôts et suivi des opérations." },
    ],
  }),
  component: InvesTradePage,
});

type Section = "overview" | "portfolio" | "markets" | "activity" | "deposit" | "withdraw";

const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 2,
}).format(value);

function InvesTradePage() {
  const [section, setSection] = useState<Section>("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [amount, setAmount] = useState("100");
  const [notice, setNotice] = useState("");
  const [showDepositPreview, setShowDepositPreview] = useState(false);

  const depositAmount = Number(amount);
  const validDeposit = Number.isFinite(depositAmount) && depositAmount >= 100;

  const navItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: "Vue d’ensemble", icon: LayoutDashboard },
    { id: "portfolio", label: "Mon portefeuille", icon: Wallet },
    { id: "markets", label: "Marchés", icon: ChartNoAxesCombined },
    { id: "activity", label: "Historique", icon: Clock3 },
  ];

  const pageTitle = useMemo(() => ({
    overview: "Vue d’ensemble",
    portfolio: "Mon portefeuille",
    markets: "Marchés financiers",
    activity: "Historique des opérations",
    deposit: "Ajouter des fonds",
    withdraw: "Demander un retrait",
  }[section]), [section]);

  function openSection(next: Section) {
    setSection(next);
    setMobileMenu(false);
    setNotice("");
    setShowDepositPreview(false);
  }

  function previewDeposit() {
    if (!validDeposit) {
      setNotice("Le dépôt minimum demandé est de 100 USD.");
      setShowDepositPreview(false);
      return;
    }
    setNotice("");
    setShowDepositPreview(true);
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#151922]">
      <header className="sticky top-0 z-40 border-b border-[#e8ebef] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="/investrade" className="flex items-center gap-3" aria-label="InvesTrade accueil">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#101827] text-white"><TrendingUp size={21} /></span>
            <span className="leading-tight">
              <span className="block text-[17px] font-bold tracking-[-0.04em]">InvesTrade</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.19em] text-[#8992a1]">by ElooGo</span>
            </span>
          </a>
          <div className="hidden items-center gap-2 rounded-full border border-[#e9edf1] bg-[#fafbfc] px-3 py-2 text-xs font-medium text-[#687386] md:flex">
            <Globe2 size={14} /> Plateforme internationale
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <button className="relative rounded-full p-2 text-[#687386] hover:bg-[#f2f4f7]" aria-label="Notifications">
              <Bell size={19} /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#d7a84b]" />
            </button>
            <div className="hidden h-8 w-px bg-[#e8ebef] sm:block" />
            <button className="hidden items-center gap-2 rounded-full border border-[#e8ebef] py-1.5 pl-1.5 pr-3 text-sm font-semibold sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#e9edf4] text-xs font-bold text-[#34445c]">IN</span>
              Mon espace <ChevronDown size={14} className="text-[#8b94a3]" />
            </button>
            <button onClick={() => setMobileMenu(!mobileMenu)} className="rounded-lg p-2 text-[#344054] hover:bg-[#f2f4f7] md:hidden" aria-label="Ouvrir le menu">
              {mobileMenu ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>
      </header>

      {mobileMenu && (
        <div className="fixed inset-0 z-30 bg-black/20 md:hidden" onClick={() => setMobileMenu(false)}>
          <nav className="absolute right-0 top-[72px] w-[min(86vw,340px)] border-l border-[#e8ebef] bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            {navItems.map(item => <button key={item.id} onClick={() => openSection(item.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold hover:bg-[#f4f6f8]"><item.icon size={18} />{item.label}</button>)}
            <button onClick={() => openSection("deposit")} className="mt-2 flex w-full items-center gap-3 rounded-xl bg-[#101827] px-3 py-3 text-left text-sm font-semibold text-white"><Plus size={18} /> Ajouter des fonds</button>
          </nav>
        </div>
      )}

      <div className="mx-auto grid max-w-[1440px] md:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden min-h-[calc(100vh-72px)] border-r border-[#e8ebef] bg-white px-4 py-7 md:block">
          <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9aa3b1]">Espace investisseur</p>
          <nav className="mt-4 space-y-1">
            {navItems.map(item => {
              const active = section === item.id;
              return <button key={item.id} onClick={() => openSection(item.id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold transition ${active ? "bg-[#101827] text-white shadow-sm" : "text-[#667085] hover:bg-[#f4f6f8] hover:text-[#182230]"}`}>
                <item.icon size={17} strokeWidth={1.8} />{item.label}
              </button>;
            })}
          </nav>
          <div className="mt-8 border-t border-[#edf0f3] pt-6">
            <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9aa3b1]">Compte</p>
            <button onClick={() => openSection("deposit")} className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold text-[#667085] hover:bg-[#f4f6f8]"><CreditCard size={17}/> Dépôts</button>
            <button onClick={() => openSection("withdraw")} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold text-[#667085] hover:bg-[#f4f6f8]"><ArrowUpRight size={17}/> Retraits</button>
          </div>
          <div className="mt-12 rounded-2xl border border-[#e9edf1] bg-[#fafbfc] p-4">
            <div className="flex items-center gap-2 text-[#344054]"><ShieldCheck size={17}/><span className="text-xs font-bold">Sécurité du compte</span></div>
            <p className="mt-2 text-[11px] leading-5 text-[#7b8492]">Les accès et opérations sensibles doivent être protégés par une vérification renforcée.</p>
            <button onClick={() => setNotice("Les paramètres de sécurité seront accessibles après activation du compte.")} className="mt-3 text-xs font-bold text-[#34445c]">Gérer la sécurité <ArrowRight className="ml-1 inline" size={12}/></button>
          </div>
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#98a1af]">ElooGo / InvesTrade</p>
              <h1 className="mt-2 text-[25px] font-bold tracking-[-0.045em] text-[#151922] sm:text-[30px]">{pageTitle}</h1>
              <p className="mt-1 text-sm text-[#7a8493]">Suivez vos actifs et gardez une vision claire de vos opérations.</p>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <button onClick={() => openSection("withdraw")} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#dfe4ea] bg-white px-4 py-2.5 text-xs font-bold text-[#344054] shadow-sm hover:bg-[#f9fafb] sm:flex-none"><ArrowUpRight size={15}/> Retirer</button>
              <button onClick={() => openSection("deposit")} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#101827] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#263449] sm:flex-none"><Plus size={15}/> Déposer</button>
            </div>
          </div>

          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-[#eadfc7] bg-[#fffaf0] px-4 py-3.5">
            <LockKeyhole size={17} className="mt-0.5 shrink-0 text-[#9b7637]"/>
            <div>
              <p className="text-xs font-bold text-[#765b2c]">Espace de pré-lancement</p>
              <p className="mt-1 text-[11px] leading-5 text-[#806f50]">Les écrans et calculs sont en mode démonstration. Aucun dépôt, investissement, rendement ou retrait réel n’est exécuté. L’activation des flux financiers nécessite la mise en place des partenaires et autorisations appropriés.</p>
            </div>
          </div>

          {notice && <div role="status" className="mb-5 rounded-xl border border-[#e8d8b5] bg-[#fffaf0] px-4 py-3 text-sm text-[#765b2c]">{notice}</div>}

          {section === "overview" && (
            <>
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl bg-[#101827] p-5 text-white shadow-sm sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-white/65">Valeur totale du portefeuille</span>
                    <button onClick={() => setBalanceVisible(!balanceVisible)} className="rounded-lg p-1.5 text-white/65 hover:bg-white/10" aria-label="Afficher ou masquer le solde">{balanceVisible ? <Eye size={17}/> : <EyeOff size={17}/>}</button>
                  </div>
                  <div className="mt-4 flex items-end gap-3">
                    <span className="text-[34px] font-semibold tracking-[-0.05em]">{balanceVisible ? money(0) : "••••••"}</span>
                    <span className="mb-1 rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-white/70">USD</span>
                  </div>
                  <div className="mt-5 flex items-center gap-2 border-t border-white/10 pt-4 text-[11px] text-white/55"><ShieldCheck size={14}/> Aucun actif ni solde réel enregistré</div>
                </div>
                <MetricCard icon={Wallet} label="Fonds disponibles" value={balanceVisible ? money(0) : "••••"} note="Solde du compte" />
                <MetricCard icon={TrendingUp} label="Performance" value="—" note="Données de marché non connectées" />
              </section>

              <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.8fr)]">
                <div className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h2 className="text-sm font-bold">Évolution du portefeuille</h2><p className="mt-1 text-[11px] text-[#929baa]">Historique de valeur</p></div>
                    <span className="rounded-lg border border-[#edf0f3] px-3 py-1.5 text-[11px] font-semibold text-[#7a8493]">Période : —</span>
                  </div>
                  <div className="mt-8 flex min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-[#e5e9ee] bg-[#fbfcfd] px-5 text-center">
                    <ChartNoAxesCombined size={27} className="text-[#a4adba]"/>
                    <p className="mt-3 text-sm font-semibold text-[#596579]">Votre graphique apparaîtra ici</p>
                    <p className="mt-1 max-w-sm text-xs leading-5 text-[#929baa]">L’évolution sera affichée lorsque votre portefeuille contiendra des opérations et des données vérifiées.</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6">
                  <h2 className="text-sm font-bold">Actions rapides</h2>
                  <p className="mt-1 text-[11px] text-[#929baa]">Gérez votre compte InvesTrade</p>
                  <div className="mt-5 space-y-2">
                    <ActionRow icon={ArrowDownLeft} title="Effectuer un dépôt" desc="Minimum 100 USD" onClick={() => openSection("deposit")}/>
                    <ActionRow icon={ArrowUpRight} title="Demander un retrait" desc="Consulter les conditions" onClick={() => openSection("withdraw")}/>
                    <ActionRow icon={FileText} title="Voir l’historique" desc="Toutes vos opérations" onClick={() => openSection("activity")}/>
                  </div>
                </div>
              </section>

              <section className="mt-6 rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6">
                <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold">Dernières opérations</h2><p className="mt-1 text-[11px] text-[#929baa]">Vos mouvements récents</p></div><button onClick={() => openSection("activity")} className="text-xs font-bold text-[#475467] hover:text-[#101827]">Tout afficher <ArrowRight className="ml-1 inline" size={13}/></button></div>
                <EmptyState icon={Clock3} title="Aucune opération pour le moment" description="Vos dépôts, retraits et mouvements de portefeuille apparaîtront dans cette section."/>
              </section>
            </>
          )}

          {section === "portfolio" && (
            <section className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold">Actifs détenus</h2><p className="mt-1 text-[11px] text-[#929baa]">Positions de votre portefeuille</p></div><span className="rounded-full bg-[#f2f4f7] px-3 py-1 text-[10px] font-bold text-[#667085]">0 position</span></div>
              <EmptyState icon={Wallet} title="Votre portefeuille est vide" description="Les positions détenues et leur valorisation seront présentées ici après activation des services d’investissement."/>
            </section>
          )}

          {section === "markets" && (
            <section className="space-y-5">
              <div className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-bold">Explorer les marchés</h2><p className="mt-1 text-[11px] text-[#929baa]">Actions, fonds et obligations</p></div><span className="flex items-center gap-1.5 rounded-full bg-[#f2f4f7] px-3 py-1.5 text-[10px] font-bold text-[#667085]"><LockKeyhole size={12}/> Flux de marché non connecté</span></div><EmptyState icon={ChartNoAxesCombined} title="Les marchés seront bientôt disponibles" description="Les instruments, cours, variations et fiches de risque seront publiés après connexion à une source de données fiable et validation des produits proposés." /></div>
            </section>
          )}

          {section === "activity" && (
            <section className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-bold">Historique complet</h2><p className="mt-1 text-[11px] text-[#929baa]">Dépôts, retraits et mouvements</p></div><button onClick={() => setNotice("Aucune opération à exporter.")} className="flex items-center gap-2 rounded-lg border border-[#e5e9ee] px-3 py-2 text-xs font-bold text-[#667085]"><Download size={14}/> Exporter</button></div><EmptyState icon={FileText} title="Aucune opération enregistrée" description="Votre historique apparaîtra ici avec la date, la référence, le type, le montant et le statut de chaque opération."/></section>
          )}

          {section === "deposit" && (
            <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
              <div className="rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-7">
                <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef2f7] text-[#34445c]"><ArrowDownLeft size={20}/></span><div><h2 className="text-sm font-bold">Préparer un dépôt</h2><p className="mt-1 text-[11px] text-[#929baa]">Montant minimum : 100 USD</p></div></div>
                <label className="mt-7 block text-xs font-bold text-[#475467]" htmlFor="deposit-amount">Montant du dépôt (USD)</label>
                <div className="mt-2 flex items-center rounded-xl border border-[#dfe4ea] bg-white px-4 focus-within:border-[#8291a7]"><span className="text-sm font-bold text-[#929baa]">$</span><input id="deposit-amount" inputMode="decimal" type="number" min="100" step="0.01" value={amount} onChange={e => {setAmount(e.target.value);setShowDepositPreview(false);setNotice("");}} className="h-14 w-full bg-transparent px-3 text-xl font-semibold outline-none" placeholder="100.00"/><span className="text-xs font-bold text-[#929baa]">USD</span></div>
                <div className="mt-3 flex flex-wrap gap-2">{[100,250,500,1000].map(v => <button key={v} onClick={() => {setAmount(String(v));setShowDepositPreview(false);}} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${amount === String(v) ? "border-[#34445c] bg-[#f2f4f7] text-[#182230]" : "border-[#e8ebef] text-[#667085] hover:bg-[#f8fafb]"}`}>{money(v)}</button>)}</div>
                <div className="mt-6 rounded-xl bg-[#f7f8fa] p-4"><div className="flex justify-between text-xs text-[#667085]"><span>Montant saisi</span><strong className="text-[#182230]">{money(Number.isFinite(depositAmount) ? depositAmount : 0)}</strong></div><div className="mt-3 flex justify-between border-t border-[#e7eaee] pt-3 text-xs text-[#667085]"><span>Part attribuée à votre compte</span><strong className="text-[#182230]">100 %</strong></div><p className="mt-3 text-[10px] leading-4 text-[#8a94a3]">Aucune répartition automatique aux administrateurs et aucune retenue destinée à financer les retraits d’autres clients. Les fonds restent attribués au titulaire du compte.</p></div>
                <button onClick={previewDeposit} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#101827] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#263449]"><LockKeyhole size={16}/> Vérifier le dépôt</button>
                {showDepositPreview && <div role="status" className="mt-4 rounded-xl border border-[#d9e4d8] bg-[#f5faf4] p-4"><p className="text-sm font-bold text-[#315d3b]">Montant valide</p><p className="mt-1 text-xs leading-5 text-[#58715d]">Votre demande de {money(depositAmount)} est prête à être configurée. Les paiements réels ne sont pas encore activés sur cette plateforme.</p></div>}
              </div>
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#e8ebef] bg-white p-5"><h3 className="text-sm font-bold">Répartition transparente</h3><div className="mt-5 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e8edf2]"><div className="h-full w-full rounded-full bg-[#34445c]"/></div><strong className="text-sm">100 %</strong></div><p className="mt-3 text-xs leading-5 text-[#667085]">La totalité du montant est affectée au compte de l’investisseur. Aucun partage de dépôt entre administrateurs.</p></div>
                <div className="rounded-2xl border border-[#e8ebef] bg-white p-5"><div className="flex items-center gap-2"><ShieldCheck size={18} className="text-[#667d68]"/><h3 className="text-sm font-bold">Protection des fonds</h3></div><p className="mt-3 text-xs leading-5 text-[#667085]">Les dépôts réels ne seront ouverts qu’avec un prestataire de paiement et un dispositif de conservation des fonds adaptés. Aucun rendement n’est garanti.</p></div>
              </div>
            </section>
          )}

          {section === "withdraw" && (
            <section className="max-w-2xl rounded-2xl border border-[#e8ebef] bg-white p-5 sm:p-7">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef2f7] text-[#34445c]"><ArrowUpRight size={20}/></span><div><h2 className="text-sm font-bold">Retraits</h2><p className="mt-1 text-[11px] text-[#929baa]">Retirez uniquement les fonds disponibles sur votre compte.</p></div></div>
              <div className="mt-6 rounded-xl border border-[#eadfc7] bg-[#fffaf0] p-4"><p className="text-xs font-bold text-[#765b2c]">Retraits réels non activés</p><p className="mt-1 text-xs leading-5 text-[#806f50]">Le service sera activé après configuration du prestataire de paiement, des contrôles de compte et des procédures de conformité.</p></div>
              <div className="mt-5 flex items-center justify-between border-b border-[#edf0f3] py-3 text-xs text-[#667085]"><span>Solde disponible</span><strong className="text-sm text-[#182230]">{money(0)}</strong></div>
              <div className="flex items-center justify-between py-3 text-xs text-[#667085]"><span>Retrait maximum disponible</span><strong className="text-sm text-[#182230]">{money(0)}</strong></div>
              <button disabled className="mt-4 w-full cursor-not-allowed rounded-xl bg-[#e8ebef] px-5 py-3.5 text-sm font-bold text-[#929baa]">Retraits bientôt disponibles</button>
            </section>
          )}

          <footer className="mt-10 flex flex-col gap-3 border-t border-[#e5e9ee] py-6 text-[10px] text-[#929baa] sm:flex-row sm:items-center sm:justify-between">
            <span>© {new Date().getFullYear()} ElooGo InvesTrade. Tous droits réservés.</span>
            <div className="flex flex-wrap gap-4"><a href="/terms" className="hover:text-[#475467]">Conditions</a><a href="/privacy" className="hover:text-[#475467]">Confidentialité</a><button onClick={() => setNotice("Contactez le support ElooGo depuis votre espace client.")} className="hover:text-[#475467]">Assistance</button></div>
          </footer>
        </main>
      </div>
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, note }: { icon: typeof Wallet; label: string; value: string; note: string }) {
  return <div className="rounded-2xl border border-[#e8ebef] bg-white p-5 shadow-[0_2px_10px_rgba(16,24,40,0.02)]"><div className="flex items-center justify-between"><span className="text-xs font-medium text-[#7a8493]">{label}</span><Icon size={17} className="text-[#8b96a5]"/></div><p className="mt-4 text-[24px] font-semibold tracking-[-0.04em] text-[#182230]">{value}</p><p className="mt-1 text-[10px] text-[#9aa3b1]">{note}</p></div>;
}

function ActionRow({ icon: Icon, title, desc, onClick }: { icon: typeof Wallet; title: string; desc: string; onClick: () => void }) {
  return <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl border border-[#edf0f3] p-3 text-left transition hover:border-[#d8dee6] hover:bg-[#fafbfc]"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f1f3f6] text-[#475467]"><Icon size={17}/></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#344054]">{title}</span><span className="mt-1 block text-[10px] text-[#929baa]">{desc}</span></span><ArrowRight size={15} className="text-[#a0a8b4]"/></button>;
}

function EmptyState({ icon: Icon, title, description }: { icon: typeof Wallet; title: string; description: string }) {
  return <div className="flex min-h-[210px] flex-col items-center justify-center px-4 py-8 text-center"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f2f4f7] text-[#8b96a5]"><Icon size={22}/></span><h3 className="mt-4 text-sm font-bold text-[#475467]">{title}</h3><p className="mt-2 max-w-md text-xs leading-5 text-[#929baa]">{description}</p></div>;
}
