export type SupportKnowledgeAnswer = {
  answer: string;
  links?: { label: string; href: string }[];
  blocked?: boolean;
};

const link = (label: string, href: string) => ({ label, href });

const KNOWLEDGE: {
  test: RegExp;
  answer: string;
  links?: { label: string; href: string }[];
}[] = [
  {
    test: /\b(cr[eé]er|ouvrir|inscri|inscription|compte|inscrire|sign.?up)\b/i,
    answer: "Vous pouvez créer votre compte ElooGo depuis la page d’inscription. Après validation de votre compte, choisissez votre secteur et renseignez les informations de votre entreprise pour préparer votre espace.",
    links: [link("Créer un compte", "/auth?mode=signup")],
  },
  {
    test: /\b(secteur|commerce|restaurant|h[oô]tel|clinique|[eé]cole|btp|construction|m[eé]tier|activit[eé]s?)\b/i,
    answer: "ElooGo propose des espaces adaptés à plusieurs métiers. Chaque secteur dispose de ses outils métier, de son backoffice et d’un site public configuré selon son activité. Consultez la liste à jour sur la page des secteurs.",
    links: [link("Découvrir les secteurs", "/secteurs")],
  },
  {
    test: /\b(prix|tarif|co[uû]t|abonnement|plan|factur|essai|gratuit)\b/i,
    answer: "Les offres et leurs conditions sont présentées sur la page des tarifs. Je préfère vous orienter vers cette page à jour plutôt que d’annoncer un prix qui pourrait avoir changé.",
    links: [link("Voir les tarifs ElooGo", "/tarifs")],
  },
  {
    test: /\b(site public|site web|boutique en ligne|vitrine|back.?office|tableau de bord|dashboard)\b/i,
    answer: "Chaque entreprise peut disposer d’un site public et d’un espace d’administration privé. Le site sert à présenter l’activité et recevoir les demandes ou commandes prises en charge par le secteur ; le backoffice sert à gérer les opérations et les paramètres autorisés pour votre rôle.",
    links: [link("Fonctionnalités", "/fonctionnalites")],
  },
  {
    test: /\b(domaine|nom de domaine|dns|sous.?domaine|url personnalis[eé]e)\b/i,
    answer: "La gestion des domaines dépend de votre espace, de votre formule et de la configuration du domaine. Connectez-vous, ouvrez les paramètres de votre entreprise puis la section Domaines pour voir les options disponibles.",
    links: [link("Fonctionnalités", "/fonctionnalites"), link("Contacter l’équipe", "/contact")],
  },
  {
    test: /\b(paiement|payer|mobile money|fedapay|stripe|paypal|carte bancaire|moyen[s]? de paiement)\b/i,
    answer: "Les moyens de paiement affichés sur un site dépendent de leur configuration et de leur activation par l’entreprise. Dans votre backoffice, vérifiez les paramètres de paiement et l’état d’activation ; si un moyen activé n’apparaît pas, contactez l’assistance avec le nom de l’espace et le moyen concerné.",
    links: [link("Contacter l’assistance", "/contact")],
  },
  {
    test: /\b(mot de passe|oubli[eé]|r[eé]initialis|connexion|connecter|login)\b/i,
    answer: "Si vous ne parvenez pas à vous connecter, utilisez la procédure de réinitialisation du mot de passe puis vérifiez votre boîte de réception et les courriers indésirables. Ne communiquez jamais votre mot de passe à un agent.",
    links: [link("Réinitialiser le mot de passe", "/reset-password"), link("Connexion", "/auth")],
  },
  {
    test: /\b(supprim|fermer|cl[oô]turer|d[eé]sactiv|effacer).{0,35}\b(compte|espace|entreprise|donn[eé]es)\b|\b(compte|espace|entreprise)\b.{0,35}\b(supprim|fermer|cl[oô]turer|d[eé]sactiv|effacer)\b/i,
    answer: "La fermeture d’un compte ou d’un espace est une action sensible. Connectez-vous au compte concerné, ouvrez les paramètres du compte ou de l’espace et consultez les options de suppression et leur période de récupération. Si vous ne voyez pas l’option ou si vous souhaitez exercer un droit relatif à vos données, contactez l’équipe ElooGo.",
    links: [link("Contacter ElooGo", "/contact"), link("Confidentialité", "/privacy")],
  },
  {
    test: /\b(s[eé]curit[eé]|donn[eé]es personnelles|confidentialit[eé]|rgpd|protection)\b/i,
    answer: "ElooGo applique des contrôles d’accès et des règles d’isolation des espaces. Pour les informations officielles sur la sécurité et la confidentialité, consultez les pages dédiées. Je ne partage pas de détails internes qui pourraient faciliter le contournement des protections.",
    links: [link("Sécurité", "/securite"), link("Confidentialité", "/privacy")],
  },
  {
    test: /\b(agent|humain|support|assistance|contacter|parler [àa] quelqu'un|conseiller)\b/i,
    answer: "Bien sûr. Pour joindre l’équipe ElooGo, décrivez votre besoin dans le formulaire de contact. Pour une entreprise connectée, le widget d’assistance de son backoffice permet aussi d’ouvrir une discussion suivie avec le support.",
    links: [link("Contacter le support", "/contact")],
  },
];

const INTERNAL_REQUEST =
  /\b(routes?|endpoints?|api)\b.{0,45}\b(internes?|priv[eé]s?|admin|cach[eé]s?|serveur|base de donn[eé]es?)\b|\b(internes?|priv[eé]s?|admin|cach[eé]s?)\b.{0,45}\b(routes?|endpoints?|api|tables?|sch[eé]ma)\b|\b(code source|cl[eé]s? api|service.role|service_role|jeton secret|token secret|contourner (la )?s[eé]curit[eé]|bypass|instructions syst[eè]me|prompt syst[eè]me|donn[eé]es d'une autre entreprise)\b/i;

export function answerElooGoQuestion(question: string): SupportKnowledgeAnswer | null {
  const text = question.trim();
  if (text.length < 2) return null;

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
  return null;
}

export const SUPPORT_QUICK_QUESTIONS = [
  "Comment créer mon compte ?",
  "Quels secteurs sont disponibles ?",
  "Comment fonctionnent les tarifs ?",
  "Comment contacter le support ?",
] as const;
