import { createHash } from 'node:crypto';

// Тонкая обёртка над Bot API, без сторонней библиотеки.
export type Call = <T = any>(method: string, body?: object) => Promise<T>;
export const UPDATES = ['message', 'inline_query', 'pre_checkout_query'];

export function telegram(token: string, test = false): Call {
  return async (method, body = {}) => {
    const res = await fetch(`https://api.telegram.org/bot${token}${test ? '/test' : ''}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(method === 'getUpdates' ? 45_000 : 8_000),
    });
    const j = (await res.json()) as { ok: boolean; result: any; description?: string };
    if (!j.ok) throw new Error(`${method}: ${j.description}`);
    return j.result;
  };
}

// Telegram присылает этот ключ с каждым обновлением: чужой запрос не выдаст себя за оплату.
export const webhookSecret = (token: string) => createHash('sha256').update(`webhook:${token}`).digest('hex');

// Только для разработки: на компьютер вебхук не доставить.
export async function poll(call: Call, onUpdate: (u: any) => Promise<void>) {
  let offset = 0, ready = false;
  for (;;) {
    try {
      if (!ready) { await call('deleteWebhook'); ready = true; }
      for (const u of await call<any[]>('getUpdates', { offset, timeout: 30, allowed_updates: UPDATES })) {
        await onUpdate(u);
        offset = u.update_id + 1;
      }
    } catch (e) {
      console.error(String(e));
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
