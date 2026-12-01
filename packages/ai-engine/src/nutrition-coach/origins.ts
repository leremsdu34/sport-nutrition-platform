/**
 * Origines autorisées (CORS) des Edge Functions. ALLOWED_ORIGINS est une liste séparée par des
 * virgules ; « * » remplace un morceau de nom d'hôte (lettres, chiffres, tirets, sans point),
 * pour les URL de déploiement Vercel qui changent à chaque build :
 * https://sport-nutrition-platform-*-faucon1.vercel.app
 */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  return (raw ?? 'http://localhost:8081')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

const escape = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

export function originAllowed(origin: string, allowed: readonly string[]): boolean {
  if (!origin) return false;
  return allowed.some((p) =>
    p.includes('*')
      ? new RegExp(`^${p.split('*').map(escape).join('[a-z0-9-]+')}$`, 'i').test(origin)
      : p === origin,
  );
}

/** Valeur de l'en-tête Access-Control-Allow-Origin : l'origine si elle est autorisée. */
export function allowOriginHeader(origin: string, allowed: readonly string[]): string {
  if (originAllowed(origin, allowed)) return origin;
  return allowed.find((p) => !p.includes('*')) ?? '';
}
