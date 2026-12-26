import type { RoundLog, Stake, Store, TopRow, Tx, User } from '../shared/game.ts';

export type Order = { id: string; pid: string; item: string; stars: number; status: 'new' | 'paid' | 'refunded'; charge: string | null; tg: number };

// Ровно то, что нужно от пула pg: на Netlify его даёт getDatabase(), на компьютере — server/pglite.ts
type Query = (sql: string, args?: unknown[]) => Promise<{ rows: any[] }>;
export type Pool = { query: Query; connect(): Promise<{ query: Query; release(err?: boolean): void }> };

const order = (r: any): Order | null => (r ? { ...r, tg: Number(r.tg) } : null);

export class PgTx implements Tx {
  q: Query;
  constructor(q: Query) { this.q = q; }
  async lock(pids: string[]) {
    // ORDER BY pid: все блокируют игроков в одном порядке и не ждут друг друга по кругу
    const { rows } = await this.q('SELECT data FROM users WHERE pid = ANY($1) ORDER BY pid FOR UPDATE', [[...new Set(pids)]]);
    return new Map<string, User>(rows.map((r) => [r.data.pid, r.data]));
  }
  async save(u: User) { await this.q('UPDATE users SET wins = $2, data = $3 WHERE pid = $1', [u.pid, u.wins, JSON.stringify(u)]); }
  async stake(round: string, pid: string, amount: number) { await this.q('INSERT INTO stakes VALUES ($1, $2, $3)', [round, pid, amount]); }
  async takeStakes(round: string, pid?: string): Promise<Stake[]> {
    return (await this.q('DELETE FROM stakes WHERE round = $1 AND ($2::text IS NULL OR pid = $2) RETURNING pid, amount', [round, pid ?? null])).rows;
  }
  async addRound(r: RoundLog) {
    await this.q('INSERT INTO rounds VALUES ($1, $2, $3, $4, $5)', [r.id, r.room, r.at, r.winnerId, JSON.stringify(r)]);
  }
  // Меняет статус, только если он был ожидаемым: повторное уведомление об оплате ничего не выдаст
  async moveOrder(id: string, from: Order['status'], to: Order['status'], charge: string) {
    return (await this.q('UPDATE orders SET status = $3, charge = $4 WHERE id = $1 AND status = $2 RETURNING id', [id, from, to, charge])).rows.length > 0;
  }
}

export class PgStore implements Store {
  pool: Pool;
  constructor(pool: Pool) { this.pool = pool; }

  async tx<T>(fn: (t: PgTx) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    let broken = false;
    try {
      await c.query('BEGIN');
      const out = await fn(new PgTx((sql, args) => c.query(sql, args)));
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => { broken = true; });
      throw e;
    } finally { c.release(broken); }
  }

  // Сервер упал посреди раунда: возвращаем снежки всем, чей раунд не доигран.
  refundUnfinished() {
    return this.tx(async (t) => {
      const { rows } = await t.q('SELECT DISTINCT pid FROM stakes');
      const users = await t.lock(rows.map((r) => r.pid));
      const back = await t.q('DELETE FROM stakes WHERE pid = ANY($1) RETURNING pid, amount', [[...users.keys()]]);
      for (const s of back.rows as Stake[]) users.get(s.pid)!.balance += s.amount;
      for (const u of users.values()) await t.save(u);
    });
  }

  async login(tg: number, name: string, fresh: () => User): Promise<User> {
    return this.tx(async (t) => {
      const find = async (): Promise<User | undefined> => (await t.q('SELECT data FROM users WHERE tg = $1 FOR UPDATE', [tg])).rows[0]?.data;
      let u = await find();
      if (!u) {
        const n = fresh();
        await t.q('INSERT INTO users (pid, tg, wins, data) VALUES ($1, $2, 0, $3) ON CONFLICT (tg) DO NOTHING', [n.pid, tg, JSON.stringify(n)]);
        u = (await find())!;
      }
      if (u.name !== name) { u.name = name; await t.save(u); }
      return u;
    });
  }
  async get(pid: string): Promise<User | null> { return (await this.pool.query('SELECT data FROM users WHERE pid = $1', [pid])).rows[0]?.data ?? null; }
  async pidOf(tg: number): Promise<string | null> { return (await this.pool.query('SELECT pid FROM users WHERE tg = $1', [tg])).rows[0]?.pid ?? null; }
  async hasRound(id: string) { return (await this.pool.query('SELECT 1 FROM rounds WHERE id = $1', [id])).rows.length > 0; }
  async rounds(room: string): Promise<RoundLog[]> {
    return (await this.pool.query('SELECT data FROM rounds WHERE room = $1 ORDER BY at DESC LIMIT 20', [room])).rows.map((r) => r.data);
  }
  async top(room: string | null): Promise<TopRow[]> {
    const { rows } = room
      ? await this.pool.query(`SELECT u.pid, u.data->>'name' AS name, COUNT(*)::int AS wins FROM rounds r JOIN users u ON u.pid = r.winner WHERE r.room = $1 GROUP BY u.pid ORDER BY wins DESC, u.pid LIMIT 50`, [room])
      : await this.pool.query(`SELECT pid, data->>'name' AS name, wins FROM users WHERE wins > 0 ORDER BY wins DESC, pid LIMIT 50`);
    return rows.map((r) => ({ id: r.pid, name: r.name, wins: r.wins }));
  }
  async addOrder(o: Order) {
    await this.pool.query('INSERT INTO orders (id, pid, tg, item, stars, status, charge) VALUES ($1, $2, $3, $4, $5, $6, $7)', [o.id, o.pid, o.tg, o.item, o.stars, o.status, o.charge]);
  }
  async order(id: string) { return order((await this.pool.query('SELECT * FROM orders WHERE id = $1', [id])).rows[0]); }
  async orderByCharge(charge: string) { return order((await this.pool.query('SELECT * FROM orders WHERE charge = $1', [charge])).rows[0]); }
}
