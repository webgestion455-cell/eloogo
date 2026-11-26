import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Clock3, Mail, ShieldCheck, Trash2 } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

const TITLE = "Suppression des données utilisateur — ElooGo";
const DESCRIPTION = "Découvrez comment demander la suppression définitive de votre compte ElooGo et des données associées, y compris celles liées à Google Login et Facebook Login.";
const CONTACT = "contact@eloogo.app";
const REQUEST_SUBJECT = "Demande de suppression définitive de mes données ElooGo";
const REQUEST_BODY = [
  "Bonjour l’équipe ElooGo,",
  "",
  "Je souhaite demander la suppression définitive de mon compte et de mes données personnelles.",
  "",
  "Nom complet :",
  "Adresse e-mail du compte ElooGo :",
  "Nom ou URL de mon espace ElooGo (si applicable) :",
  "Méthode de connexion : (email / Google / Facebook)",
  "Adresse e-mail utilisée avec Google ou Facebook (si différente) :",
  "Nom de l’espace ou de l’entreprise concernée :",
  "Données précises concernées (si la demande ne porte pas sur tout le compte) :",
  "Période approximative ou références utiles (sans mot de passe ni code) :",
  "Souhaitez-vous fermer tout le compte ou uniquement supprimer certaines données ?",
  "",
  "Je confirme être autorisé(e) à effectuer cette demande.",
  "Je comprends que certaines pièces comptables peuvent être conservées lorsque la loi l’impose.",
  "",
  "Merci de confirmer la réception, les éventuelles informations complémentaires nécessaires et la fin du traitement.",
].join("\n");

export const Route = createFileRoute("/data-deletion")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.eloogo.app/data-deletion" }],
  }),
  component: DataDeletionPage,
});

