import type { CoachProposalRow } from '@tandem/api-client';
import type {
  ComputedLine,
  NutritionPlanDayView,
  ProposalComputed,
  ProposalTotals,
  TargetField,
  TrainingComputed,
} from '@tandem/domain';
import { formatHoursMinutes } from '@tandem/domain';
import { Button, Card, CardHeader, Chip, ProvenanceBadge, Text, Toggle } from '@tandem/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { dayTypeLabel } from '@/features/nutrition/DayTypes';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { sportLabels } from '@/features/sport/labels';

import { appliedSessionIds, GarminFiles } from './GarminFiles';
import { useDecideProposal } from './hooks';
import {
  DECISION_ERRORS,
  proposalKindLabels,
  targetFieldLabels,
  targetUnit,
  trainingOpLabels,
} from './labels';

const n0 = (v: number | null | undefined) =>
  v == null ? '—' : Math.round(v).toLocaleString('fr-FR');
const n1 = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: v >= 10 ? 0 : 1 });

function dateText(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

function Totals({ t, label }: { t: ProposalTotals; label?: string }) {
  const min = t.incomplete.length ? 'au moins ' : '';
  return (
    <Text variant="body" className="font-semibold">
      {label ? `${label} : ` : ''}
      {min}
      {n0(t.energy_kcal)} kcal · Protéines {n1(t.protein_g)} g · Glucides {n1(t.carbs_g)} g · Lipides {n1(t.fat_g)} g
    </Text>
  );
}

function Lines({ lines }: { lines: ComputedLine[] }) {
  return (
    <View className="gap-s4">
      {lines.map((l, i) => (
        <View
          key={`${l.food_item_id ?? l.recipe_id}-${i}`}
          className="flex-row justify-between gap-s8"
        >
          <Text variant="body" className="shrink">
            {l.name} · {n0(l.grams)} g
          </Text>
          <Text variant="caption">{n0(l.energy_kcal)} kcal</Text>
        </View>
      ))}
    </View>
  );
}

const readinessLabels = { favorable: 'favorable', watch: 'à surveiller', ease: 'à ménager' };

function Training({ t }: { t: TrainingComputed }) {
  return (
    <View className="gap-s8">
      {t.operations.map((o, i) => (
        <View key={`${o.op}-${o.date}-${i}`} className="gap-s4 rounded-control bg-surface-2 p-s8">
          <View className="flex-row items-center justify-between gap-s8">
            <Text
              variant="body"
              className={`shrink font-semibold ${o.op === 'cancel' ? 'text-ink-2 line-through' : ''}`}
            >
              {o.title}
            </Text>
            <Chip
              label={trainingOpLabels[o.op]}
              variant={o.op === 'cancel' ? 'neutral' : 'sport'}
            />
          </View>
          <Text variant="caption">
            {o.previous_date ? `${dateText(o.previous_date)} → ` : ''}
            {dateText(o.date)} · {sportLabels[o.sport]}
            {o.duration_min ? ` · ${formatHoursMinutes(o.duration_min)}` : ''}
          </Text>
          {o.summary ? <Text variant="caption">{o.summary}</Text> : null}
        </View>
      ))}
      {t.day_types?.length ? (
        <View className="gap-s4">
          <Text variant="label">Types de journée</Text>
          {t.day_types.map((d) => (
            <View key={d.date} className="gap-s4 rounded-control bg-surface-2 p-s8">
              <View className="flex-row items-center justify-between gap-s8">
                <Text variant="body" className="shrink font-semibold">
                  {dateText(d.date)}
                </Text>
                <Chip label={dayTypeLabel(d)} variant="nutrition" />
              </View>
              <Text variant="caption">
                {d.sessions.length ? d.sessions.join(' · ') : 'Pas de séance'}
                {d.previous ? ` · avant : ${d.previous}` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {t.weeks.map((w) => {
        // Depuis le 15/12/2026 : volume en minutes de séance ; avant, charge sRPE.
        const minutes = t.volume_unit === 'min';
        const v = (x: number) => (minutes ? formatHoursMinutes(x) : n0(x));
        return (
          <Text key={w.week_start} variant="caption">
            Semaine du {dateText(w.week_start)} : {minutes ? 'volume prévu' : 'charge prévue'}{' '}
            {v(w.before)} →{' '}
            <Text variant="caption" className="font-bold">
              {v(w.after)}
            </Text>
            {t.recent_weekly_load
              ? ` (${minutes ? 'habituel' : 'récente'} : ${v(t.recent_weekly_load)})`
              : ''}
          </Text>
        );
      })}
      {t.readiness ? (
        <Text variant="caption">État du jour : {readinessLabels[t.readiness]}</Text>
      ) : null}
    </View>
  );
}

function PlanDay({ d }: { d: NutritionPlanDayView }) {
  const [open, setOpen] = useState(false);
  const lines = d.meals.reduce((n, m) => n + m.lines.length, 0);
  return (
    <View className="gap-s4 rounded-control bg-surface-2 p-s8">
      <View className="flex-row items-center justify-between gap-s8">
        <Text variant="body" className="shrink font-semibold">
          {dateText(d.date)}
        </Text>
        {d.day_type ? (
          <Chip label={d.day_type.name} variant={d.day_type.changed ? 'nutrition' : 'neutral'} />
        ) : null}
      </View>
      {d.day_type?.previous ? (
        <Text variant="caption">
          Type de journée : {d.day_type.previous} → {d.day_type.name}
        </Text>
      ) : null}
      <Text variant="caption">
        {d.sessions.length ? `Séances : ${d.sessions.join(' ; ')}` : 'Pas de séance prévue'}
        {d.suggested_day_type && d.suggested_day_type !== d.day_type?.name
          ? ` · type suggéré par le moteur : ${d.suggested_day_type}`
          : ''}
      </Text>
      {d.template_name ? (
        <Text variant="caption">Journée type copiée : {d.template_name}</Text>
      ) : null}
      {d.totals ? (
        <Text variant="caption">
          {d.meals.length} repas · {n0(d.totals.energy_kcal)} kcal · Protéines {n1(d.totals.protein_g)} g ·
          Glucides {n1(d.totals.carbs_g)} g{d.target_kcal ? ` (objectif ${n0(d.target_kcal)} kcal)` : ''}
          {d.replaced_items ? ' · remplace les repas déjà prévus' : ''}
        </Text>
      ) : null}
      {d.notes ? <Text variant="caption">{d.notes}</Text> : null}
      {lines ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          className="min-h-touch justify-center"
        >
          <Text variant="label" className="text-nutrition">
            {open ? 'Masquer les repas' : 'Voir les repas'}
          </Text>
        </Pressable>
      ) : null}
      {open
        ? d.meals.map((m, i) => (
            <View key={`${m.meal_slot}-${i}`} className="gap-s4">
              <Text variant="label">{m.meal_label ?? mealSlotLabels[m.meal_slot]}</Text>
              <Lines lines={m.lines} />
            </View>
          ))
        : null}
    </View>
  );
}

/**
 * Carte de proposition du coach (Phase 0 § 12) : chiffres recalculés par le moteur, contrôles
 * appliqués sous « Pourquoi ? », et la décision de l'utilisateur. Rien n'est appliqué sans elle.
 */
export function ProposalCard({ p }: { p: CoachProposalRow }) {
  const decide = useDecideProposal();
  const [why, setWhy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const c = (p.computed ?? { checks: [], warnings: [] }) as unknown as ProposalComputed;
  const payload = p.payload as Record<string, unknown>;
  const explicit = p.validation_level === 'confirm_explicit';
  const sport = p.coach === 'sport';
  const accent = sport ? 'sport' : 'nutrition';
  const errorCode = (decide.error as { code?: string } | null)?.code;
  const error = decide.error
    ? (DECISION_ERRORS[errorCode ?? ''] ?? 'La décision n’a pas pu être enregistrée.')
    : null;

  return (
    <Card
      className="gap-s12 border border-line"
      accessibilityLabel={`${proposalKindLabels[p.kind]} : ${p.title}`}
    >
      <CardHeader
        title={p.title}
        right={
          <Chip
            label={proposalKindLabels[p.kind]}
            variant={p.kind === 'memory' ? 'neutral' : accent}
          />
        }
      />

      {p.kind === 'meal' ? (
        <>
          <Text variant="caption">
            {mealSlotLabels[payload.meal_slot as keyof typeof mealSlotLabels]} ·{' '}
            {dateText(String(payload.date))}
          </Text>
          {c.lines ? <Lines lines={c.lines} /> : null}
          {c.totals ? <Totals t={c.totals} /> : null}
          {c.dayTargets?.energy_kcal ? (
            <Text variant="caption">
              Objectif de la journée : {n0(c.dayTargets.energy_kcal)} kcal
            </Text>
          ) : null}
        </>
      ) : null}

      {p.kind === 'day_template' ? (
        <>
          {c.meals?.map((m, i) => (
            <View key={`${m.meal_slot}-${i}`} className="gap-s4">
              <Text variant="label">{m.meal_label ?? mealSlotLabels[m.meal_slot]}</Text>
              <Lines lines={m.lines} />
            </View>
          ))}
          {c.totals ? <Totals t={c.totals} label="Journée" /> : null}
        </>
      ) : null}

      {p.kind === 'target_change' ? (
        <View className="gap-s4">
          <Text variant="caption">Type de journée : {c.dayTypeName}</Text>
          {(Object.keys(c.after ?? {}) as TargetField[])
            .filter((k) => c.before?.[k] !== c.after?.[k])
            .map((k) => (
              <Text key={k} variant="body">
                {targetFieldLabels[k]} : {n0(c.before?.[k])} →{' '}
                <Text className="font-bold">{n0(c.after?.[k])}</Text> {targetUnit(k)}
              </Text>
            ))}
        </View>
      ) : null}

      {p.kind === 'memory' ? <Text variant="body">« {String(payload.content)} »</Text> : null}

      {p.kind === 'training_change' && c.training ? <Training t={c.training} /> : null}

      {p.kind === 'nutrition_plan' && c.plan ? (
        <View className="gap-s8">
          {c.plan.days.map((d) => (
            <PlanDay key={d.date} d={d} />
          ))}
        </View>
      ) : null}

      {c.warnings.map((w) => (
        <Text key={w} variant="caption" className="text-warn">
          {w}
        </Text>
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: why }}
        onPress={() => setWhy((v) => !v)}
        className="min-h-touch justify-center"
      >
        <Text variant="label" className={sport ? 'text-sport' : 'text-nutrition'}>
          {why ? 'Masquer le pourquoi' : 'Pourquoi ?'}
        </Text>
      </Pressable>
      {why ? (
        <View className="gap-s4 rounded-control bg-surface-2 p-s12">
          {p.rationale ? <Text variant="body">{p.rationale}</Text> : null}
          {c.checks.map((x) => (
            <Text key={x} variant="caption">
              ✓ {x}
            </Text>
          ))}
          <ProvenanceBadge
            kind="computed"
            source={
              p.algorithms.join(', ') || (sport ? 'moteur d’entraînement' : 'moteur nutritionnel')
            }
          />
        </View>
      ) : null}

      {p.status === 'pending' ? (
        <View className="gap-s8">
          {explicit ? (
            <Toggle
              label={
                p.kind === 'training_change'
                  ? 'Je confirme ce changement de programme'
                  : p.kind === 'nutrition_plan'
                    ? 'Je confirme ce plan alimentaire'
                    : 'Je confirme ce changement d’objectif'
              }
              description={
                p.kind === 'training_change'
                  ? 'Toutes les séances et tous les types de journée listés seront inscrits ensemble.'
                  : p.kind === 'nutrition_plan'
                    ? 'Tous les jours listés seront inscrits ensemble dans ton plan (pas dans ton journal).'
                    : 'Il remplace l’objectif actuel ; l’ancien reste dans l’historique.'
              }
              value={confirmed}
              onValueChange={setConfirmed}
            />
          ) : null}
          <View className="flex-row gap-s8">
            <Button
              label="Valider"
              variant={accent}
              className="flex-1"
              loading={decide.isPending && decide.variables?.decision === 'accept'}
              disabled={decide.isPending || (explicit && !confirmed)}
              onPress={() =>
                decide.mutate({ id: p.id, decision: 'accept', explicit: explicit && confirmed })
              }
            />
            <Button
              label="Refuser"
              variant="outline"
              className="flex-1"
              disabled={decide.isPending}
              onPress={() => decide.mutate({ id: p.id, decision: 'reject' })}
            />
          </View>
          {error ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
        </View>
      ) : (
        <View className="gap-s8">
          <Chip
            label={
              p.status === 'accepted'
                ? acceptedLabel(p.kind)
                : p.status === 'rejected'
                  ? 'Refusée'
                  : 'Expirée'
            }
            variant={p.status === 'accepted' ? accent : 'neutral'}
          />
          {p.kind === 'training_change' && p.status === 'accepted' ? (
            <>
              <GarminFiles ids={appliedSessionIds(p)} />
              <Button
                label="Adapter mon plan alimentaire"
                variant="nutrition"
                size={36}
                onPress={() =>
                  router.setParams({ coach: 'nutrition', question: NUTRITION_HANDOFF_QUESTION })
                }
              />
            </>
          ) : null}
        </View>
      )}
    </Card>
  );
}

/**
 * Relais vers le coach alimentaire après un programme validé : question pré-remplie, jamais
 * envoyée seule. Le coach alimentaire voit le programme validé dans son contexte.
 */
export const NUTRITION_HANDOFF_QUESTION =
  'Mon programme d’entraînement vient de changer : prépare mon plan alimentaire des prochains jours en lien avec mes séances.';

function acceptedLabel(kind: CoachProposalRow['kind']) {
  if (kind === 'meal') return 'Ajouté au plan du jour';
  if (kind === 'day_template') return 'Journée type enregistrée';
  if (kind === 'target_change') return 'Objectif mis à jour';
  if (kind === 'training_change') return 'Programme mis à jour';
  if (kind === 'nutrition_plan') return 'Plan alimentaire inscrit';
  return 'Gardé en mémoire';
}
