import { createFileRoute } from "@tanstack/react-router";
import { Download, Smartphone, ShieldCheck, AlertTriangle } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

const APK_URL = "https://github.com/webgestion455-cell/eloogo/releases/download/mobile-test-latest/eloogo-mobile-test.apk";
const RELEASE_URL = "https://github.com/webgestion455-cell/eloogo/releases/tag/mobile-test-latest";

export const Route = createFileRoute("/telecharger-mobile")({
  head: () => ({
    meta: [
      { title: "Télécharger ElooGo Mobile — accès anticipé" },
      { name: "description", content: "Découvrez la version d’évaluation Android d’ElooGo et ses fonctionnalités mobiles." },
      { property: "og:title", content: "Télécharger ElooGo Mobile" },
      { property: "og:description", content: "Découvrez ElooGo Mobile dans le cadre de son accès anticipé." },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/telecharger-mobile" }],
  }),
  component: Page,
});

function Page() {
  return (
    <MarketingLayout>
      <PageHero
        eyebrow="ElooGo Mobile · Android"
        title="Emportez votre espace ElooGo avec vous."
        text="Découvrez la version d’évaluation Android et accédez à votre espace professionnel, à vos dossiers et au support."
      />
      <section className="mx-auto grid max-w-5xl gap-5 px-5 pb-20 md:grid-cols-[1.2fr_0.8fr]">
        <Reveal className="rounded-3xl border bg-card p-7 sm:p-9">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Smartphone className="h-6 w-6" />
          </div>
          <h2 className="mt-5 text-2xl font-semibold">Application Android — accès anticipé</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Cette version est proposée dans le cadre d’un accès anticipé. Elle n’est pas encore publiée sur Google Play et n’est pas destinée aux opérations de production.
          </p>
          <a
            href={APK_URL}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            <Download className="h-4 w-4" />
            Télécharger l’application d’évaluation
          </a>
          <a href={RELEASE_URL} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-medium transition hover:bg-muted">
            Voir les notes de version
          </a>
          <p className="mt-4 break-all text-xs text-muted-foreground">
            Si GitHub vous demande une connexion, utilisez le compte qui a accès au dépôt privé ElooGo. Si le fichier n’est pas encore accessible, la publication de cette version est peut-être en cours. Réessayez ultérieurement.
          </p>
        </Reveal>
        <div className="space-y-5">
          <Reveal className="rounded-3xl border p-6">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <h3 className="mt-4 font-semibold">Avant de commencer</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Utilisez un compte de test. N'y saisissez pas de données réelles ou confidentielles. Vérifiez vos droits et les espaces auxquels vous êtes autorisé à accéder.
            </p>
          </Reveal>
          <Reveal className="rounded-3xl border p-6">
            <AlertTriangle className="h-6 w-6 text-amber-600" />
            <h3 className="mt-4 font-semibold">Installation Android</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Android peut demander l'autorisation d'installer une application téléchargée depuis le navigateur. N'accordez cette autorisation que si vous souhaitez installer cet APK de test. Vous pourrez la désactiver après l'installation.
            </p>
          </Reveal>
        </div>
      </section>
    </MarketingLayout>
  );
}
