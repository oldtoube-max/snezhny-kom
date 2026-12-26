import { getDatabase } from '@netlify/database';
import { type Config, getContext, onShutdown, onStart } from '@netlify/server';
import { createApp } from '../../server/app.ts';
import type { Pool } from '../../server/db.ts';

const { BOT_TOKEN, ADMIN_ID, TG_TEST } = process.env;
const { pool } = getDatabase();
// Без обработчика обрыв простаивающего соединения уронил бы сервер. Пул сам откроет новое.
(pool as { on(e: 'error', fn: (e: Error) => void): void }).on('error', (e) => console.error('база', e.message));

const app = createApp({
  pool: pool as unknown as Pool, token: BOT_TOKEN, admin: Number(ADMIN_ID) || undefined, test: TG_TEST === '1',
  publicUrl: () => {
    const { deploy, site } = getContext();
    return deploy.context === 'production' && site.url ? site.url.replace(/^http:/, 'https:') : null;
  },
});
onStart(() => app.start());
onShutdown(() => app.stop());

export default app.http;
// Комнаты живут в памяти, поэтому экземпляр ровно один
export const config: Config = { scale: { max: 1 } };
