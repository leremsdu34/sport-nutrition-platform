-- Sécurité et RGPD : documents légaux à l'inscription, export, suppression, conservation.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001', 'a@test.local', '{"legal_version": "1.0"}'),
  ('b1000000-0000-4000-8000-000000000001', 'b@test.local', '{}');

-- ---------- Inscription ----------
select is((select count(*)::int from public.user_consents
            where user_id = 'a1000000-0000-4000-8000-000000000001'
              and consent_type in ('terms', 'privacy_policy') and granted and document_version = '1.0'),
  2, 'inscription avec la case cochée : conditions et politique acceptées, version gardée');
select is((select count(*)::int from public.user_consents
            where user_id = 'b1000000-0000-4000-8000-000000000001'),
  0, 'sans version transmise, aucun consentement inventé');

insert into storage.buckets (id, name) values ('meal-photos', 'meal-photos') on conflict do nothing;
insert into storage.objects (bucket_id, name) values
  ('meal-photos', 'a1000000-0000-4000-8000-000000000001/p1.jpg'),
  ('meal-photos', 'b1000000-0000-4000-8000-000000000001/p2.jpg');

-- De quoi exercer toutes les cascades de la suppression du compte.
insert into public.exercises (user_id, id, name, muscle_group) values ('a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'Gainage maison', 'core');
insert into public.activities (user_id, id, sport, started_at, duration_s)
  values ('a1000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'strength_training', now(), 1800);
insert into public.exercise_sets (user_id, activity_id, exercise_id, position, set_number, reps)
  values ('a1000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 1, 1, 10);
insert into public.food_items (owner_user_id, id, source_code, name, energy_kcal, protein_g, carbs_g, fat_g)
  values ('a1000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001', 'user', 'Granola maison', 450, 10, 60, 18);
insert into public.recipes (user_id, id, name, servings) values ('a1000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'Bol', 1);
insert into public.recipe_ingredients (user_id, recipe_id, food_item_id, quantity, unit, grams, position)
  values ('a1000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001', 40, 'g', 40, 1);
insert into public.food_entries (user_id, local_date, meal_slot, food_item_id, quantity, unit, grams, name,
    source_code, energy_kcal, protein_g, carbs_g, fat_g)
  values ('a1000000-0000-4000-8000-000000000001', '2026-12-01', 'breakfast', 'a4000000-0000-4000-8000-000000000001', 60, 'g', 60,
    'Granola maison', 'user', 270, 6, 36, 10.8);
insert into public.nutrition_day_types (user_id, name, category, carb_level, energy_kcal, protein_g, carbs_g, fat_g, is_default)
  values ('a1000000-0000-4000-8000-000000000001', 'Journée habituelle', 'custom', 'moderate', 2400, 140, 300, 70, true);
insert into public.recovery_metrics (user_id, local_date, resting_hr) values ('a1000000-0000-4000-8000-000000000001', '2026-11-29', 52);

-- ---------- Export (A) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "a1000000-0000-4000-8000-000000000001", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
insert into public.body_measurements (weight_kg) values (72.5);
insert into public.user_constraints (category, label, allergen) values ('allergy', 'Arachide', 'peanuts');
insert into public.daily_checkins (local_date, fatigue) values ('2026-11-29', 3);

create temp table export_a as select public.export_my_data() as doc;
grant select on export_a to authenticated;

select is((select doc -> 'account' ->> 'email' from export_a), 'a@test.local', 'le compte figure dans l''export');
select is((select (doc ->> 'format_version')::int from export_a), 1, 'version du format');
select ok((select doc -> 'tables' ? 'user_profiles' from export_a), 'profil exporté');
select is((select jsonb_array_length(doc -> 'tables' -> 'body_measurements') from export_a), 1,
  'données de santé exportées');
select is((select jsonb_array_length(doc -> 'tables' -> 'daily_checkins') from export_a), 1, 'check-in exporté');
select is((select jsonb_array_length(doc -> 'tables' -> 'food_items') from export_a), 1,
  'aliments personnels exportés (owner_user_id)');
select is((select jsonb_array_length(doc -> 'tables' -> 'user_consents') from export_a), 3,
  'historique des consentements exporté');
select is((select count(*)::int from export_a, jsonb_each(doc -> 'tables') t, jsonb_array_elements(t.value) r
            where coalesce(r ->> 'user_id', r ->> 'owner_user_id') <> 'a1000000-0000-4000-8000-000000000001'),
  0, 'aucune ligne d''un autre utilisateur');
select is((select doc -> 'files' from export_a),
  '[{"bucket": "meal-photos", "path": "a1000000-0000-4000-8000-000000000001/p1.jpg"}]'::jsonb,
  'seuls ses fichiers sont listés');
select is((select count(*)::int from public.privacy_requests where kind = 'export' and status = 'completed'), 1,
  'demande d''export tracée et terminée');

select lives_ok($$ select public.export_my_data() $$, 'deuxième export');
select lives_ok($$ select public.export_my_data() $$, 'troisième export');
select lives_ok($$ select public.export_my_data() $$, 'quatrième export');
select lives_ok($$ select public.export_my_data() $$, 'cinquième export');
select throws_ok($$ select public.export_my_data() $$, 'PT429', null, 'au plus 5 exports par 24 heures');

-- ---------- B ne voit rien de A ----------
set local request.jwt.claims = '{"sub": "b1000000-0000-4000-8000-000000000001", "role": "authenticated"}';
select ok(not (public.export_my_data() -> 'tables' ? 'body_measurements'),
  'l''export de B ne contient pas les mesures de A');

set local role anon;
select throws_ok($$ select public.export_my_data() $$, '42501', null, 'anon ne peut pas exporter');
reset role;

select is((select count(*)::int from public.audit_logs
            where action = 'privacy.export' and user_id = 'a1000000-0000-4000-8000-000000000001'),
  5, 'chaque export est journalisé (sans contenu)');

-- ---------- Suppression du compte : plus aucune ligne nulle part ----------
delete from auth.users where id = 'a1000000-0000-4000-8000-000000000001';
create temp table leftovers (n int);
do $$
declare t record; n int; total int := 0;
begin
  for t in select c.relname::text as name, a.attname::text as col from pg_constraint k
             join pg_class c on c.oid = k.conrelid
             join pg_namespace ns on ns.oid = c.relnamespace
             join pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
            where k.contype = 'f' and k.confrelid = 'auth.users'::regclass and ns.nspname = 'public'
  loop
    execute format('select count(*) from public.%I where %I = $1', t.name, t.col)
      into n using 'a1000000-0000-4000-8000-000000000001'::uuid;
    total := total + n;
  end loop;
  insert into leftovers values (total);
end;
$$;
select is((select n from leftovers), 0, 'compte supprimé : aucune donnée restante dans les tables utilisateur');
select ok((select count(*) from public.audit_logs where action = 'privacy.export' and user_id is null) = 5,
  'journal d''audit anonymisé');

-- ---------- Conservation ----------
insert into public.domain_events (user_id, event_type, processed_at) values
  ('b1000000-0000-4000-8000-000000000001', 'test.old', now() - interval '100 days'),
  ('b1000000-0000-4000-8000-000000000001', 'test.recent', now() - interval '10 days'),
  ('b1000000-0000-4000-8000-000000000001', 'test.pending', null);
insert into public.audit_logs (user_id, actor, action, created_at) values
  (null, 'system', 'test.old', now() - interval '13 months'),
  (null, 'system', 'test.recent', now() - interval '1 month');
select lives_ok($$ select public.run_daily_maintenance() $$, 'la tâche quotidienne tourne');
select is((select array_agg(event_type order by event_type)::text from public.domain_events
            where event_type like 'test.%'),
  '{test.pending,test.recent}', 'événements traités depuis plus de 90 jours purgés, les autres gardés');
select is((select array_agg(action order by action)::text from public.audit_logs where action like 'test.%'),
  '{test.recent}', 'journal d''audit gardé 12 mois');
select throws_ok($$ delete from public.audit_logs $$, '42501', null,
  'hors purge, le journal d''audit reste append-only');

select * from finish();
rollback;
