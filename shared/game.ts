import { CONFIG, SKINS, trophyForPot, type Config, type SkinId, type TrophyId } from './config.ts';
import { commitOf, drawFrom, drawSolo, listOf } from './fair.ts';

export type User = {
  pid: string; name: string; balance: number; wins: number; played: number;
  skin: SkinId; skins: SkinId[]; trophies: Partial<Record<TrophyId, number>>;
  soloSeed: string; soloNonce: number; freeSpin: boolean; dailyAt: string;
  refBy: string | null;
};
export type Entry = { id: string; name: string; skin: SkinId; bot: boolean; weight: number; paid: number };
export type Phase = 'waiting' | 'countdown' | 'spinning' | 'result';
export type RoundLog = {
  id: string; room: string; at: number; players: number; pot: number; prize: number; trophy: TrophyId;
  winner: string; winnerId: string; commit: string; seed: string; list: string;
};
export type Winner = { index: number; offset: number; prize: number; trophy: TrophyId };
export type RoomState = {
  room: string; roundId: string; phase: Phase; now: number; endsAt: number; entries: Entry[];
  pot: number; prize: number; trophy: TrophyId; freezes: number; commit: string; winner: Winner | null; rules: Config;
};
export type Me = Omit<User, 'soloSeed'> & { soloCommit: string; dailyReady: boolean };
export type TopRow = { id: string; name: string; wins: number };

// Действие идёт одной транзакцией. lock держит строки игроков до её конца, поэтому баланс не разъедется,
// даже если во время выкладки одновременно работают старый и новый сервер.
export interface Tx {
  lock(pids: string[]): Promise<Map<string, User>>;
  save(u: User): Promise<void>;
  stake(roundId: string, pid: string, amount: number): Promise<void>;
  takeStakes(roundId: string, pid?: string): Promise<Stake[]>; // удаляет ставки и возвращает, что в них было
  addRound(r: RoundLog): Promise<void>;
}
export type Stake = { pid: string; amount: number };
export interface Store {
  tx<T>(fn: (t: Tx) => Promise<T>): Promise<T>;
  get(pid: string): Promise<User | null>;
  hasRound(id: string): Promise<boolean>;
  rounds(room: string): Promise<RoundLog[]>;
  top(room: string | null): Promise<TopRow[]>;
}

export class GameError extends Error {}
const fail = (m: string): never => { throw new GameError(m); };

type Room = {
  id: string; roundId: string; seed: string; phase: Phase; endsAt: number;
  entries: Entry[]; freezes: number; winner: Winner | null; botAt: number;
  queue: Promise<unknown>; busy: boolean;
};
type Opts = {
  now?: () => number; randomHex: (bytes: number) => string; bots?: boolean; config?: Partial<Config>;
  onState: (room: string, s: RoomState) => void; onUser: (pid: string, me: Me) => void;
};
const BOTS = ['Пломбир', 'Сосулька', 'Вьюга', 'Снегирь', 'Буран', 'Льдинка', 'Умка', 'Метелица'];

export class Game {
  rooms = new Map<string, Room>();
  store: Store;
  o: Opts;
  cfg: Config;
  now: () => number;
  private closing = false;

  constructor(store: Store, o: Opts) {
    this.store = store;
    this.o = o;
    this.cfg = { ...CONFIG, ...o.config };
    this.now = o.now ?? Date.now;
  }

  newUser(pid: string, name: string, refBy: string | null = null): User {
    return {
      pid, name, balance: this.cfg.startBalance, wins: 0, played: 0, skin: 'none', skins: ['none'], trophies: {},
      soloSeed: this.o.randomHex(32), soloNonce: 0, freeSpin: true, dailyAt: '', refBy: refBy === pid ? null : refBy,
    };
  }
  me(user: User): Me {
    const { soloSeed, ...u } = user;
    return { ...u, soloCommit: commitOf(soloSeed), dailyReady: u.dailyAt !== this.day() };
  }
  private tell(u: User) { this.o.onUser(u.pid, this.me(u)); }
  private day() { return new Date(this.now()).toISOString().slice(0, 10); }

