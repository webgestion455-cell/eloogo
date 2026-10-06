import { sendOrderConfirmation } from "@/lib/email.functions";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ShoppingBag, Plus, Minus, Phone, Mail, MapPin, Clock, Instagram, Facebook, Star, X, LocateFixed } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { onColor, type SiteContent, type Section } from "./templates";
import type { PublicSite } from "@/lib/public-site.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Cart = Record<string, number>;

const HOME_TYPES = ["about", "testimonials", "reviews"];

export function SiteRenderer({ site, content, table, page }: { site: PublicSite; content: SiteContent; table?: string; page?: string }) {
  const [cart, setCart] = useState<Cart>({});
  const cartKey = `cart-${site.tenant.slug}`;
  useEffect(() => { try { const c = sessionStorage.getItem(cartKey); if (c) setCart(JSON.parse(c)); } catch { /* ignore */ } }, [cartKey]);
  useEffect(() => { try { sessionStorage.setItem(cartKey, JSON.stringify(cart)); } catch { /* ignore */ } }, [cart, cartKey]);
  const [open, setOpen] = useState(false);
  const { tenant } = site;
  const money = (n: number) => formatMoney(n, tenant.currency, tenant.locale);
  const style = {
    "--site-primary": content.theme.primary,
    "--site-accent": content.theme.accent,
    "--site-on-primary": onColor(content.theme.primary),
    fontFamily: content.theme.font === "serif" ? "var(--font-sans)" : "var(--font-sans)",
  } as CSSProperties;
  const headingFont = content.theme.font === "serif" ? "font-display" : "font-sans font-bold tracking-tight";
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const add = (id: string, d = 1) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));
  const visible = content.sections.filter((s) => s.visible && !(s.type === "order" && content.sections.some((x) => x.type === "menu" && x.visible)));
  const base = `/s/${tenant.slug}`;
  const href = (id: string) => `${base}/${id}${table ? `?table=${encodeURIComponent(table)}` : ""}`;
  const pages = visible.filter((s) => s.type !== "about");
  const current = page ? visible.find((s) => s.id === page) : undefined;
  const mainId = tenant.sector === "restaurant" ? visible.find((x) => x.type === "menu" || x.type === "order")?.id : visible.find((x) => ["services", "rooms", "products"].includes(x.type))?.id;
  const requestId = visible.find((x) => x.type === "request" || x.type === "reservation")?.id;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div style={style} className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <a href={base} className="flex min-w-0 items-center gap-2">
            {content.brand.logoUrl ? <img src={content.brand.logoUrl} alt={content.brand.name} className="h-9 w-9 rounded-full object-cover" /> : <span className="grid h-9 w-9 place-items-center rounded-full bg-site text-on-site font-bold">{content.brand.name.charAt(0)}</span>}
            <span className={`truncate text-lg ${headingFont}`}>{content.brand.name}</span>
          </a>
          <nav className="hidden gap-5 text-sm md:flex"><a href={base} className={!page ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}>Accueil</a>{pages.map((s) => <a key={s.id} href={href(s.id)} className={page === s.id ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}>{s.title}</a>)}</nav>
          <button className="text-sm md:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu du site">{menuOpen ? <X className="h-5 w-5" /> : "Menu"}</button>
          {tenant.sector !== "restaurant" ? <a href={requestId ? href(requestId) : base} className="rounded-full bg-site px-4 py-2 text-sm font-semibold text-on-site">{content.hero.ctaLabel}</a> : <button onClick={() => setOpen(true)} className="relative inline-flex items-center gap-2 rounded-full bg-site px-4 py-2 text-sm font-semibold text-on-site">
            <ShoppingBag className="h-4 w-4" />{count > 0 ? count : "Panier"}
          </button>}
        </div>
        {menuOpen && <nav className="grid border-t px-5 py-2 md:hidden"><a href={base} className="py-3">Accueil</a>{pages.map((s) => <a key={s.id} href={href(s.id)} className="border-t py-3">{s.title}</a>)}</nav>}
      </header>

      {current ? (
        <section className="bg-site"><div className="mx-auto max-w-6xl px-5 py-14 md:py-20">
          <p className="text-sm text-on-site opacity-80"><a href={base} className="underline-offset-4 hover:underline">Accueil</a> / {current.title}</p>
          <h1 className={`mt-3 text-4xl text-on-site md:text-6xl ${headingFont}`}>{current.title}</h1>
        </div></section>
      ) : page ? (
        <div className="mx-auto max-w-6xl px-5 py-24 text-center"><h1 className="text-2xl font-semibold">Page introuvable</h1><a href={base} className="mt-4 inline-block underline">Retour à l'accueil</a></div>
      ) : <>
      <section id="top" className="relative overflow-hidden">
        {content.hero.image && <img src={content.hero.image} alt={content.brand.name} className="absolute inset-0 h-full w-full object-cover" />}
        {!content.hero.image && <div className="bg-aurora" />}
        <div className={`relative ${content.hero.image ? "bg-foreground/55" : "bg-site/90"}`}>
          <div className="mx-auto max-w-6xl px-5 py-24 md:py-36">
            <p className="text-sm font-semibold uppercase tracking-widest text-background/80">{content.brand.tagline}</p>
            <h1 className={`mt-3 max-w-3xl text-5xl leading-tight text-background md:text-7xl ${headingFont}`}>{content.hero.title}</h1>
            <p className="mt-4 max-w-xl text-lg text-background/85">{content.hero.subtitle}</p>
            {table && <p className="mt-4 inline-flex rounded-full bg-site-accent px-3 py-1 text-sm font-semibold text-foreground">Vous êtes à la table {table}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={mainId ? href(mainId) : requestId ? href(requestId) : base} className="rounded-full bg-site-accent px-6 py-3 font-semibold text-foreground">{content.hero.ctaLabel}</a>
              {visible.some((s) => s.type === "reservation") && <a href={href("reservation")} className="rounded-full border border-background/60 px-6 py-3 font-semibold text-background">Réserver</a>}
            </div>
          </div>
        </div>
      </section>

      {visible.filter((s) => HOME_TYPES.includes(s.type)).map((s) => <SectionView key={s.id} s={s} site={site} content={content} headingFont={headingFont} add={add} cart={cart} money={money} />)}
      {pages.length > 0 && <section className="mx-auto max-w-6xl px-5 py-16"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{pages.filter((s) => !HOME_TYPES.includes(s.type)).map((s) => (
        <a key={s.id} href={href(s.id)} className="group rounded-2xl border bg-card p-6 transition hover:-translate-y-1 hover:shadow-soft"><p className={`text-xl ${headingFont}`}>{s.title}</p><p className="mt-2 text-sm text-site">Découvrir →</p></a>
      ))}</div></section>}
      </>}

      {current && [current].map((s) => <SectionView key={s.id} s={s} site={site} content={content} headingFont={headingFont} add={add} cart={cart} money={money} />)}

      <footer className="border-t bg-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted-foreground">
          <p>{content.footer.text}</p>
          <div className="flex gap-3">
            {content.social.instagram && <a href={content.social.instagram} target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram className="h-5 w-5" /></a>}
            {content.social.facebook && <a href={content.social.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook className="h-5 w-5" /></a>}
            {content.social.whatsapp && <a href={`https://wa.me/${content.social.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          </div>
          {tenant.branding && <a href="/" className="text-xs">Propulsé par ElooGo</a>}
        </div>
      </footer>
      <div className="h-20 md:hidden" />
      <nav aria-label="Navigation du site" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {[
          { label: "Accueil", to: base, active: !page },
          ...(mainId ? [{ label: visible.find((x) => x.id === mainId)?.title ?? "Offre", to: href(mainId), active: page === mainId }] : []),
          ...(requestId ? [{ label: visible.find((x) => x.id === requestId)?.title ?? "Demande", to: href(requestId), active: page === requestId }] : []),
        ].slice(0, 3).map((l) => (
          <a key={l.to} href={l.to} className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] ${l.active ? "font-semibold text-site" : "text-muted-foreground"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${l.active ? "bg-site" : "bg-transparent"}`} /><span className="max-w-full truncate px-1">{l.label}</span>
          </a>
        ))}
        {count > 0
          ? <button onClick={() => setOpen(true)} className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold text-site"><ShoppingBag className="h-4 w-4" />Panier ({count})</button>
          : <button onClick={() => setMenuOpen(true)} className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] text-muted-foreground"><span className="text-base leading-none">···</span>Plus</button>}
      </nav>

      {open && <Checkout site={site} cart={cart} setCart={setCart} onClose={() => setOpen(false)} money={money} table={table} />}
    </div>
  );
}