function DataDeletionPage() {
  const mailto = `mailto:${CONTACT}?subject=${encodeURIComponent(REQUEST_SUBJECT)}&body=${encodeURIComponent(REQUEST_BODY)}`;

  return (
    <MarketingLayout>
      <PageHero
        eyebrow="Confidentialité · Vos droits"
        title="Suppression de vos données"
        text="Vous pouvez demander à tout moment la fermeture définitive de votre compte ElooGo et l’effacement des données personnelles qui lui sont associées."
      />
      <section className="mx-auto grid max-w-6xl gap-6 px-5 pb-20 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Reveal className="rounded-2xl border bg-card p-6 md:p-8">
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Trash2 className="h-5 w-5" aria-hidden="true" /></span>
              <div>
                <h2 className="text-xl font-semibold">Comment demander la suppression</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">La procédure est gratuite et ne nécessite pas de vous reconnecter à ElooGo. Envoyez un email à notre équipe depuis l’adresse associée à votre compte, ou utilisez le bouton ci-dessous pour préparer votre demande.</p>
              </div>
            </div>
            <ol className="mt-6 space-y-5">
              {[
                ["1", "Préparez votre demande", "Indiquez votre nom complet, l’adresse e-mail du compte, le nom ou l’URL de votre espace ElooGo et votre méthode de connexion."],
                ["2", "Envoyez votre email", "Écrivez à contact@eloogo.app avec l’objet « Demande de suppression définitive de mes données ElooGo »."],
                ["3", "Vérification de sécurité", "Nous pouvons vous demander une confirmation raisonnable permettant de vérifier que vous êtes bien titulaire du compte. Ne transmettez jamais votre mot de passe, un code de connexion ou un jeton d’accès."],
                ["4", "Confirmation de clôture", "Nous vous informons par email de la prise en charge puis de la fin du traitement de votre demande."],
              ].map(([n, title, body]) => (
                <li key={n} className="flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{n}</span>
                  <div className="min-w-0"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p></div>
                </li>
              ))}
            </ol>
            <a href={mailto} className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto">
              <Mail className="h-4 w-4" aria-hidden="true" /> Envoyer une demande de suppression <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="mt-3 break-all text-xs text-muted-foreground">Adresse de contact : <a className="font-medium text-foreground underline underline-offset-4" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></span>
              <div><h2 className="text-xl font-semibold">Données concernées</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Après vérification, la suppression couvre les données personnelles associées à votre compte ElooGo, dans la mesure où aucune obligation légale n’impose leur conservation.</p></div>
            </div>
            <ul className="mt-5 space-y-3 text-sm leading-relaxed text-muted-foreground">
              {[
                "Le profil utilisateur : nom, adresse email, photo de profil et identifiants de compte.",
                "Les données de connexion et d’association OAuth utilisées pour Google Login ou Facebook Login, y compris les identifiants techniques permettant de relier le compte au fournisseur.",
                "Les préférences, informations de profil, sessions et données personnelles rattachées au compte.",
                "Les espaces, contenus et données métier dont vous êtes propriétaire, sous réserve des droits des autres membres et des obligations légales applicables.",
              ].map((item) => <li key={item} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span>{item}</span></li>)}
            </ul>
            <div className="mt-6 rounded-xl bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">Google Login et Facebook Login</p>
              <p className="mt-1">La demande concerne les informations de profil reçues par ElooGo lors de la connexion et leur association à votre compte ElooGo. Elle ne supprime pas votre compte Google ou Facebook et ne modifie pas les données détenues par Google ou Meta.</p>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li><strong className="text-foreground">Facebook :</strong> ouvrez les paramètres <a className="underline underline-offset-4" href="https://www.facebook.com/settings?tab=applications" target="_blank" rel="noreferrer">Applications et sites web</a>, sélectionnez ElooGo puis choisissez Supprimer. Envoyez également votre demande à ElooGo pour effacer les données du compte ElooGo.</li>
                <li><strong className="text-foreground">Google :</strong> ouvrez <a className="underline underline-offset-4" href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">les connexions de votre compte Google</a>, sélectionnez ElooGo et retirez l’accès. Envoyez séparément votre demande à ElooGo pour supprimer le compte et les données conservées par ElooGo.</li>
              </ul>
            </div>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Clock3 className="h-5 w-5" aria-hidden="true" /></span>
              <div><h2 className="text-xl font-semibold">Délais et conservation légale</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Nous vous confirmons la réception de votre demande et vous tenons informé(e) de son traitement. Le délai dépend de la vérification nécessaire, de la portée de la demande et des obligations légales applicables.</p></div>
            </div>
            <ul className="mt-5 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Les données actives du compte et les données personnelles supprimables sont effacées ou anonymisées au terme du traitement.</li>
              <li>Les copies techniques résiduelles sont supprimées selon les cycles de conservation et de rotation de l’infrastructure, sous réserve des contraintes techniques applicables.</li>
              <li>Les pièces comptables et transactions devant être conservées par la loi (notamment les factures) sont isolées et conservées uniquement pendant la durée légale applicable, puis supprimées.</li>
              <li>Si une demande est incomplète ou nécessite une vérification complémentaire, le délai peut être prolongé ; nous vous en expliquerons la raison.</li>
            </ul>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <h2 className="text-xl font-semibold">Données publiées par une entreprise</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Si vos informations figurent sur le site public d’une entreprise cliente ElooGo (par exemple une commande, une réservation ou un message), adressez également votre demande à cette entreprise, qui est responsable de ces données. ElooGo l’assiste en tant que prestataire technique lorsque cela est nécessaire.</p>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <h2 className="text-xl font-semibold">Ce qui est supprimé et comment le traitement est effectué</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Une fois votre identité vérifiée et la portée de la demande confirmée, ElooGo applique les opérations adaptées aux données concernées. Selon les systèmes et les obligations applicables, cela peut inclure :</p>
            <ul className="mt-5 space-y-3 text-sm leading-relaxed text-muted-foreground">
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>La désactivation de l’accès au compte et la révocation des sessions actives lorsque cela est nécessaire pour sécuriser la clôture.</span></li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>La suppression du profil et des informations personnelles de compte qui ne doivent plus être conservées.</span></li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>La suppression des associations de connexion Google ou Facebook et des identifiants OAuth stockés par ElooGo lorsqu’ils ne sont plus nécessaires.</span></li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>La suppression ou l’anonymisation des préférences et autres données personnelles rattachées au compte, selon leur finalité et les contraintes légales.</span></li>
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>La suppression des contenus que vous contrôlez, lorsque leur suppression ne porte pas atteinte aux droits d’autres utilisateurs ou à la continuité légitime d’un espace professionnel.</span></li>
            </ul>
            <div className="mt-5 rounded-xl bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">Suppression totale ou partielle</p>
              <p className="mt-1">Vous pouvez demander la fermeture complète du compte ou préciser les données que vous souhaitez faire effacer. Si une suppression isolée risque d’affecter un espace partagé, une commande, une facture ou les droits d’un autre membre, notre équipe vous indiquera les options possibles avant de procéder.</p>
            </div>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <h2 className="text-xl font-semibold">Informations à inclure dans votre demande</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Ces informations nous permettent de retrouver le bon compte sans vous demander de communiquer des éléments secrets.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                ["Identification", "Nom complet et adresse e-mail utilisée pour ouvrir le compte ElooGo."],
                ["Espace concerné", "Nom de l’entreprise, nom de l’espace ou adresse URL de l’espace ElooGo."],
                ["Connexion sociale", "Indiquez si vous utilisiez Google, Facebook ou l’adresse e-mail ; précisez l’adresse sociale si elle est différente."],
                ["Portée de la demande", "Précisez si vous souhaitez supprimer le compte entier ou certaines données identifiables."],
              ].map(([title, body]) => (
                <div key={title} className="rounded-xl border bg-card p-4">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-relaxed text-muted-foreground"><strong className="text-foreground">Important :</strong> ne joignez jamais de mot de passe, code OTP, code de récupération, cookie de session, jeton OAuth, clé API ou pièce d’identité non sollicitée. Si une vérification renforcée est réellement nécessaire, ElooGo vous expliquera séparément le moyen sécurisé à utiliser.</p>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <h2 className="text-xl font-semibold">Ce qui n’est pas supprimé automatiquement</h2>
            <ul className="mt-4 list-disc space-y-3 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Votre compte Facebook ou Google reste géré par Meta ou Google. Pour révoquer leur autorisation, utilisez les liens officiels indiqués plus haut.</li>
              <li>Les informations dont une entreprise cliente est responsable (par exemple une commande passée auprès d’un commerce) peuvent nécessiter une demande adressée directement à cette entreprise.</li>
              <li>Les documents comptables et éléments nécessaires à la défense de droits ou au respect d’une obligation légale peuvent être conservés de façon limitée et avec un accès restreint pendant la durée applicable.</li>
              <li>Les copies déjà téléchargées ou conservées indépendamment par des tiers ne peuvent pas être effacées à distance par ElooGo ; contactez également le destinataire concerné si nécessaire.</li>
            </ul>
            <p className="mt-5 text-sm leading-relaxed text-muted-foreground">Si une partie de la demande ne peut pas être exécutée immédiatement ou intégralement, nous vous indiquerons les données concernées, le motif et, lorsque cela s’applique, la durée de conservation restante.</p>
          </Reveal>

          <Reveal className="rounded-2xl border p-6 md:p-8">
            <h2 className="text-xl font-semibold">Accusé de réception et suivi</h2>
            <ol className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
              <li><strong className="text-foreground">Réception :</strong> un accusé de réception est visé sous 7 jours ouvrés à l’adresse de contact communiquée.</li>
              <li><strong className="text-foreground">Vérification :</strong> si des précisions sont nécessaires pour vérifier que vous êtes titulaire du compte, nous vous contactons sans vous demander de secret d’authentification.</li>
              <li><strong className="text-foreground">Traitement :</strong> la demande est traitée après vérification des informations nécessaires, dans les délais prévus par la réglementation applicable.</li>
              <li><strong className="text-foreground">Prolongation :</strong> si la demande est complexe, concerne plusieurs espaces ou nécessite des vérifications supplémentaires, le délai peut être prolongé. Nous vous en informons avec le motif et le calendrier estimé.</li>
              <li><strong className="text-foreground">Clôture :</strong> une confirmation vous est envoyée lorsque les opérations applicables sont terminées, avec les éventuelles exceptions de conservation légale.</li>
            </ol>
          </Reveal>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border bg-card p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Contact officiel</p>
            <a href={`mailto:${CONTACT}`} className="mt-3 block break-all text-lg font-semibold text-primary underline underline-offset-4">{CONTACT}</a>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Utilisez cette adresse pour toute demande de suppression, question ou suivi.</p>
            <a href={mailto} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Mail className="h-4 w-4" aria-hidden="true" /> Préparer mon email</a>
          </div>
          <div className="rounded-2xl border p-6">
            <p className="font-semibold">Besoin d’informations ?</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Consultez notre politique de confidentialité pour connaître les traitements, les durées de conservation et vos autres droits.</p>
            <a href="/privacy" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary underline underline-offset-4">Politique de confidentialité <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></a>
          </div>
        </aside>
      </section>
    </MarketingLayout>
  );
}
