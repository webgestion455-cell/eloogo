import {
  Globe, LayoutDashboard, Users, ShieldCheck, CreditCard, Link2, BarChart3, FileText, Bell, Languages, Puzzle, History,
  UtensilsCrossed, GraduationCap, Stethoscope, Hotel, HardHat, ShoppingBag, MessageCircle, type LucideIcon,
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
  { icon: Shirt, name: "Mode & couture", status: "Disponible", roles: "Propriétaire · Responsable d’atelier · Styliste · Couturier · Commercial", features: ["Boutique et collections en ligne", "Fiches de mesures clients confidentielles", "Commandes sur mesure et essayages", "Suivi des tissus, fournitures et livraisons"] },
  { icon: MessageCircle, name: "ElooGo Live", status: "Disponible", roles: "Propriétaire · Responsable support · Agent support", features: ["Boîte de réception unifiée", "Chat client intégrable aux sites et applications", "E-mails clients et historique des échanges", "Quota gratuit et achat de messages à la demande"] },
];

export const PLANS = [
  { name: "Essentiel", monthly: 0, yearly: 0, tagline: "Pour démarrer", items: ["Adresse eloogo.app/votre-nom", "Site public + dashboard", "Modules métier de base", "2 utilisateurs", "Commandes et ventes hors ligne", "Paiement en ligne non inclus"] },
  { name: "Pro", monthly: 12, yearly: 120, tagline: "Pour grandir", featured: true, items: ["Tout Essentiel", "Domaine personnalisé", "Paiements en ligne (commission ElooGo de 1,5 %)", "Livraison suivie en direct", "Module Finance", "Marketing et promotions", "Journal d’audit", "5 utilisateurs"] },
  { name: "Business", monthly: 39, yearly: 390, tagline: "Pour les équipes", items: ["Tout Pro", "Commission ElooGo de 0 %", "Plusieurs espaces / sites", "Sans mention ElooGo", "25 utilisateurs", "Assistance prioritaire"] },
];

import {
  Scissors, Dumbbell, Building, Scale, Calculator, Plane, Truck, Car, Pill, Croissant, PartyPopper, Tractor, HeartHandshake,
  Church, BookOpen, Baby, Smile, PawPrint, Camera, Megaphone, Shirt, Wine, Wrench, Sparkles, Shield, Landmark, Printer,
  Smartphone, Sun, Briefcase, Music, Film, Bed, Fuel, Recycle, Gem, Flower2, Ship,
} from "lucide-react";

