import type { ImportBatchRow, ImportResult } from '@tandem/api-client';
import {
  IMPORT_RESOLUTION_LABELS,
  IMPORT_SOURCE_LABELS,
  utcToZoned,
  type ImportAction,
  type ImportSource,
  type NormalizedBatch,
  type UnitSystem,
} from '@tandem/domain';
import { MERGE_FIELD_LABELS, summarizePlan, type ActivityPlanItem } from '@tandem/integrations';
import { Button, Card, ChoiceChip, Chip, Text } from '@tandem/ui';
import { ActivityIndicator, View } from 'react-native';

import { distanceText, durationText } from '@/features/sport/format';
import { longDate, shortDate, sportLabels } from '@/features/sport/labels';

import { useActivityImports } from './hooks';

const sourceLabel = (s: string) => IMPORT_SOURCE_LABELS[s as ImportSource] ?? s;

const dateTime = (iso: string, tz: string) => {
  const z = utcToZoned(iso, tz);
  return `${shortDate(z.date)} · ${z.time}`;
};

/** Provenance d'une activité importée (fiche activité). Rien pour une saisie sans import. */
export function ImportProvenance({ activityId }: { activityId: string }) {
  const links = useActivityImports(activityId);
  if (!links.data?.length) return null;
  return (
    <View className="gap-s4">
      {links.data.map((l) => (
        <Text key={l.id} variant="caption">
          {l.resolution === 'merged'
            ? l.fill_only
              ? 'Complétée par'
              : 'Mesures de'
            : l.resolution === 'created'
              ? 'Importée de'
              : 'Doublon ignoré de'}{' '}
          {sourceLabel(l.source_type)}
          {l.origin ? ` (${l.origin})` : ''} le {longDate(l.imported_at.slice(0, 10))}
        </Text>
      ))}
    </View>
  );
}

const ACTION_LABELS: Record<Exclude<ImportAction, 'known'>, string> = {
  create: 'Ajouter',
  merge: 'Fusionner',
  ignore: 'Ignorer',
};

