import { Button, Icon, Text, semantic } from '@tandem/ui';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { Attachment, useAttachments } from '@/features/coach/hooks';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/**
 * Pièce jointe au coach, commune à toutes les zones de saisie (onglet Coach, cartes coach des
 * écrans Nutrition et Sport, fiche de séance ; demande de Remi du 15/12/2026) : bouton trombone
 * et liste des documents joints au prochain message.
 */
export function AttachButton({
  attachments,
  disabled = false,
  size = 44,
}: {
  attachments: ReturnType<typeof useAttachments>;
  disabled?: boolean;
  size?: 44 | 36;
}) {
  const scheme = useThemeScheme();
  const off = disabled || attachments.full;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Joindre un document"
      accessibilityHint="PDF, photo ou fichier texte de 5 Mo au plus. Seul son texte est conservé."
      accessibilityState={{ disabled: off }}
      disabled={off}
      hitSlop={size === 36 ? 4 : 0}
      onPress={() => void attachments.add()}
      style={{ width: size, height: size }}
      className={`items-center justify-center rounded-pill bg-surface-2 ${
        off ? 'opacity-50' : 'active:opacity-80'
      }`}
    >
      <Icon name="attach" size={size === 36 ? 18 : 20} color={semantic['ink-2'][scheme]} />
    </Pressable>
  );
}

const ATTACHMENT_STATUS: Record<Attachment['status'], string> = {
  reading: 'Lecture en cours…',
  ready: 'Prêt à envoyer',
  error: 'Non joint',
};

export function AttachmentList({
  attachments,
  className,
}: {
  attachments: ReturnType<typeof useAttachments>;
  className?: string;
}) {
  if (!attachments.items.length) return null;
  return (
    <View className={`gap-s8 ${className ?? ''}`}>
      {attachments.items.map((a) => (
        <AttachmentRow key={a.key} a={a} onRemove={() => attachments.remove(a.key)} />
      ))}
    </View>
  );
}

function AttachmentRow({ a, onRemove }: { a: Attachment; onRemove: () => void }) {
  return (
    <View className="flex-row items-center gap-s8 rounded-control bg-surface-2 px-s12 py-s8">
      {a.status === 'reading' ? <ActivityIndicator /> : null}
      <View className="flex-1 gap-s4">
        <Text variant="body" numberOfLines={1}>
          {a.name}
        </Text>
        <Text
          variant="caption"
          className={a.status === 'error' ? 'text-error' : undefined}
          accessibilityRole={a.status === 'error' ? 'alert' : undefined}
        >
          {a.status === 'error'
            ? (a.error ?? ATTACHMENT_STATUS.error)
            : ATTACHMENT_STATUS[a.status]}
        </Text>
      </View>
      <Button
        label="Retirer"
        variant="outline"
        size={36}
        accessibilityLabel={`Retirer ${a.name}`}
        disabled={a.status === 'reading'}
        onPress={onRemove}
      />
    </View>
  );
}

/** Message envoyé quand on n'écrit rien mais qu'on joint un ou plusieurs documents. */
export function attachmentOnlyMessage(count: number): string {
  return count > 1 ? 'Analyse ces documents.' : count ? 'Analyse ce document.' : '';
}
