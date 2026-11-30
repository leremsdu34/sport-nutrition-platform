/**
 * Logger qui retire les données personnelles avant toute écriture (cahier § sécurité, RGPD).
 * Toute clé dont le nom évoque une donnée personnelle ou un secret est masquée, à toute profondeur.
 */
const SENSITIVE_KEY =
  /(e-?mail|password|passwd|secret|token|authorization|cookie|api[_-]?key|phone|first[_-]?name|last[_-]?name|full[_-]?name|birth|address|lat(itude)?$|lon(gitude)?$|gps|ip[_-]?address|note)/i;

const EMAIL_IN_TEXT = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const REDACTED = '[redacted]';

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (typeof value === 'string') return value.replace(EMAIL_IN_TEXT, REDACTED);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error)
    return { name: value.name, message: redact(value.message, depth + 1) };
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? REDACTED : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface LogSink {
  (level: LogLevel, message: string, context?: unknown): void;
}

// Déclaration minimale : ce package n'embarque ni les types DOM ni ceux de Node.
declare const console: Record<LogLevel, (...args: unknown[]) => void>;

const consoleSink: LogSink = (level, message, context) => {
  const line = context === undefined ? [message] : [message, context];
  console[level](...line);
};

export function createLogger(scope: string, sink: LogSink = consoleSink) {
  const log = (level: LogLevel) => (message: string, context?: Record<string, unknown>) =>
    sink(
      level,
      `[${scope}] ${String(redact(message))}`,
      context === undefined ? undefined : redact(context),
    );
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}
