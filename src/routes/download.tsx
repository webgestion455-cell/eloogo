import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Smartphone, ShieldCheck, AlertTriangle, Package } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

type ReleaseFile = { url: string; sizeBytes: number };
type ReleaseManifest = {
  version: string;
  build: number;
  publishedAt: string;
  minAndroid: string;
  apk: ReleaseFile;
  aab?: ReleaseFile;
};

const MANIFEST_URL = "https://downloads.eloogo.app/latest.json";
const DOWNLOAD_ORIGIN = "https://downloads.eloogo.app";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: "Télécharger ElooGo Mobile — application Android officielle" },
      { name: "description", content: "Téléchargez l'application Android officielle ElooGo et retrouvez vos espaces professionnels sur votre téléphone." },
      { property: "og:title", content: "Télécharger ElooGo Mobile" },
      { property: "og:description", content: "L'application Android officielle ElooGo." },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/download" }],
  }),
  component: DownloadPage,
});

function safeReleaseUrl(value?: string) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.origin === DOWNLOAD_ORIGIN || (url.origin === "https://expo.dev" && url.pathname.startsWith("/artifacts/eas/"))) ? url.href : "";
  } catch {
    return "";
  }
}

function formatSize(bytes?: number) {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "—";
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
    : `${Math.ceil(bytes / 1024)} Ko`;
}

function DownloadPage() {
  const [release, setRelease] = useState<ReleaseManifest | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(MANIFEST_URL, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("release_unavailable");
        return response.json() as Promise<ReleaseManifest>;
      })
      .then((value) => {
        if (active && safeReleaseUrl(value.apk?.url)) setRelease(value);
      })
      .catch(() => {
        if (active) setRelease(null);
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => { active = false; };
  }, []);

  const apkUrl = safeReleaseUrl(release?.apk?.url);
  const aabUrl = safeReleaseUrl(release?.aab?.url);
  const published = release?.publishedAt
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(release.publishedAt))
    : "À confirmer";

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="ElooGo Mobile · Android"
        title="Votre espace professionnel, partout avec vous."
        text="Installez l'application Android officielle ElooGo et retrouvez vos espaces, vos dossiers, vos conversations et vos notifications depuis votre téléphone."
      />
      <section className="mx-auto grid max-w-5xl gap-5 px-5 pb-20 md:grid-cols-[1.2fr_0.8fr]">
        <Reveal className="rounded-3xl border bg-card p-7 sm:p-9">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Smartphone className="h-6 w-6" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">Version stable Android</p>
          <h2 className="mt-2 text-2xl font-semibold">ElooGo Mobile</h2>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span>Version {release?.version ?? "En préparation"}</span>
            {release?.build ? <span>Build {release.build}</span> : null}
            <span>{release ? formatSize(release.apk.sizeBytes) : "Taille à confirmer"}</span>
            <span>Publié le {published}</span>
          </div>
          {apkUrl ? (
            <a href={apkUrl} download className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
              <Download className="h-4 w-4" /> Télécharger l'APK Android
            </a>
          ) : (
            <div className="mt-7 rounded-xl border border-dashed p-4 text-sm text-muted-foreground" role="status">
              {checked ? "La prochaine version stable sera disponible ici dès sa validation finale." : "Vérification de la dernière version stable…"}
            </div>
          )}
          {aabUrl ? (
            <a href={aabUrl} download className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-medium transition hover:bg-muted">
              <Package className="h-4 w-4" /> Archive AAB pour Google Play · {formatSize(release?.aab?.sizeBytes)}
            </a>
          ) : null}
          <div className="mt-6 grid gap-2 rounded-xl bg-muted/40 p-4 text-xs text-muted-foreground sm:grid-cols-2">
            <span>Compatibilité Android</span><strong className="text-foreground">{release?.minAndroid ?? "Android 7.0 et supérieur"}</strong>
            <span>Source de téléchargement</span><strong className="text-foreground">Infrastructure officielle ElooGo</strong>
          </div>
        </Reveal>
        <div className="space-y-5">
          <Reveal className="rounded-3xl border p-6">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <h3 className="mt-4 font-semibold">Installation sécurisée</h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-muted-foreground">
              <li>Téléchargez l'APK depuis cette page officielle.</li>
              <li>Ouvrez le fichier téléchargé sur votre téléphone.</li>
              <li>Si Android le demande, autorisez temporairement l'installation depuis votre navigateur ou gestionnaire de fichiers.</li>
              <li>Installez ElooGo puis connectez-vous avec votre compte habituel.</li>
            </ol>
          </Reveal>
          <Reveal className="rounded-3xl border p-6">
            <AlertTriangle className="h-6 w-6 text-amber-600" />
            <h3 className="mt-4 font-semibold">À savoir</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              L'APK est destiné à l'installation directe sur Android. L'AAB est un format de publication Google Play et ne s'installe pas directement comme un APK. Téléchargez toujours la version proposée sur cette page.
            </p>
          </Reveal>
        </div>
      </section>
    </MarketingLayout>
  );
}