  room(id: string): Room {
    let r = this.rooms.get(id);
    if (!r) { r = this.fresh(id); this.rooms.set(id, r); }
    return r;
  }
  private fresh(id: string): Room {
    return {
      id, roundId: this.o.randomHex(6), seed: this.o.randomHex(32), phase: 'waiting', endsAt: 0,
      entries: [], freezes: 0, winner: null, botAt: this.now() + 1200,
      queue: Promise.resolve(), busy: false,
    };
  }
  state(id: string): RoomState {
    const r = this.room(id);
    const pot = r.entries.reduce((s, e) => s + e.paid, 0);
    return {
      room: id, roundId: r.roundId, phase: r.phase, now: this.now(), endsAt: r.endsAt, entries: r.entries, pot,
      prize: Math.floor(pot * (1 - this.cfg.melt)), trophy: trophyForPot(pot), freezes: r.freezes,
      commit: commitOf(r.seed), winner: r.winner, rules: this.cfg,
    };
  }
  private push(r: Room) { this.o.onState(r.id, this.state(r.id)); }

  // Всё, что меняет комнату, выполняется по очереди: пока идёт запрос к базе, состояние никто не тронет.
  private inRoom<T>(r: Room, fn: () => Promise<T>): Promise<T> {
    const out = r.queue.then(fn);
    r.queue = out.catch(() => {});
    return out;
  }
  // Меняет одного игрока в транзакции и сообщает ему новый баланс уже после записи.
  private async change(pid: string, fn: (u: User, t: Tx) => void | Promise<void>): Promise<User> {
    const u = await this.store.tx(async (t) => {
      const u = (await t.lock([pid])).get(pid) ?? fail('Игрок не найден');
      await fn(u, t);
      await t.save(u);
      return u;
    });
    this.tell(u);
    return u;
  }
  private charge(pid: string, amount: number, roundId?: string) {
    return this.change(pid, async (u, t) => {
      if (u.balance < amount) fail(`Не хватает снежков: нужно ${amount}, у вас ${u.balance}`);
      u.balance -= amount;
      if (roundId) await t.stake(roundId, pid, amount);
    });
  }
  private open(r: Room) {
    if (r.phase !== 'waiting' && r.phase !== 'countdown') fail('Раунд уже разыгрывается, дождитесь следующего');
  }
  private mine(r: Room, pid: string) { return r.entries.find((e) => e.id === pid) ?? fail('Сначала войдите в раунд'); }

  async act(pid: string, roomId: string, action: string, arg?: unknown): Promise<unknown> {
    if (action === 'top') return this.store.top(arg === 'room' ? roomId : null);
    if (action === 'history') return this.store.rounds(roomId);
    const r = this.room(roomId);
    return this.inRoom(r, () => {
      if (this.closing || this.rooms.get(roomId) !== r) fail('Комната обновляется. Попробуйте ещё раз');
      return this.run(pid, r, action, arg);
    });
  }

