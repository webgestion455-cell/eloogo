import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/marketing/Legal";

const T = "Conditions d'utilisation — ElooGo";
const D = "Les règles d'utilisation de la plateforme ElooGo : comptes, abonnements, paiements, contenus, responsabilités et résiliation.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: T }, { name: "description", content: D },
      { property: "og:title", content: T }, { property: "og:description", content: D },
      { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/terms" }],
  }),
  component: () => <LegalPage eyebrow="Légal" title="Conditions d'utilisation" intro={D} updated="26 novembre 2026" sections={SECTIONS} />,
});

const SECTIONS: LegalSection[] = [
  { title: "Objet", body: [
    "Les présentes conditions régissent l'utilisation de la plateforme ElooGo, accessible sur https://eloogo.app et https://www.eloogo.app, ainsi que des sites d'entreprises publiés via ElooGo. En créant un compte, vous les acceptez.",
  ] },
  { title: "Exploitant et contact", body: [
    "ElooGo est le nom du service et de la plateforme accessibles sur eloogo.app. Le dépôt et les informations opérationnelles disponibles ne permettent pas de vérifier la dénomination légale complète, la forme juridique, le numéro d’immatriculation ni l’adresse professionnelle de l’entité exploitante. Ces éléments ne sont pas inventés et doivent être confirmés par l’exploitant avant validation juridique définitive. Contact opérationnel : contact@eloogo.app.",
  ] },
  { title: "Le service", body: [
    "ElooGo fournit à chaque entreprise un espace isolé comprenant un site public multi-pages, un tableau de bord, des modules métier selon le secteur, la gestion d'équipe et de permissions, l'abonnement et la possibilité de connecter un domaine personnalisé.",
    "Les fonctionnalités disponibles dépendent du plan choisi (Essentiel, Pro, Business), décrites sur la page Tarifs.",
  ] },
  { title: "Compte et sécurité", body: [
    ["Vous devez fournir des informations exactes et vérifier votre adresse email par le code reçu.",
     "Vous êtes responsable de la confidentialité de votre mot de passe et des accès donnés à votre équipe.",
     "Nous recommandons d'activer la connexion en deux étapes. Signalez immédiatement tout accès suspect à contact@eloogo.app."],
  ] },
  { title: "Abonnements, essai et paiement", body: [
    ["Le plan Essentiel est gratuit ; les plans Pro et Business sont payants, en mensuel ou annuel.",
     "Un essai gratuit de 14 jours est proposé pour les plans Pro et Business, selon les conditions d’éligibilité affichées lors de l’inscription. À son terme, l’espace revient au plan Essentiel sauf souscription payante confirmée.",
     "Les prix sont affichés selon votre région et devise ; le montant facturé est celui confirmé au moment du paiement.",
     "Les paiements en ligne sont traités par les prestataires effectivement proposés et activés dans le parcours de paiement, notamment FedaPay ou PayPal selon la région et la disponibilité. Le moyen de paiement, le montant, la devise et les éventuels frais du prestataire sont présentés avant confirmation. Les périodes payées ne se renouvellent pas automatiquement : le client effectue le renouvellement depuis la rubrique Facturation. Aucun prélèvement automatique n’est déclenché. ElooGo ne garantit pas la disponibilité d’un prestataire dans tous les pays ou pour tous les moyens de paiement.",
     "En cas d'échec de paiement, un délai de grâce est accordé avant le retour au plan gratuit.",
     "La commission ElooGo sur les ventes en ligne est de 1,5 % pour Pro et de 0 % pour Business. Le plan Essentiel n’inclut pas les paiements en ligne. Les paiements encaissés directement par l’entreprise via ses propres prestataires ne sont pas soumis à une commission ElooGo, sauf indication explicite avant activation."],
  ] },
  { title: "Résiliation et remboursement", body: [
    "Vous pouvez résilier à tout moment depuis la page Abonnement ; l'accès payant reste actif jusqu'à la fin de la période réglée. Les périodes entamées ne sont pas remboursées, sauf obligation légale.",
  ] },
  { title: "Domaines", body: [
    "Vous pouvez connecter un domaine que vous possédez ou en acheter un via ElooGo. Un domaine acheté via ElooGo est enregistré et géré par ElooGo pour vous, pour une durée d'un an renouvelable ; son renouvellement est facturé chaque année. Il n'est enregistré qu'après confirmation de votre paiement ; s'il devient indisponible entre-temps, vous êtes remboursé. Vous pouvez demander son transfert vers votre propre registrar selon les règles du registre concerné, dont vous restez responsable du respect.",
  ] },
  { title: "Vos contenus et vos clients", body: [
    "Vous restez propriétaire de tous les contenus, données et images que vous publiez. Vous nous accordez seulement le droit de les héberger et de les afficher pour fournir le service.",
    "Vous êtes responsable des produits et services vendus sur votre site, de vos prix, de vos obligations fiscales et du respect des droits de vos propres clients (information, protection des données, consommation).",
  ] },
  { title: "Usages interdits", body: [
    ["Activités illégales, frauduleuses, contrefaçon ou vente de produits interdits.",
     "Contenus haineux, violents, trompeurs ou portant atteinte aux droits d'autrui.",
     "Envoi de spam, hameçonnage, logiciels malveillants.",
     "Tentative d'accéder aux données d'une autre entreprise ou de contourner la sécurité."],
    "Tout manquement peut entraîner la suspension immédiate de l'espace.",
  ] },
  { title: "Disponibilité et maintenance", body: [
    "Nous faisons nos meilleurs efforts pour assurer un service disponible en continu. Des maintenances peuvent avoir lieu ; elles sont annoncées lorsque c'est possible et la plateforme affiche alors une page dédiée.",
  ] },
  { title: "Responsabilité", body: [
    "Le service est fourni « en l'état ». Dans la limite permise par la loi, la responsabilité d'ElooGo est limitée au montant payé au cours des 12 derniers mois. ElooGo n'est pas responsable des pertes indirectes ni des relations entre une entreprise et ses clients.",
  ] },
  { title: "Données personnelles", body: [
    "Le traitement des données est décrit dans notre Politique de confidentialité (https://eloogo.app/privacy), qui fait partie des présentes conditions.",
  ] },
  { title: "Modifications et droit applicable", body: [
    "Nous pouvons faire évoluer ces conditions ; les changements importants sont notifiés au moins 30 jours à l'avance. Les présentes conditions sont soumises au droit de la République du Bénin. En cas de litige, une solution amiable sera recherchée avant toute action devant les tribunaux compétents de Cotonou.",
  ] },
];