/** Sectors announced on the marketing site; they will get dedicated modules later. */
const SOON: [LucideIcon, string, string, string[]][] = [
  [Scissors, "beauty", "Salon de beauté & spa", ["Prise de rendez-vous en ligne", "Prestations et tarifs", "Fidélité clientes"]],
  [Dumbbell, "fitness", "Salle de sport", ["Abonnements membres", "Planning des cours", "Contrôle d'accès"]],
  [Building, "real_estate", "Agence immobilière", ["Annonces vente et location", "Visites planifiées", "Mandats et propriétaires"]],
  [Scale, "law", "Cabinet d'avocats", ["Dossiers clients", "Agenda des audiences", "Honoraires"]],
  [Calculator, "accounting", "Cabinet comptable", ["Portefeuille clients", "Échéances fiscales", "Documents partagés"]],
  [Plane, "travel", "Agence de voyage", ["Circuits et forfaits", "Réservations", "Billets et visas"]],
  [Truck, "logistics", "Transport & logistique", ["Expéditions suivies", "Flotte et chauffeurs", "Bons de livraison"]],
  [Car, "garage", "Garage automobile", ["Ordres de réparation", "Pièces et stock", "Rappels d'entretien"]],
  [Car, "car_rental", "Location de voitures", ["Flotte et disponibilités", "Contrats de location", "Cautions"]],
  [Pill, "pharmacy", "Pharmacie", ["Stock et péremptions", "Ordonnances", "Commande en ligne"]],
  [Croissant, "bakery", "Boulangerie & pâtisserie", ["Précommandes", "Production du jour", "Gâteaux personnalisés"]],
  [Wine, "bar", "Bar & lounge", ["Carte des boissons", "Réservations VIP", "Événements"]],
  [Briefcase, "catering", "Traiteur", ["Devis événementiels", "Menus sur mesure", "Planning de service"]],
  [PartyPopper, "events", "Événementiel", ["Billetterie", "Prestataires", "Planning jour J"]],
  [Tractor, "agriculture", "Agriculture & élevage", ["Parcelles et récoltes", "Ventes aux coopératives", "Stocks d'intrants"]],
  [HeartHandshake, "ngo", "Association & ONG", ["Membres et cotisations", "Dons en ligne", "Projets et rapports"]],
  [Church, "worship", "Lieu de culte", ["Fidèles et groupes", "Offrandes", "Agenda des cultes"]],
  [BookOpen, "training", "Centre de formation", ["Catalogue de formations", "Inscriptions", "Certificats"]],
  [Baby, "nursery", "Crèche & garderie", ["Enfants et parents", "Présences", "Repas et activités"]],
  [Smile, "dental", "Cabinet dentaire", ["Rendez-vous", "Schéma dentaire", "Devis de soins"]],
  [PawPrint, "vet", "Clinique vétérinaire", ["Animaux et propriétaires", "Vaccins", "Rappels"]],
  [Camera, "studio", "Photographe & studio", ["Réservation de séances", "Galeries clients", "Devis"]],
  [Megaphone, "agency", "Agence marketing", ["Projets clients", "Devis et factures", "Portfolio"]],
  [Sparkles, "cleaning", "Nettoyage & pressing", ["Commandes de dépôt", "Suivi des articles", "Tournées"]],
  [Wrench, "craft", "Artisans & dépannage", ["Interventions", "Devis sur place", "Planning des techniciens"]],
  [Shield, "security", "Sécurité privée", ["Agents et postes", "Rondes", "Rapports d'incident"]],
  [Landmark, "microfinance", "Microfinance & assurance", ["Membres et comptes", "Crédits et échéances", "Contrats"]],
  [Printer, "printing", "Imprimerie", ["Devis d'impression", "Bons à tirer", "Suivi de production"]],
  [Smartphone, "electronics", "Électronique & réparation", ["Tickets de réparation", "Pièces", "Garanties"]],
  [Sun, "energy", "Énergie solaire", ["Installations", "Maintenance", "Paiement échelonné"]],
  [Briefcase, "coworking", "Coworking", ["Réservation de bureaux", "Membres", "Salles de réunion"]],
  [Music, "music", "Musique & spectacles", ["Concerts", "Billetterie", "Réservation d'artistes"]],
  [Film, "media", "Médias & production", ["Projets", "Planning de tournage", "Clients"]],
  [Bed, "guesthouse", "Maison d'hôtes & Airbnb", ["Calendrier des séjours", "Réservations directes", "Ménage"]],
  [Fuel, "fuel", "Station-service", ["Ventes par pompe", "Stocks de carburant", "Boutique"]],
  [Recycle, "recycling", "Recyclage & environnement", ["Collectes", "Tonnages", "Points de dépôt"]],
  [Gem, "jewelry", "Bijouterie", ["Catalogue", "Commandes personnalisées", "Certificats"]],
  [Flower2, "florist", "Fleuriste", ["Bouquets", "Livraison programmée", "Abonnements"]],
  [Ship, "import_export", "Import-export", ["Conteneurs", "Dédouanement", "Clients et fournisseurs"]],
];

for (const [icon, , name, features] of SOON) SECTOR_PAGES.push({ icon, name, status: "Bientôt", roles: "Propriétaire · Manager · Employé · Comptable", features });

export const SOON_SECTORS = SOON.map(([, id, name, f]) => ({ id, name, desc: f.join(", "), available: false as const }));