  private async run(pid: string, r: Room, action: string, arg: unknown): Promise<unknown> {
    const c = this.cfg;
    switch (action) {
      case 'join': {
        this.open(r);
        if (r.entries.some((e) => e.id === pid)) fail('Вы уже в раунде');
        if (r.entries.length >= c.maxPlayers) fail('Комната заполнена, дождитесь следующего раунда');
        const u = await this.charge(pid, c.ticket, r.roundId);
        this.enter(r, { id: pid, name: u.name, skin: u.skin, bot: false, weight: 1, paid: c.ticket });
        return null;
      }
      case 'leave': {
        if (r.phase !== 'waiting') fail('Таймер уже пошёл, выйти нельзя');
        const e = this.mine(r, pid);
        await this.change(pid, async (u, t) => { for (const s of await t.takeStakes(r.roundId, pid)) u.balance += s.amount; });
        r.entries = r.entries.filter((x) => x !== e);
        this.push(r);
        return null;
      }
      case 'boost': {
        this.open(r);
        const e = this.mine(r, pid);
        if (e.weight > 1) fail('Шанс уже удвоен');
        await this.charge(pid, c.boost, r.roundId);
        e.weight = 2;
        e.paid += c.boost;
        this.push(r);
        return null;
      }
      case 'freeze': {
        if (r.phase !== 'countdown') fail('Таймер сейчас не идёт');
        this.mine(r, pid);
        if (r.freezes >= c.maxFreezes) fail('В этом раунде таймер больше не заморозить');
        await this.charge(pid, c.freeze);
        r.freezes++;
        r.endsAt += c.freezeSec * 1000;
        this.push(r);
        return null;
      }
      case 'solo': {
        let out: unknown;
        await this.change(pid, (u) => {
          const free = u.freeSpin;
          if (!free && u.balance < c.soloCost) fail(`Не хватает снежков: нужно ${c.soloCost}, у вас ${u.balance}`);
          const proof = { seed: u.soloSeed, commit: commitOf(u.soloSeed), nonce: u.soloNonce };
          const t = drawSolo(u.soloSeed, pid, u.soloNonce);
          u.balance += t.value - (free ? 0 : c.soloCost);
          u.freeSpin = false;
          u.trophies[t.id] = (u.trophies[t.id] ?? 0) + 1;
          u.soloNonce++;
          u.soloSeed = this.o.randomHex(32);
          out = { trophy: t.id, value: t.value, proof };
        });
        return out;
      }
      case 'daily': {
        await this.change(pid, (u) => {
          if (u.dailyAt === this.day()) fail('Сегодня снежки уже собраны');
          u.dailyAt = this.day();
          u.balance += c.daily;
        });
        return c.daily;
      }
      case 'equip': {
        const u = await this.change(pid, (u) => {
          if (!u.skins.includes(arg as SkinId)) fail('Сначала купите этот узор');
          u.skin = arg as SkinId;
        });
        const e = r.entries.find((x) => x.id === pid);
        if (e) { e.skin = u.skin; this.push(r); }
        return null;
      }
      default: return fail('Неизвестное действие');
    }
  }

  // also — запись о заказе в той же транзакции. Вернёт false, если заказ уже обработан.
  setSkin(pid: string, skin: SkinId, owned: boolean, also: (t: Tx) => Promise<boolean> = async () => true) {
    if (!SKINS.some((s) => s.id === skin)) fail('Такого узора нет');
    return this.change(pid, async (u, t) => {
      if (!(await also(t))) return;
      u.skins = u.skins.filter((s) => s !== skin);
      if (owned) { u.skins.push(skin); u.skin = skin; } else if (u.skin === skin) u.skin = 'none';
    });
  }

  private enter(r: Room, e: Entry) {
    r.entries.push(e);
    if (r.phase === 'waiting' && r.entries.length >= this.cfg.minPlayers) {
      r.phase = 'countdown';
      r.endsAt = this.now() + this.cfg.roundSec * 1000;
    }
    this.push(r);
  }

  async tick() {
    await Promise.all([...this.rooms.values()].map(async (r) => {
      if (r.busy || this.closing) return;
      r.busy = true;
      try { await this.inRoom(r, () => this.step(r)); } finally { r.busy = false; }
    }));
  }
  private async step(r: Room) {
    const t = this.now();
    if (this.closing) return;
    if (this.o.bots) this.addBot(r, t);
    if (r.phase === 'waiting' || t < r.endsAt) return;
    if (r.phase === 'countdown') this.draw(r);
    else if (r.phase === 'spinning') {
      let paid: boolean;
      try { paid = await this.payout(r); } catch (e) {
        console.error('приз не начислен, повторим', e);
        r.endsAt = t + 2000;
        return;
      }
      if (paid) { r.phase = 'result'; r.endsAt = this.now() + this.cfg.resultSec * 1000; }
      else this.reset(r);
    } else this.reset(r);
    this.push(r);
  }
  private reset(r: Room) { const { queue, busy, ...clean } = this.fresh(r.id); Object.assign(r, clean); }

  // В waiting таймера нет: если все ушли, ставки лежали бы вечно. Сервер зовёт это для давно пустых комнат.
  dissolve(id: string): Promise<void> {
    const r = this.rooms.get(id);
    return r ? this.inRoom(r, () => this.close(r)) : Promise.resolve();
  }
  private async close(r: Room) {
    if (r.phase !== 'waiting' || this.rooms.get(r.id) !== r) return;
    if (r.entries.some((e) => !e.bot)) await this.refund(r);
    this.rooms.delete(r.id);
  }
  private async refund(r: Room) {
    const users = await this.store.tx((t) => this.giveBack(t, r));
    users.forEach((u) => this.tell(u));
  }
  // Возвращаем по записям в базе, а не по памяти: ставки мог уже вернуть другой экземпляр сервера.
  private async giveBack(t: Tx, r: Room, known?: Stake[]) {
    const users = await t.lock(r.entries.filter((e) => !e.bot).map((e) => e.id));
    for (const s of known ?? await t.takeStakes(r.roundId)) users.get(s.pid)!.balance += s.amount;
    for (const u of users.values()) await t.save(u);
    return [...users.values()];
  }

