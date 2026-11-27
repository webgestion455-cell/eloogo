import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, Eye, EyeOff } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatDateTime } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { SECTION_LABELS, sectionDefaultBody, templatesFor, type SiteContent } from "@/modules/sites/templates";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageField } from "@/components/forms/ImageField";
import { MultiImageField } from "@/components/forms/MultiImageField";
import { createMediaPreviewUrls } from "@/lib/media.functions";
import { useServerFn } from "@tanstack/react-start";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/app/$slug/site")({
  head: () => ({ meta: [{ title: "Site public — ElooGo" }, { name: "description", content: "Éditeur du site public." }, { property: "og:title", content: "Site public — ElooGo" }, { property: "og:description", content: "Éditeur du site." }] }),
  component: SiteEditor,
});

function mediaPath(value: string, tenantId?: string) {
  const prefix = "/api/public/media/";
  if (value.startsWith(prefix)) return value.slice(prefix.length);
  // Older uploads stored the private bucket path directly in site content.
  if (tenantId && value.startsWith(tenantId + "/")) return value;
  return undefined;
}

function SiteEditor() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const resolveGalleryPreviews = useServerFn(createMediaPreviewUrls);
  const [galleryPreviews, setGalleryPreviews] = useState<Record<string, string>>({});
  const [selectedGalleryImage, setSelectedGalleryImage] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["site", tenant.id],
    queryFn: async () => {
      const [s, v] = await Promise.all([
        db.from("sites").select("*").eq("tenant_id", tenant.id).single(),
        db.from("site_versions").select("id, created_at").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(10),
      ]);
      return { site: s.data as { template: string; draft: SiteContent; published_at: string; draft_updated_at: string }, versions: v.data ?? [] };
    },
  });
  const [c, setC] = useState<SiteContent | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [frame, setFrame] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    const paths = [...new Set([...(c?.gallery ?? []), ...(c?.videos ?? [])].map((value) => mediaPath(value, tenant.id)).filter((path): path is string => Boolean(path)))];
    if (!paths.length) {
      setGalleryPreviews({});
      return;
    }
    let active = true;
    void resolveGalleryPreviews({ data: { tenantId: tenant.id, paths } })
      .then((result) => { if (active) setGalleryPreviews(result.urls); })
      .catch((error) => {
        console.error("Impossible de charger les aperçus de la galerie :", error);
        if (active) setGalleryPreviews({});
      });
    return () => { active = false; };
  }, [tenant.id, c?.gallery, c?.videos, resolveGalleryPreviews]);

  useEffect(() => {
    if (data && !c) {
      setC(data.site.draft);
      setSelectedTemplate(data.site.template);
    }
  }, [data, c]);
  // Autosave the draft with debounce. The public site only changes on explicit publish.
  useEffect(() => {
    if (!c) return;
    if (first.current) { first.current = false; return; }
    setSaving("saving");
    const t = setTimeout(async () => {
      const { error } = await db.from("sites").update({ draft: c, ...(selectedTemplate ? { template: selectedTemplate } : {}), draft_updated_at: new Date().toISOString() }).eq("tenant_id", tenant.id);
      if (error) { toast.error(friendlyError(error)); setSaving("idle"); } else setSaving("saved");
    }, 800);
    return () => clearTimeout(t);
  }, [c, selectedTemplate, tenant.id]);

  if (!can("site.edit")) return <Forbidden />;
  if (!c) return <p className="text-muted-foreground">Chargement…</p>;
  const up = <K extends keyof SiteContent>(k: K, v: Partial<SiteContent[K]>) => setC({ ...c, [k]: { ...(c[k] as object), ...v } });

  async function publish() {
    const { error } = await db.rpc("publish_site", { p_tenant: tenant.id });
    if (error) return toast.error(friendlyError(error));
    toast.success("Site publié !"); setFrame((f) => f + 1); qc.invalidateQueries({ queryKey: ["site", tenant.id] });
  }
  async function restore(id: string) {
    if (!confirm("Remplacer le brouillon par cette version ?")) return;
    const { error } = await db.rpc("restore_site_version", { p_version: id });
    if (error) return toast.error(friendlyError(error));
    first.current = true; setC(null); qc.invalidateQueries({ queryKey: ["site", tenant.id] });
  }
  function move(i: number, d: number) {
    const s = [...c!.sections]; const j = i + d; if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]]; setC({ ...c!, sections: s });
  }

  return (
    <>
      <PageHeader title="Site public" desc={`Brouillon ${saving === "saving" ? "· enregistrement…" : saving === "saved" ? "· enregistré" : ""} — dernière publication : ${data?.site.published_at ? formatDateTime(data.site.published_at) : "jamais"}`}
        actions={<>
          <Button variant="outline" asChild><a href={`/s/${tenant.slug}`} target="_blank" rel="noreferrer">Voir le site</a></Button>
          <Button variant="outline" asChild><a href={`/s/${tenant.slug}?preview=draft`} target="_blank" rel="noreferrer">Aperçu brouillon</a></Button>
          {can("site.publish") && <Button onClick={publish}>Publier</Button>}
        </>} />
      <details className="mb-4 overflow-hidden rounded-xl border bg-card xl:hidden"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Aperçu du brouillon</summary><iframe title="Aperçu du site public" src={`/s/${tenant.slug}?preview=draft`} className="h-[55svh] min-h-[320px] w-full border-t bg-background" /></details>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Tabs defaultValue="content" className="min-w-0">
          <TabsList className="flex w-full flex-wrap justify-start"><TabsTrigger value="content">Contenu</TabsTrigger><TabsTrigger value="sections">Sections</TabsTrigger><TabsTrigger value="style">Style</TabsTrigger><TabsTrigger value="contact">Coordonnées</TabsTrigger><TabsTrigger value="seo">SEO</TabsTrigger><TabsTrigger value="versions">Versions</TabsTrigger></TabsList>
          <div className="mt-4 rounded-xl border bg-card p-5 shadow-soft">
            <TabsContent value="content" className="space-y-3">
              <F label="Nom affiché" v={c.brand.name} on={(v) => up("brand", { name: v })} />
              <F label="Slogan" v={c.brand.tagline} on={(v) => up("brand", { tagline: v })} />
              <ImageField label="Logo" hint="Carré de préférence, fond transparent idéal." tenantId={tenant.id} value={c.brand.logoUrl ?? ""} onChange={(v) => up("brand", { logoUrl: v })} />
              <F label="Titre principal" v={c.hero.title} on={(v) => up("hero", { title: v })} />
              <F label="Sous-titre" v={c.hero.subtitle} on={(v) => up("hero", { subtitle: v })} area />
              <F label="Texte du bouton" v={c.hero.ctaLabel} on={(v) => up("hero", { ctaLabel: v })} />
              <ImageField label="Image principale" hint="Grande image en haut de votre site (format paysage)." tenantId={tenant.id} value={c.hero.image ?? ""} onChange={(v) => up("hero", { image: v })} />
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><Label>Galerie photos du site</Label><p className="mt-1 text-xs text-muted-foreground">{c.gallery.length}/100 images · les visiteurs pourront toutes les parcourir avec une pagination adaptée.</p></div>
                </div>
                {c.gallery.length < 100 ? <MultiImageField basePath={tenant.id} maxFiles={100 - c.gallery.length} label="Choisir plusieurs photos en une seule fois" onUploaded={(urls) => setC({ ...c, gallery: [...c.gallery, ...urls].slice(0, 100) })} /> : <p className="rounded-lg border p-3 text-sm text-muted-foreground">La galerie contient déjà 100 images. Retirez-en une pour en ajouter d’autres.</p>}
                {c.gallery.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{c.gallery.map((g, i) => <div key={g + i} className="relative overflow-hidden rounded-xl border">
                  {(() => {
                    const path = mediaPath(g, tenant.id);
                    const preview = path ? galleryPreviews[path] : g;
                    return preview ? (
                      <button type="button" onClick={() => setSelectedGalleryImage(preview)} aria-label={`Agrandir la photo ${i + 1}`}
                        className="block aspect-square w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <img src={preview} alt={`Photo ${i + 1}`} className="h-full w-full object-cover transition duration-200 hover:scale-[1.03]" />
                      </button>
                    ) : <div className="aspect-square w-full animate-pulse bg-muted" aria-label="Chargement de l’aperçu" />;
                  })()}
                  <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 py-0.5 text-[10px]">{i + 1}</span>
                  <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setC({ ...c, gallery: c.gallery.filter((_, k) => k !== i) })} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-background/95 text-sm shadow">×</button>
                </div>)}</div>}
                {selectedGalleryImage && (
                  <div role="dialog" aria-modal="true" aria-label="Aperçu de la photo"
                    onClick={() => setSelectedGalleryImage(null)}
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-3 sm:p-8">
                    <button type="button" onClick={() => setSelectedGalleryImage(null)} aria-label="Fermer l’aperçu"
                      className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25">×</button>
                    <img src={selectedGalleryImage} alt="Photo agrandie" onClick={(event) => event.stopPropagation()}
                      className="max-h-[88svh] max-w-[94vw] object-contain" />
                  </div>
                )}
              </div>
              <div className="space-y-3 rounded-xl border p-3">
                <div>
                  <Label>Vidéos du site public</Label>
                  <p className="mt-1 text-xs text-muted-foreground">Ajoutez jusqu’à 20 vidéos. Après l’envoi, cliquez sur « Publier » pour les rendre visibles sur le site public.</p>
                </div>
                {(c.videos ?? []).map((video, i) => {
                  const path = mediaPath(video, tenant.id);
                  const preview = path ? galleryPreviews[path] : video;
                  return (
                    <div key={video || i} className="min-w-0 rounded-xl border bg-muted/20 p-3 sm:p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">Vidéo {i + 1}</span>
                        <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-label={`Retirer la vidéo ${i + 1}`} onClick={() => setC({ ...c, videos: (c.videos ?? []).filter((_, index) => index !== i) })}>Retirer</Button>
                      </div>
                      {preview ? <video src={preview} controls playsInline preload="metadata" className="mb-3 aspect-video max-h-80 w-full rounded-lg bg-black object-contain" aria-label={`Aperçu vidéo ${i + 1}`} /> : <div className="mb-3 grid aspect-video w-full place-items-center rounded-lg bg-muted text-sm text-muted-foreground">Chargement de l’aperçu vidéo…</div>}
                      <ImageField
                        label="Fichier vidéo"
                        hint="Les formats vidéo courants sont acceptés. Le fichier original est conservé ; MP4 H.264/AAC offre la meilleure compatibilité. Après l’envoi, publiez le site pour afficher la vidéo aux visiteurs."
                        tenantId={tenant.id}
                        value={video}
                        allowVideo
                        onChange={(v) => setC({ ...c, videos: (c.videos ?? []).map((item, index) => index === i ? v : item) })}
                      />
                    </div>
                  );
                })}
                {(c.videos ?? []).length < 20 && (
                  <Button type="button" variant="outline" className="w-full" onClick={() => setC({ ...c, videos: [...(c.videos ?? []), ""] })}>
                    Ajouter une vidéo
                  </Button>
                )}
              </div>
              <F label="Pied de page" v={c.footer.text} on={(v) => up("footer", { text: v })} />
            </TabsContent>
            <TabsContent value="sections" className="space-y-3">
              {c.sections.map((s, i) => (
                <div key={s.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase text-muted-foreground">{SECTION_LABELS[s.type]}</span>
                    <span className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setC({ ...c, sections: c.sections.map((x) => x.id === s.id ? { ...x, visible: !x.visible } : x) })} aria-label="Afficher/masquer">{s.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</Button>
                    </span>
                  </div>
                  <Label className="mt-2 block">Titre de la page / section</Label>
                  <Input className="mt-1" value={s.title} onChange={(e) => setC({ ...c, sections: c.sections.map((x) => x.id === s.id ? { ...x, title: e.target.value } : x) })} />
                  <Label className="mt-3 block">Texte de présentation</Label>
                  <Textarea className="mt-1 min-h-24" placeholder="Présentez cette page, vos engagements, vos offres ou les informations utiles aux visiteurs…" value={s.body ?? sectionDefaultBody(tenant.sector, s.type)} onChange={(e) => setC({ ...c, sections: c.sections.map((x) => x.id === s.id ? { ...x, body: e.target.value } : x) })} />
                  <div className="mt-3"><ImageField label="Image d’ambiance / de couverture de cette page" hint="Facultatif. L’image sera affichée en couverture derrière le titre de la section." tenantId={tenant.id} value={s.image ?? ""} onChange={(v) => setC({ ...c, sections: c.sections.map((x) => x.id === s.id ? { ...x, image: v } : x) })} /></div>
                </div>
              ))}
            </TabsContent>
            <TabsContent value="style" className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Modèles visuels professionnels</Label>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {templatesFor(tenant.sector).map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => {
                        setSelectedTemplate(template.id);
                        setC({ ...c, theme: { ...template.theme } });
                      }}
                      aria-pressed={selectedTemplate === template.id}
                      className={`rounded-xl border p-3 text-left transition hover:border-primary/60 hover:shadow-sm ${selectedTemplate === template.id ? "border-primary bg-muted/50 ring-2 ring-primary/20" : "border-border"}`}
                    >
                      <span className="mb-3 flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full border" style={{ backgroundColor: template.theme.primary }} />
                        <span className="h-5 w-5 rounded-full border" style={{ backgroundColor: template.theme.accent }} />
                        <span className="ml-auto text-xs font-medium text-muted-foreground">{selectedTemplate === template.id ? "Sélectionné" : "Appliquer"}</span>
                      </span>
                      <span className="block text-sm font-semibold">{template.name}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{template.desc}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Le changement reste dans le brouillon. Il devient public uniquement après avoir cliqué sur « Publier ».</p>
              </div>
              <div className="space-y-1.5"><Label>Couleur principale</Label><Input type="color" className="h-10 p-1" value={c.theme.primary} onChange={(e) => { setSelectedTemplate(""); up("theme", { primary: e.target.value }); }} /></div>
              <div className="space-y-1.5"><Label>Couleur d'accent</Label><Input type="color" className="h-10 p-1" value={c.theme.accent} onChange={(e) => { setSelectedTemplate(""); up("theme", { accent: e.target.value }); }} /></div>
              <div className="space-y-1.5"><Label>Typographie</Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={c.theme.font} onChange={(e) => { setSelectedTemplate(""); up("theme", { font: e.target.value as "serif" | "sans" }); }}><option value="serif">Élégante (serif)</option><option value="sans">Moderne (sans-serif)</option></select></div>
              <div className="space-y-1.5"><Label>Style</Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={c.theme.style} onChange={(e) => { setSelectedTemplate(""); up("theme", { style: e.target.value as "classic" | "modern" }); }}><option value="classic">Classique</option><option value="modern">Moderne</option></select></div>
            </TabsContent>
            <TabsContent value="contact" className="space-y-3">
              <F label="Téléphone" v={c.contact.phone ?? ""} on={(v) => up("contact", { phone: v })} />
              <F label="Email" v={c.contact.email ?? ""} on={(v) => up("contact", { email: v })} />
              <F label="Adresse" v={c.contact.address ?? ""} on={(v) => up("contact", { address: v })} />
              <F label="Horaires" v={c.contact.hours ?? ""} on={(v) => up("contact", { hours: v })} />
              <F label="Instagram (URL)" v={c.social.instagram ?? ""} on={(v) => up("social", { instagram: v })} />
              <F label="Facebook (URL)" v={c.social.facebook ?? ""} on={(v) => up("social", { facebook: v })} />
              <F label="WhatsApp (numéro)" v={c.social.whatsapp ?? ""} on={(v) => up("social", { whatsapp: v })} />
            </TabsContent>
            <TabsContent value="seo" className="space-y-3">
              <F label={`Titre (${c.seo.title.length}/60)`} v={c.seo.title} on={(v) => up("seo", { title: v })} />
              <F label={`Description (${c.seo.description.length}/160)`} v={c.seo.description} on={(v) => up("seo", { description: v })} area />
              <F label="Image de partage (URL https)" v={c.seo.ogImage ?? ""} on={(v) => up("seo", { ogImage: v })} />
              <div className="rounded-lg border bg-background p-3 text-sm"><p className="text-primary">{c.seo.title}</p><p className="text-xs text-success">{typeof window !== "undefined" ? window.location.host : ""}/s/{tenant.slug}</p><p className="text-xs text-muted-foreground">{c.seo.description}</p></div>
              <p className="text-xs text-muted-foreground">Sitemap, robots.txt, URL canonique et données structurées Restaurant sont générés automatiquement.</p>
            </TabsContent>
            <TabsContent value="versions" className="space-y-2 text-sm">
              {data?.versions.map((v) => <div key={v.id} className="flex items-center justify-between rounded-lg border p-2"><span>{formatDateTime(v.created_at)}</span><Button size="sm" variant="outline" onClick={() => restore(v.id)}>Restaurer en brouillon</Button></div>)}
            </TabsContent>
          </div>
        </Tabs>
        <div className="sticky top-4 hidden min-w-0 self-start xl:block">
          <p className="mb-2 text-sm font-medium text-muted-foreground">Aperçu du brouillon</p>
          <iframe key={frame + (saving === "saved" ? 1 : 0)} title="Aperçu du site public" src={`/s/${tenant.slug}?preview=draft`} className="h-[calc(100svh-9rem)] min-h-[520px] w-full rounded-xl border bg-background" />
        </div>
      </div>
    </>
  );
}

function F({ label, v, on, area }: { label: string; v: string; on: (v: string) => void; area?: boolean }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{area ? <Textarea value={v} onChange={(e) => on(e.target.value)} /> : <Input value={v} onChange={(e) => on(e.target.value)} />}</div>;
}
