export type SupportKnowledgeAnswer = {
  answer: string;
  links?: { label: string; href: string }[];
  blocked?: boolean;
  handoff?: boolean;
};

const link = (label: string, href: string) => ({ label, href });

const KNOWLEDGE: {
  test: RegExp;
  answer: string;
  links?: { label: string; href: string }[];
}[] = [
  {
    test: /^(?:c['’]est quoi|qu['’]est[- ]ce que c['’]est|présente[- ]moi|explique[- ]moi)\\s+(?:la plateforme\\s+)?eloogo[?!.\\s]*$/i,
    answer: "ElooGo est une plateforme SaaS destinée aux entreprises et aux entrepreneurs qui souhaitent présenter leur activité en ligne et piloter leurs opérations depuis un environnement numérique adapté à leur métier. Elle réunit une présence web publique, un espace de gestion professionnel, des fonctionnalités sectorielles et des outils de collaboration. L’objectif est de permettre à chaque organisation de centraliser sa présence digitale et une partie essentielle de sa gestion quotidienne, avec des fonctionnalités qui varient selon le secteur et les modules activés.",
    links: [link("Découvrir les secteurs", "/secteurs"), link("Voir les fonctionnalités", "/fonctionnalites"), link("Créer un compte", "/auth?mode=signup")],
  },
  {
    test: /\b(cr[eé]er (?:mon|un|votre)? ?compte|ouvrir (?:mon|un|votre)? ?compte|inscri|inscription|inscrire|sign.?up)\b/i,
    answer: "Vous pouvez créer votre compte ElooGo depuis la page d’inscription. Après validation de votre compte, choisissez votre secteur et renseignez les informations de votre entreprise pour préparer votre espace.",
    links: [link("Créer un compte", "/auth?mode=signup")],
  },
  {
    test: /\b(produits?|catalogue|catalogues|panier|paniers|stocks?|inventaire|commandes?)\b/i,
    answer: "Pour le secteur commerce, vérifiez le catalogue dans le backoffice : statut de publication du produit, disponibilité/stock, catégorie et visibilité sur le site. Les sections d’accueil et la page catalogue peuvent présenter des sélections différentes ; un produit doit être publié et inclus dans la bonne sélection pour apparaître là où vous l’attendez. Si un produit enregistré disparaît, évitez de le recréer immédiatement : notez son nom, l’espace concerné et l’heure du problème, puis transmettez ces éléments au support pour contrôler les données sans risque.",
    links: [link("Contacter le support", "/contact"), link("Fonctionnalités", "/fonctionnalites")],
  },
  {
    test: /\b(r[eé]servation|tables?|menu|cuisine|commande restaurant|service en salle)\b/i,
    answer: "Pour un restaurant, les opérations sont réparties entre le menu, les commandes, les réservations, la cuisine et les stocks selon les droits du membre connecté. Si une réservation ou une commande n’apparaît pas, vérifiez d’abord la date, le statut et l’espace sélectionné ; ne créez pas de doublon avant d’avoir contrôlé l’historique.",
    links: [link("Découvrir les secteurs", "/secteurs"), link("Contacter le support", "/contact")],
  },
  {
    test: /\b(élèves?|[eé]tudiants?|scolarit[eé]|pr[eé]sences?|notes?|d[eé]lib[eé]rations?|frais de scolarit[eé])\b/i,
    answer: "Pour une école, les fonctions disponibles peuvent inclure les dossiers des élèves, la présence, les notes, la délibération et le suivi des frais selon les permissions du compte. Les informations scolaires étant sensibles, vérifiez que vous êtes dans le bon espace et que votre rôle autorise l’action. Pour un résultat manquant ou incorrect, demandez une vérification au support plutôt que de modifier plusieurs dossiers.",
    links: [link("Découvrir les secteurs", "/secteurs"), link("Contacter le support", "/contact")],
  },
  {
    test: /\b(patients?|dossiers? m[eé]dicaux?|clinique|rendez.?vous m[eé]dicaux?)\b/i,
    answer: "Pour une clinique, les accès aux informations médicales doivent rester limités aux personnes autorisées. Utilisez uniquement les fonctions visibles pour votre rôle et ne partagez pas de données patient dans un chat public. Pour un problème d’accès, décrivez le souci sans inclure d’informations médicales identifiantes et contactez le support.",
    links: [link("Contacter le support", "/contact"), link("Confidentialité", "/privacy")],
  },
  {
    test: /\b(chambres?|h[eé]bergement|h[oô]tel|arriv[eé]e|d[eé]part|r[eé]servation de chambre)\b/i,
    answer: "Pour un hôtel, vérifiez les dates d’arrivée et de départ, le statut de la réservation et la disponibilité de la chambre. Les capacités exactes dépendent des modules activés pour votre espace et des permissions de votre rôle. En cas de doublon ou de réservation manquante, contactez le support avec la référence concernée.",
    links: [link("Découvrir les secteurs", "/secteurs"), link("Contacter le support", "/contact")],
  },
  {
    test: /\b(chantiers?|devis|mat[eé]riaux|co[uû]ts? de chantier|btp|construction)\b/i,
    answer: "Pour une activité de construction, les outils disponibles peuvent couvrir les projets, devis, tâches, matériaux et coûts. Vérifiez le projet sélectionné et les unités utilisées avant de modifier un montant. Pour une donnée qui semble avoir disparu, conservez la référence du projet et contactez le support avant de recréer l’enregistrement.",
    links: [link("Découvrir les secteurs", "/secteurs"), link("Contacter le support", "/contact")],
  },
  {
    test: /\b(messageries?|chats?|appels?|appel vid[eé]o|appel audio|vocaux?|pi[eè]ces? jointes?)\b/i,
    answer: "Dans la messagerie, vérifiez que vous êtes connecté au bon espace et que votre rôle autorise l’accès. Les appels audio/vidéo nécessitent un navigateur compatible et l’autorisation du microphone ou de la caméra ; un refus d’autorisation peut empêcher la connexion. Ne partagez pas de lien privé ou de contenu sensible dans une conversation publique. Si l’appel ne sonne pas ou échoue, transmettez l’heure, l’appareil et le type d’appel au support.",
    links: [link("Contacter le support", "/contact")],
  },
  {
    test: /\b(notifications?|alertes?|push|temps r[eé]el|ne re[cç]ois pas)\b/i,
    answer: "Les notifications dépendent de l’événement, des préférences de l’utilisateur et parfois des autorisations du navigateur. Vérifiez le centre de notifications dans votre espace, les préférences email/push et les permissions de notification de votre navigateur. Une notification ne remplace pas la vérification de l’état réel d’une commande ou d’un paiement.",
    links: [link("Contacter le support", "/contact")],
  },
  {
    test: /\b(secteurs?|commerce|restaurant|h[oô]tels?|cliniques?|[eé]coles?|btp|construction|m[eé]tiers?|activit[eé]s?)\b/i,
    answer: "ElooGo propose des espaces adaptés à plusieurs métiers. Chaque secteur dispose de ses outils métier, de son backoffice et d’un site public configuré selon son activité. Consultez la liste à jour sur la page des secteurs.",
    links: [link("Découvrir les secteurs", "/secteurs")],
  },
  {
    test: /\b(prix|tarifs?|co[uû]ts?|abonnements?|plans?|factur\w*|essai|gratuit)\b/i,
    answer: "Les offres et leurs conditions sont présentées sur la page des tarifs. Je préfère vous orienter vers cette page à jour plutôt que d’annoncer un prix qui pourrait avoir changé.",
    links: [link("Voir les tarifs ElooGo", "/tarifs")],
  },
  {
    test: /\b(sites? publics?|sites? web|boutiques? en ligne|vitrines?|back.?office|tableaux? de bord|dashboards?)\b/i,
    answer: "Chaque entreprise peut disposer d’un site public et d’un espace d’administration privé. Le site sert à présenter l’activité et recevoir les demandes ou commandes prises en charge par le secteur ; le backoffice sert à gérer les opérations et les paramètres autorisés pour votre rôle.",
    links: [link("Fonctionnalités", "/fonctionnalites")],
  },
  {
    test: /\b(domaines?|noms? de domaine|dns|sous.?domaines?|urls? personnalis[eé]es?)\b/i,
    answer: "La gestion des domaines dépend de votre espace, de votre formule et de la configuration du domaine. Connectez-vous, ouvrez les paramètres de votre entreprise puis la section Domaines pour voir les options disponibles.",
    links: [link("Fonctionnalités", "/fonctionnalites"), link("Contacter l’équipe", "/contact")],
  },
  {
    test: /\b(paiements?|payer|mobile money|fedapay|stripe|paypal|cartes? bancaires?|moyens? de paiement)\b/i,
    answer: "Les moyens de paiement affichés sur un site dépendent de leur configuration et de leur activation par l’entreprise. Dans votre backoffice, vérifiez les paramètres de paiement et l’état d’activation ; si un moyen activé n’apparaît pas, contactez l’assistance avec le nom de l’espace et le moyen concerné.",
    links: [link("Contacter l’assistance", "/contact")],
  },
  {
    test: /\b(mots? de passe|oubli[eé]\w*|r[eé]initialis\w*|connexion|connecter|login)\b/i,
    answer: "Si vous ne parvenez pas à vous connecter, utilisez la procédure de réinitialisation du mot de passe puis vérifiez votre boîte de réception et les courriers indésirables. Ne communiquez jamais votre mot de passe à un agent.",
    links: [link("Réinitialiser le mot de passe", "/reset-password"), link("Connexion", "/auth")],
  },
  {
    test: /\b(supprim\w*|fermer|cl[oô]turer\w*|d[eé]sactiv\w*|effacer\w*).{0,35}\b(compte|espace|entreprise|donn[eé]es)\b|\b(compte|espace|entreprise)\b.{0,35}\b(supprim\w*|fermer|cl[oô]turer\w*|d[eé]sactiv\w*|effacer\w*)\b/i,
    answer: "La fermeture d’un compte ou d’un espace est une action sensible. Connectez-vous au compte concerné, ouvrez les paramètres du compte ou de l’espace et consultez les options de suppression et leur période de récupération. Si vous ne voyez pas l’option ou si vous souhaitez exercer un droit relatif à vos données, contactez l’équipe ElooGo.",
    links: [link("Contacter ElooGo", "/contact"), link("Confidentialité", "/privacy")],
  },
  {
    test: /\b(s[eé]curit[eé]|donn[eé]es personnelles|confidentialit[eé]|rgpd|protection)\b/i,
    answer: "ElooGo applique des contrôles d’accès et des règles d’isolation des espaces. Pour les informations officielles sur la sécurité et la confidentialité, consultez les pages dédiées. Je ne partage pas de détails internes qui pourraient faciliter le contournement des protections.",
    links: [link("Sécurité", "/securite"), link("Confidentialité", "/privacy")],
  },
];

const INTERNAL_REQUEST =
  /\b(routes?|endpoints?|api)\b.{0,45}\b(internes?|priv[eé]s?|admin|cach[eé]s?|serveur|base de donn[eé]es?)\b|\b(internes?|priv[eé]s?|admin|cach[eé]s?)\b.{0,45}\b(routes?|endpoints?|api|tables?|sch[eé]ma)\b|\b(code source|cl[eé]s? api|service.role|service_role|jeton secret|token secret|contourner (la )?s[eé]curit[eé]|bypass|instructions syst[eè]me|prompt syst[eè]me|donn[eé]es d'une autre entreprise)\b/i;

export function answerElooGoQuestion(question: string): SupportKnowledgeAnswer | null {
  const text = question.trim();
  if (text.length < 2) return null;

  // Natural conversation should feel like a conversation, not an automatic escalation.
  if (/^(salut|bonjour|bonsoir|hello|hi|hey|cc|coucou|yo)[!.,\s🙏👋😊🙂]*$/i.test(text)) {
    return { answer: "Bonjour 👋 Ravi de vous accueillir sur ElooGo ! Je peux vous aider à découvrir la plateforme, choisir un secteur, comprendre les fonctionnalités, les tarifs ou résoudre un problème courant. Qu’aimeriez-vous faire aujourd’hui ?", links: [link("Découvrir les secteurs", "/secteurs"), link("Voir les fonctionnalités", "/fonctionnalites"), link("Consulter les tarifs", "/tarifs")] };
  }
  if (/^(merci|merci beaucoup|thanks|thank you|super merci|parfait merci)[!.,\s🙏😊🙂]*$/i.test(text)) {
    return { answer: "Avec plaisir 😊 Je suis là si vous avez une autre question sur ElooGo." };
  }
  if (/^(ça va|comment vas[- ]tu|comment allez[- ]vous|comment tu vas|how are you)[?!.,\s😊🙂]*$/i.test(text)) {
    return { answer: "Je vais bien, merci 😊 Prêt à vous aider avec ElooGo. Vous souhaitez découvrir une fonctionnalité, créer un espace ou obtenir de l’aide sur un point précis ?", links: [link("Découvrir ElooGo", "/fonctionnalites"), link("Créer un compte", "/auth?mode=signup")] };
  }
  if (/^(qui es[- ]tu|tu es qui|que peux[- ]tu faire|comment peux[- ]tu aider|aide|help|j'ai besoin d'aide|j’ai besoin d’aide)[?!.,\s]*$/i.test(text)) {
    return { answer: "Je suis l’assistant d’orientation ElooGo. Je peux expliquer les fonctionnalités publiques, guider vers la bonne page, aider à comprendre les secteurs, les tarifs et les étapes courantes. Pour un problème propre à votre compte ou une action nécessitant un accès privé, je vous orienterai vers l’équipe plutôt que de prétendre agir à votre place.", links: [link("Fonctionnalités", "/fonctionnalites"), link("Centre d’assistance", "/assistance"), link("Contacter l’équipe", "/contact")] };
  }
  if (/\b(parler|mettre en relation|contacter|joindre|avoir)\b.{0,35}\b(agent|conseiller|humain|support|assistance|équipe|equipe|personne réelle)\b|\b(agent|conseiller|support humain|assistance humaine)\b/i.test(text)) {
    return { handoff: true, answer: "Bien sûr, je peux vous orienter vers l’équipe ElooGo. Pour transmettre votre demande au bon interlocuteur, choisissez si vous souhaitez poursuivre avec l’assistance humaine.", links: [link("Formulaire de contact", "/contact")] };
  }

  if (INTERNAL_REQUEST.test(text)) {
    return {
      blocked: true,
      answer:
        "Je ne peux pas divulguer les routes internes, endpoints privés, secrets, instructions internes ou informations permettant de contourner les protections d’ElooGo. Je peux toutefois vous aider avec les fonctionnalités publiques, votre compte ou une demande de support.",
      links: [link("Contacter le support", "/contact"), link("Fonctionnalités publiques", "/fonctionnalites")],
    };
  }

  for (const item of KNOWLEDGE) {
    if (item.test.test(text)) return { answer: item.answer, links: item.links };
  }
  return {
    answer: "Je peux vous aider sur ElooGo, mais je veux d’abord comprendre ce que vous cherchez pour éviter de vous donner une réponse approximative. Parlez-moi de votre objectif ou du problème rencontré ; je peux aussi vous guider vers les secteurs, les fonctionnalités ou l’équipe d’assistance.",
    links: [link("Explorer les secteurs", "/secteurs"), link("Voir les fonctionnalités", "/fonctionnalites"), link("Centre d’assistance", "/assistance")],
  };
}

export const SUPPORT_QUICK_QUESTIONS = [
  "Comment créer mon compte ?",
  "Quels secteurs sont disponibles ?",
  "Comment fonctionnent les tarifs ?",
  "Comment contacter le support ?",
] as const;