  // Сервер останавливается: показанный розыгрыш доплачиваем, остальное возвращаем.
  async shutdown() {
    this.closing = true;
    await Promise.all([...this.rooms.values()].map((r) => this.inRoom(r, async () => {
      if (!r.entries.some((e) => !e.bot)) return;
      if (r.phase === 'spinning') await this.payout(r);
      else if (r.phase !== 'result') await this.refund(r);
    }).catch((e) => console.error('остановка комнаты', r.id, e))));
  }

  private draw(r: Room) {
    const s = this.state(r.id);
    const d = drawFrom(r.seed, listOf(r.roundId, r.entries));
    r.winner = { index: d.index, offset: d.offset, prize: s.prize, trophy: s.trophy };
    r.phase = 'spinning';
    r.endsAt = this.now() + this.cfg.spinSec * 1000;
  }

  // Приз и запись в историю — только после вращения, иначе баланс и топ выдают победителя раньше колеса.
  // false — раунд отменён: ставки уже вернул новый сервер, платить второй раз нельзя.
  private async payout(r: Room): Promise<boolean> {
    if (await this.store.hasRound(r.roundId)) return true; // прошлая попытка записалась, но ответ потерялся
    const s = this.state(r.id);
    const w = r.entries[r.winner!.index];
    const people = r.entries.filter((e) => !e.bot).map((e) => e.id);
    const expected = r.entries.reduce((n, e) => n + (e.bot ? 0 : e.paid), 0);
    const refs = (await Promise.all(people.map((p) => this.store.get(p)))).flatMap((u) => (u?.played === 0 && u.refBy ? [u.refBy] : []));
    const out = await this.store.tx(async (t) => {
      // Сначала игроки, потом ставки — тот же порядок, что в остальных действиях, иначе возможна взаимная блокировка
      const users = await t.lock([...people, ...refs]);
      const stakes = await t.takeStakes(r.roundId);
      if (stakes.reduce((n, x) => n + x.amount, 0) !== expected) return { ok: false, users: await this.giveBack(t, r, stakes) };
      for (const id of people) {
        const u = users.get(id)!;
        u.played++;
        if (id === w.id) {
          u.balance += s.prize;
          u.wins++;
          u.trophies[s.trophy] = (u.trophies[s.trophy] ?? 0) + 1;
        }
        const friend = u.played === 1 && u.refBy ? users.get(u.refBy) : undefined;
        if (friend) { u.balance += this.cfg.referral; friend.balance += this.cfg.referral; }
      }
      for (const u of users.values()) await t.save(u);
      await t.addRound({
        id: r.roundId, room: r.id, at: this.now(), players: r.entries.length, pot: s.pot, prize: s.prize,
        trophy: s.trophy, winner: w.name, winnerId: w.id, commit: s.commit, seed: r.seed, list: listOf(r.roundId, r.entries),
      });
      return { ok: true, users: [...users.values()] };
    });
    out.users.forEach((u) => this.tell(u));
    return out.ok;
  }

  // Боты только для демо и разработки, в интерфейсе они подписаны словом «бот».
  private addBot(r: Room, t: number) {
    if ((r.phase !== 'waiting' && r.phase !== 'countdown') || t < r.botAt) return;
    const bots = r.entries.filter((e) => e.bot).length;
    const human = bots < r.entries.length;
    if (bots >= (human ? 7 : this.cfg.minPlayers - 1)) return;
    const boosted = Math.random() < 0.3;
    r.botAt = t + 1200 + Math.random() * 1800;
    this.enter(r, {
      id: `bot${bots}`, name: BOTS[bots], skin: 'none', bot: true,
      weight: boosted ? 2 : 1, paid: this.cfg.ticket + (boosted ? this.cfg.boost : 0),
    });
  }
}
