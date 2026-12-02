import { LEGAL_DOCUMENT_VERSION, RETENTION } from '@tandem/domain';

import { COACH_AI_PROVIDER } from '@/features/coach/labels';

/**
 * Conditions d'utilisation et politique de confidentialité (version LEGAL_DOCUMENT_VERSION).
 * Changer le fond d'un texte = monter la version : chaque utilisateur l'accepte de nouveau.
 * Registre et durées : docs/security/registre.md.
 */
export interface LegalSection {
  title: string;
  paragraphs: string[];
}

/**
 * Identité de l'éditeur et contact RGPD : variables publiques renseignées au build (EAS et
 * Vercel), jamais dans le dépôt. Obligatoires avant l'ouverture publique (art. 13 du RGPD,
 * mentions légales) : docs/launch/checklist.md.
 */
export const LEGAL_IDENTITY = {
  /** Nom de la personne ou raison sociale de la société qui édite Tandem. */
  publisher: process.env.EXPO_PUBLIC_LEGAL_PUBLISHER ?? '',
  /** Adresse postale de l'éditeur. */
  address: process.env.EXPO_PUBLIC_LEGAL_ADDRESS ?? '',
  /** Adresse e-mail pour les questions et les droits RGPD. */
  contact: process.env.EXPO_PUBLIC_PRIVACY_CONTACT ?? '',
};

/** Adresse de contact pour les droits RGPD (variable publique, renseignée au build). */
export const PRIVACY_CONTACT = LEGAL_IDENTITY.contact;

/** Identité et contact manquants : textes affichés avec un renvoi à la fiche de l'app. */
export const legalIdentityComplete = Boolean(
  LEGAL_IDENTITY.publisher && LEGAL_IDENTITY.address && LEGAL_IDENTITY.contact,
);

const contact = PRIVACY_CONTACT
  ? `Pour toute question ou pour exercer tes droits, écris à ${PRIVACY_CONTACT}. Nous répondons sous un mois au plus.`
  : 'Pour toute question, utilise l’adresse de contact indiquée sur la fiche de l’app.';

const publisher = LEGAL_IDENTITY.publisher
  ? `${LEGAL_IDENTITY.publisher}${LEGAL_IDENTITY.address ? `, ${LEGAL_IDENTITY.address}` : ''}`
  : 'l’éditeur indiqué sur la fiche de l’app';

export const LEGAL_UPDATED_AT = '2 décembre 2026';

export const privacyPolicy: LegalSection[] = [
  {
    title: 'En bref',
    paragraphs: [
      'Tandem t’aide à coordonner ton sport et ton alimentation. Tes données servent à ça et à rien d’autre : pas de publicité, pas de revente, pas de profilage commercial.',
      'Tu peux tout exporter ou tout supprimer à tout moment depuis Profil → Mes données.',
    ],
  },
  {
    title: 'Qui est responsable',
    paragraphs: [`Le responsable du traitement de tes données est ${publisher}.`, contact],
  },
  {
    title: 'Ce que nous enregistrons',
    paragraphs: [
      'Compte : e-mail et mot de passe (chiffré, jamais lisible).',
      'Profil : prénom, date de naissance, taille, niveau, objectifs, sports, disponibilités, préférences alimentaires.',
      'Suivi : séances, check-ins, repas, hydratation, programmes et plans alimentaires.',
      'Données de santé, seulement avec ton accord explicite : poids et composition corporelle, mensurations, blessures, douleurs, allergies, intolérances, fréquence cardiaque, sommeil et autres mesures importées.',
      `Coachs IA, seulement avec ton accord : conversations, mémoire du coach, documents que tu leur envoies, photos de repas (gardées ${RETENTION.mealPhotoDays} jours sauf si tu choisis de les garder).`,
    ],
  },
  {
    title: 'Pourquoi et sur quelle base',
    paragraphs: [
      'Faire fonctionner l’app (contrat) : ton compte, ton suivi, les calculs d’entraînement et de nutrition.',
      'Données de santé (consentement explicite, art. 9.2.a du RGPD) : demandé avant toute saisie, retirable à tout moment. Le retrait efface immédiatement ces données.',
      `Coachs IA et photos de repas (consentement) : un profil minimisé, tes messages et tes photos sont envoyés au modèle d’IA ${COACH_AI_PROVIDER}, uniquement depuis nos serveurs. Le retrait efface conversations, mémoire et photos.`,
      'Sécurité (intérêt légitime) : un journal technique des accès sensibles, sans le contenu de tes données.',
      'Aucune décision n’est prise automatiquement à ta place : les calculs et les propositions des coachs ne changent rien sans ta validation.',
    ],
  },
  {
    title: 'Où sont tes données et qui y accède',
    paragraphs: [
      'Base de données et fichiers : Supabase, hébergés dans l’Union européenne. Site web : Vercel (région Paris).',
      `Modèle d’IA : ${COACH_AI_PROVIDER}, seulement si tu as activé les coachs IA ou les photos de repas. Ce fournisseur ne les utilise pas pour entraîner ses modèles et peut les traiter hors de l’Union européenne (États-Unis), avec les garanties prévues par le RGPD (décision d’adéquation ou clauses contractuelles types).`,
      'Nos prestataires (Supabase, Vercel, le fournisseur d’IA) agissent sur nos instructions, dans le cadre d’un contrat de sous-traitance, et ne peuvent pas utiliser tes données pour leur propre compte.',
      'Recherche de produits par code-barres : Open Food Facts reçoit le code-barres, rien d’autre.',
      'Les fichiers de ta montre (FIT, TCX) sont lus sur ton appareil et ne sont jamais envoyés ; seuls les résumés le sont. Tandem ne lit Health Connect et Apple Santé qu’avec ton autorisation, et n’y écrit rien.',
      'Personne d’autre n’a accès à tes données. Chaque utilisateur ne voit que les siennes, contrôle fait par la base elle-même.',
    ],
  },
  {
    title: 'Combien de temps',
    paragraphs: [
      'Tant que ton compte existe. Sa suppression efface tout, immédiatement et définitivement.',
      `Photos de repas : ${RETENTION.mealPhotoDays} jours, sauf celles que tu gardes. Conversations avec un coach : ${RETENTION.coachConversationMonths} mois sans nouveau message. Documents jamais envoyés au coach : ${RETENTION.unsentDocumentHours} heures.`,
      `Journal technique : ${RETENTION.auditLogMonths} mois, rendu anonyme dès la suppression du compte.`,
    ],
  },
  {
    title: 'Tes droits',
    paragraphs: [
      'Accès et portabilité : Profil → Mes données → Exporter, un fichier JSON avec toutes tes données.',
      'Rectification : chaque écran du profil et du suivi se modifie directement.',
      'Effacement : Profil → Mes données → Supprimer mon compte. Retrait d’un accord : Paramètres ou Santé et contraintes.',
      'Tu peux aussi t’opposer à un traitement ou en demander la limitation, et donner des directives sur le sort de tes données après ton décès.',
      `${contact} Si tu penses que tes droits ne sont pas respectés, tu peux saisir la CNIL (cnil.fr).`,
    ],
  },
  {
    title: 'Sécurité',
    paragraphs: [
      'Connexions chiffrées, session gardée dans le trousseau sécurisé du téléphone, double authentification disponible, contrôle d’accès en base, aucune clé secrète dans l’app.',
    ],
  },
];

