import type { ActivityRow } from '@tandem/api-client';
import { addDays, formatHoursMinutes } from '@tandem/domain';
import type { Prefetch } from '../nutrition-coach/loop';

/**
 * Bilan automatique après une séance enregistrée (demande de Remi du 11/12/2026) : dès qu'une
 * séance est saisie ou importée de la montre, l'app demande au coach entraînement son analyse
 * « d'entraîneur » (PR 49 : comparaison datée, fait marquant chiffré, point à surveiller,
 * suite et nutrition). Les lectures utiles sont jointes d'office pour limiter les allers-retours
 * avec le modèle (coût) : analyse de la séance, repas du jour, calendrier des 7 jours suivants.
 */
export type SessionActivity = Pick<
  ActivityRow,
  | 'id'
  | 'local_date'
  | 'started_at'
  | 'timezone'
  | 'sport'
  | 'title'
  | 'running_type'
  | 'strength_format'
  | 'tennis_type'
  | 'duration_s'
  | 'rpe'
>;

export const SESSION_ACTIVITY_COLUMNS =
  'id, local_date, started_at, timezone, sport, title, running_type, strength_format, tennis_type, duration_s, rpe';

const SPORTS: Record<string, string> = {
  running: 'course à pied',
  strength_training: 'musculation',
  tennis: 'tennis',
  cycling: 'vélo',
  swimming: 'natation',
  hiking: 'randonnée',
  team_sports: 'sport collectif',
  yoga_mobility: 'yoga / mobilité',
  other: 'autre sport',
};

function startTime(a: SessionActivity): string | null {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: a.timezone || 'Europe/Paris',
    }).format(new Date(a.started_at));
  } catch {
    return null;
  }
}

/** « course à pied (fractionné) « Fractionné 6 × 800 m », le 2026-12-10 à 18:05, 1 h 03 ». */
export function describeSession(a: SessionActivity): string {
  const type = a.running_type ?? a.strength_format ?? a.tennis_type;
  const time = startTime(a);
  const title = a.title ? ` « ${a.title.replace(/[«»<>]/g, '').slice(0, 80)} »` : '';
  return `${SPORTS[a.sport] ?? a.sport}${type ? ` (${type})` : ''}${title}, le ${a.local_date}${time ? ` à ${time}` : ''}, ${formatHoursMinutes(a.duration_s / 60)}`;
}

/** Consigne du tour : analyse automatique d'une séance (première ou nouvelle version). */
export function sessionBriefContext(a: SessionActivity, today: string, refresh: boolean): string {
  return [
    `Analyse de séance préparée automatiquement par l’app juste après l’enregistrement de cette séance (l’utilisateur ne l’a pas tapé) : ${describeSession(a)}.`,
    `get_session_analysis du ${a.local_date}, get_meal_analysis du même jour et get_training_calendar du ${today} au ${addDays(today, 7)} sont déjà lus. Si plusieurs séances ont eu lieu ce jour-là, analyse seulement celle-ci (même heure de début) et ne cite les autres que pour la fatigue.`,
    'Suis « Analyser une séance réalisée » : le bilan en une phrase en gras ; la comparaison datée avec la séance semblable précédente (écarts déjà calculés) ; le fait marquant chiffré ; le point à surveiller expliqué simplement ; la suite concrète (prochaine séance prévue, ce qu’on garde ou ajuste, garde-fou chiffré) et quoi manger pour récupérer, aliments précis et grammes, total vérifié par calculate_nutrition_summary. Juge la progression par rapport au niveau décrit (level_description) et à l’historique.',
    'Aucune séance semblable avant : dis que c’est la première de ce type dans l’app et appuie-toi sur le niveau décrit. Le détail bloc par bloc n’est connu que par un document : sans document, ne l’invente pas et dis en une phrase que l’export des intervalles de la montre (PDF Garmin), joint dans cet échange, affinera l’analyse.',
    a.rpe == null
      ? 'L’effort perçu n’est pas noté : termine par une seule question, qui le demande (note de 1 à 10).'
      : 'Pas de question à la fin, sauf si une donnée indispensable manque.',
    refresh
      ? 'Nouvelle analyse demandée : la séance a pu être complétée depuis (effort, notes, fréquence cardiaque) ; refais l’analyse complète à jour et dis ce qui change.'
      : '',
    'Ne propose aucune carte : si un changement de programme paraît utile, dis-le en une phrase et invite à en parler. 5 paragraphes courts au plus, durées « 1 h 03 », jamais « 63 min ».',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Question posée sous l'analyse d'une séance : la séance de ce jour est jointe d'office. */
export function sessionQuestionContext(date: string): string {
  return `Question posée sous ton analyse des séances du ${date} (écran Sport). get_session_analysis et get_meal_analysis de ce jour sont déjà lus : appuie-toi dessus, chiffres à l’appui ; pour un repas, aliments précis et grammes.`;
}

/** Lectures jointes d'office à l'analyse d'une séance (ou à une question sur elle). */
export function sessionPrefetch(date: string, today: string, withCalendar: boolean): Prefetch[] {
  return [
    { name: 'get_session_analysis', input: { date } },
    'get_meal_analysis',
    ...(withCalendar
      ? [{ name: 'get_training_calendar', input: { from: today, to: addDays(today, 7) } }]
      : []),
  ];
}
