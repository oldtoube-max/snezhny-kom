import { createHmac, timingSafeEqual } from 'node:crypto';

export type TgUser = { id: number; first_name: string; last_name?: string };

// Проверка подписи initData по документации Telegram Mini Apps.
export function checkInitData(initData: string, token: string, maxAgeSec = 86400, now = Date.now()): { user: TgUser; start: string } | null {
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  p.delete('hash');
  const text = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  const good = createHmac('sha256', key).update(text).digest();
  if (!timingSafeEqual(good, Buffer.from(hash, 'hex'))) return null;
  const age = now / 1000 - Number(p.get('auth_date'));
  if (!(age < maxAgeSec)) return null;
  try {
    const user = JSON.parse(p.get('user') ?? '') as TgUser;
    return Number.isSafeInteger(user.id) ? { user, start: p.get('start_param') ?? '' } : null;
  } catch { return null; }
}

// startapp = <комната>-<pid пригласившего>
export function parseStart(s: string): { room: string; ref: string | null } {
  const m = /^([A-Za-z0-9]{4,20})(?:-([a-f0-9]{12}))?$/.exec(s);
  return m ? { room: m[1], ref: m[2] ?? null } : { room: 'lobby', ref: null };
}
