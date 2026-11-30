// GET /functions/v1/health : vérifie que la fonction tourne et que le JWT est valide.
import { apiError, corsHeaders, json } from '../_shared/http.ts';
import { clientForRequest } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  const supabase = clientForRequest(req);
  if (!supabase) return apiError(req, 401, 'UNAUTHENTICATED', 'Authentification requise');
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return apiError(req, 401, 'UNAUTHENTICATED', 'Session invalide');
  return json(req, { status: 'ok', version: 'v1' });
});