function SectionView({ s, site, content, headingFont, add, cart, money }: { s: Section; site: PublicSite; content: SiteContent; headingFont: string; add: (id: string, d?: number) => void; cart: Cart; money: (n: number) => string }) {
  const H = ({ children }: { children: React.ReactNode }) => <h2 className={`text-3xl md:text-4xl ${headingFont}`}>{children}</h2>;
  const wrap = "mx-auto max-w-6xl px-5 py-16";
  if (s.type === "about") return <section id={s.id} className={wrap}><H>{s.title}</H><p className="mt-4 max-w-2xl text-lg text-muted-foreground">{s.body}</p></section>;
  if (s.type === "menu" || s.type === "order") {
    if (s.type === "order" && content.sections.some((x) => x.type === "menu" && x.visible)) return null;
    return (
      <section id="menu" className="bg-muted/50"><div className={wrap}>
        <H>{s.title}</H>
        {[...site.categories, { id: null as unknown as string, name: "Autres" }].map((c) => {
          const items = site.items.filter((i) => i.category_id === c.id);
          if (!items.length) return null;
          return (
            <div key={c.id ?? "x"} className="mt-10">
              <h3 className="text-sm font-semibold uppercase tracking-widest text-site">{c.name}</h3>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {items.map((i) => (
                  <div key={i.id} className="flex gap-4 rounded-2xl border bg-card p-4">
                    {i.image_url && <img src={i.image_url} alt={i.name} loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2"><p className="font-semibold">{i.name}</p><p className="shrink-0 font-semibold text-site">{money(Number(i.price))}</p></div>
                      {i.description && <p className="mt-1 text-sm text-muted-foreground">{i.description}</p>}
                      {i.allergens?.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Allergènes : {i.allergens.join(", ")}</p>}
                      <div className="mt-2 flex items-center justify-end gap-2">
                        {cart[i.id] ? <>
                          <button onClick={() => add(i.id, -1)} className="grid h-8 w-8 place-items-center rounded-full border" aria-label="Retirer"><Minus className="h-4 w-4" /></button>
                          <span className="w-5 text-center font-semibold">{cart[i.id]}</span>
                        </> : null}
                        <button onClick={() => add(i.id)} className="grid h-8 w-8 place-items-center rounded-full bg-site text-on-site" aria-label="Ajouter"><Plus className="h-4 w-4" /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div></section>
    );
  }
  if (s.type === "reservation") return <section id={s.id} className={wrap}><H>{s.title}</H><ReservationForm slug={site.tenant.slug} /></section>;
  if (s.type === "reviews") return <section id={s.id} className="bg-muted/50"><div className={wrap}><H>{s.title}</H><Reviews site={site} /></div></section>;
  if (s.type === "gallery") return content.gallery.length ? <section id={s.id} className={wrap}><H>{s.title}</H><div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">{content.gallery.map((g) => <img key={g} src={g} alt="" loading="lazy" className="aspect-square w-full rounded-xl object-cover" />)}</div></section> : null;
  if (s.type === "contact") return (
    <section id={s.id} className={wrap}><H>{s.title}</H>
      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        {content.contact.phone && <a href={`tel:${content.contact.phone}`} className="flex items-center gap-3"><Phone className="h-5 w-5 text-site" />{content.contact.phone}</a>}
        {content.contact.email && <a href={`mailto:${content.contact.email}`} className="flex items-center gap-3"><Mail className="h-5 w-5 text-site" />{content.contact.email}</a>}
        {content.contact.address && <p className="flex items-center gap-3"><MapPin className="h-5 w-5 text-site" />{content.contact.address}</p>}
        {content.contact.hours && <p className="flex items-center gap-3"><Clock className="h-5 w-5 text-site" />{content.contact.hours}</p>}
      </div>
    </section>
  );
  const recs = (k: string) => (site.records ?? []).filter((r) => r.kind === k);
  if (s.type === "services" || s.type === "rooms" || s.type === "products") {
    const list = recs(s.type === "services" ? "service" : s.type === "rooms" ? "room" : "product");
    if (!list.length) return null;
    return <section id={s.id} className={wrap}><H>{s.title}</H><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((r) => (
      <div key={r.id} className="overflow-hidden rounded-2xl border bg-card">
        {r.data.image && <img src={r.data.image} alt={r.title} loading="lazy" className="aspect-[4/3] w-full object-cover" />}
        <div className="p-5"><p className="text-lg font-semibold">{r.title}</p>
          {(r.data.description || r.data.type) && <p className="mt-1 text-sm text-muted-foreground">{r.data.description || `${r.data.type}${r.data.capacity ? ` · ${r.data.capacity} pers.` : ""}`}</p>}
          {r.amount != null && <p className="mt-3 font-semibold text-site">{money(Number(r.amount))}{s.type === "rooms" ? " / nuit" : ""}</p>}
          {r.status && s.type !== "services" && <p className="mt-1 text-xs text-muted-foreground">{r.status}</p>}
        </div></div>))}</div></section>;
  }
  if (s.type === "faq") { const list = recs("faq"); return list.length ? <section id={s.id} className={wrap}><H>{s.title}</H><div className="mt-6 divide-y border-y">{list.map((r) => <details key={r.id} className="py-4"><summary className="cursor-pointer font-medium">{r.title}</summary><p className="mt-2 text-muted-foreground">{r.data.answer}</p></details>)}</div></section> : null; }
  if (s.type === "testimonials") { const list = recs("testimonial"); return list.length ? <section id={s.id} className="bg-muted/50"><div className={wrap}><H>{s.title}</H><div className="mt-6 grid gap-4 md:grid-cols-3">{list.map((r) => <figure key={r.id} className="rounded-2xl border bg-card p-6"><blockquote className="text-muted-foreground">« {r.data.quote} »</blockquote><figcaption className="mt-4 text-sm font-semibold">{r.title}{r.data.role && <span className="font-normal text-muted-foreground"> · {r.data.role}</span>}</figcaption></figure>)}</div></div></section> : null; }
  if (s.type === "articles") { const list = recs("article").filter((r) => r.status === "publié"); return list.length ? <section id={s.id} className={wrap}><H>{s.title}</H><div className="mt-6 grid gap-4 md:grid-cols-2">{list.map((r) => <article key={r.id} className="rounded-2xl border bg-card p-6"><h3 className="text-xl font-semibold">{r.title}</h3><p className="mt-2 whitespace-pre-line text-muted-foreground">{r.data.body}</p></article>)}</div></section> : null; }
  if (s.type === "request") return <section id={s.id} className={wrap}><H>{s.title}</H><RequestForm slug={site.tenant.slug} sector={site.tenant.sector} /></section>;
  return null;
}

function RequestForm({ slug, sector }: { slug: string; sector: string }) {
  const kind = sector === "clinic" ? "appointment" : sector === "hotel" ? "booking" : "lead";
  const withDate = kind !== "lead";
  const [f, setF] = useState({ name: "", phone: "", email: "", message: "", date: "" });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2 || f.phone.replace(/\D/g, "").length < 6) return toast.error("Nom et téléphone obligatoires.");
    setBusy(true);
    const { error } = await db.rpc("submit_request", { p_slug: slug, p_kind: kind, p_name: f.name.trim(), p_phone: f.phone.trim(), p_email: f.email.trim(), p_message: f.message.trim(), p_date: f.date ? new Date(f.date).toISOString() : null });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setSent(true);
  }
  if (sent) return <p className="mt-6 rounded-2xl border bg-card p-6 font-medium">Merci ! Votre demande a bien été envoyée. Nous vous recontactons rapidement.</p>;
  return (
    <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="space-y-1.5"><Label>Nom complet *</Label><Input maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="space-y-1.5"><Label>Téléphone *</Label><Input type="tel" maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      <div className="space-y-1.5"><Label>Email</Label><Input type="email" maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      {withDate && <div className="space-y-1.5"><Label>{kind === "booking" ? "Date d'arrivée" : "Date souhaitée"}</Label><Input type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>}
      <div className="space-y-1.5 sm:col-span-2"><Label>Message</Label><Textarea maxLength={2000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></div>
      <Button type="submit" disabled={busy} className="bg-site text-on-site sm:col-span-2 sm:w-fit">{busy ? "Envoi…" : "Envoyer la demande"}</Button>
    </form>
  );
}

function ReservationForm({ slug }: { slug: string }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", party: 2, date: "", notes: "" });
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await db.rpc("create_reservation", { p_slug: slug, p_name: f.name, p_phone: f.phone, p_email: f.email, p_party: f.party, p_starts: new Date(f.date).toISOString(), p_notes: f.notes });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setOk(true);
  }
  if (ok) return <p className="mt-6 rounded-xl border bg-card p-6">Merci ! Votre demande de réservation est enregistrée. Le restaurant vous confirmera rapidement.</p>;
  return (
    <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-2">
      <Input required placeholder="Nom" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <Input required placeholder="Téléphone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <Input type="email" placeholder="Email (optionnel)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <Input required type="number" min={1} max={50} value={f.party} onChange={(e) => setF({ ...f, party: Number(e.target.value) })} />
      <Input required type="datetime-local" className="sm:col-span-2" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
      <Textarea placeholder="Précisions (anniversaire, allergies…)" className="sm:col-span-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      <button disabled={busy} className="rounded-full bg-site px-6 py-3 font-semibold text-on-site sm:col-span-2">Réserver</button>
    </form>
  );
}

function Reviews({ site }: { site: PublicSite }) {
  const [f, setF] = useState({ author: "", rating: 5, comment: "" });
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await db.rpc("submit_review", { p_slug: site.tenant.slug, p_author: f.author, p_rating: f.rating, p_comment: f.comment });
    if (error) return toast.error(friendlyError(error));
    setSent(true);
  }
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-3">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
        {site.reviews.length === 0 && <p className="text-muted-foreground">Soyez le premier à laisser un avis.</p>}
        {site.reviews.map((r, i) => (
          <figure key={i} className="rounded-2xl border bg-card p-5">
            <div className="flex text-site">{Array.from({ length: r.rating }).map((_, k) => <Star key={k} className="h-4 w-4 fill-current" />)}</div>
            <blockquote className="mt-2 text-sm">{r.comment}</blockquote>
            <figcaption className="mt-3 text-xs font-semibold text-muted-foreground">{r.author}</figcaption>
          </figure>
        ))}
      </div>
      {sent ? <p className="rounded-2xl border bg-card p-5 text-sm">Merci pour votre avis ! Il sera publié après validation.</p> : (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border bg-card p-5">
          <p className="font-semibold">Laisser un avis</p>
          <Input required placeholder="Votre prénom" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
          <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} onClick={() => setF({ ...f, rating: n })} aria-label={`${n} étoiles`}><Star className={`h-6 w-6 text-site ${n <= f.rating ? "fill-current" : ""}`} /></button>)}</div>
          <Textarea placeholder="Votre expérience" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
          <button className="w-full rounded-full bg-site px-4 py-2 font-semibold text-on-site">Envoyer</button>
        </form>
      )}
    </div>
  );
}

