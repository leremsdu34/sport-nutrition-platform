import type { DecisionJournalEntry } from '@tandem/api-client';
import {
  COORDINATION_STATUS_LABELS,
  PROPOSAL_STATUS_LABELS,
  type CoordinationAlertStatus,
  type ProposalComputed,
} from '@tandem/domain';
import { Card, Chip, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { coachLabels, proposalKindLabels } from '@/features/coach/labels';
import { useDecisionJournal } from '@/features/coordination/hooks';
import { QueryState, SportScreen } from '@/features/sport/components';

const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * Journal des décisions (cahier § 10 ; Phase 0 § 12.1) : chaque proposition des coachs et
 * chaque alerte du moteur de coordination, avec ta réponse, les raisons, les contrôles et les
 * versions des moteurs utilisées. Lecture seule.
 */
export default function DecisionJournalScreen() {
  const journal = useDecisionJournal();
  return (
    <SportScreen
      title="Journal des décisions"
      intro="Tout ce que les coachs et le moteur de coordination t’ont proposé, et ce que tu as décidé. Les chiffres viennent des moteurs de l’app."
    >
      <QueryState query={journal} label="le journal des décisions">
        {(entries) =>
          entries.length ? (
            <View className="gap-s12">
              {entries.map((e) => (
                <Entry
                  key={e.source === 'coach' ? `p-${e.proposal.id}` : `a-${e.alert.id}`}
                  e={e}
                />
              ))}
            </View>
          ) : (
            <EmptyState
              title="Aucune décision pour l’instant"
              body="Les propositions des coachs et les alertes de coordination apparaîtront ici, avec ta réponse."
            />
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function Entry({ e }: { e: DecisionJournalEntry }) {
  const [open, setOpen] = useState(false);
  const isCoach = e.source === 'coach';
  const title = isCoach ? e.proposal.title : e.alert.title;
  const sport = isCoach ? e.proposal.coach === 'sport' : e.alert.owner === 'sport';
  const origin = isCoach
    ? `Coach ${coachLabels[e.proposal.coach].toLowerCase()} · ${proposalKindLabels[e.proposal.kind]}`
    : 'Moteur de coordination';
  const status = isCoach
    ? PROPOSAL_STATUS_LABELS[e.proposal.status]
    : COORDINATION_STATUS_LABELS[e.alert.status as CoordinationAlertStatus];
  const positive = isCoach ? e.proposal.status === 'accepted' : e.alert.status === 'accepted';
  const computed = isCoach ? ((e.proposal.computed ?? {}) as Partial<ProposalComputed>) : null;
  const reasons = isCoach
    ? [
        e.proposal.rationale,
        ...(computed?.checks ?? []).map((c) => `✓ ${c}`),
        ...(computed?.warnings ?? []),
      ]
    : e.alert.reasons;
  const algorithms = isCoach ? e.proposal.algorithms : e.alert.algorithms;
  return (
    <Card className="gap-s8">
      <View className="flex-row items-start justify-between gap-s8">
        <Text variant="body" className="shrink font-semibold">
          {title}
        </Text>
        <Chip label={status} variant={positive ? (sport ? 'sport' : 'nutrition') : 'neutral'} />
      </View>
      <Text variant="caption">
        {origin} · {when(e.at)}
        {e.decidedAt ? ` · réponse le ${when(e.decidedAt)}` : ''}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        className="min-h-touch justify-center"
      >
        <Text variant="label" className={sport ? 'text-sport' : 'text-nutrition'}>
          {open ? 'Masquer le détail' : 'Pourquoi ?'}
        </Text>
      </Pressable>
      {open ? (
        <View className="gap-s4 rounded-control bg-surface-2 p-s12">
          {reasons.filter(Boolean).map((r, i) => (
            <Text key={`${i}-${r}`} variant="caption">
              {r}
            </Text>
          ))}
          {algorithms.length ? (
            <ProvenanceBadge kind="computed" source={algorithms.join(', ')} />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
