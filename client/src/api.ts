import { io } from 'socket.io-client';
import type { Me, RoomState } from '../../shared/game.ts';
import { localApi } from './local.ts';

export type Handlers = { state(s: RoomState): void; me(m: Me): void; status(error: string | null): void };
export type Api = {
  demo: boolean;
  connect(h: Handlers): () => void;
  act<T = unknown>(action: string, arg?: unknown): Promise<T>;
  buy(item: string): Promise<'paid' | 'cancelled'>;
  invite(room: string): boolean;
  buzz(): void;
};
declare global { interface Window { Telegram?: { WebApp?: any } } }

function remoteApi(): Api {
  const tg = window.Telegram?.WebApp;
  const auth: Record<string, unknown> = { initData: tg?.initData ?? '' };
  if (!tg?.initData) {
    // Без Telegram сервер пустит гостя только при DEV=1. Каждая вкладка — отдельный игрок.
    const id = Number(sessionStorage.getItem('guest')) || Math.floor(Math.random() * 1e6) + 1;
    sessionStorage.setItem('guest', String(id));
    Object.assign(auth, { guest: id, start: new URLSearchParams(location.search).get('start') ?? '' });
  }
  const socket = io({ autoConnect: false, auth, transports: ['websocket', 'polling'], tryAllTransports: true });
  const act = <T,>(action: string, arg?: unknown) => new Promise<T>((ok, no) => {
    socket.timeout(8000).emit('act', action, arg ?? null, (err: Error | null, r: { ok?: T; error?: string }) =>
      err ? no(new Error('Нет ответа от сервера. Проверьте связь')) : r.error ? no(new Error(r.error)) : ok(r.ok as T));
  });
  return {
    demo: false, act,
    connect(h) {
      tg?.ready(); tg?.expand(); tg?.disableVerticalSwipes?.(); tg?.setHeaderColor?.('#8ccbf0');
      socket.on('state', h.state).on('me', h.me);
      socket.on('connect', () => h.status(null));
      socket.on('disconnect', () => h.status('Связь прервалась, подключаемся снова'));
      socket.on('connect_error', (e) => h.status(e.message.startsWith('Откройте') ? e.message : 'Нет связи с сервером, пробуем ещё раз'));
      socket.connect();
      return () => { socket.off(); socket.disconnect(); };
    },
    async buy(item) {
      const { invoice } = await act<{ invoice: string }>('buy', item);
      return new Promise((ok, no) => tg.openInvoice(invoice, (s: string) =>
        s === 'paid' ? ok('paid') : s === 'cancelled' ? ok('cancelled') : no(new Error('Оплата не прошла'))));
    },
    invite(room) {
      if (!tg?.initData) return false;
      tg.switchInlineQuery(room, ['users', 'groups']);
      return true;
    },
    buzz() { tg?.HapticFeedback?.impactOccurred('medium'); },
  };
}

export const api: Api = import.meta.env.MODE === 'demo' ? localApi() : remoteApi();