/** Aperçu d'un lot avant import : chaque séance avec la décision proposée, modifiable. */
export function ImportPreview({
  source,
  batch,
  plan,
  timezone,
  units,
  healthConsent,
  onAction,
  onConfirm,
  onCancel,
}: {
  source: ImportSource;
  batch: NormalizedBatch;
  plan: ActivityPlanItem[];
  timezone: string;
  units: UnitSystem;
  healthConsent: boolean;
  onAction: (index: number, action: ImportAction) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const s = summarizePlan(plan);
  const health = batch.sleep.length + batch.daily.length + batch.weights.length;
  const nothing = s.create + s.merge + s.ignore === 0 && (health === 0 || !healthConsent);
  return (
    <Card variant="featured" className="gap-s12">
      <Text variant="card-title" accessibilityRole="header">
        Aperçu · {sourceLabel(source)}
      </Text>
      <Text variant="secondary">
        {[
          s.create ? `${s.create} séance${s.create > 1 ? 's' : ''} à ajouter` : null,
          s.merge ? `${s.merge} à fusionner` : null,
          s.ignore
            ? `${s.ignore} doublon${s.ignore > 1 ? 's' : ''} ignoré${s.ignore > 1 ? 's' : ''}`
            : null,
          s.known ? `${s.known} déjà importée${s.known > 1 ? 's' : ''}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Aucune séance.'}
      </Text>
      {health ? (
        <Text variant="secondary">
          {healthConsent
            ? [
                batch.sleep.length
                  ? `${batch.sleep.length} nuit${batch.sleep.length > 1 ? 's' : ''}`
                  : null,
                batch.daily.length
                  ? `${batch.daily.length} jour${batch.daily.length > 1 ? 's' : ''} de FC de repos / VFC`
                  : null,
                batch.weights.length
                  ? `${batch.weights.length} mesure${batch.weights.length > 1 ? 's' : ''} corporelle${batch.weights.length > 1 ? 's' : ''}${bodyFatLabel(batch.weights.filter((w) => w.bodyFatPct !== null).length)}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : 'Sommeil, FC de repos, pesées et masse grasse ne seront pas importés sans ton accord pour les données de santé.'}
        </Text>
      ) : null}

      {plan.map((p, i) =>
        p.action === 'known' ? null : (
          <View
            key={`${p.activity.source}-${p.activity.externalId}`}
            className="gap-s8 border-t border-line pt-s12"
          >
            <View className="flex-row flex-wrap items-center gap-s8">
              <Chip label={sportLabels[p.activity.sport]} variant="sport" />
              <Text variant="body" className="font-semibold">
                {dateTime(p.activity.startedAt, timezone)}
              </Text>
            </View>
            <Text variant="secondary">
              {[
                p.activity.title,
                durationText(p.activity.durationS),
                p.activity.distanceM ? distanceText(p.activity.distanceM, units) : null,
                p.activity.avgHr && healthConsent ? `FC ${p.activity.avgHr} bpm` : null,
                p.activity.origin,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text variant="caption">
              {p.reason}
              {p.target
                ? ` Séance concernée : ${p.target.title ?? sportLabels[p.target.sport]}, ${dateTime(p.target.started_at, timezone)}.`
                : ''}
              {p.action === 'merge' && p.changes.length
                ? ` Modifie : ${p.changes.map((c) => MERGE_FIELD_LABELS[c]).join(', ')}.`
                : ''}
            </Text>
            <View className="flex-row flex-wrap gap-s8">
              {(['create', 'merge', 'ignore'] as const)
                .filter((a) => a !== 'merge' || p.target)
                .map((a) => (
                  <ChoiceChip
                    key={a}
                    label={ACTION_LABELS[a]}
                    selected={p.action === a}
                    onPress={() => onAction(i, a)}
                  />
                ))}
            </View>
          </View>
        ),
      )}

      {batch.rejected.length ? (
        <View className="gap-s4 border-t border-line pt-s12">
          <Text variant="body" className="font-semibold">
            Non importé
          </Text>
          {batch.rejected.slice(0, 20).map((r, i) => (
            <Text key={i} variant="caption">
              {r.reason}
            </Text>
          ))}
        </View>
      ) : null}

      <View className="gap-s8">
        <Button label="Importer" onPress={onConfirm} disabled={nothing} />
        <Button label="Annuler" variant="outline" onPress={onCancel} />
      </View>
    </Card>
  );
}

export function ImportResultCard({
  source,
  result,
  rejected,
  onClose,
}: {
  source: ImportSource;
  result: ImportResult;
  rejected: NormalizedBatch['rejected'];
  onClose: () => void;
}) {
  const parts = [
    result.created
      ? `${result.created} séance${result.created > 1 ? 's' : ''} ajoutée${result.created > 1 ? 's' : ''}`
      : null,
    result.merged ? `${result.merged} fusionnée${result.merged > 1 ? 's' : ''}` : null,
    result.ignored
      ? `${result.ignored} doublon${result.ignored > 1 ? 's' : ''} ignoré${result.ignored > 1 ? 's' : ''}`
      : null,
    result.known ? `${result.known} déjà importée${result.known > 1 ? 's' : ''}` : null,
    result.sleep ? `${result.sleep} nuit${result.sleep > 1 ? 's' : ''}` : null,
    result.daily ? `${result.daily} jour${result.daily > 1 ? 's' : ''} de FC de repos / VFC` : null,
    result.weights
      ? `${result.weights} mesure${result.weights > 1 ? 's' : ''} corporelle${result.weights > 1 ? 's' : ''}`
      : null,
  ].filter(Boolean);
  return (
    <Card className="gap-s8" accessibilityLiveRegion="polite">
      <Chip label="Import terminé" variant="recovery" />
      <Text variant="body">
        {sourceLabel(source)} : {parts.length ? parts.join(', ') : 'rien de nouveau'}.
      </Text>
      {result.skipped_health ? (
        <Text variant="caption">
          {result.skipped_health} donnée{result.skipped_health > 1 ? 's' : ''} de santé non importée
          {result.skipped_health > 1 ? 's' : ''} (FC, sommeil, poids) : ton accord pour les données
          de santé est nécessaire.
        </Text>
      ) : null}
      {rejected.length ? (
        <Text variant="caption">
          {rejected.length} élément{rejected.length > 1 ? 's' : ''} écarté
          {rejected.length > 1 ? 's' : ''} (illisible, incomplet ou hors limites).
        </Text>
      ) : null}
      <Button label="OK" variant="outline" onPress={onClose} />
    </Card>
  );
}

export function WorkingCard({ message }: { message: string }) {
  return (
    <Card className="flex-row items-center gap-s12" accessibilityLiveRegion="polite">
      <ActivityIndicator accessibilityLabel={message} />
      <Text variant="body">{message}</Text>
    </Card>
  );
}

export function BatchHistory({
  batches,
  timezone,
}: {
  batches: ImportBatchRow[];
  timezone: string;
}) {
  if (!batches.length) {
    return <Text variant="secondary">Aucun import pour l’instant.</Text>;
  }
  return (
    <View className="gap-s8">
      {batches.map((b) => {
        const parts = [
          b.created_count
            ? `${b.created_count} ${IMPORT_RESOLUTION_LABELS.created.toLowerCase()}${b.created_count > 1 ? 's' : ''}`
            : null,
          b.merged_count ? `${b.merged_count} fusionnée${b.merged_count > 1 ? 's' : ''}` : null,
          b.sleep_count ? `${b.sleep_count} nuit${b.sleep_count > 1 ? 's' : ''}` : null,
          b.daily_count ? `${b.daily_count} j. FC repos` : null,
          b.weight_count
            ? `${b.weight_count} mesure${b.weight_count > 1 ? 's' : ''} corporelle${b.weight_count > 1 ? 's' : ''}`
            : null,
        ].filter(Boolean);
        return (
          <View key={b.id} className="gap-[2px]">
            <Text variant="body" className="font-semibold">
              {sourceLabel(b.source_type)} · {dateTime(b.created_at, timezone)}
            </Text>
            <Text variant="caption" numberOfLines={2}>
              {b.label ? `${b.label} · ` : ''}
              {parts.length ? parts.join(', ') : 'rien de nouveau'}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** « (dont 3 avec masse grasse) » ; vide sans masse grasse. */
function bodyFatLabel(n: number): string {
  return n ? ` (dont ${n} avec masse grasse)` : '';
}
