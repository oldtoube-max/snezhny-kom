import type { SkinId } from '../../shared/config.ts';
import { Game } from '../../shared/game.ts';
import { MemoryStore } from '../../shared/memory.ts';
import type { Api, Handlers } from './api.ts';

// Демо без сервера: тот же движок, что и на бэкенде, соперники — боты.
export function localApi(): Api {
  const ROOM = 'demo';
  let h: Handlers | null = null;
  const store = new MemoryStore();
  const game: Game = new Game(store, {
    bots: true, config: { roundSec: 20 },
    randomHex: (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join(''),
    onState: (_r, s) => h?.state(structuredClone(s)),
    onUser: (_pid, me) => h?.me(me),
  });
  const me = game.newUser('me', 'Вы');
  void store.save(me);
  return {
    demo: true,
    connect(handlers) {
      h = handlers;
      h.status(null); h.state(game.state(ROOM)); h.me(game.me(me));
      const t = setInterval(() => void game.tick(), 200);
      return () => clearInterval(t);
    },
    act: <T>(action: string, arg?: unknown) => game.act('me', ROOM, action, arg) as Promise<T>,
    async buy(item) { await game.setSkin('me', item as SkinId, true); return 'paid'; },
    invite: () => false,
    buzz() {},
  };
}
