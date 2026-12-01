// Utilitaires communs des Edge Functions (Deno).
// Format d'erreur : { error: { code, message, details? } } sans donnée personnelle (Phase 0 § 7.1).

// ALLOWED_ORIGINS : liste séparée par des virgules ; « * » remplace un morceau de nom d'hôte
// (lettres, chiffres, tirets), pour les URL Vercel qui changent à chaque déploiement.
// Même règle que packages/ai-engine/src/nutrition-coach/origins.ts.
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:8081')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const escape = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
const allowed = (origin: string) =>
  !!origin &&
  allowedOrigins.some((p) =>
    p.includes('*')
      ? new RegExp(`^${p.split('*').map(escape).join('[a-z0-9-]+')}$`, 'i').test(origin)
      : p === origin,
  );

export function corsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': allowed(origin)
      ? origin
      : (allowedOrigins.find((p) => !p.includes('*')) ?? ''),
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
