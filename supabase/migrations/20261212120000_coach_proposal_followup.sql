-- Coach : suivi des cartes et relais entre les deux coachs. Aucun changement de schéma ;
-- le statut des cartes (coach_proposals) est déjà lu par le serveur avec la clé serveur.
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.sport_prompt', '1.3.0',
   'Prompt du coach sportif : après un programme validé, la carte propose « Adapter mon plan alimentaire », qui ouvre le coach alimentaire avec une question pré-remplie ; chaque coach reçoit le statut de ses cartes de la conversation et les cartes validées sur 7 jours chez l''autre coach.')
on conflict do nothing;
