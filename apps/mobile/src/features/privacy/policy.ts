import { LEGAL_DOCUMENT_VERSION, RETENTION } from '@tandem/domain';

import { COACH_AI_PROVIDER, COACH_CHAT_PROVIDERS } from '@/features/coach/labels';

/**
 * Conditions d'utilisation et politique de confidentialité (version LEGAL_DOCUMENT_VERSION).
 * Changer le fond d'un texte = monter la version : chaque utilisateur l'accepte de nouveau.
 * Registre et durées : docs/security/registre.md.
 */
export interface LegalSection {
  title: string;
  paragraphs: string[];
}

/** Adresse de contact pour les droits RGPD (variable publique, renseignée au build). */
export const PRIVACY_CONTACT = process.env.EXPO_PUBLIC_PRIVACY_CONTACT ?? '';

const contact = PRIVACY_CONTACT
  ? `Pour toute question, écris à ${PRIVACY_CONTACT}.`
  : 'Pour toute question, utilise l’adresse de contact indiquée sur la fiche de l’app.';

export const LEGAL_UPDATED_AT = '12 décembre 2026';

export const privacyPolicy: LegalSection[] = [
  {
    title: 'En bref',
    paragraphs: [
      'Tandem t’aide à coordonner ton sport et ton alimentation. Tes données servent à ça et à rien d’autre : pas de publicité, pas de revente, pas de profilage commercial.',
      'Tu peux tout exporter ou tout supprimer à tout moment depuis Profil → Mes données.',
    ],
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
      `Coachs IA et photos de repas (consentement) : un profil minimisé et tes messages sont envoyés aux modèles d’IA (${COACH_CHAT_PROVIDERS}), tes photos à ${COACH_AI_PROVIDER}, uniquement depuis nos serveurs. Le retrait efface conversations, mémoire et photos.`,
      'Sécurité (intérêt légitime) : un journal technique des accès sensibles, sans le contenu de tes données.',
    ],
  },
  {
    title: 'Où sont tes données et qui y accède',
    paragraphs: [
      'Base de données et fichiers : Supabase, hébergés dans l’Union européenne. Site web : Vercel (région Paris).',
      `Modèles d’IA : ${COACH_CHAT_PROVIDERS}, seulement si tu as activé les coachs IA ou les photos de repas.`,
      'Recherche de produits par code-barres : Open Food Facts reçoit le code-barres, rien d’autre.',
      'Météo du résumé du matin : Open-Meteo reçoit, depuis ton téléphone, le nom de la ville que tu cherches et des coordonnées arrondies (environ 1 km) : celles de la ville, ou ta position approximative si tu l’as choisie. Ta position reste sur ton téléphone et n’est jamais enregistrée sur nos serveurs.',
      'Les fichiers de ta montre (FIT, TCX) sont lus sur ton appareil et ne sont jamais envoyés ; seuls les résumés le sont. Tandem ne lit Health Connect et Apple Santé qu’avec ton autorisation ; avec ton autorisation d’écriture, il écrit dans Health Connect ce que tu notes dans Tandem (repas, eau, pesées, séances), rien d’autre.',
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
      `${contact} Tu peux aussi saisir la CNIL (cnil.fr).`,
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
      'Tandem est réservé aux personnes de 15 ans et plus.',
      'Tandem donne des repères d’entraînement et de nutrition, pas un avis médical. En cas de douleur, de maladie, de grossesse, de trouble du comportement alimentaire ou de doute, parles-en à un professionnel de santé.',
      'Les propositions des coachs sont des suggestions : rien ne change sans ta validation.',
      'Tu es responsable de ton mot de passe. Tu peux supprimer ton compte à tout moment.',
    ],
  },
];

export const legalVersionLabel = `Version ${LEGAL_DOCUMENT_VERSION} du ${LEGAL_UPDATED_AT}`;
