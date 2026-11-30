import { createClient } from 'npm:@supabase/supabase-js@2';

/**
 * Client Supabase créé avec le JWT de l'appelant : la RLS s'applique aussi côté serveur.
 * La clé service_role n'est jamais utilisée ici ; seuls les jobs internes y ont droit.
 */
export function clientForRequest(req: Request) {
  const authorization = req.headers.get('Authorization');
  if (!authorization) return null;
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
}
