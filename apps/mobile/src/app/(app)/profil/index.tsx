import { ageOn, profileCompletion } from '@tandem/domain';
import { Button, Card, ListRow, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ProfileLoader } from '@/features/profile/components';
import { useLatestWeight } from '@/features/profile/hooks';
import { dietLabels, goalLabels, levelLabels, sportLabels } from '@/features/profile/labels';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const today = () => new Date().toISOString().slice(0, 10);

export default function ProfileHome() {
  const router = useRouter();
  const email = useSessionStore((s) => s.session?.user.email);

  return (
    <ProfileLoader title="Profil">
      {(b) => <ProfileHomeContent bundle={b} email={email} onOpen={(r) => router.push(r)} />}
    </ProfileLoader>
  );
}

type Route =
  | '/profil/informations'
  | '/profil/objectifs'
  | '/profil/sport'
  | '/profil/alimentation'
  | '/profil/sante'
  | '/profil/parametres';

function ProfileHomeContent({
  bundle: b,
  email,
  onOpen,
}: {
  bundle: import('@tandem/api-client').ProfileBundle;
  email: string | undefined;
  onOpen: (r: Route) => void;
}) {
  const weight = useLatestWeight(b.healthConsent);
  const completion = profileCompletion({
    birthDate: b.profile.birth_date,
    heightM: b.profile.height_m,
    sportLevel: b.profile.sport_level,
    hasWeight: weight.data != null,
    goals: b.goals.length,
    sports: b.sports.length,
    availableDays: b.training.available_days.length,
    diet: b.nutrition.diet,
    mealsPerDay: b.nutrition.meals_per_day,
  });
  const pct = Math.round(completion.ratio * 100);
  const done = (ok: boolean) => (ok ? 'Complet' : 'À compléter');

  const general = [
    b.profile.birth_date ? `${ageOn(b.profile.birth_date, today())} ans` : null,
    b.profile.height_m ? `${Math.round(b.profile.height_m * 100)} cm` : null,
    b.profile.sport_level ? levelLabels[b.profile.sport_level] : null,
  ].filter(Boolean);

  return (
    <>
      <Card className="gap-s8">
        <Text variant="caption">{email}</Text>
        <Text variant="heading">{b.profile.display_name ?? 'Ton profil'}</Text>
        <View
          className="h-[8px] overflow-hidden rounded-pill bg-surface-2"
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: pct }}
          accessibilityLabel="Profil complété"
        >
          <View className="h-full rounded-pill bg-sport" style={{ width: `${pct}%` }} />
        </View>
        <Text variant="secondary">
          {pct === 100
            ? 'Ton profil est complet : les coachs ont ce qu’il leur faut.'
            : `Profil complété à ${pct} %. Plus il est précis, plus les propositions te ressemblent.`}
        </Text>
      </Card>

      <View className="gap-s8">
        <ListRow
          title="Informations"
          summary={general.length ? general.join(' · ') : 'Âge, taille, poids, niveau'}
          status={done(completion.sections.general)}
          onPress={() => onOpen('/profil/informations')}
        />
        <ListRow
          title="Objectifs"
          summary={
            b.goals.length
              ? b.goals.map((g) => `${g.priority}. ${goalLabels[g.goal_type]}`).join(' · ')
              : 'Choisis et classe tes objectifs'
          }
          status={done(completion.sections.goals)}
          onPress={() => onOpen('/profil/objectifs')}
        />
        <ListRow
          title="Sport"
          summary={
            b.sports.length
              ? b.sports.map((s) => sportLabels[s.sport]).join(' · ')
              : 'Sports, fréquence, disponibilités, matériel'
          }
          status={done(completion.sections.sport)}
          onPress={() => onOpen('/profil/sport')}
        />
        <ListRow
          title="Alimentation"
          summary={
            b.nutrition.diet
              ? `${dietLabels[b.nutrition.diet as keyof typeof dietLabels]}${
                  b.nutrition.meals_per_day ? ` · ${b.nutrition.meals_per_day} repas` : ''
                }`
              : 'Régime, repas, horaires, exclusions'
          }
          status={done(completion.sections.nutrition)}
          onPress={() => onOpen('/profil/alimentation')}
        />
        <ListRow
          title="Santé et contraintes"
          summary={
            b.healthConsent
              ? 'Blessures, allergies, intolérances, contraintes'
              : 'Contraintes ; santé avec ton accord explicite'
          }
          status="Facultatif"
          onPress={() => onOpen('/profil/sante')}
        />
        <ListRow
          title="Paramètres"
          summary="Unités, fuseau, notifications, confidentialité"
          onPress={() => onOpen('/profil/parametres')}
        />
      </View>

      <Button label="Se déconnecter" variant="outline" onPress={() => supabase?.auth.signOut()} />
    </>
  );
}
