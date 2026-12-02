import { Card, Text } from '@tandem/ui';
import { View } from 'react-native';

import { legalVersionLabel, privacyPolicy, termsOfUse, type LegalSection } from './policy';

function Sections({ sections }: { sections: readonly LegalSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <Card key={s.title} className="gap-s8">
          <Text variant="card-title" accessibilityRole="header">
            {s.title}
          </Text>
          {s.paragraphs.map((p) => (
            <Text key={p} variant="secondary">
              {p}
            </Text>
          ))}
        </Card>
      ))}
    </>
  );
}

/** Politique de confidentialité puis conditions d'utilisation, version affichée en bas. */
export function LegalText() {
  return (
    <View className="gap-s12">
      <Sections sections={privacyPolicy} />
      <Sections sections={termsOfUse} />
      <Text variant="caption">{legalVersionLabel}</Text>
    </View>
  );
}
