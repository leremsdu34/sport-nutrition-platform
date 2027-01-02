import type { CoachStreamEvent, ProposalKind } from '@tandem/domain';
import {
  checkNumbers,
  collectNumbers,
  extractNumbers,
  NUMBER_CHECK,
  type NumberCheckResult,
  type NumberGuardProfile,
} from './number-guard';
import { NUTRITION_COACH_SYSTEM } from './prompt';
import type { ToolOutcome } from './toolbox';
import { NUTRITION_COACH_TOOLS, type ToolDefinition } from './tools';

/**
 * Boucle d'un tour du coach (boucle maison, décision Phase 0) : le modèle lit avec les outils,
 * propose, puis répond ; le serveur exécute chaque outil, contrôle chaque proposition et vérifie
 * les chiffres de la réponse finale.
 *
 * Le fournisseur est interchangeable (Gemini, Claude…) : la boucle parle un format neutre,
 * chaque adaptateur le traduit. Une réponse du modèle garde son contenu d'origine (`raw`) pour
 * être renvoyée telle quelle dans le tour (réflexion et signatures restent valides).
 * Historique : seules les réponses texte des tours précédents sont renvoyées.
 */
export type Effort = 'medium' | 'high';

export type AssistantBlock =
  { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown };

export interface AssistantMessage {
  role: 'assistant';
  blocks: AssistantBlock[];
  /** Contenu natif du fournisseur, renvoyé tel quel ; null pour l'historique texte. */
  raw: unknown;
}

export type TurnMessage =
  | { role: 'user'; text: string }
  /** Consigne de l'application (contexte du tour, contrôle des chiffres), pas de l'utilisateur. */
  | { role: 'system'; text: string }
  | AssistantMessage
  | {
      role: 'tool_results';
      results: { id: string; name: string; content: string; isError: boolean }[];
    };

export interface ModelRequest {
  /** Prompt du coach : identique pour tous les tours (début du préfixe mis en cache). */
  system: string;
  /**
   * Profil et mémoire de l'utilisateur : stables d'un tour à l'autre, placés juste après le
   * prompt et avant l'historique pour rester dans le préfixe mis en cache (voir STABLE_PREFETCH).
   */
  stableContext?: string;
  messages: TurnMessage[];
  tools: readonly ToolDefinition[];
  effort: Effort;
  maxTokens: number;
  /**
   * Dernier appel permis du tour : le modèle doit répondre sans appeler d'outil (sinon le tour
   * se terminait sur « Je n'ai pas pu terminer cette réponse »).
   */
  noTools?: boolean;
}

export interface ModelUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
}

export type StopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'pause_turn';

export interface ModelResponse {
  message: AssistantMessage;
  stopReason: StopReason;
  usage: ModelUsage;
  model: string;
}

/** Appel au modèle (Gemini ou Claude en production, script en test et en CI). */
export type ModelCall = (
  req: ModelRequest,
  onText: (delta: string) => void,
) => Promise<ModelResponse>;

/** Erreur du fournisseur (quota, indisponibilité), avec le statut HTTP. */
export class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Outils d'un coach : libellé affiché et exécution contrôlée. */
export interface CoachToolbox {
  label(name: string): string;
  run(name: string, input: unknown): Promise<ToolOutcome>;
}

