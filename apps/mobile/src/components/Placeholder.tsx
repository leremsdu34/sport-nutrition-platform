import { Card, Chip, EmptyState, Text } from '@tandem/ui';

import { Screen } from './Screen';

/** Écran provisoire : la rubrique existe, son contenu arrive dans la phase indiquée. */
export function Placeholder({
  title,
  question,
  phase,
}: {
  title: string;
  question: string;
  phase: string;
}) {
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      <Card>
        <EmptyState title={question} body={`Cette rubrique sera construite en ${phase}.`} />
        <Chip label={phase} variant="accent" />
      </Card>
    </Screen>
  );
}
