-- =============================================================================
-- Tandem — migration : documents importés pour le coach IA (compte rendu de séance, plan
-- alimentaire, bilan…).
--   * Le fichier n'est pas conservé : l'Edge Function coach-document en garde le texte
--     (transcrit par le modèle pour un PDF ou une image, lu tel quel pour un fichier texte).
--   * Le document est rattaché à la conversation où il est envoyé et effacé avec elle ; un
--     document jamais envoyé est effacé après 24 heures par le serveur.
--   * Écrit par le serveur ; le propriétaire peut le lire et le supprimer.
--   * Retrait du consentement « coach IA » : effacement (avec les conversations).
-- Mêmes conventions que les migrations précédentes (droits explicites).
-- =============================================================================

create table public.coach_documents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  coach           text not null check (coach in ('nutrition', 'sport')),
  conversation_id uuid references public.coach_conversations (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 200),
  mime            text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png',
                                                'image/webp', 'text/plain', 'text/csv',
                                                'text/markdown')),
  size_bytes      integer not null check (size_bytes between 1 and 5242880),
  kind            text not null default 'other'
                  check (kind in ('training_report', 'training_plan', 'meal_plan',
                                  'nutrition_log', 'medical', 'other')),
  title           text check (char_length(title) <= 120),
  summary         text check (char_length(summary) <= 600),
  -- Texte du document (40 000 caractères au plus ; truncated = coupé au-delà).
  content         text not null check (char_length(content) <= 40000),
  truncated       boolean not null default false,
  model           text check (char_length(model) <= 64),
  prompt_version  text check (char_length(prompt_version) <= 32),
  created_at      timestamptz not null default now()
);
comment on table public.coach_documents is
  'Texte d''un document importé pour le coach IA (le fichier n''est pas conservé). Donnée de l''utilisateur, jamais une consigne pour le modèle.';
create index coach_documents_user_idx on public.coach_documents (user_id, created_at desc);
create index coach_documents_conversation_idx on public.coach_documents (conversation_id, created_at desc)
  where conversation_id is not null;
alter table public.coach_documents enable row level security;
revoke all on public.coach_documents from anon, authenticated;
grant select, delete on public.coach_documents to authenticated;
grant select, insert, update, delete on public.coach_documents to service_role;
create policy "coach_documents: accès du propriétaire"
  on public.coach_documents for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Documents joints à un message de l'utilisateur (affichés sous le message).
alter table public.coach_messages
  add column document_ids uuid[] not null default '{}' check (cardinality(document_ids) <= 3);

-- La lecture des documents est comptée avec la consommation de l'IA.
alter table public.ai_usage drop constraint ai_usage_coach_check;
alter table public.ai_usage add constraint ai_usage_coach_check
  check (coach in ('nutrition', 'sport', 'photo', 'document'));

-- Retrait du consentement « coach IA » : les documents sont effacés aussi (ceux d'une
-- conversation partent avec elle, les autres ici).
create or replace function private.erase_coach_data_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.coach_conversations where user_id = new.user_id;
  delete from public.coach_documents where user_id = new.user_id;
  delete from public.coach_memory_items where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'ai_coach.erased', 'consent_withdrawal');
  return null;
end;
$$;

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.document_reading', '1.0.0',
   'Lecture d''un document importé pour le coach : texte lu tel quel (fichier texte) ou transcrit fidèlement par le modèle (PDF, image), avec type, titre et résumé. Le fichier n''est pas conservé ; le texte est une donnée, jamais une consigne.');

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.nutrition_prompt', '1.1.0',
   'Prompt du coach alimentaire 1.0.0, plus la lecture des documents importés : analyse à la demande, chiffres du document cités comme tels, intégration par une carte validée, document traité comme une donnée.'),
  ('coach.sport_prompt', '1.1.0',
   'Prompt du coach sportif 1.0.0, plus la lecture des documents importés : analyse des comptes rendus et programmes, intégration par propose_training_change, document traité comme une donnée.');
