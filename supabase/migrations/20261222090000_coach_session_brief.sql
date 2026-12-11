-- =============================================================================
-- Tandem — migration : bilan automatique après chaque séance enregistrée (demande de Remi du
-- 11/12/2026)
--   * coach_conversations.brief 'session' : analyse de séance par le coach entraînement,
--     préparée par l'app dès qu'une séance est enregistrée (saisie ou importée de la montre).
--     Une conversation par jour de séance (brief_date = date locale de la séance) ;
--     l'utilisateur peut y poser ses questions sur la séance.
--   * coach_messages.activity_id : séance analysée par ce tour. Le serveur limite les analyses
--     à 2 par séance (relance comprise) et à 6 par jour ; l'app sait quelles séances sont déjà
--     analysées.
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

alter table public.coach_conversations
  drop constraint coach_conversations_brief_check;
alter table public.coach_conversations
  add constraint coach_conversations_brief_check
    check (brief in ('form', 'training', 'nutrition', 'meal', 'session'));
comment on column public.coach_conversations.brief is
  'Synthèse préparée par l''app (auto_daily) : form (état de forme), training (bilan entraînement), nutrition (bilan alimentation), meal (analyse en direct des repas, écran Nutrition), session (analyse des séances enregistrées ce jour-là, coach entraînement).';

alter table public.coach_messages
  add column activity_id uuid references public.activities (id) on delete set null;
comment on column public.coach_messages.activity_id is
  'Séance analysée par ce tour (analyse automatique après une séance enregistrée).';
create index coach_messages_activity_idx
  on public.coach_messages (user_id, activity_id)
  where activity_id is not null;

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.session_brief', '1.0.0',
   'Bilan automatique après chaque séance enregistrée (saisie ou importée) : analyse d''entraîneur de la séance (comparaison datée avec la séance semblable précédente, fait marquant chiffré, point à surveiller, suite et nutrition), séance, calendrier et repas du jour lus d''office ; 2 analyses au plus par séance, 6 par jour.')
on conflict do nothing;
