import { describe, expect, it } from 'vitest';
import { CoachRequestError, parseSse, sendCoachMessage } from './coach';

describe('flux du coach', () => {
  it('découpe les événements et garde le reste', () => {
    const { events, rest } = parseSse(
      'data: {"type":"text","delta":"Sa"}\n\ndata: {"type":"text","delta":"lut"}\n\ndata: {"ty',
    );
    expect(events).toEqual([
      { type: 'text', delta: 'Sa' },
      { type: 'text', delta: 'lut' },
    ]);
    expect(rest).toBe('data: {"ty');
  });

  it('lit un flux découpé en morceaux', async () => {
    const chunks = [
      'data: {"type":"conversation","conversationId":"c"}\n\nda',
      'ta: {"type":"done","messageId":"m","toolsUsed":[]}\n\n',
    ];
    const enc = new TextEncoder();
    const events: unknown[] = [];
    await sendCoachMessage({
      supabaseUrl: 'https://x.supabase.co',
      anonKey: 'anon',
      accessToken: 'jwt',
      request: { message: 'Salut' },
      onEvent: (e) => events.push(e),
      fetch: async (url, init) => {
        expect(url).toBe('https://x.supabase.co/functions/v1/coach-nutrition');
        expect(init.headers.Authorization).toBe('Bearer jwt');
        let i = 0;
        return {
          ok: true,
          status: 200,
          body: {
            getReader: () => ({
              read: async () =>
                i < chunks.length
                  ? { done: false, value: enc.encode(chunks[i++]) }
                  : { done: true },
            }),
          },
          text: async () => '',
          json: async () => ({}),
        };
      },
    });
    expect(events).toEqual([
      { type: 'conversation', conversationId: 'c' },
      { type: 'done', messageId: 'm', toolsUsed: [] },
    ]);
  });

  it('erreur typée (quota, consentement)', async () => {
    await expect(
      sendCoachMessage({
        supabaseUrl: 'u',
        anonKey: 'a',
        accessToken: 't',
        request: { message: 'Salut' },
        onEvent: () => undefined,
        fetch: async () => ({
          ok: false,
          status: 429,
          body: null,
          text: async () => '',
          json: async () => ({ error: { code: 'DAILY_LIMIT', message: 'Limite atteinte.' } }),
        }),
      }),
    ).rejects.toMatchObject({
      code: 'DAILY_LIMIT',
      status: 429,
    } satisfies Partial<CoachRequestError>);
  });
});