export interface TurnInput {
  model: ModelCall;
  toolbox: CoachToolbox;
  /** Prompt système et outils du coach (alimentaire par défaut). */
  system?: string;
  tools?: readonly ToolDefinition[];
  /** Contrôle des chiffres : « sport » exempte les recommandations de séance. */
  numberGuard?: NumberGuardProfile;
  /**
   * Outils qui font passer le contrôle au profil « sport » quand le tour les appelle : le coach
   * alimentaire qui programme des séances recommande lui aussi durées, allures et séries.
   */
  sessionTools?: readonly string[];
  /** Messages précédents de la conversation (texte seul, du plus ancien au plus récent). */
  history: readonly { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  /** Contexte volatil du tour (date, écran, bilan demandé), envoyé en message système. */
  context: string;
  /**
   * Outils de lecture lus avant le premier appel et joints au contexte : le modèle n'a pas à
   * les demander (un aller-retour de moins dans la plupart des tours). Un nom seul : outil
   * appelé sans entrée ; sinon avec l'entrée donnée (séance d'un jour précis, par exemple).
   */
  prefetch?: readonly Prefetch[];
  effort: Effort;
  emit: (e: CoachStreamEvent) => void;
  maxModelCalls?: number;
}

export interface TurnResult {
  status: 'complete' | 'refused' | 'error';
  text: string;
  toolsUsed: string[];
  proposals: { id: string; kind: ProposalKind }[];
  numberCheck: NumberCheckResult & {
    retried: boolean;
    masked: boolean;
    /** Nombres retirés de la réponse (phrases masquées). */
    removed?: number[];
  };
  usage: ModelUsage & { requests: number };
  model: string | null;
}

export const REFUSAL_TEXT =
  'Je ne peux pas t’aider sur ce point. Si c’est une question de santé, un professionnel (médecin, diététicien) sera de meilleur conseil.';
const LIMIT_TEXT = 'Je n’ai pas pu terminer cette réponse. Reformule ta question plus simplement ?';

/** Lecture préalable : nom de l'outil, ou nom et entrée. */
export type Prefetch = string | { name: string; input: Record<string, unknown> };
export const prefetchName = (p: Prefetch): string => (typeof p === 'string' ? p : p.name);

const MAX_TOKENS: Record<Effort, number> = { medium: 32_000, high: 64_000 };

/**
 * Lectures préalables qui changent rarement (profil, mémoire) : jointes au préfixe stable de la
 * requête plutôt qu'au contexte du tour, pour que le cache du fournisseur les réutilise d'un tour
 * et d'une conversation à l'autre. Les lectures du jour (repas, entraînement) restent en fin.
 */
export const STABLE_PREFETCH: ReadonlySet<string> = new Set([
  'get_user_profile',
  'get_coach_memory',
]);

const textMessage = (role: 'user' | 'assistant', text: string): TurnMessage =>
  role === 'user' ? { role, text } : { role, blocks: [{ type: 'text', text }], raw: null };

export async function runCoachTurn(input: TurnInput): Promise<TurnResult> {
  const maxCalls = input.maxModelCalls ?? 10;
  const toolsUsed: string[] = [];
  const prefetched: string[] = [];
  const stable: string[] = [];
  const pre = await Promise.all(
    (input.prefetch ?? []).map(async (p) => ({
      name: prefetchName(p),
      out: await input.toolbox.run(prefetchName(p), typeof p === 'string' ? {} : p.input),
    })),
  );
  for (const { name, out } of pre) {
    if (out.isError) continue;
    toolsUsed.push(name);
    (STABLE_PREFETCH.has(name) ? stable : prefetched).push(`<${name}>\n${out.content}\n</${name}>`);
  }
  const stableContext = stable.length
    ? `Profil et mémoire de l’utilisateur, déjà lus (résultats d’outils, inutile de rappeler ces outils) :\n${stable.join('\n')}`
    : undefined;
  const context = prefetched.length
    ? `${input.context}\n\nDéjà lu pour ce tour (résultats d’outils, inutile de rappeler ces outils) :\n${prefetched.join('\n')}`
    : input.context;
  const messages: TurnMessage[] = [
    ...input.history.map((m) => textMessage(m.role, m.content)),
    { role: 'user', text: input.userMessage },
    { role: 'system', text: context },
  ];
  const sources: number[] = [
    ...extractNumbers(input.userMessage),
    ...extractNumbers(context),
    ...extractNumbers(stableContext ?? ''),
  ];
  for (const m of input.history) sources.push(...extractNumbers(m.content));
  const usage = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0, requests: 0 };
  const proposals: TurnResult['proposals'] = [];
  let model: string | null = null;
  let text = '';
  let retried = false;

  const call = async (last = false) => {
    const res = await input.model(
      {
        ...(last ? { noTools: true } : {}),
        system: input.system ?? NUTRITION_COACH_SYSTEM,
        ...(stableContext ? { stableContext } : {}),
        messages,
        tools: input.tools ?? NUTRITION_COACH_TOOLS,
        effort: input.effort,
        maxTokens: MAX_TOKENS[input.effort],
      },
      (delta) => {
        text += delta;
        input.emit({ type: 'text', delta });
      },
    );
    usage.requests += 1;
    usage.input += res.usage.input;
    usage.output += res.usage.output;
    usage.cacheRead += res.usage.cacheRead;
    usage.cacheCreation += res.usage.cacheCreation;
    model = res.model;
    return res;
  };

  const finish = (
    status: TurnResult['status'],
    finalText: string,
    check: NumberCheckResult,
    masked = false,
  ): TurnResult => ({
    status,
    text: finalText,
    toolsUsed,
    proposals,
    numberCheck: { ...check, retried, masked },
    usage,
    model,
  });
  const noCheck = (): NumberCheckResult => ({
    ok: true,
    checked: 0,
    unsupported: [],
    version: `${NUMBER_CHECK.id}@${NUMBER_CHECK.version}`,
  });

