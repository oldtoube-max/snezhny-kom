import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import type { Config, SkinId } from '../shared/config.ts';
import { Game, GameError } from '../shared/game.ts';
import { checkInitData, parseStart } from './auth.ts';
import { createInvoice, makeHandler } from './bot.ts';
import { PgStore, type Pool } from './db.ts';
import { type Call, telegram, UPDATES, webhookSecret } from './telegram.ts';

const ABANDON_MS = 10 * 60_000; // столько ждём игроков, вышедших из набора, потом возвращаем ставки

export type Options = {
  pool: Pool; token?: string; admin?: number; test?: boolean; call?: Call;
  guests?: boolean; bots?: boolean; config?: Partial<Config>; // только для разработки
  publicUrl?: () => string | null; // адрес сайта, если это боевая выкладка
};

export function createApp(opt: Options) {
  const { token } = opt;
  const app = express();
  const http = createServer(app);
  const io = new Server(http);
  const store = new PgStore(opt.pool);
  const game = new Game(store, {
    randomHex: (n) => randomBytes(n).toString('hex'),
    bots: opt.bots, config: opt.config,
    onState: (room, s) => { io.to(`room:${room}`).emit('state', s); },
    onUser: (pid, me) => { io.to(`user:${pid}`).emit('me', me); },
  });

  // Удачный ответ запоминаем, после ошибки в следующий раз пробуем снова
  const once = <T,>(fn: () => Promise<T>) => {
    let p: Promise<T> | null = null;
    return () => (p ??= fn().catch((e) => { p = null; throw e; }));
  };
  const call = opt.call ?? telegram(token ?? '', opt.test);
  const username = once(async () => (await call<{ username: string }>('getMe')).username);
  const onUpdate = makeHandler({ store, game, call, username, admin: opt.admin });
  const setCommands = () => call('setMyCommands', { commands: [{ command: 'start', description: 'Открыть игру' }, { command: 'paysupport', description: 'Помощь с покупками' }] });
  const connectBot = once(async () => {
    await call('setWebhook', { url: `${opt.publicUrl!()}/telegram`, secret_token: webhookSecret(token!), allowed_updates: UPDATES });
    await setCommands();
    return `@${await username()}`;
  });

  // Открыть /health после выкладки достаточно, чтобы бот заработал: здесь подключается вебхук.
  app.get('/health', async (_q, r) => {
    const out: Record<string, unknown> = { ok: true, rooms: game.rooms.size };
    try { await opt.pool.query('SELECT 1 FROM users LIMIT 1'); out.database = 'работает'; } catch (e) { out.ok = false; out.database = 'ошибка'; console.error(e); }
    if (!token) { out.ok = false; out.bot = 'не задан BOT_TOKEN'; }
    else if (!opt.publicUrl?.()) out.bot = 'вебхук подключается только на боевом адресе';
    else try { out.bot = await connectBot(); } catch (e) { out.ok = false; out.bot = 'Telegram не принял вебхук, проверьте BOT_TOKEN'; console.error(e); }
    r.status(out.ok ? 200 : 503).json(out);
  });
  app.post('/telegram', express.json({ limit: '1mb' }), async (q, r) => {
    const got = Buffer.from(String(q.headers['x-telegram-bot-api-secret-token'] ?? ''));
    const want = Buffer.from(token ? webhookSecret(token) : '');
    if (!token || got.length !== want.length || !timingSafeEqual(got, want)) { r.sendStatus(403); return; }
    try { await onUpdate(q.body); r.sendStatus(200); } catch (e) {
      console.error('update', q.body?.update_id, e);
      // На ошибку Telegram пришлёт обновление ещё раз. Для платежей это нужно, для остального — нет.
      const money = q.body?.message?.successful_payment || q.body?.message?.refunded_payment;
      r.sendStatus(money ? 500 : 200);
    }
  });

  io.use(async (socket, next) => {
    try {
      const { initData = '', guest, start = '' } = socket.handshake.auth as { initData?: string; guest?: number; start?: string };
      let who = token && initData ? checkInitData(String(initData), token) : null;
      if (!who && opt.guests && Number.isSafeInteger(guest)) {
        who = { user: { id: -Math.abs(guest!), first_name: `Гость ${Math.abs(guest!) % 1000}` }, start: String(start) };
      }
      if (!who) return next(new Error('Откройте игру из Telegram'));
      const { room, ref } = parseStart(who.start);
      const name = [who.user.first_name, who.user.last_name].filter(Boolean).join(' ').slice(0, 24) || 'Игрок';
      const friend = ref && (await store.get(ref)) ? ref : null;
      const u = await store.login(who.user.id, name, () => game.newUser(randomBytes(6).toString('hex'), name, friend));
      Object.assign(socket.data, { pid: u.pid, room, tg: who.user.id });
      next();
    } catch (e) {
      console.error('вход', e);
      next(new Error('Сервер не ответил'));
    }
  });

  io.on('connection', (socket) => {
    const { pid, room, tg } = socket.data as { pid: string; room: string; tg: number };
    socket.join([`room:${room}`, `user:${pid}`]);
    socket.emit('state', game.state(room));
    store.get(pid).then((u) => { if (u) socket.emit('me', game.me(u)); }).catch((e) => { console.error(e); socket.disconnect(true); });

    let budget = 15;
    const refill = setInterval(() => { budget = 15; }, 5000);
    socket.on('disconnect', () => clearInterval(refill));

    socket.on('act', async (action: unknown, arg: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      try {
        if (--budget < 0) throw new GameError('Слишком часто. Подождите пару секунд');
        if (action === 'buy') {
          if (!token) throw new GameError('Покупки работают только с настроенным ботом');
          if ((await store.get(pid))?.skins.includes(arg as SkinId)) throw new GameError('Этот узор у вас уже есть');
          ack({ ok: { invoice: await createInvoice(call, store, pid, tg, String(arg)) } });
        } else ack({ ok: await game.act(pid, room, String(action), arg) });
      } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        ack({ error: e instanceof GameError ? e.message : 'Не получилось. Попробуйте ещё раз' });
      }
    });
  });

  const emptySince = new Map<string, number>();
  let timer: NodeJS.Timeout | undefined;
  const beat = () => {
    game.tick().catch((e) => console.error('tick', e));
    for (const [id, r] of game.rooms) {
      const empty = !io.sockets.adapter.rooms.get(`room:${id}`)?.size;
      if (!empty || r.phase !== 'waiting') { emptySince.delete(id); continue; }
      const since = emptySince.get(id) ?? Date.now();
      emptySince.set(id, since);
      if (r.entries.some((e) => !e.bot) && Date.now() - since < ABANDON_MS) continue;
      emptySince.delete(id);
      game.dissolve(id).catch((e) => console.error('комната', id, e));
    }
  };

  return {
    http, game, store, call, onUpdate,
    async start() {
      await store.refundUnfinished();
      timer = setInterval(beat, 250);
    },
    async stop() {
      clearInterval(timer);
      await game.shutdown();
      io.disconnectSockets(true); // игроки сами переподключатся к новому серверу
    },
  };
}
