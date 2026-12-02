import type { CoordinationAlertRow } from '@tandem/api-client';
import type { CoordinationSuggestion } from '@tandem/domain';
import { Button, Card, CardHeader, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useCoordinationAlerts, useDecideAlert } from './hooks';

const ERRORS: Record<string, string> = {
  '40001': 'Le plan de cette journée a changé entre-temps : rien n’a été modifié.',
  '55000': 'Tu as déjà répondu à cette alerte.',
};

/**
 * Alerte du moteur de coordination (Phase 0 § 12) : la contradiction, ses raisons sous
 * « Pourquoi ? », et ta décision. Rien ne change sans elle.
 */
export function AlertCard({ alert }: { alert: CoordinationAlertRow }) {
  const decide = useDecideAlert();
  const [why, setWhy] = useState(false);
  const s = alert.suggestion as CoordinationSuggestion | null;
  const sport = alert.owner === 'sport';
  const code = (decide.error as { code?: string } | null)?.code;
  const error = decide.error
    ? (ERRORS[code ?? ''] ?? 'La décision n’a pas pu être enregistrée.')
    : null;
  return (
    <View
      className="gap-s8 rounded-control bg-surface-2 p-s12"
      accessibilityLabel={`Alerte de coordination : ${alert.title}`}
    >
      <View className="flex-row items-start justify-between gap-s8">
        <Text variant="body" className="shrink font-semibold">
          {alert.title}
        </Text>
        <Chip
          label={sport ? 'Entraînement' : 'Alimentation'}
          variant={sport ? 'sport' : 'nutrition'}
        />
      </View>
      {alert.reasons[0] ? <Text variant="caption">{alert.reasons[0]}</Text> : null}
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
        <View className="gap-s4">
          {alert.reasons.slice(1).map((r) => (
            <Text key={r} variant="caption">
              • {r}
            </Text>
          ))}
          <ProvenanceBadge kind="computed" source={alert.algorithms.join(', ')} />
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-s8">
        {s?.kind === 'set_day_type' ? (
          <Button
            label={`Passer en « ${s.day_type_name} »`}
            variant="nutrition"
            size={36}
            loading={decide.isPending && decide.variables?.decision === 'accept'}
            disabled={decide.isPending}
            onPress={() => decide.mutate({ id: alert.id, decision: 'accept' })}
          />
        ) : null}
        {s?.kind === 'ask_coach' ? (
          <Button
            label={s.coach === 'sport' ? 'Demander au coach sportif' : 'Demander au coach'}
            variant={s.coach === 'sport' ? 'sport' : 'nutrition'}
            size={36}
            disabled={decide.isPending}
            onPress={() => {
              // La question est pré-remplie ; l'alerte est rangée comme traitée.
              decide.mutate({ id: alert.id, decision: 'accept' });
              router.push({ pathname: '/coach', params: { coach: s.coach, question: s.prompt } });
            }}
          />
        ) : null}
        <Button
          label="Ignorer"
          variant="outline"
          size={36}
          loading={decide.isPending && decide.variables?.decision === 'dismiss'}
          disabled={decide.isPending}
          onPress={() => decide.mutate({ id: alert.id, decision: 'dismiss' })}
        />
      </View>
      {error ? (
        <Text variant="caption" className="text-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Carte d'Accueil : n'apparaît que s'il y a quelque chose à coordonner. */
export function CoordinationCard({ today }: { today: string }) {
  const alerts = useCoordinationAlerts(today);
  const open = alerts.data ?? [];
  if (!open.length) return null;
  return (
    <Card className="gap-s12">
      <CardHeader
        title="Sport et nutrition"
        right={<Chip label={`${open.length} à voir`} variant="accent" />}
      />
      <Text variant="secondary" className="text-[14px]">
        Le moteur de coordination a repéré {open.length > 1 ? 'des points' : 'un point'} à accorder
        entre ton programme, ton plan alimentaire et ta récupération.
      </Text>
      {open.map((a) => (
        <AlertCard key={a.id} alert={a} />
      ))}
    </Card>
  );
}
