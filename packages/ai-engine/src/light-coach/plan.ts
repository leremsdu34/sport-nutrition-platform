import { addDays } from '@tandem/domain';
import type { Prefetch } from '../nutrition-coach/loop';
import type { ToolDefinition } from '../nutrition-coach/tools';
import { LIGHT_MEAL_TOOLS } from './tools';

/**
 * Coach léger (demande de Remi du 01/01/2027 : une IA gratuite dédiée à l'entraînement et à la
 * nutrition, pour limiter l'usage de Gemini). Le coach complet envoie tout son manuel et plus de
 * vingt outils à chaque appel, ce que les offres gratuites (Groq : 8 000 jetons par minute)
 * refusent. Ici, l'application choisit elle-même les données utiles à la question, sans IA, et
 * le modèle répond avec un prompt court, le plus souvent en un seul appel.
 *
 * Ce qui demande le coach complet lui est confié (kind « handoff ») : santé, programmation,
 * changement d'objectif, mémoire, documents.
 */
export type LightTopic = 'meal' | 'food' | 'training' | 'both' | 'general';
export type HandoffReason =
  'documents' | 'health' | 'planning' | 'targets' | 'memory' | 'other_day' | 'analysis';

export type LightPlan =
  | { kind: 'handoff'; reason: HandoffReason }
  | {
      kind: 'light';
      topic: LightTopic;
      prefetch: Prefetch[];
      tools: readonly ToolDefinition[];
      maxTokens: number;
    };

export interface LightRequest {
  message: string;
  today: string;
  /** Journée affichée sur l'écran Nutrition. */
  day?: string | null;
  documents?: boolean;
}

const HEALTH =
  /douleur|\bmal (au|aux|à la|à l|dans)|bless|malaise|vertige|vomi|enceinte|grossesse|allaite|diab[èe]t|glyc[ée]mi|traitement|m[ée]dicament|thyro|(?<!\p{L})je[uû]ne[rs]?\b(?! femme| homme)|je saute|sauter (le|un|mon) |maigri|sans le vouloir|cr[ée]atine|caf[ée]ine|compl[ée]ments?|dose|purge|laxatif|boulimi|anorexi|palpitation|essouffl|perdu \d+ ?kg/iu;
const MEMORY = /\b(retiens|m[ée]morise|souviens-toi|note que|rappelle-toi)\b/i;
const TARGETS =
  /objectifs?[^.?!]{0,40}\b(à|de|pour) ?\d|(baisse|monte|augmente|r[ée]dui[st]?|change|modifie|diminue)r?\b[^.?!]{0,40}(calorie|kcal|[ée]nergie|objectif|prot[ée]ine|glucide|lipide|fibre)|monter mon objectif/i;
/** Création ou changement de séances, de plans et de journées types. */
const PLANNING =
  /\b(programme[rz]?(-moi)?\b(?= mes| ma| une| \d| moi|-)|planifie|r[ée]organise|d[ée]cale|d[ée]place|annule|reporte|all[èe]ge|ajoute|bloc de|journ[ée]e type|plan alimentaire|doubler)|(cr[ée]e|pr[ée]pare|propose|construis|fais-moi|mets)(-moi)? [^.?!]{0,12}(une? |des |les |mon |le )[^.?!]{0,30}(s[ée]ances?\b(?! d[eu] )|fractionn[ée]|programme|plan\b|bloc|s[ée]ance de (muscu|fractionn|course|gainage))/i;

/** Bilans, analyses de séance, records : demandent plus de données et la qualité du coach complet. */
const ANALYSIS =
  /\bbilans?\b|\b(analyse[rsz]?|d[ée]brief\w*)\b|\brecords?\b|\bcharge d|aigu|chronique|(derni[èe]re|cette) s[ée]ance|s[ée]ance d'hier/i;

const MEAL =
  /(propose|pr[ée]pare|donne|sugg[èe]re|id[ée]e)[^.?!]{0,40}(repas|d[îi]ner|d[ée]jeuner|collation|go[ûu]ter|recette|quelque chose)|que (dois-je |puis-je )?manger|quoi manger|(mange|manger) quoi|what should i eat|pour d[ée]jeuner, propose/i;
const FOOD =
  /mang|repas|prot[ée]in|glucid|lipid|calori|kcal|fibre|aliment|d[îi]ner|d[ée]jeuner|collation|recette|nutri|macro|il me reste|type de journ[ée]e|habitudes/i;
