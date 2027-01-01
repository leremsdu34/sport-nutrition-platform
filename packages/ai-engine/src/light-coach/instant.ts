import { addDays } from '@tandem/domain';
import type { CoachToolbox } from '../nutrition-coach/loop';

/**
 * Réponses sans IA : la question appelle un chiffre déjà calculé par l'application (reste du
 * jour, séance prévue, repas notés). Immédiat, illimité, sans quota. Une question n'est reconnue
 * que si TOUS ses mots sont attendus : au moindre mot en plus (« assez », « adapté », « pourquoi »),
 * elle demande un avis et passe au modèle.
 */
export interface InstantAnswer {
  text: string;
  toolsUsed: string[];
}

const FILLER =
  'a ai aujourd au bonjour c ca ce coach combien comme d dans de des dis donc du elle en encore es est et exactement hui il j je jour journee l la le les ma me mes moi mon n ne nous on ou par pour qu quand que quel quelle quelles quels quoi s salut sont stp suis sur svp t te plait vais y'.split(
    ' ',
  );
const words = (s: string) => new Set([...FILLER, ...s.split(' ')]);

const MACROS = [
  { key: 'energy_kcal', re: /^(calories?|kcals?|energie)$/, name: 'Calories', unit: 'kcal' },
  { key: 'protein_g', re: /^(proteines?|prots?)$/, name: 'Protéines', unit: 'g' },
  { key: 'carbs_g', re: /^glucides?$/, name: 'Glucides', unit: 'g' },
  { key: 'fat_g', re: /^lipides?$/, name: 'Lipides', unit: 'g' },
  { key: 'fiber_g', re: /^fibres?$/, name: 'Fibres', unit: 'g' },
] as const;
const LEFT = words('reste restent restant restants rester objectif objectifs macros');
const SESSION = words(
  'seance seances entrainement entrainements prochaine prochain prevu prevue prevues prevus demain soir matin semaine cette heure',
);
const DIARY = words('mange note notes hier repas');

const SLOTS: Record<string, string> = {
  breakfast: 'Petit-déjeuner',
  snack: 'Collation',
  lunch: 'Déjeuner',
  pre_workout: 'Avant la séance',
  post_workout: 'Après la séance',
  dinner: 'Dîner',
};

const fr = (n: number, digits = 0) =>
  n.toLocaleString('fr-FR', { maximumFractionDigits: digits }).replace(/\u202f/g, '\u00a0');
