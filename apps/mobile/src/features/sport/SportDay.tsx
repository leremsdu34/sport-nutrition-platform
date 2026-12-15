import type { ActivityRow, PlannedSessionRow } from '@tandem/api-client';
import { Button, Chip, Text, shadows } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { GradientBadge } from '@/components/Gradient';
import { onHero } from '@/components/HeroParts';
import { sessionTypeLabel } from '@/features/sport/components';
import { durationText } from '@/features/sport/format';
import { dayLabels, longDate, sportLabels } from '@/features/sport/labels';

/**
 * Écran Sport « séance du jour en vedette » (proposition A choisie par Remi le 11/12/2026) :
 * semaine dans l'en-tête, carte de la séance du jour choisi, chiffres du jour, prochaines
 * séances, puis le coach en grande conversation. Une séance se valide par la synchronisation
 * (Health Connect), jamais par un bouton.
 */

const weekday = (date: string) =>
  (new Date(`${date}T00:00:00Z`).getUTCDay() || 7) as keyof typeof dayLabels;

/** Séances du jour à montrer : ni annulées, ni remplacées. */
export const daySessions = (planned: readonly PlannedSessionRow[], date: string) =>
  planned.filter(
    (p) => p.scheduled_on === date && p.status !== 'replaced' && p.status !== 'cancelled',
  );

