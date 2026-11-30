-- Référentiel des versions d'algorithmes livrées (miroir de ALGORITHMS dans chaque package).
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coordination.goal_coherence', '1.0.0',
   'Détection des objectifs contradictoires (perte de gras + prise de muscle, maintien + changement de composition).')
on conflict do nothing;