const dayName = (date: string, today: string) => {
  if (date === today) return 'aujourd’hui';
  if (date === addDays(today, 1)) return 'demain';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function read<T>(box: CoachToolbox, name: string, input: unknown): Promise<T | null> {
  const out = await box.run(name, input);
  if (out.isError) return null;
  try {
    return JSON.parse(out.content) as T;
  } catch {
    return null;
  }
}

interface Targets {
  targets: Record<string, number | null> | null;
  progress: {
    key: string;
    consumed: number | null;
    target: number | null;
    remaining: number | null;
  }[];
}
async function left(box: CoachToolbox, today: string, asked: string[]) {
  const t = await read<Targets>(box, 'get_nutrition_targets', { date: today });
  const rows = MACROS.flatMap((m) => {
    const p = t?.progress?.find((x) => x.key === m.key);
    if (!p || p.target === null || p.remaining === null || p.consumed === null) return [];
    const unit = `\u00a0${m.unit}`;
    const state =
      p.remaining >= 0
        ? `il te reste **${fr(p.remaining)}${unit}**`
        : `objectif dépassé de **${fr(-p.remaining)}${unit}**`;
    return [{ m, line: `${state} (${fr(p.consumed)} sur ${fr(p.target)}${unit})` }];
  });
  if (t && !rows.length)
    return 'Aucun objectif n’est réglé pour aujourd’hui : je ne peux pas calculer ce qu’il te reste. Tu peux en choisir un dans l’écran Nutrition.';
  const main = rows.filter((r) => asked.some((w) => r.m.re.test(w)));
  if (!t || (!main.length && asked.some((w) => MACROS.some((m) => m.re.test(w))))) return null;
  const shown = main.length ? main : rows;
  return shown.length === 1
    ? `${shown[0]!.m.name} : ${shown[0]!.line} pour aujourd’hui.`
    : `Pour aujourd’hui :\n${shown.map((r) => `- ${r.m.name} : ${r.line}`).join('\n')}`;
}

interface Calendar {
  planned: {
    date: string;
    start_time: string | null;
    title: string | null;
    status: string;
    duration: string | null;
    structure: string | null;
  }[];
  done: { date: string; title: string | null; duration: string | null }[];
}
async function sessions(box: CoachToolbox, today: string, asked: string[]) {
  const has = (...w: string[]) => w.some((x) => asked.includes(x));
  const next = has('prochaine', 'prochain', 'prochaines');
  // « La semaine prochaine » : autre période, laissée au modèle.
  if (has('semaine') && next) return null;
  const from = has('demain') ? addDays(today, 1) : today;
  const to = has('demain')
    ? from
    : has('semaine')
      ? addDays(today, 6)
      : next
        ? addDays(today, 14)
        : today;
  // « Ma séance » sans jour ni « prochaine » : trop vague.
  if (!has('demain', 'semaine', 'soir', 'matin', 'hui', 'jour') && !next) return null;
  const c = await read<Calendar>(box, 'get_training_calendar', { from, to });
  if (!c) return null;
  let planned = c.planned.filter((p) => p.status === 'planned');
  if (next) planned = planned.slice(0, 1);
  const done = next ? [] : c.done;
  const line = (p: Calendar['planned'][number]) =>
    [
      `**${p.title ?? 'Séance'}**`,
      p.start_time ? `à ${p.start_time.replace(':', '\u00a0h\u00a0')}` : '',
      p.duration ? `(${p.duration})` : '',
    ]
      .filter(Boolean)
      .join(' ') + (p.structure ? ` : ${p.structure}` : '');
  const parts = [
    ...done.map(
      (d) =>
        `- ${capital(dayName(d.date, today))} : ✅ **${d.title ?? 'Séance'}** déjà faite${d.duration ? ` (${d.duration})` : ''}`,
    ),
    ...planned.map((p) => `- ${capital(dayName(p.date, today))} : ${line(p)}`),
  ];
  if (!parts.length)
    return has('semaine')
      ? 'Aucune séance prévue dans les 7 prochains jours.'
      : next
        ? 'Aucune séance prévue dans les deux prochaines semaines.'
        : `Aucune séance prévue ${has('demain') ? 'demain' : 'aujourd’hui'}.`;
  return parts.length === 1 ? parts[0]!.slice(2) : parts.join('\n');
}

interface Diary {
  days: {
    logged: boolean;
    totals: { energy_kcal: number | null; protein_g: number | null } | null;
    meals: { meal_slot: string; label: string | null; items: { name: string; grams: number }[] }[];
  }[];
}
async function diary(box: CoachToolbox, today: string, asked: string[]) {
  const yesterday = asked.includes('hier');
  const date = yesterday ? addDays(today, -1) : today;
  const d = (await read<Diary>(box, 'get_food_diary', { from: date, to: date }))?.days?.[0];
  if (!d) return null;
  const when = yesterday ? 'hier' : 'aujourd’hui';
  if (!d.logged) return `Rien n’est noté ${yesterday ? 'hier' : 'pour aujourd’hui'}.`;
  const total = d.totals;
  const sum =
    total?.energy_kcal != null && total.protein_g != null
      ? ` : **${fr(total.energy_kcal)}\u00a0kcal** et **${fr(total.protein_g)}\u00a0g de protéines**`
      : '';
  return [
    `Noté ${when}${sum}.`,
    ...d.meals.map(
      (m) =>
        `- ${m.label ?? SLOTS[m.meal_slot] ?? 'Repas'} : ${m.items.map((i) => `${i.name} (${fr(i.grams)}\u00a0g)`).join(', ')}`,
    ),
  ].join('\n');
}

/** Réponse calculée par l'application, ou null si la question demande le modèle. */
export async function instantAnswer(
  message: string,
  today: string,
  box: CoachToolbox,
): Promise<InstantAnswer | null> {
  if (message.length > 90) return null;
  const asked = message
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const only = (vocabulary: Set<string>, macro = false) =>
    asked.every((w) => vocabulary.has(w) || (macro && MACROS.some((m) => m.re.test(w))));
  const has = (re: RegExp) => asked.some((w) => re.test(w));
  const question = has(/^(quoi|quels?|quelles?|combien|qu|ou|que)$/);
  const answer = (text: string | null, tool: string) => (text ? { text, toolsUsed: [tool] } : null);
  // « Il me reste combien de protéines ? », « Où j'en suis en calories ? »
  if (
    only(LEFT, true) &&
    question &&
    (has(/^rest/) || asked.includes('suis')) &&
    // « Il me reste combien ? » seul peut suivre un autre sujet de la conversation.
    (has(/^(hui|jour|journee)$/) || MACROS.some((m) => has(m.re)))
  )
    return answer(await left(box, today, asked), 'get_nutrition_targets');
  if (only(SESSION) && has(/^(seance|entrainement)s?$/) && (question || has(/^prochaine?s?$/)))
    return answer(await sessions(box, today, asked), 'get_training_calendar');
  if (
    only(DIARY) &&
    asked.includes('mange') &&
    asked.includes('ai') &&
    question &&
    has(/^(hier|hui)$/)
  )
    return answer(await diary(box, today, asked), 'get_food_diary');
  return null;
}
