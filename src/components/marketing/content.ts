import {
  Globe, LayoutDashboard, Users, ShieldCheck, CreditCard, Link2, BarChart3, FileText, Bell, Languages, Puzzle, History,
  UtensilsCrossed, GraduationCap, Stethoscope, Hotel, HardHat, ShoppingBag, type LucideIcon,
} from "lucide-react";

export const PILLARS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Globe, title: "Site public généré", text: "Un site professionnel adapté à votre secteur, construit à partir de thèmes, modèles et sections. Modifiable sans code." },
  { icon: LayoutDashboard, title: "Dashboard métier", text: "Chiffre d'affaires, visiteurs, prospects, clients, commandes, rendez-vous : un tableau de bord qui s'adapte à votre activité." },
  { icon: Users, title: "Équipe & permissions", text: "Un vrai système RBAC : rôles par secteur, permissions vérifiées côté serveur pour chaque action sensible." },
  { icon: Link2, title: "Adresse & domaine", text: "Une adresse publique immédiate, puis votre propre domaine selon votre abonnement." },
  { icon: CreditCard, title: "Abonnements", text: "Plans, essai, changement de plan, factures. Architecture prête pour plusieurs fournisseurs de paiement." },
  { icon: ShieldCheck, title: "Isolation totale", text: "Chaque entreprise est isolée au niveau de la base de données. Aucune donnée ne se mélange." },
  { icon: FileText, title: "CMS & SEO", text: "Pages, sections, FAQ, témoignages. Title, description, Open Graph, sitemap et données structurées." },
  { icon: History, title: "Brouillon & publication", text: "Sauvegarde automatique en brouillon, publication explicite, historique des versions." },
  { icon: BarChart3, title: "Analytics", text: "Suivez visites, conversions et activité pour piloter votre entreprise." },
  { icon: Bell, title: "Notifications", text: "Nouvelles commandes, réservations et changements de statut en temps réel." },
  { icon: Languages, title: "International", text: "Langue, devise, fuseau horaire et format de date configurables par entreprise." },
  { icon: Puzzle, title: "Modules activables", text: "Core, Sites, CMS, Billing, Domaines et modules métier : activez seulement ce dont vous avez besoin." },
];

export const SECTOR_PAGES: { icon: LucideIcon; name: string; status: "Disponible" | "Bientôt"; roles: string; features: string[] }[] = [
  { icon: UtensilsCrossed, name: "Restaurant", status: "Disponible", roles: "Propriétaire · Manager · Caissier · Serveur · Cuisine · Livreur", features: ["Menu, options et allergènes", "Commande en ligne, à emporter, livraison", "Suivi du livreur en direct sur carte", "Écran cuisine et QR code par table", "Réservations, fidélité, avis"] },
  { icon: GraduationCap, name: "École", status: "Disponible", roles: "Propriétaire · Directeur · Enseignant · Comptable · Secrétaire", features: ["Élèves, classes, emplois du temps", "Notes et bulletins", "Frais de scolarité et relances", "Espace parents"] },
  { icon: Stethoscope, name: "Clinique", status: "Disponible", roles: "Admin · Médecin · Infirmier · Accueil · Comptable", features: ["Rendez-vous en ligne", "Dossiers patients", "Facturation des actes", "Rappels automatiques"] },
  { icon: Hotel, name: "Hôtel", status: "Disponible", roles: "Propriétaire · Réception · Ménage · Comptable", features: ["Chambres et disponibilités", "Réservations directes", "Check-in / check-out", "Planning ménage"] },
  { icon: HardHat, name: "BTP", status: "Disponible", roles: "Propriétaire · Chef de chantier · Commercial · Comptable", features: ["Chantiers et équipes", "Devis et factures", "Suivi d'avancement", "Documents"] },
  { icon: ShoppingBag, name: "Commerce", status: "Disponible", roles: "Propriétaire · Vendeur · Magasinier · Comptable", features: ["Catalogue produits", "Stock et alertes", "Boutique en ligne", "Commandes et livraisons"] },
];

export const PLANS = [
  { name: "Essentiel", monthly: 0, yearly: 0, tagline: "Pour démarrer", items: ["Adresse eloogo.app/votre-nom", "Site public + dashboard", "Modules métier de base", "2 utilisateurs", "3 % de commission sur les ventes"] },
  { name: "Pro", monthly: 12, yearly: 120, tagline: "Pour grandir", featured: true, items: ["Tout Essentiel", "Domaine personnalisé", "Paiements en ligne (1,5 % de commission)", "Livraison suivie en direct", "5 utilisateurs", "Analytics"] },
  { name: "Business", monthly: 39, yearly: 390, tagline: "Pour les équipes", items: ["Tout Pro", "Module fintech (portefeuille, rapprochement)", "0 % de commission", "Sans mention ElooGo", "25 utilisateurs", "Journal d'audit étendu", "Support prioritaire"] },
];