function Checkout({ site, cart, setCart, onClose, money, table }: { site: PublicSite; cart: Cart; setCart: (c: Cart) => void; onClose: () => void; money: (n: number) => string; table?: string }) {
  const { tenant } = site;
  const navigate = useNavigate();
  const types = useMemo(() => [table ? "dine_in" : null, tenant.accepts_delivery && site.zones.length ? "delivery" : null, tenant.accepts_takeaway ? "takeaway" : null].filter(Boolean) as string[], [table, tenant, site.zones]);
  const [type, setType] = useState(types[0] ?? "takeaway");
  const [f, setF] = useState({ name: "", phone: "", email: "", address: "", notes: "", promo: "", zone: site.zones[0]?.id ?? "" });
  const [loc, setLoc] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const lines = site.items.filter((i) => cart[i.id] > 0);
  const sub = lines.reduce((s, i) => s + Number(i.price) * cart[i.id], 0);
  const zone = site.zones.find((z) => z.id === f.zone);
  const fee = type === "delivery" ? Number(zone?.fee ?? 0) : 0;

  const [locating, setLocating] = useState(false);
  function locate() {
    if (!navigator.geolocation) return toast.error("Votre appareil ne permet pas la localisation.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async (p) => {
      const ll: [number, number] = [p.coords.latitude, p.coords.longitude];
      setLoc(ll);
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${ll[0]}&lon=${ll[1]}&accept-language=fr`);
        const j = (await r.json()) as { display_name?: string };
        if (j.display_name) setF((v) => ({ ...v, address: j.display_name! }));
        toast.success("Adresse remplie automatiquement");
      } catch { toast.success("Position enregistrée, complétez l'adresse"); }
      setLocating(false);
    }, () => { setLocating(false); toast.error("Autorisez la localisation pour remplir l'adresse."); }, { enableHighAccuracy: true, timeout: 15000 });
  }
  const step = !lines.length ? 0 : !(f.name && f.phone) ? 1 : type === "delivery" && !f.address ? 2 : 3;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!lines.length) return toast.error("Votre panier est vide.");
    setBusy(true);
    const { data, error } = await db.rpc("place_order", {
      p_slug: tenant.slug, p_type: type, p_name: f.name, p_phone: f.phone, p_email: f.email, p_address: type === "delivery" ? f.address : "",
      p_lat: loc?.[0] ?? null, p_lng: loc?.[1] ?? null, p_zone: type === "delivery" ? f.zone : null, p_table: type === "dine_in" ? table ?? "" : "",
      p_notes: f.notes, p_items: lines.map((i) => ({ item_id: i.id, qty: cart[i.id] })), p_promo: f.promo,
    });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    setCart({});
    const token = (data as { tracking_token: string }).tracking_token;
    sendOrderConfirmation({ data: { token, origin: window.location.origin } }).catch(() => undefined);
    navigate({ to: "/track/$token", params: { token } });
  }
  const label: Record<string, string> = { dine_in: "Sur place", delivery: "Livraison", takeaway: "À emporter" };

  return (
    <div className="fixed inset-0 z-50">
      <button className="absolute inset-0 bg-foreground/40" onClick={onClose} aria-label="Fermer" />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-background">
        <div className="flex items-center justify-between border-b p-4"><p className="text-lg font-semibold">Votre commande</p><button onClick={onClose} aria-label="Fermer"><X className="h-5 w-5" /></button></div>
        <ol className="flex items-center gap-2 border-b px-4 py-3 text-[11px]">
          {["Panier", "Coordonnées", "Adresse", "Validation"].map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-all duration-500 ${i <= step ? "scale-110 border-site bg-site text-on-site" : "text-muted-foreground"}`}>{i + 1}</span>
              <span className={`hidden truncate sm:inline ${i <= step ? "font-semibold" : "text-muted-foreground"}`}>{s}</span>
              {i < 3 && <span className="h-0.5 flex-1 overflow-hidden rounded bg-muted"><span className="block h-full bg-site transition-all duration-700" style={{ width: i < step ? "100%" : "0%" }} /></span>}
            </li>
          ))}
        </ol>
        <form onSubmit={submit} className="flex-1 space-y-4 overflow-y-auto p-4">
          {lines.length === 0 && <p className="text-muted-foreground">Ajoutez des plats depuis la carte.</p>}
          <div className="rounded-xl border p-3 text-xs text-muted-foreground"><p className="font-semibold text-foreground">Moyens de paiement acceptés</p>
            <p className="mt-1">{(tenant.payment_methods ?? ["cash"]).map((m) => ({ cash: "Espèces / sur place", mobile_money: "Mobile Money", card: "Carte (en ligne bientôt)", transfer: "Virement" } as Record<string, string>)[m] ?? m).join(" · ")}</p>
            {tenant.mobile_money_number && (tenant.payment_methods ?? []).includes("mobile_money") && <p className="mt-1">Mobile Money : {tenant.mobile_money_number}</p>}
            {tenant.bank_details && (tenant.payment_methods ?? []).includes("transfer") && <p className="mt-1">Virement : {tenant.bank_details}</p>}</div>
          <ul className="divide-y">{lines.map((i) => <li key={i.id} className="flex justify-between py-2 text-sm"><span>{cart[i.id]} × {i.name}</span><span>{money(Number(i.price) * cart[i.id])}</span></li>)}</ul>
          {lines.length > 0 && <>
            <div className="flex gap-2">{types.map((t) => <button type="button" key={t} onClick={() => setType(t)} className={`flex-1 rounded-full border px-3 py-2 text-sm font-medium ${type === t ? "border-site bg-site text-on-site" : ""}`}>{label[t]}</button>)}</div>
            <div className="space-y-1.5"><Label>Nom</Label><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Téléphone</Label><Input required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            {type === "delivery" && <>
              <div className="space-y-1.5"><Label>Zone</Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}>{site.zones.map((z) => <option key={z.id} value={z.id}>{z.name} · {money(Number(z.fee))} (min {money(Number(z.min_order))})</option>)}</select></div>
              <Button type="button" variant="outline" className="w-full" onClick={locate} disabled={locating}><LocateFixed className={`mr-2 h-4 w-4 ${locating ? "animate-spin" : ""}`} />{locating ? "Localisation…" : loc ? "Position partagée — actualiser" : "Partager ma position (remplit l'adresse)"}</Button>
              <div className="space-y-1.5"><Label>Adresse de livraison</Label><Input required placeholder="Quartier, rue, repère" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
            </>}
            <div className="space-y-1.5"><Label>Code promo</Label><Input value={f.promo} onChange={(e) => setF({ ...f, promo: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Note</Label><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
            <div className="space-y-1 border-t pt-3 text-sm">
              <p className="flex justify-between"><span>Sous-total</span><span>{money(sub)}</span></p>
              {fee > 0 && <p className="flex justify-between"><span>Livraison</span><span>{money(fee)}</span></p>}
              <p className="flex justify-between text-base font-semibold"><span>Total estimé</span><span>{money(sub + fee)}</span></p>
              <p className="text-xs text-muted-foreground">Paiement à la livraison ou au comptoir. Réduction appliquée à la validation.</p>
            </div>
            <button disabled={busy} className="w-full rounded-full bg-site px-4 py-3 font-semibold text-on-site">{busy ? "Envoi…" : "Valider la commande"}</button>
          </>}
        </form>
      </aside>
    </div>
  );
}
