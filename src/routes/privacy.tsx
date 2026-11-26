import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/marketing/Legal";

const T = "Politique de confidentialité — ElooGo";
const D = "Comment ElooGo collecte, utilise, protège et conserve les données des entreprises, de leurs équipes et de leurs clients.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: T }, { name: "description", content: D },
      { property: "og:title", content: T }, { property: "og:description", content: D },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/privacy" }],
  }),
  component: () => <LegalPage eyebrow="Légal" title="Politique de confidentialité" intro={D} updated="26 novembre 2026" sections={SECTIONS} />,
});

const SECTIONS: LegalSection[] = [
  { title: "Qui sommes-nous", body: [
    "ElooGo (https://eloogo.app) est une plateforme SaaS multi-entreprises qui permet à une entreprise de créer son site public, son tableau de bord, ses outils métier, son équipe et son abonnement.",
    "Pour les données de son compte et de son abonnement, ElooGo est responsable du traitement. Pour les données que chaque entreprise collecte sur son propre site (clients, élèves, patients, commandes, réservations), l'entreprise cliente est responsable du traitement et ElooGo agit comme sous-traitant, uniquement sur ses instructions.",
  ] },
  { title: "Identité de l’exploitant", body: [
    "ElooGo est le nom du service et de la plateforme. Les informations actuellement vérifiables dans le projet ne permettent pas d’établir la dénomination légale complète, la forme juridique, le numéro d’immatriculation ni l’adresse professionnelle de l’entité exploitante. Ces renseignements doivent être confirmés par l’exploitant avant validation juridique définitive. Pour toute demande relative aux données personnelles : contact@eloogo.app.",
  ] },
  { title: "Données que nous collectons", body: [
    ["Compte : nom, adresse email, mot de passe (géré par le service d’authentification et jamais affiché en clair par ElooGo), photo de profil Google si vous vous connectez avec Google.",
     "Entreprise : nom, secteur, pays, téléphone, adresse, devise, logo, contenu du site.",
     "Sécurité : appareils connectés, adresse IP, journal d'audit des actions sensibles, facteur de connexion en deux étapes.",
     "Facturation : plan, cycle, factures. Les informations de paiement sont saisies dans le parcours du prestataire lorsqu’un paiement hébergé est proposé. ElooGo conserve les références, montants, devises et statuts nécessaires au suivi, à la facturation et à la comptabilité ; les numéros complets de carte ne sont pas stockés par ElooGo.",
     "Données métier saisies par les entreprises : commandes, réservations, clients, fiches et documents.",
     "Visiteurs des sites : informations envoyées volontairement par formulaire (nom, téléphone, email, message, adresse de livraison, position si vous la partagez)."],
  ] },
  { title: "Connexion avec Google, Facebook, Instagram et TikTok", body: [
    "Si vous choisissez Google Login, Facebook Login ou une connexion sociale proposée par ElooGo, nous recevons uniquement les informations de profil autorisées par le fournisseur et nécessaires à l'identification et à la sécurisation de votre compte, notamment le nom, l'identifiant du compte, l'adresse email lorsqu'elle est fournie et l'avatar lorsqu'il est disponible.",
    "ElooGo n'accède pas à vos emails, contacts, messages privés ou fichiers personnels auprès de ces fournisseurs. Si un fournisseur ne transmet pas votre adresse email, ElooGo peut vous demander une adresse que vous contrôlez et la vérifier par code avant de finaliser la création du compte.",
    "Les connexions Google respectent la Google API Services User Data Policy, y compris les exigences d'usage limité (Limited Use). Les données de profil ne sont pas vendues ni utilisées à des fins publicitaires.",
  ] },
  { title: "Comptes sociaux et publications", body: [
    "Lorsque vous connectez une page Facebook, un compte Instagram professionnel ou un compte TikTok à l'espace de votre entreprise, ElooGo traite les identifiants de compte, les informations de profil, les autorisations accordées et les jetons techniques nécessaires à la connexion et aux actions que vous demandez. Les jetons d'accès et de renouvellement sont chiffrés avant leur stockage et ne sont pas exposés dans l'interface du navigateur.",
    "ElooGo utilise uniquement les autorisations que vous accordez au fournisseur. Selon le réseau et les permissions approuvées, elles servent à identifier le compte connecté, afficher les informations de profil utiles et préparer ou publier les contenus que vous sélectionnez.",
    "Aucune publication n'est envoyée sans votre action et votre confirmation explicite. Vous choisissez le compte, le contenu, la légende et, lorsque le réseau le permet, les paramètres de visibilité et d'interaction. ElooGo conserve un historique technique des publications et de leur état pour vous informer du résultat.",
    "Vous pouvez déconnecter un compte social depuis les paramètres de réseaux sociaux de votre espace ElooGo. La déconnexion empêche les nouvelles actions via ElooGo ; pour révoquer complètement l'accès, vous pouvez également retirer ElooGo des applications autorisées dans les paramètres du réseau concerné.",
  ] },
  { title: "Pourquoi nous les utilisons", body: [
    ["Fournir le service : créer votre espace, publier votre site, traiter commandes et réservations.",
     "Sécuriser : vérification de l'email par code, connexion en deux étapes, détection des abus, journal d'audit.",
     "Facturer et gérer l'abonnement.",
     "Envoyer les emails nécessaires au service (code de vérification, confirmations, factures) depuis no-reply@eloogo.app.",
     "Répondre à vos messages de support."],
    "Bases légales : exécution du contrat, intérêt légitime (sécurité, amélioration), obligations légales (comptabilité), et votre consentement lorsqu'il est demandé (partage de position, par exemple).",
  ] },
  { title: "Isolation et sécurité", body: [
    "Chaque entreprise est isolée au niveau de la base de données : des règles d'accès vérifiées côté serveur empêchent toute entreprise de lire les données d'une autre. Les échanges sont chiffrés (HTTPS/TLS), les mots de passe hachés, les fichiers stockés dans un espace privé.",
    "L'accès interne est limité aux personnes habilitées et chaque action d'administration est journalisée.",
  ] },
  { title: "Partage avec des prestataires", body: [
    "Nous faisons appel à des sous-traitants techniques strictement nécessaires : Cloudflare (exécution, réseau et routage des e-mails entrants), Supabase (authentification, base de données et stockage), envoi d’e-mails transactionnels (Brevo, Gmail et Sendpository, selon le relais disponible), paiements (FedaPay ou PayPal uniquement lorsque le prestataire est configuré et proposé), cartographie (OpenStreetMap), authentification et publication sociale (Google, Meta/Facebook/Instagram et TikTok). Ils n'utilisent les données que pour fournir leur service.",
    "Nous ne vendons aucune donnée personnelle.",
  ] },
  { title: "Durée de conservation", body: [
    ["Compte et contenu : pendant la durée nécessaire à la fourniture du service et au traitement d’une demande de suppression. Les délais exacts de suppression des données secondaires et des sauvegardes doivent être confirmés avec les procédures opérationnelles.",
     "Factures et justificatifs : pendant la durée imposée par les obligations comptables et fiscales applicables ; la durée légale exacte doit être validée selon l’entité exploitante et la juridiction concernée.",
     "Codes de vérification : validité de 10 minutes ; un code expiré ne peut plus être utilisé.",
     "Journaux de sécurité : durée limitée au besoin de sécurité, de prévention des abus et de traitement des incidents ; une durée fixe de purge n’est pas documentée dans le projet."],
  ] },
  { title: "Vos droits", body: [
    "Vous pouvez à tout moment accéder à vos données, les corriger, les exporter, vous opposer à un traitement ou demander leur suppression. Écrivez à contact@eloogo.app ; nous répondons sous 30 jours. Vous pouvez aussi saisir l'autorité de protection des données de votre pays.",
    "Les visiteurs d'un site d'entreprise peuvent exercer leurs droits directement auprès de cette entreprise ; nous l'aidons à y répondre.",
  ] },
  { title: "Cookies et stockage local", body: [
    "ElooGo utilise le stockage nécessaire au fonctionnement : session de connexion, thème clair/sombre, panier et région de prix. Aucun cookie publicitaire n'est utilisé. Des outils de mesure de performance Cloudflare peuvent être chargés au niveau de l'infrastructure et traiter des informations techniques de consultation ; ils sont distincts des traceurs optionnels contrôlés par le bandeau de préférences.",
  ] },
  { title: "Transferts internationaux", body: [
    "Certains prestataires peuvent traiter des données hors de votre pays. Les pays de traitement, les mécanismes juridiques de transfert et les garanties contractuelles applicables à chaque prestataire doivent être documentés et validés avant toute affirmation de conformité spécifique.",
  ] },
  { title: "Mineurs", body: [
    "Le service s'adresse aux entreprises et à leurs équipes adultes. Les données d'élèves saisies par une école restent sous la responsabilité de l'établissement.",
  ] },
  { title: "Suppression de votre compte et de vos données", body: [
    "Vous pouvez demander la suppression définitive de votre compte ElooGo et des données personnelles associées, y compris les données de profil et identifiants liés à Google Login ou Facebook Login. La demande peut être envoyée à contact@eloogo.app ; les étapes, informations à fournir et délais sont détaillés sur notre page dédiée.",
    "Nous visons un traitement sous 30 jours après vérification de la demande. Les délais de purge des sauvegardes dépendent des politiques de l’infrastructure et doivent être confirmés avant d’annoncer une échéance ferme. Les données soumises à une obligation légale de conservation sont conservées séparément pendant la durée applicable puis supprimées.",
  ], link: { href: "/data-deletion", label: "Consulter la procédure de suppression des données" } },
  { title: "Modifications", body: [
    "Nous pouvons mettre à jour cette politique. Toute modification importante est annoncée par email ou dans le tableau de bord avant son entrée en vigueur.",
  ] },
];
