import {
  UserPlus, Contact, FileText, Receipt, Wallet, ListTodo, FolderOpen, Briefcase, HelpCircle, Quote, Newspaper,
  GraduationCap, School, ClipboardList, Coins, CalendarRange, UserSquare, HeartPulse, CalendarClock, Stethoscope, Pill,
  BedDouble, CalendarCheck, Sparkles, HardHat, ClipboardCheck, Boxes, Wrench, Package, ShoppingCart, ArrowDownUp, Truck,
  type LucideIcon,
} from "lucide-react";

/**
 * Generic record kinds. Every sector module, the CRM and the CMS are just config here,
 * rendered by one shared CRUD screen and stored in the `records` table (perm = "rec.<kind>").
 * Field keys title/status/amount/starts_at map to columns; any other key lives in `data`.
 */
export type FieldType = "text" | "password" | "textarea" | "number" | "money" | "date" | "datetime" | "select" | "email" | "phone" | "ref" | "image";
export type Field = { key: string; label: string; type: FieldType; options?: string[]; required?: boolean; list?: boolean; ref?: string; hint?: string; min?: number; max?: number; step?: number };
export type Kind = {
  id: string; module: string; label: string; singular: string; icon: LucideIcon; fields: Field[];
  publicable?: boolean; sectors?: string[]; excludeSectors?: string[]; dedicatedRoute?: boolean;
};

const T = (label = "Nom"): Field => ({ key: "title", label, type: "text", required: true, list: true, hint: `Saisissez : ${label.toLowerCase()}` });
const S = (options: string[], label = "Statut"): Field => ({ key: "status", label, type: "select", options, list: true });
const PH: Field = { key: "phone", label: "Téléphone", type: "phone", list: true };
const EM: Field = { key: "email", label: "Email", type: "email" };
const NOTE: Field = { key: "notes", label: "Notes", type: "textarea" };
const AMT = (label = "Montant"): Field => ({ key: "amount", label, type: "money", list: true, min: 0, step: 0.01 });
const DATE = (label = "Date"): Field => ({ key: "starts_at", label, type: "datetime", list: true });
const DESC: Field = { key: "description", label: "Description", type: "textarea" };