export const termsOfUse: LegalSection[] = [
  {
    title: 'Conditions d’utilisation',
    paragraphs: [
      `Ces conditions encadrent l’utilisation de Tandem, édité par ${publisher}. Créer un compte vaut acceptation.`,
      'Tandem est réservé aux personnes de 15 ans et plus. L’app est gratuite.',
    ],
  },
  {
    title: 'Pas un avis médical',
    paragraphs: [
      'Tandem donne des repères d’entraînement et de nutrition, pas un avis médical, un diagnostic ou un traitement. Il ne remplace ni un médecin, ni un diététicien, ni un entraîneur diplômé.',
      'En cas de douleur, de maladie, de grossesse, de trouble du comportement alimentaire ou de doute, parles-en à un professionnel de santé avant de suivre une proposition. Arrête un effort qui provoque une douleur, une gêne respiratoire ou un malaise.',
    ],
  },
  {
    title: 'Coachs IA',
    paragraphs: [
      'Les réponses des coachs et les analyses de photos sont produites par un modèle d’IA : elles peuvent être inexactes ou incomplètes. Vérifie-les, en particulier les quantités, les allergènes et les charges d’entraînement.',
      'Les propositions des coachs sont des suggestions : rien ne change sans ta validation, et c’est toi qui décides de ce que tu fais.',
    ],
  },
  {
    title: 'Ton compte et ton contenu',
    paragraphs: [
      'Tu es responsable de ton mot de passe et des informations que tu saisis. Tes données restent les tiennes : tu nous autorises seulement à les traiter pour faire fonctionner l’app.',
      'N’envoie pas aux coachs de documents ou de photos qui ne t’appartiennent pas ou qui concernent d’autres personnes.',
      'Un usage abusif (tentative d’accès aux données d’autrui, contournement des limites, envoi massif de requêtes) peut entraîner la suspension du compte.',
    ],
  },
  {
    title: 'Service et responsabilité',
    paragraphs: [
      'Nous faisons notre possible pour que Tandem fonctionne sans interruption et sans erreur, sans pouvoir le garantir. Une fonction peut évoluer ou être retirée.',
      'Dans les limites permises par la loi, l’éditeur n’est pas responsable des conséquences d’une décision d’entraînement ou d’alimentation que tu prends à partir de l’app.',
      'Tu peux supprimer ton compte à tout moment. Si Tandem ferme, un message te prévient au moins 30 jours avant, pour que tu puisses exporter tes données.',
    ],
  },
  {
    title: 'Évolution et droit applicable',
    paragraphs: [
      'Si ces conditions ou la politique de confidentialité changent sur le fond, l’app te les présente de nouveau et tu choisis de les accepter ou de supprimer ton compte.',
      'Ces conditions sont soumises au droit français. En cas de désaccord, écris-nous d’abord : nous cherchons une solution amiable avant tout recours devant les tribunaux compétents.',
    ],
  },
  {
    title: 'Mentions légales',
    paragraphs: [
      `Éditeur et directeur de la publication : ${publisher}.`,
      contact,
      'Hébergement du site web : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis (serveurs à Paris). Base de données et fichiers : Supabase, serveurs dans l’Union européenne.',
    ],
  },
];

export const legalVersionLabel = `Version ${LEGAL_DOCUMENT_VERSION} du ${LEGAL_UPDATED_AT}`;
