-- =============================================================================
-- Tandem — migration : bilan de la semaine préparé par les coachs (initiative du coach)
--   * user_preferences.coach_auto_review : à la première ouverture de l'app une fois
--     la semaine terminée, l'app demande à chaque coach son bilan (avec le jeton de l'utilisateur :
--     RLS et consentements s'appliquent comme pour un message tapé).
--   * coach_conversations.origin / review_week : conversation ouverte par l'app pour un bilan
--     automatique, une seule par coach et par semaine (index unique).
-- =============================================================================

alter table public.user_preferences
  add column coach_auto_review boolean not null default true;
comment on column public.user_preferences.coach_auto_review is
  'Bilan de la semaine préparé automatiquement par les coachs IA (consentement IA requis).';

alter table public.coach_conversations
  add column origin text not null default 'user' check (origin in ('user', 'auto_weekly')),
  add column review_week date,
  add constraint coach_conversations_review_week_check
    check ((origin = 'auto_weekly') = (review_week is not null));
comment on column public.coach_conversations.origin is
  'user : ouverte par un message de l''utilisateur ; auto_weekly : bilan de la semaine demandé par l''app.';
comment on column public.coach_conversations.review_week is
  'Premier jour de la semaine résumée (bilan automatique).';
create unique index coach_conversations_auto_review_uidx
  on public.coach_conversations (user_id, coach, review_week)
  where origin = 'auto_weekly';

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.auto_weekly_review', '1.0.0',
   'Bilan de la semaine préparé par chaque coach à la première ouverture de l''app une fois la semaine terminée (réglage coach_auto_review, consentement IA) ; une conversation par coach et par semaine.')
on conflict do nothing;