export const KINDS: Kind[] = [
  // CRM — all sectors
  { id: "lead", module: "crm", label: "Prospects", singular: "prospect", icon: UserPlus, fields: [T(), PH, EM, S(["nouveau", "contacté", "qualifié", "gagné", "perdu"]), { key: "message", label: "Message", type: "textarea" }] },
  { id: "client", module: "crm", label: "Clients", singular: "client", icon: Contact, excludeSectors: ["restaurant"], fields: [T(), PH, EM, { key: "address", label: "Adresse", type: "text" }, NOTE] },
  { id: "quote", module: "crm", label: "Devis", singular: "devis", icon: FileText, fields: [T("Objet"), { key: "customer", label: "Client", type: "text", list: true }, AMT(), S(["brouillon", "envoyé", "accepté", "refusé"]), DESC] },
  { id: "invoice", module: "crm", label: "Factures", singular: "facture", icon: Receipt, fields: [T("Numéro / objet"), { key: "customer", label: "Client", type: "text", list: true }, AMT(), S(["à payer", "payée", "en retard", "annulée"]), DATE("Échéance")] },
  { id: "payment", module: "crm", label: "Paiements", singular: "paiement", icon: Wallet, fields: [T("Référence"), AMT(), { key: "method", label: "Moyen", type: "select", options: ["Espèces", "Mobile Money", "Carte", "Virement", "Chèque"], list: true }, DATE()] },
  { id: "task", module: "crm", label: "Tâches", singular: "tâche", icon: ListTodo, fields: [T("Tâche"), S(["à faire", "en cours", "terminée"]), DATE("Échéance"), { key: "assignee", label: "Responsable", type: "text", list: true }] },
  { id: "document", module: "crm", label: "Documents", singular: "document", icon: FolderOpen, fields: [T("Titre"), { key: "url", label: "Lien du fichier", type: "text", hint: "Lien Google Drive, Dropbox ou autre" }, { key: "category", label: "Catégorie", type: "text", list: true }] },
  // CMS — content shown on the public site when "visible sur le site" is checked
  { id: "service", module: "cms", label: "Services / prestations", singular: "service", icon: Briefcase, publicable: true, fields: [T(), { key: "image", label: "Photo du service / de la prestation", type: "image" }, AMT("Prix"), DESC] },
  { id: "faq", module: "cms", label: "FAQ", singular: "question", icon: HelpCircle, publicable: true, fields: [T("Question"), { key: "answer", label: "Réponse", type: "textarea", required: true }] },
  { id: "testimonial", module: "cms", label: "Témoignages", singular: "témoignage", icon: Quote, publicable: true, fields: [T("Auteur"), { key: "quote", label: "Témoignage", type: "textarea", required: true }, { key: "role", label: "Fonction", type: "text" }] },
  { id: "article", module: "cms", label: "Articles", singular: "article", icon: Newspaper, publicable: true, fields: [T("Titre"), S(["brouillon", "publié"]), { key: "image", label: "Image de couverture", type: "image" }, { key: "body", label: "Contenu", type: "textarea", required: true }] },

  // School — Établissements Scolaires & Universitaires (Maternelle, Primaire, Collège, Lycée, Supérieur)
  {
    id: "admission",
    module: "school",
    label: "Demandes de pré-inscription",
    singular: "demande d'inscription",
    icon: UserPlus,
    fields: [
      T("Nom complet de l'élève"),
      { key: "parent", label: "Parent / Responsable légal", type: "text", list: true },
      PH,
      EM,
      { key: "cycle", label: "Cycle demandé", type: "text", list: true },
      { key: "requested_class", label: "Classe demandée", type: "text", list: true },
      { key: "birthdate", label: "Date de naissance", type: "date" },
      { key: "gender", label: "Sexe", type: "text" },
      { key: "previous_school", label: "Établissement précédent", type: "text" },
      { key: "address", label: "Adresse", type: "text" },
      { key: "message", label: "Message du responsable", type: "textarea" },
      S(["nouveau", "en examen", "accepté", "refusé"], "Décision d'admission"),
    ],
  },
  {
    id: "student",
    module: "school",
    label: "Élèves & Étudiants",
    singular: "élève",
    icon: GraduationCap,
    fields: [
      T("Nom complet de l'élève"),
      { key: "matricule", label: "Matricule / ID", type: "text", list: true, required: false, hint: "Laissez vide pour générer automatiquement un matricule unique." },
      { key: "class", label: "Classe / Promotion", type: "ref", ref: "class", list: true, required: true },
      { key: "parent", label: "Parent / Responsable légal", type: "text", list: true },
      PH,
      { key: "parent_email", label: "E-mail du parent / responsable", type: "email", list: true, hint: "Adresse utilisée pour envoyer automatiquement les accès au portail scolaire." },
      EM,
      { key: "birthdate", label: "Date de naissance", type: "date" },
      { key: "portal_code", label: "Code d'accès portail parents / élève", type: "password", hint: "Laissez vide pour conserver le code actuel. Tout nouveau code est protégé en base et ne sera plus lisible après enregistrement." },
      S(["inscrit", "pré-inscrit", "sorti"]),
    ],
  },
  {
    id: "class",
    module: "school",
    label: "Classes & Filières",
    singular: "classe",
    icon: School,
    fields: [
      T("Nom de la classe (ex: 6ème A, Terminale C, Licence 1)"),
      {
        key: "level",
        label: "Cycle d'enseignement",
        type: "select",
        options: ["Maternelle", "Primaire", "Collège", "Lycée", "Université / Supérieur", "Formation Professionnelle"],
        list: true,
      },
      { key: "teacher", label: "Professeur principal / Responsable", type: "text", list: true },
      { key: "capacity", label: "Effectif max.", type: "number", min: 1, step: 1 },
      S(["active", "fermée"]),
    ],
  },
  {
    id: "grade",
    module: "school",
    label: "Notes & Bulletins",
    singular: "note",
    icon: ClipboardList,
    fields: [
      { key: "title", label: "Élève", type: "ref", ref: "student", required: true, list: true },
      { key: "subject", label: "Matière / Discipline", type: "text", list: true },
      { key: "score", label: "Note /20", type: "number", list: true, min: 0, max: 20, step: 0.25, hint: "Entre 0 et 20" },
      { key: "coef", label: "Coefficient", type: "number", list: true, min: 0.01, max: 20, step: 0.01, hint: "De 0,01 à 20" },
      { key: "term", label: "Période", type: "select", options: ["Trimestre 1", "Trimestre 2", "Trimestre 3", "Semestre 1", "Semestre 2"], list: true },
      S(["brouillon", "publié"], "Publication"),
    ],
  },
  {
    id: "fee",
    module: "school",
    label: "Frais & Scolarité",
    singular: "frais",
    icon: Coins,
    fields: [
      { key: "title", label: "Élève", type: "ref", ref: "student", required: true, list: true },
      {
        key: "term",
        label: "Type de versement",
        type: "select",
        options: [
          "Inscription / Réinscription",
          "1ère Tranche Scolarité",
          "2ème Tranche Scolarité",
          "3ème Tranche Scolarité",
          "Solde total scolarité",
          "Frais de cantine",
          "Transport scolaire",
          "Examen & Soutenance",
          "Fournitures & Uniformes",
        ],
        list: true,
      },
      { key: "charge_id", label: "Échéance liée (optionnel)", type: "ref", ref: "tuition_charge", list: false, hint: "Liez le paiement à une échéance pour calculer le solde exact." },
      AMT("Montant réglé"),
      { key: "method", label: "Moyen de paiement", type: "select", options: ["Mobile Money", "Carte bancaire", "Espèces", "Virement bancaire"], list: true },
      { key: "receipt_no", label: "N° Reçu officiel", type: "text", list: true },
      S(["payé", "partiel", "à payer"]),
      DATE("Date d'échéance"),
    ],
  },
  {
    id: "tuition_charge",
    module: "school",
    label: "Échéances de scolarité",
    singular: "échéance",
    icon: Coins,
    fields: [
      { key: "title", label: "Élève", type: "ref", ref: "student", required: true, list: true },
      { key: "term", label: "Échéance / rubrique", type: "select", options: ["Inscription / Réinscription", "1ère Tranche Scolarité", "2ème Tranche Scolarité", "3ème Tranche Scolarité", "Solde total scolarité", "Frais de cantine", "Transport scolaire", "Examen & Soutenance", "Fournitures & Uniformes"], required: true, list: true },
      AMT("Montant dû"),
      S(["à payer", "partiel", "payé", "en retard"]),
      DATE("Date limite"),
      NOTE,
    ],
  },
  {
    id: "attendance",
    module: "school",
    dedicatedRoute: true,
    label: "Présences & absences",
    singular: "fiche de présence",
    icon: ClipboardCheck,
    fields: [
      { key: "title", label: "Élève", type: "ref", ref: "student", required: true, list: true },
      { key: "class", label: "Classe", type: "ref", ref: "class", required: true, list: true },
      { key: "attendance_date", label: "Date", type: "date", required: true, list: true },
      { key: "status", label: "Statut", type: "select", options: ["présent", "absent", "retard", "absence justifiée"], required: true, list: true },
      { key: "reason", label: "Motif / précision", type: "textarea" },
    ],
  },
  {
    id: "timetable",
    module: "school",
    label: "Emploi du temps",
    singular: "cours",
    icon: CalendarRange,
    fields: [
      T("Matière / Cours"),
      { key: "class", label: "Classe", type: "ref", ref: "class", list: true, required: true },
      { key: "day", label: "Jour", type: "select", options: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], list: true },
      { key: "hours", label: "Horaire (ex: 08h00 - 10h00)", type: "text", list: true },
    ],
  },
  {
    id: "staff",
    module: "school",
    label: "Corps enseignant & Personnel",
    singular: "membre du personnel",
    icon: UserSquare,
    fields: [
      T("Nom & Prénom"),
      { key: "role", label: "Fonction / Discipline", type: "text", list: true },
      PH,
      EM,
    ],
  },

  // Clinic
  { id: "patient", module: "clinic", label: "Patients", singular: "patient", icon: HeartPulse, fields: [T("Nom complet"), PH, { key: "birthdate", label: "Date de naissance", type: "date", list: true }, { key: "blood", label: "Groupe sanguin", type: "select", options: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] }, { key: "allergies", label: "Allergies", type: "text" }, NOTE] },
  { id: "appointment", module: "clinic", label: "Rendez-vous", singular: "rendez-vous", icon: CalendarClock, fields: [T("Patient"), PH, DATE("Date et heure"), { key: "doctor", label: "Praticien", type: "text", list: true, hint: "Attribuez un praticien pour bloquer le créneau" }, { key: "duration_minutes", label: "Durée (minutes)", type: "number", min: 15, max: 240, step: 15, hint: "15 à 240 minutes, par pas de 15" }, S(["nouveau", "confirmé", "terminé", "annulé", "absent"]), { key: "message", label: "Motif", type: "textarea" }] },
  { id: "consultation", module: "clinic", label: "Consultations", singular: "consultation", icon: Stethoscope, fields: [{ key: "title", label: "Patient", type: "ref", ref: "patient", required: true, list: true }, DATE(), { key: "diagnosis", label: "Diagnostic", type: "textarea" }, AMT("Honoraires")] },
  { id: "prescription", module: "clinic", label: "Ordonnances", singular: "ordonnance", icon: Pill, fields: [{ key: "title", label: "Patient", type: "ref", ref: "patient", required: true, list: true }, DATE(), { key: "items", label: "Traitement", type: "textarea", required: true }] },

  // Hotel
  { id: "room", module: "hotel", label: "Chambres", singular: "chambre", icon: BedDouble, publicable: true, fields: [T("Chambre"), { key: "type", label: "Type", type: "select", options: ["Standard", "Confort", "Suite", "Familiale"], list: true }, { key: "capacity", label: "Personnes", type: "number", min: 1, step: 1 }, AMT("Prix / nuit"), S(["disponible", "occupée", "en ménage", "hors service"]), { key: "image", label: "Photo de la chambre", type: "image" }] },
  { id: "booking", module: "hotel", label: "Réservations", singular: "réservation", icon: CalendarCheck, fields: [T("Client"), PH, DATE("Arrivée"), { key: "nights", label: "Nuits", type: "number", list: true, min: 1, max: 365, step: 1 }, { key: "room", label: "Chambre", type: "ref", ref: "room", list: true, hint: "Attribuez une chambre pour confirmer la réservation" }, AMT("Prix du séjour"), S(["nouveau", "confirmée", "arrivé", "parti", "annulée"]), { key: "message", label: "Demande", type: "textarea" }] },
  { id: "housekeeping", module: "hotel", label: "Ménage", singular: "tâche ménage", icon: Sparkles, fields: [T("Chambre"), S(["à faire", "en cours", "fait"]), { key: "assignee", label: "Agent", type: "text", list: true }] },

  // Construction
  { id: "project", module: "construction", label: "Chantiers", singular: "chantier", icon: HardHat, fields: [T("Chantier"), { key: "customer", label: "Client", type: "text", list: true }, { key: "address", label: "Adresse", type: "text" }, AMT("Budget"), { key: "progress", label: "Avancement %", type: "number", list: true, min: 0, max: 100, step: 1 }, S(["étude", "en cours", "en pause", "livré"])] },
  { id: "site_report", module: "construction", label: "Rapports de chantier", singular: "rapport", icon: ClipboardCheck, fields: [T("Chantier"), DATE(), { key: "body", label: "Compte rendu", type: "textarea", required: true }] },
  { id: "material", module: "construction", label: "Matériaux", singular: "matériau", icon: Boxes, fields: [T("Matériau"), { key: "quantity", label: "Quantité", type: "number", list: true, min: 0, step: 1 }, { key: "unit", label: "Unité", type: "text", list: true }, AMT("Coût")] },
  { id: "expense", module: "construction", label: "Dépenses de chantier", singular: "dépense", icon: Receipt, fields: [T("Dépense / référence"), { key: "project", label: "Chantier", type: "ref", ref: "project", required: true, list: true }, { key: "category", label: "Catégorie", type: "select", options: ["Matériaux", "Main-d'œuvre", "Transport", "Location d'équipement", "Sous-traitance", "Permis & taxes", "Autre"], required: true, list: true }, { key: "amount", label: "Montant de la dépense", type: "money", required: true, min: 0.01, step: 0.01, list: true }, { key: "supplier", label: "Fournisseur / bénéficiaire", type: "text", list: true }, { key: "method", label: "Mode de paiement", type: "select", options: ["Espèces", "Mobile Money", "Virement", "Carte", "À crédit"], list: true }, DATE("Date de dépense"), { key: "receipt_image", label: "Photo du reçu / justificatif", type: "image" }, { key: "notes", label: "Notes", type: "textarea" }] },
  { id: "material_movement", module: "construction", label: "Mouvements de matériaux", singular: "mouvement de matériau", icon: ArrowDownUp, fields: [T("Référence du mouvement"), { key: "material", label: "Matériau", type: "ref", ref: "material", required: true, list: true }, { key: "project", label: "Chantier", type: "ref", ref: "project", required: true, list: true }, { key: "direction", label: "Sens", type: "select", options: ["Entrée", "Sortie"], required: true, list: true }, { key: "quantity", label: "Quantité", type: "number", required: true, list: true, min: 1, max: 1000000, step: 1 }, DATE("Date du mouvement"), { key: "reason", label: "Motif / bon de sortie", type: "text", list: true }] },
  { id: "equipment", module: "construction", label: "Équipements", singular: "équipement", icon: Wrench, fields: [T("Équipement"), S(["disponible", "sur chantier", "en panne"]), { key: "location", label: "Emplacement", type: "text", list: true }] },

  // Mode & couture — atelier workflows, private by default.
  { id: "collection", module: "fashion", label: "Collections", singular: "collection", icon: Sparkles, fields: [T("Nom de la collection"), S(["brouillon", "en préparation", "publiée", "archivée"]), { key: "season", label: "Saison", type: "text", list: true }, { key: "description", label: "Présentation", type: "textarea" }] },
  { id: "measurement", module: "fashion", label: "Mesures clients", singular: "fiche de mesures", icon: UserSquare, fields: [T("Nom du client"), PH, { key: "client", label: "Client", type: "text", list: true }, { key: "bust", label: "Poitrine / buste (cm)", type: "number", min: 0, step: 0.1 }, { key: "waist", label: "Tour de taille (cm)", type: "number", min: 0, step: 0.1 }, { key: "hips", label: "Tour de hanches (cm)", type: "number", min: 0, step: 0.1 }, { key: "shoulder", label: "Épaules (cm)", type: "number", min: 0, step: 0.1 }, { key: "sleeve", label: "Longueur de manche (cm)", type: "number", min: 0, step: 0.1 }, { key: "inseam", label: "Longueur de jambe (cm)", type: "number", min: 0, step: 0.1 }, { key: "height", label: "Taille (cm)", type: "number", min: 0, step: 0.1 }, NOTE] },
  { id: "custom_order", module: "fashion", label: "Commandes sur mesure", singular: "commande sur mesure", icon: ClipboardList, fields: [T("Référence / tenue"), { key: "client", label: "Nom du client", type: "text", required: true, list: true }, PH, { key: "garment_type", label: "Type de tenue", type: "select", options: ["Robe", "Ensemble", "Chemise", "Pantalon", "Costume", "Tenue traditionnelle", "Retouche", "Autre"], list: true }, { key: "collection", label: "Collection", type: "text" }, { key: "fabric", label: "Tissu / matière", type: "text" }, { key: "measurement_ref", label: "Référence de fiche de mesures", type: "text" }, DATE("Date de livraison souhaitée"), AMT("Prix convenu"), S(["nouvelle", "à confirmer", "en coupe", "en couture", "essayage", "terminée", "livrée", "annulée"]), NOTE] },
  { id: "fitting", module: "fashion", label: "Essayages & rendez-vous", singular: "essayage", icon: CalendarRange, fields: [T("Client / essayage"), PH, DATE("Date et heure"), S(["à confirmer", "confirmé", "effectué", "à reprogrammer", "annulé"]), { key: "order_ref", label: "Référence de commande", type: "text", list: true }, NOTE] },
  { id: "fabric", module: "fashion", label: "Tissus & fournitures", singular: "tissu / fourniture", icon: Boxes, fields: [T("Tissu / fourniture"), { key: "sku", label: "Référence", type: "text", list: true }, { key: "color", label: "Couleur", type: "text", list: true }, { key: "quantity", label: "Quantité disponible", type: "number", list: true, min: 0, step: 0.1 }, { key: "unit", label: "Unité (m, pièce, lot)", type: "text" }, AMT("Coût unitaire"), S(["disponible", "stock bas", "épuisé"]), NOTE] },

  // Commerce
  { id: "product", module: "commerce", label: "Produits", singular: "produit", icon: Package, publicable: true, fields: [T("Produit"), { key: "sku", label: "Référence / SKU", type: "text", list: true }, { key: "category", label: "Catégorie", type: "text", list: true, hint: "Ex. Électronique, Mode, Maison, Beauté…" }, { key: "brand", label: "Marque", type: "text", list: true }, AMT("Prix de vente"), { key: "compare_at_price", label: "Prix barré / prix avant promotion", type: "money" }, { key: "quantity", label: "Stock disponible", type: "number", list: true, min: 0, step: 1 }, S(["en stock", "rupture", "archivé"]), { key: "barcode", label: "Code-barres", type: "text" }, { key: "unit", label: "Unité de vente", type: "text", hint: "Pièce, lot, kg, litre…" }, { key: "weight", label: "Poids / dimensions", type: "text" }, { key: "origin", label: "Origine / fabricant", type: "text" }, { key: "warranty", label: "Garantie", type: "text" }, { key: "shipping_note", label: "Informations de livraison", type: "textarea" }, { key: "return_policy", label: "Retours et échanges", type: "textarea" }, { key: "image", label: "Image de couverture", type: "image" }, DESC] },
  { id: "sale", module: "commerce", label: "Ventes", singular: "vente", icon: ShoppingCart, fields: [T("Client"), AMT(), { key: "method", label: "Paiement", type: "select", options: ["Espèces", "Mobile Money", "Carte", "Virement"], list: true }, DATE(), { key: "items", label: "Articles", type: "textarea" }] },
  { id: "stock", module: "commerce", label: "Mouvements de stock", singular: "mouvement", icon: ArrowDownUp, fields: [T("Référence du mouvement"), { key: "product", label: "Produit", type: "ref", ref: "product", required: true, list: true }, { key: "direction", label: "Sens", type: "select", options: ["Entrée", "Sortie"], required: true, list: true }, { key: "quantity", label: "Quantité", type: "number", required: true, list: true, min: 1, max: 1000000, step: 1 }, DATE("Date du mouvement"), { key: "reason", label: "Motif / référence fournisseur", type: "text", list: true }] },
  { id: "supplier", module: "commerce", label: "Fournisseurs", singular: "fournisseur", icon: Truck, fields: [T(), PH, EM, NOTE] },
];

export function kindsFor(sector: string, modules: string[]) {
  return KINDS.filter((k) => modules.includes(k.module) && !(k.excludeSectors ?? []).includes(sector));
}
export const getKind = (id: string) => KINDS.find((k) => k.id === id);