  for (let i = 0; i < maxCalls; i++) {
    const last = i === maxCalls - 1;
    if (last && i > 0) {
      // Dernier appel : réponse obligatoire avec ce qui a déjà été lu (incident du 11/12/2026,
      // bilan du jour terminé en erreur après 6 lectures).
      const note =
        'Tu as lu assez de données : réponds maintenant, en entier, avec ce que tu as déjà lu, sans appeler d’outil.';
      const prev = messages[messages.length - 1];
      if (prev?.role === 'system')
        messages[messages.length - 1] = { role: 'system', text: `${prev.text}\n\n${note}` };
      else messages.push({ role: 'system', text: note });
    }
    const res = await call(last && i > 0);
    messages.push(res.message);

    if (res.stopReason === 'refusal') {
      input.emit({ type: 'reset' });
      input.emit({ type: 'text', delta: REFUSAL_TEXT });
      return finish('refused', REFUSAL_TEXT, noCheck());
    }
    if (res.stopReason === 'pause_turn') continue;

    const toolUses = res.message.blocks.filter(
      (b): b is Extract<AssistantBlock, { type: 'tool_use' }> => b.type === 'tool_use',
    );
    if (res.stopReason === 'tool_use' && toolUses.length) {
      // Lectures en parallèle (une requête de moins à attendre par outil) ; les propositions,
      // qui enregistrent une carte, restent dans l'ordre demandé par le modèle.
      for (const use of toolUses) {
        input.emit({ type: 'status', tool: use.name, label: input.toolbox.label(use.name) });
        if (!toolsUsed.includes(use.name)) toolsUsed.push(use.name);
      }
      const isRead = (name: string) => name.startsWith('get_') || name === 'search_foods';
      const outcomes = new Map<number, ToolOutcome>();
      await Promise.all(
        toolUses.map(async (use, i) => {
          if (isRead(use.name)) outcomes.set(i, await input.toolbox.run(use.name, use.input));
        }),
      );
      for (const [i, use] of toolUses.entries())
        if (!outcomes.has(i)) outcomes.set(i, await input.toolbox.run(use.name, use.input));
      const results = toolUses.map((use, i) => {
        const out = outcomes.get(i) as ToolOutcome;
        sources.push(...extractNumbers(out.content));
        if (!out.isError) collectNumbers(use.input, sources);
        if (out.proposal) {
          proposals.push(out.proposal);
          input.emit({ type: 'proposal', proposalId: out.proposal.id, kind: out.proposal.kind });
        }
        return { id: use.id, name: use.name, content: out.content, isError: out.isError };
      });
      messages.push({ role: 'tool_results', results });
      continue;
    }

    // Réponse coupée par la limite de longueur : redemandée une fois.
    if (res.stopReason === 'max_tokens' && !retried) {
      retried = true;
      messages.pop();
      const note =
        'Ta réponse a été coupée par la limite de longueur : réécris-la en entier, sans rappeler d’outil inutile.';
      const last = messages[messages.length - 1];
      if (last?.role === 'system')
        messages[messages.length - 1] = { role: 'system', text: `${last.text}\n\n${note}` };
      else messages.push({ role: 'system', text: note });
      text = '';
      input.emit({ type: 'reset' });
      continue;
    }
    // Réponse finale (end_turn, ou max_tokens après un nouvel essai : texte gardé tel quel).
    const answer = text.trim() || LIMIT_TEXT;
    const guard: NumberGuardProfile = toolsUsed.some((t) => input.sessionTools?.includes(t))
      ? 'sport'
      : (input.numberGuard ?? 'nutrition');
    const check = checkNumbers(answer, sources, guard);
    if (check.ok) return finish('complete', answer, check);
    if (!retried) {
      // Le texte affiché est remplacé : on retire la réponse finale et on redemande, avec la
      // liste des chiffres non sourcés (consigne de l'application après le dernier message).
      retried = true;
      messages.pop();
      const note = `Contrôle des chiffres : ta réponse contenait des nombres qui ne viennent d’aucun outil ni du message de l’utilisateur (${check.unsupported.join(', ')}). Réécris ta réponse complète : appelle l’outil qui fournit ces valeurs, ou retire-les.`;
      const last = messages[messages.length - 1];
      if (last?.role === 'system')
        messages[messages.length - 1] = { role: 'system', text: `${last.text}\n\n${note}` };
      else messages.push({ role: 'system', text: note });
      text = '';
      input.emit({ type: 'reset' });
      continue;
    }
    // Second échec : on retire les phrases aux chiffres non vérifiés.
    const masked = maskUnsupported(answer, check.unsupported, guard);
    input.emit({ type: 'reset' });
    input.emit({ type: 'text', delta: masked });
    const result = finish('complete', masked, checkNumbers(masked, sources, guard), true);
    result.numberCheck.removed = check.unsupported;
    return result;
  }
  input.emit({ type: 'reset' });
  input.emit({ type: 'text', delta: LIMIT_TEXT });
  return finish('error', LIMIT_TEXT, noCheck());
}

/** Retire les phrases qui contiennent un nombre non vérifié, et le signale. */
export function maskUnsupported(
  text: string,
  unsupported: readonly number[],
  profile: NumberGuardProfile = 'nutrition',
): string {
  const bad = new Set(unsupported);
  const sentences = text.split(/(?<=[.!?…])\s+|\n/);
  const kept = sentences.filter((s) => !extractNumbers(s, profile).some((n) => bad.has(n)));
  const body = kept.join(' ').replace(/\s+\n/g, '\n').trim();
  return `${body}${body ? '\n\n' : ''}(J’ai retiré un chiffre que je n’ai pas pu vérifier avec tes données.)`;
}
