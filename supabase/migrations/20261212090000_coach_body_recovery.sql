-- Coach : le coach alimentaire lit le poids, la composition et la récupération ; le contrôle
-- des chiffres n'exige plus de source pour les recommandations de séance du coach sportif.
-- Aucun changement de schéma : versions tracées comme les algorithmes des moteurs.
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.number_check', '1.1.0',
   'Contrôle de sortie, profil sport : les durées, distances, allures, séries, répétitions et charges recommandées par le coach sportif ne demandent pas de source ; charge, rapport aigu/chronique, moyennes et évolutions restent contrôlés. Profil nutrition inchangé.'),
  ('coach.nutrition_prompt', '1.3.0',
   'Prompt du coach alimentaire : lecture du poids et de la composition (get_body_composition, tendance et rythme du moteur, jamais une pesée isolée) et de la récupération (get_recovery_status : pas de baisse d''énergie quand l''état du jour est à ménager, le sommeil court ou la fatigue haute).')
on conflict do nothing;