/** Semaine posée sur le dégradé : 7 jours, repère réalisé (plein) ou prévu (cercle). */
export function HeroWeek({
  dates,
  today,
  selected,
  onSelect,
  planned,
  activities,
  onPrev,
  onNext,
}: {
  dates: readonly string[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
  planned: readonly PlannedSessionRow[];
  activities: readonly ActivityRow[];
  onPrev: () => void;
  onNext: () => void;
}) {
  const arrow = (label: string, a11y: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      hitSlop={8}
      className="w-[20px] items-center justify-center self-stretch active:opacity-70"
    >
      <Text className="font-bold text-[18px]" style={{ color: onHero }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View className="flex-row items-center gap-[2px]">
      {arrow('‹', 'Semaine précédente', onPrev)}
      {dates.map((d) => {
        const isSel = d === selected;
        const done = activities.some((a) => a.local_date === d);
        const open = daySessions(planned, d).some(
          (p) => p.status === 'planned' && !activities.some((a) => a.planned_session_id === p.id),
        );
        const missed = open && d < today;
        const color = isSel ? undefined : onHero;
        const isToday = d === today;
        return (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={`${longDate(d)}${d === today ? ', aujourd’hui' : ''}${
              done ? ', séance réalisée' : ''
            }${open ? (missed ? ', séance non réalisée' : ', séance prévue') : ''}`}
            onPress={() => onSelect(d)}
            className={`flex-1 items-center gap-[2px] rounded-control py-s8 active:opacity-80 ${
              isSel ? 'bg-surface' : ''
            }`}
            // Jour actuel encadré : contour blanc, fond éclairci et « Auj. » (choix C de Remi, 15/12).
            style={
              isToday
                ? {
                    borderWidth: 2,
                    borderColor: onHero,
                    backgroundColor: isSel ? undefined : `${onHero}33`,
                  }
                : undefined
            }
          >
            <Text
              className={`text-[12px] leading-[16px] ${isSel ? 'text-energy' : ''} ${
                isToday ? 'font-extrabold' : ''
              }`}
              style={color ? { color, opacity: 0.9 } : undefined}
            >
              {isToday ? 'Auj.' : dayLabels[weekday(d)]}
            </Text>
            <Text
              className={`font-bold text-[17px] leading-[22px] ${isSel ? 'text-energy' : ''}`}
              style={color ? { color } : undefined}
            >
              {Number(d.slice(8))}
            </Text>
            <View className="h-[9px] flex-row items-center gap-[2px]">
              {done ? (
                <View
                  className={`h-[8px] w-[8px] rounded-pill ${isSel ? 'bg-energy' : ''}`}
                  style={isSel ? undefined : { backgroundColor: onHero }}
                />
              ) : null}
              {open ? (
                <View
                  className={`h-[8px] w-[8px] rounded-pill border-2 ${
                    missed ? 'border-warn' : isSel ? 'border-energy' : ''
                  }`}
                  style={missed || isSel ? undefined : { borderColor: onHero }}
                />
              ) : null}
            </View>
          </Pressable>
        );
      })}
      {arrow('›', 'Semaine suivante', onNext)}
    </View>
  );
}

/** Carte blanche de l'en-tête : la (ou les) séance(s) du jour choisi, ou le repos. */
export function DayHeroCard({
  date,
  today,
  planned,
  activities,
}: {
  date: string;
  today: string;
  planned: readonly PlannedSessionRow[];
  activities: readonly ActivityRow[];
}) {
  const router = useRouter();
  const sessions = daySessions(planned, date);
  const isToday = date === today;
  const head = isToday ? 'SÉANCE DU JOUR' : `SÉANCE DU ${longDate(date).toUpperCase()}`;
  return (
    <View
      className="gap-s12 rounded-sheet bg-surface p-s16"
      style={{ boxShadow: shadows.floating }}
    >
      {sessions.length === 0 ? (
        <>
          <Text variant="caption" className="font-semibold text-energy">
            {isToday ? 'AUJOURD’HUI' : longDate(date).toUpperCase()}
          </Text>
          <View className="flex-row items-center gap-s12">
            <GradientBadge name="sky" icon="recuperation" size={48} />
            <View className="flex-1">
              <Text className="font-extrabold text-[22px] leading-[28px] text-ink">Repos</Text>
              <Text variant="caption">Aucune séance prévue ce jour-là.</Text>
            </View>
          </View>
          <Button
            variant="secondary"
            size={44}
            label="Programmer une séance"
            onPress={() => router.push({ pathname: '/sport/seance', params: { date } })}
          />
        </>
      ) : null}
      {sessions.map((p, i) => {
        const done =
          p.status === 'completed' || activities.some((a) => a.planned_session_id === p.id);
        const status = done ? 'Réalisée' : date < today ? 'Non réalisée' : 'À faire';
        const type = sessionTypeLabel(p);
        const detail = [
          type,
          p.planned_duration_min ? durationText(p.planned_duration_min * 60) : null,
          p.planned_distance_m ? `≈ ${Math.round(p.planned_distance_m / 100) / 10} km` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <View key={p.id} className={`gap-s12 ${i > 0 ? 'border-t border-line pt-s12' : ''}`}>
            <View className="flex-row items-center justify-between gap-s8">
              <Text variant="caption" className="shrink font-semibold text-energy">
                {head}
                {p.start_time ? ` · ${p.start_time.slice(0, 5)}` : ''}
              </Text>
              <Chip label={status} variant={done ? 'nutrition' : 'neutral'} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${p.title ?? sportLabels[p.sport]}, ${detail}, ${status}`}
              onPress={() => router.push({ pathname: '/sport/prevue/[id]', params: { id: p.id } })}
              className="flex-row items-center gap-s12 active:opacity-80"
            >
              <GradientBadge name="sky" icon="sport" size={48} />
              <View className="flex-1">
                <Text className="font-extrabold text-[22px] leading-[28px] text-ink">
                  {p.title ?? type ?? sportLabels[p.sport]}
                </Text>
                <Text variant="caption">
                  {sportLabels[p.sport]}
                  {detail ? ` · ${detail}` : ''}
                </Text>
              </View>
            </Pressable>
            {done ? null : (
              <Button
                variant="secondary"
                size={44}
                label="Déplacer"
                accessibilityLabel={`Déplacer ${p.title ?? 'la séance'}`}
                onPress={() =>
                  router.push({ pathname: '/sport/prevue/[id]', params: { id: p.id } })
                }
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Petite carte chiffrée du jour (temps d'entraînement, hors programme). */
export function DayStat({ label, value }: { label: string; value: string }) {
  return (
    <View
      className="flex-1 gap-s4 rounded-card bg-surface p-s12"
      style={{ boxShadow: shadows.card }}
    >
      <Text variant="caption">{label}</Text>
      <Text className="font-extrabold text-[20px] leading-[26px] text-ink">{value}</Text>
    </View>
  );
}

/** Prochaines séances après le jour choisi, lien vers le calendrier. */
export function UpcomingCard({
  after,
  planned,
}: {
  after: string;
  planned: readonly PlannedSessionRow[];
}) {
  const router = useRouter();
  const next = planned
    .filter((p) => p.scheduled_on > after && p.status === 'planned')
    .sort((a, b) =>
      `${a.scheduled_on}${a.start_time ?? ''}`.localeCompare(
        `${b.scheduled_on}${b.start_time ?? ''}`,
      ),
    )
    .slice(0, 3);
  return (
    <View className="gap-s12 rounded-card bg-surface p-s16" style={{ boxShadow: shadows.card }}>
      <View className="flex-row items-center justify-between">
        <Text variant="heading">Prochaines séances</Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/sport/calendrier')}
          hitSlop={8}
          className="active:opacity-70"
        >
          <Text variant="caption">Calendrier ›</Text>
        </Pressable>
      </View>
      {next.length === 0 ? <Text variant="caption">Rien de programmé pour la suite.</Text> : null}
      {next.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/sport/prevue/[id]', params: { id: p.id } })}
          className="flex-row items-center gap-s12 active:opacity-80"
        >
          <GradientBadge name="sky" icon="sport" size={36} />
          <View className="flex-1">
            <Text variant="heading" numberOfLines={1}>
              {p.title ?? sportLabels[p.sport]}
            </Text>
            <Text variant="caption">
              {[
                longDate(p.scheduled_on).replace(/^./, (c) => c.toUpperCase()),
                p.planned_duration_min ? durationText(p.planned_duration_min * 60) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
