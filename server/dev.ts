// Локальный запуск: npm run dev. База — встроенный Postgres в папке .data, бот (если есть токен) опрашивает Telegram сам.
import { createApp } from './app.ts';
import { pglitePool } from './pglite.ts';
import { poll } from './telegram.ts';

const { BOT_TOKEN, ADMIN_ID, TG_TEST, PORT = '3000', BOTS, ROUND_SEC } = process.env;
const app = createApp({
  pool: await pglitePool(process.env.DATA_DIR ?? '.data'), token: BOT_TOKEN || undefined, admin: Number(ADMIN_ID) || undefined, test: TG_TEST === '1',
  guests: true, bots: BOTS === '1', config: ROUND_SEC ? { roundSec: Number(ROUND_SEC) } : {},
});
await app.start();
app.http.listen(Number(PORT), () => console.log(`сервер на порту ${PORT}`));
if (BOT_TOKEN) void poll(app.call, app.onUpdate);
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => { void app.stop().finally(() => process.exit(0)); });
