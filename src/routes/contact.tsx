import { createFileRoute } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Vitrelo" },
      { name: "description", content: "Une question sur Vitrelo, un partenariat ou une démonstration ? Contactez l'équipe." },
      { property: "og:title", content: "Contact — Vitrelo" },
      { property: "og:description", content: "Parlons de votre projet." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Contact" title="Parlons de votre projet." text="Démonstration, partenariat, question sur un secteur : notre équipe vous répond." />
      <section className="mx-auto max-w-xl px-5">
        <Reveal className="rounded-3xl border p-8 text-center">
          <Mail className="mx-auto h-7 w-7" />
          <p className="mt-4 text-lg font-semibold">Écrivez-nous</p>
          <a href="mailto:webgestion455@gmail.com" className="mt-2 inline-block text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">webgestion455@gmail.com</a>
        </Reveal>
      </section>
    </MarketingLayout>
  );
}
