// Utilitaires communs des Edge Functions (Deno).
// Format d'erreur : { error: { code, message, details? } } sans donnée personnelle (Phase 0 § 7.1).

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:8081').split(',');

export function corsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0]!,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  });
}

export function apiError(req: Request, status: number, code: string, message: string): Response {
  return json(req, { error: { code, message } }, status);
}
