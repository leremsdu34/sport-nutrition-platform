-- =============================================================================
-- Tandem — migration : synthèses quotidiennes préparées par les coachs (Accueil)
--   * coach_conversations.origin 'auto_daily' : conversation ouverte par l'app pour une
--     synthèse du jour, une seule par synthèse et par jour (index unique) :
--       - form      : état de forme (coach sportif), sommeil et récupération mesurés
--                     (Health Connect) rapprochés des séances passées et prévues ;
--       - training  : bilan entraînement (coach sportif) ;
--       - nutrition : bilan alimentation (coach alimentaire).
--     La synthèse peut être actualisée dans la journée (nouvelles données) : chaque
--     actualisation ajoute un tour à la même conversation, le serveur en limite le nombre.
--   * Le réglage user_preferences.coach_auto_review (« Bilans préparés par les coachs »)
--     couvre aussi ces synthèses.
-- Le check-in déclaratif n'est plus proposé par l'app : la table daily_checkins reste (données
-- déjà saisies, export et effacement RGPD).
-- =============================================================================

alter table public.coach_conversations
  drop constraint coach_conversations_origin_check;
alter table public.coach_conversations
  add constraint coach_conversations_origin_check
    check (origin in ('user', 'auto_weekly', 'auto_daily')),
  add column brief text check (brief in ('form', 'training', 'nutrition')),
  add column brief_date date,
  add constraint coach_conversations_auto_daily_check
    check ((origin = 'auto_daily') = (brief is not null and brief_date is not null)),
  add constraint coach_conversations_brief_coach_check
    check (brief is null or (brief = 'nutrition') = (coach = 'nutrition'));
comment on column public.coach_conversations.brief is
  'Synthèse du jour préparée par l''app (auto_daily) : form (état de forme), training (bilan entraînement), nutrition (bilan alimentation).';
comment on column public.coach_conversations.brief_date is
  'Jour (date locale de l''utilisateur) de la synthèse automatique.';
create unique index coach_conversations_daily_brief_uidx
  on public.coach_conversations (user_id, brief, brief_date)
  where origin = 'auto_daily';

comment on column public.user_preferences.coach_auto_review is
  'Bilans préparés automatiquement par les coachs IA : synthèses du jour à l''Accueil et bilan de la semaine (consentement IA requis).';

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.auto_daily_brief', '1.0.0',
   'Synthèses du jour préparées par les coachs à l''ouverture de l''app (état de forme à partir du sommeil et de la récupération mesurés et des séances passées et prévues, bilan entraînement, bilan alimentation) ; une conversation par synthèse et par jour, actualisée au plus 4 fois.')
on conflict do nothing;

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.sport_prompt', '1.5.0',
   'Coach sportif : forme jugée sur le sommeil et la récupération mesurés (outil get_recovery_data, Health Connect) et la charge ; plus de questionnaire de ressenti.')
on conflict do nothing;
