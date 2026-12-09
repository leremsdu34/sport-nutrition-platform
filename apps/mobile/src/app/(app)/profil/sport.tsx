import type { ProfileBundle } from '@tandem/api-client';
import {
  EQUIPMENT,
  ISO_WEEKDAYS,
  SPORT_LEVELS,
  SPORT_TYPES,
  TIME_SLOTS,
  type Equipment,
  type IsoWeekday,
  type SportLevel,
  type SportType,
  type TimeSlot,
} from '@tandem/domain';
import { Text } from '@tandem/ui';
import { decimalInputSchema, userSportInputSchema, type UserSportInput } from '@tandem/validation';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import {
  ChipGroup,
  ProfileLoader,
  SaveBar,
  Section,
  firstIssue,
} from '@/features/profile/components';
import { useProfileMutation } from '@/features/profile/hooks';
import {
  dayLabels,
  equipmentLabels,
  levelLabels,
  slotLabels,
  sportLabels,
  toggleIn,
} from '@/features/profile/labels';

export default function SportScreen() {
  return (
    <ProfileLoader
      title="Sport"
      intro="Tes sports, ton rythme habituel et tes disponibilités : le coach sportif s’appuie dessus pour proposer des séances réalistes."
    >
      {(b) => <SportEditor bundle={b} />}
    </ProfileLoader>
  );
}

interface SportDraft {
  level: SportLevel | null;
  perWeek: string;
  duration: string;
}

const toText = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

function parseOptional(text: string): number | null | 'invalid' {
  if (text.trim() === '') return null;
  const r = decimalInputSchema.safeParse(text);
  return r.success ? r.data : 'invalid';
}

function SportEditor({ bundle: b }: { bundle: ProfileBundle }) {
  const [drafts, setDrafts] = useState<Partial<Record<SportType, SportDraft>>>(() =>
    Object.fromEntries(
      b.sports.map((s) => [
        s.sport,
        {
          level: s.level,
          perWeek: toText(s.sessions_per_week),
          duration: toText(s.usual_duration_min),
        },
      ]),
    ),
  );
  const [days, setDays] = useState<IsoWeekday[]>(b.training.available_days as IsoWeekday[]);
  const [slots, setSlots] = useState<TimeSlot[]>(b.training.preferred_slots as TimeSlot[]);
  const [equipment, setEquipment] = useState<Equipment[]>(b.training.equipment as Equipment[]);
  const [levelText, setLevelText] = useState(b.training.level_description ?? '');
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const selected = SPORT_TYPES.filter((s) => drafts[s]);
  const save = useProfileMutation(
    async (svc, input: { sports: UserSportInput[]; removed: string[] }) => {
      for (const id of input.removed) await svc.deleteSport(id);
      for (const s of input.sports) await svc.upsertSport(s);
      await svc.updateTraining({
        available_days: [...days].sort((x, y) => x - y),
        preferred_slots: slots,
        equipment,
        level_description: levelText,
      });
    },
  );

  const toggleSport = (s: SportType) => {
    setStatus('idle');
    setDrafts((d) => {
      const next = { ...d };
      if (next[s]) delete next[s];
      else next[s] = { level: null, perWeek: '', duration: '' };
      return next;
    });
  };
  const patch = (s: SportType, p: Partial<SportDraft>) =>
    setDrafts((d) => ({ ...d, [s]: { ...(d[s] as SportDraft), ...p } }));

  const submit = async () => {
    const sports: UserSportInput[] = [];
    for (const s of selected) {
      const d = drafts[s] as SportDraft;
      const perWeek = parseOptional(d.perWeek);
      const duration = parseOptional(d.duration);
      if (perWeek === 'invalid' || duration === 'invalid') {
        return setError(`${sportLabels[s]} : nombre attendu`);
      }
      const parsed = userSportInputSchema.safeParse({
        sport: s,
        level: d.level,
        sessions_per_week: perWeek,
        usual_duration_min: duration == null ? null : Math.round(duration),
      });
      if (!parsed.success) return setError(`${sportLabels[s]} : ${firstIssue(parsed.error)}`);
      sports.push(parsed.data);
    }
    setError(null);
    const removed = b.sports.filter((s) => !drafts[s.sport]).map((s) => s.id);
    try {
      await save.mutateAsync({ sports, removed });
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <Section title="Sports pratiqués">
        <ChipGroup
          options={SPORT_TYPES}
          labels={sportLabels}
          selected={selected}
          onToggle={toggleSport}
        />
      </Section>

      {selected.map((s) => {
        const d = drafts[s] as SportDraft;
        return (
          <Section key={s} title={sportLabels[s]}>
            <Text variant="caption">Niveau</Text>
            <ChipGroup
              options={SPORT_LEVELS}
              labels={levelLabels}
              selected={d.level ? [d.level] : []}
              onToggle={(l) => patch(s, { level: d.level === l ? null : l })}
            />
            <View className="gap-s12 md:flex-row">
              <View className="flex-1">
                <TextField
                  label="Séances par semaine"
                  keyboardType="decimal-pad"
                  value={d.perWeek}
                  onChangeText={(t) => patch(s, { perWeek: t })}
                />
              </View>
              <View className="flex-1">
                <TextField
                  label="Durée habituelle (min)"
                  keyboardType="number-pad"
                  value={d.duration}
                  onChangeText={(t) => patch(s, { duration: t })}
                />
              </View>
            </View>
          </Section>
        );
      })}

      <Section
        title="Ton niveau, en quelques phrases"
        hint="Ce que tu fais aujourd’hui (séances repères, chronos, durée courue en continu, charges), ton historique et ce que tu vises. Les coachs s’en servent comme point de départ pour juger ta progression et la suite."
      >
        <TextField
          label="Mon niveau"
          value={levelText}
          onChangeText={(t) => {
            setStatus('idle');
            setLevelText(t);
          }}
          multiline
          maxLength={1000}
          placeholder="Ex. : je reprends la course depuis 3 mois, 15 min en continu au plus ; 10 km en 1 h 05 il y a 2 ans ; objectif : 10 km en 1 h."
          textAlignVertical="top"
          className="min-h-[110px] rounded-control border border-line bg-surface px-s12 py-s8 font-sans text-body text-ink"
        />
      </Section>

      <Section
        title="Disponibilités"
        hint="Les jours où tu peux t’entraîner, et tes créneaux préférés."
      >
        <ChipGroup
          options={ISO_WEEKDAYS}
          labels={dayLabels}
          selected={days}
          onToggle={(d) => setDays((l) => toggleIn(l, d))}
        />
        <ChipGroup
          options={TIME_SLOTS}
          labels={slotLabels}
          selected={slots}
          onToggle={(v) => setSlots((l) => toggleIn(l, v))}
        />
      </Section>

      <Section title="Matériel disponible">
        <ChipGroup
          options={EQUIPMENT}
          labels={equipmentLabels}
          selected={equipment}
          onToggle={(v) =>
            setEquipment((l) =>
              v === 'none'
                ? l.includes('none')
                  ? []
                  : ['none']
                : toggleIn(
                    l.filter((x) => x !== 'none'),
                    v,
                  ),
            )
          }
        />
      </Section>

      <Text variant="caption">
        Une blessure ou une gêne à prendre en compte ? Ajoute-la dans « Santé et contraintes ».
      </Text>
      <SaveBar
        onSave={() => void submit()}
        pending={save.isPending}
        status={status}
        error={error}
      />
    </>
  );
}
