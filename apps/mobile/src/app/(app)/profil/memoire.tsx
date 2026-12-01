import type { CoachMemoryRow } from '@tandem/api-client';
import { MEMORY_CATEGORIES, type MemoryCategory } from '@tandem/domain';
import { Button, Card, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { useMemory, useMemoryMutation } from '@/features/coach/hooks';
import { memoryCategoryLabels } from '@/features/coach/labels';
import { QueryState, SportScreen } from '@/features/sport/components';

/**
 * Mémoire du coach (cahier § 10.5) : ce que le coach garde d'une conversation à l'autre.
 * Visible, modifiable et supprimable ; rien n'y entre sans ton accord.
 */
export default function CoachMemoryScreen() {
  const memory = useMemory();
  const [editing, setEditing] = useState<CoachMemoryRow | 'new' | null>(null);
  return (
    <SportScreen
      title="Mémoire du coach"
      intro="Ce que le coach retient sur toi. Il ne l’enrichit qu’avec ton accord ; tu peux tout modifier ou supprimer."
    >
      {editing ? (
        <Editor item={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      ) : (
        <Button label="Ajouter un élément" variant="secondary" onPress={() => setEditing('new')} />
      )}
      <QueryState query={memory} label="la mémoire du coach">
        {(items) =>
          items.length ? (
            <>
              {MEMORY_CATEGORIES.filter((c) => items.some((i) => i.category === c)).map((c) => (
                <Card key={c} className="gap-s8">
                  <Text variant="card-title">{memoryCategoryLabels[c]}</Text>
                  {items
                    .filter((i) => i.category === c)
                    .map((i) => (
                      <Item key={i.id} item={i} onEdit={() => setEditing(i)} />
                    ))}
                </Card>
              ))}
            </>
          ) : (
            <Card>
              <EmptyState
                title="Rien en mémoire pour l’instant"
                body="Quand tu exprimes une préférence durable, le coach te propose de la retenir."
              />
            </Card>
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function Item({ item, onEdit }: { item: CoachMemoryRow; onEdit: () => void }) {
  const remove = useMemoryMutation((s, id: string) => s.deleteMemory(id));
  return (
    <View className="gap-s4 border-t border-line pt-s8">
      <Text variant="body">{item.content}</Text>
      <Text variant="caption">
        {item.source === 'coach' ? 'Proposé par le coach, validé par toi' : 'Ajouté par toi'}
      </Text>
      <View className="flex-row gap-s8">
        <Button label="Modifier" variant="outline" size={36} onPress={onEdit} />
        <Button
          label="Supprimer"
          variant="outline"
          size={36}
          loading={remove.isPending}
          onPress={() => remove.mutate(item.id)}
        />
      </View>
    </View>
  );
}

function Editor({ item, onDone }: { item: CoachMemoryRow | null; onDone: () => void }) {
  const [category, setCategory] = useState<MemoryCategory>(item?.category ?? 'preferences');
  const [content, setContent] = useState(item?.content ?? '');
  const save = useMemoryMutation((s, v: { category: MemoryCategory; content: string }) =>
    item ? s.updateMemory(item.id, v) : s.addMemory(v),
  );
  const valid = content.trim().length > 0 && content.length <= 500;
  return (
    <Card className="gap-s12">
      <View className="flex-row flex-wrap gap-s8">
        {MEMORY_CATEGORIES.map((c) => (
          <ChoiceChip
            key={c}
            label={memoryCategoryLabels[c]}
            selected={category === c}
            onPress={() => setCategory(c)}
          />
        ))}
      </View>
      <TextField
        label="À retenir"
        value={content}
        onChangeText={setContent}
        maxLength={500}
        multiline
        placeholder="Ex. : je déjeune au bureau, sans micro-ondes."
      />
      <Text variant="caption">
        Pas d’information médicale : elle a sa place dans Santé et contraintes.
      </Text>
      <View className="flex-row gap-s8">
        <Button
          label="Enregistrer"
          variant="nutrition"
          className="flex-1"
          disabled={!valid}
          loading={save.isPending}
          onPress={() => save.mutate({ category, content: content.trim() }, { onSuccess: onDone })}
        />
        <Button label="Annuler" variant="outline" className="flex-1" onPress={onDone} />
      </View>
    </Card>
  );
}
