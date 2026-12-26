import type { RoundLog, Stake, Store, Tx, User } from './game.ts';

// Хранилище в памяти для демо в браузере. Отката нет: движок всё проверяет до первой записи.
export class MemoryStore implements Store, Tx {
  users = new Map<string, User>();
  stakes: (Stake & { roundId: string })[] = [];
  log: RoundLog[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
    const out = this.queue.then(() => fn(this));
    this.queue = out.catch(() => {});
    return out;
  }
  async get(pid: string) { const u = this.users.get(pid); return u ? structuredClone(u) : null; }
  async lock(pids: string[]) {
    const found = await Promise.all([...new Set(pids)].map((p) => this.get(p)));
    return new Map(found.flatMap((u) => (u ? [[u.pid, u] as const] : [])));
  }
  async save(u: User) { this.users.set(u.pid, structuredClone(u)); }
  async stake(roundId: string, pid: string, amount: number) { this.stakes.push({ roundId, pid, amount }); }
  async takeStakes(roundId: string, pid?: string) {
    const mine = (s: Stake & { roundId: string }) => s.roundId === roundId && (!pid || s.pid === pid);
    const out = this.stakes.filter(mine);
    this.stakes = this.stakes.filter((s) => !mine(s));
    return out;
  }
  async addRound(r: RoundLog) { this.log.unshift(r); }
  async hasRound(id: string) { return this.log.some((r) => r.id === id); }
  async rounds(room: string) { return this.log.filter((r) => r.room === room).slice(0, 20); }
  async top(room: string | null) {
    const wins = new Map<string, number>();
    for (const r of this.log) if (!room || r.room === room) wins.set(r.winnerId, (wins.get(r.winnerId) ?? 0) + 1);
    return [...this.users.values()].map((u) => ({ id: u.pid, name: u.name, wins: wins.get(u.pid) ?? 0 }))
      .filter((u) => u.wins > 0).sort((a, b) => b.wins - a.wins).slice(0, 50);
  }
}