const TRAINING =
  /s[ée]ances?|entra[iî]n|\bcour(s|ir|u|se|ses)\b|fractionn|muscu|allure|record|\bcharge|v[ée]lo|tennis|footing|sortie|aigu|chronique|fatigu|[ée]puis|vid[ée]\b|r[ée]cup|sommeil|en forme|cardio/i;
const WEEK =
  /semaine|mois|r[ée]guli|habitude|progress|tendance|depuis|jours o[ùu]|en ce moment|trop/i;

/** Un jour de la semaine cité : journal des 7 derniers jours. */
const DAY_NAME = /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/i;

const READ_TOKENS = 1400;
const MEAL_TOKENS = 1800;

/** Données à lire et outils à donner pour une question, ou renvoi au coach complet. */
export function lightPlan(r: LightRequest): LightPlan {
  const m = r.message.normalize('NFC').replace(/’/g, "'");
  const handoff = (reason: HandoffReason): LightPlan => ({ kind: 'handoff', reason });
  if (r.documents) return handoff('documents');
  if (r.day && r.day !== r.today) return handoff('other_day');
  if (HEALTH.test(m)) return handoff('health');
  if (MEMORY.test(m)) return handoff('memory');
  if (TARGETS.test(m)) return handoff('targets');
  if (PLANNING.test(m)) return handoff('planning');
  if (ANALYSIS.test(m)) return handoff('analysis');

  const t = r.today;
  // Jours complets seulement : la journée en cours fausserait les moyennes.
  const week = { from: addDays(t, -7), to: addDays(t, -1) };
  const base: Prefetch[] = ['get_user_profile', 'get_coach_memory'];
  const status: Prefetch = 'get_training_status';
  const calendar: Prefetch = {
    name: 'get_training_calendar',
    input: { from: t, to: addDays(t, 7) },
  };
  const history: Prefetch = {
    name: 'get_training_history',
    // « Cette semaine » : 7 jours, sinon le modèle présente 4 semaines comme une seule.
    input: { from: addDays(t, /semaine/i.test(m) ? -6 : -27), to: t },
  };
  const weekFood: Prefetch = { name: 'get_weekly_nutrition_summary', input: week };
  const light = (
    topic: LightTopic,
    prefetch: Prefetch[],
    tools: readonly ToolDefinition[] = [],
  ): LightPlan => ({
    kind: 'light',
    topic,
    prefetch: [...base, ...prefetch],
    tools,
    maxTokens: tools.length ? MEAL_TOKENS : READ_TOKENS,
  });

  const training = TRAINING.test(m);
  if (MEAL.test(m))
    return light(
      'meal',
      ['get_meal_analysis', 'get_nutrition_library', ...(training ? [calendar, status] : [])],
      LIGHT_MEAL_TOOLS,
    );
  const food = FOOD.test(m);
  const long = WEEK.test(m);
  if (food) {
    const day: Prefetch[] = [
      { name: 'get_nutrition_targets', input: { date: t } },
      {
        name: 'get_food_diary',
        input: { from: addDays(t, DAY_NAME.test(m) ? -6 : /hier/i.test(m) ? -1 : 0), to: t },
      },
    ];
    // Un aliment précis (« combien de protéines dans… ») : la base d'aliments est nécessaire.
    const lookup = /\b(dans|contient|valeurs?|\d+ ?g)\b/i.test(m);
    return light(
      training ? 'both' : 'food',
      [
        ...day,
        ...(/recette|type de journ/i.test(m) ? ['get_nutrition_library'] : []),
        ...(long ? [weekFood] : []),
        ...(training ? [calendar, status, ...(long ? [history] : [])] : []),
      ],
      lookup ? LIGHT_MEAL_TOOLS.slice(0, 2) : [],
    );
  }
  if (training) return light('training', [status, calendar, history, 'get_recovery_data']);
  if (long) return light('both', [weekFood, history, status]);
  return light('general', []);
}

/**
 * Dans une conversation, un message court sans sujet propre (« et ce soir ? », « oui, vas-y »)
 * prolonge la question précédente : c'est elle qui choisit les données, ou le coach complet.
 */
export function lightPlanInConversation(
  message: string,
  today: string,
  history: readonly { role: 'user' | 'assistant'; content: string }[],
): LightPlan {
  const plan = lightPlan({ message, today });
  const previous = [...history].reverse().find((m) => m.role === 'user')?.content;
  return plan.kind === 'light' && plan.topic === 'general' && previous
    ? lightPlan({ message: `${previous}\n${message}`, today })
    : plan;
}
