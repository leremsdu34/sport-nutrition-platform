import type { CoachProposalRow } from '@tandem/api-client';
import type { ComputedLine, ProposalComputed, ProposalTotals, TargetField } from '@tandem/domain';
import { Button, Card, CardHeader, Chip, ProvenanceBadge, Text, Toggle } from '@tandem/ui';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { mealSlotLabels } from '@/features/nutrition/labels';

import { useDecideProposal } from './hooks';
import { DECISION_ERRORS, proposalKindLabels, targetFieldLabels, targetUnit } from './labels';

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
      {n0(t.energy_kcal)} kcal · P {n1(t.protein_g)} g · G {n1(t.carbs_g)} g · L {n1(t.fat_g)} g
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
            variant={p.kind === 'memory' ? 'neutral' : 'nutrition'}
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
        <Text variant="label" className="text-nutrition">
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
            source={p.algorithms.join(', ') || 'moteur nutritionnel'}
          />
        </View>
      ) : null}

      {p.status === 'pending' ? (
        <View className="gap-s8">
          {explicit ? (
            <Toggle
              label="Je confirme ce changement d’objectif"
              description="Il remplace l’objectif actuel ; l’ancien reste dans l’historique."
              value={confirmed}
              onValueChange={setConfirmed}
            />
          ) : null}
          <View className="flex-row gap-s8">
            <Button
              label="Valider"
              variant="nutrition"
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
        <Chip
          label={
            p.status === 'accepted'
              ? acceptedLabel(p.kind)
              : p.status === 'rejected'
                ? 'Refusée'
                : 'Expirée'
          }
          variant={p.status === 'accepted' ? 'nutrition' : 'neutral'}
        />
      )}
    </Card>
  );
}

function acceptedLabel(kind: CoachProposalRow['kind']) {
  if (kind === 'meal') return 'Ajouté au plan du jour';
  if (kind === 'day_template') return 'Journée type enregistrée';
  if (kind === 'target_change') return 'Objectif mis à jour';
  return 'Gardé en mémoire';
}
