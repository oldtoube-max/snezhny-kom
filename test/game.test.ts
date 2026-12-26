import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { after, test } from 'node:test';
import pg from 'pg';
import { rtp, TROPHIES } from '../shared/config.ts';
import { commitOf, drawFrom, drawSolo } from '../shared/fair.ts';
import { Game, type Store } from '../shared/game.ts';
import { MemoryStore } from '../shared/memory.ts';
import { checkInitData, parseStart } from '../server/auth.ts';
import { makeHandler } from '../server/bot.ts';
import { PgStore, type Pool } from '../server/db.ts';
import { pglitePool } from '../server/pglite.ts';

// TEST_PG=postgres://... гоняет те же тесты на настоящем Postgres с параллельными соединениями
const real = process.env.TEST_PG ? new pg.Pool({ connectionString: process.env.TEST_PG }) : null;
const pool = (real as unknown as Pool) ?? await pglitePool();
after(() => real?.end());
const freshPg = async () => {
  for (const t of ['stakes', 'orders', 'rounds', 'users']) await pool.query(`DELETE FROM ${t}`);
  return new PgStore(pool);
};

const hex = (n: number) => randomBytes(n).toString('hex');
const clock = { t: Date.parse('2026-12-24T12:00:00Z') };
const engine = (store: Store) => new Game(store, { now: () => clock.t, randomHex: hex, onState() {}, onUser() {} });
let tg = 100;
async function setup(store: Store, ...pids: string[]) {
  const game = engine(store);
  const add = async (pid: string, ref: string | null = null) => {
    const u = game.newUser(pid, pid.toUpperCase(), ref);
    if (store instanceof PgStore) await store.login(++tg, u.name, () => u); else await (store as MemoryStore).save(u);
  };
  for (const p of pids) await add(p);
  return { game, store, add };
}
const bal = async (s: Store, p: string) => (await s.get(p))!.balance;
const sum = async (s: Store, ps: string[]) => (await Promise.all(ps.map((p) => bal(s, p)))).reduce((a, b) => a + b, 0);
const pass = (game: Game, sec: number) => { clock.t += sec * 1000; return game.tick(); };
const ABCD = ['a', 'b', 'c', 'd'];
const joinAll = (game: Game, room = 'r') => Promise.all(ABCD.map((p) => game.act(p, room, 'join')));

for (const [label, make] of [['память', async () => new MemoryStore()], ['postgres', freshPg]] as const) {
  test(`раунд целиком: ${label}`, async () => {
    const { game, store } = await setup(await make(), ...ABCD);
    for (const p of ABCD.slice(0, 3)) await game.act(p, 'r', 'join');
    assert.equal(game.state('r').phase, 'waiting');
    await game.act('d', 'r', 'join');
    await game.act('a', 'r', 'boost');
    await game.act('b', 'r', 'freeze');
    const s = game.state('r');
    assert.equal(s.phase, 'countdown');
    assert.equal(s.pot, 240);
    assert.equal(s.prize, 192);
    await pass(game, 74);
    assert.equal(game.state('r').phase, 'countdown');
    await pass(game, 1);
    assert.equal(game.state('r').phase, 'spinning');
    await assert.rejects(game.act('a', 'r', 'join'), /разыгрывается/);
    // Пока колесо крутится, ни история, ни балансы не выдают победителя
    assert.deepEqual(await game.act('a', 'r', 'history'), []);
    assert.equal(await sum(store, ABCD), 2000 - 240 - 25);
    await pass(game, 7);
    assert.equal(game.state('r').phase, 'result');
    const log = (await store.rounds('r'))[0];
    assert.equal(commitOf(log.seed), s.commit);
    assert.equal(drawFrom(log.seed, log.list).id, log.winnerId);
    // Снежки сходятся: 2000 − 48 растаяло − 25 заморозка
    assert.equal(await sum(store, ABCD), 2000 - 48 - 25);
    assert.deepEqual((await store.top('r')).map((t) => [t.id, t.wins]), [[log.winnerId, 1]]);
    assert.deepEqual((await store.top(null)).map((t) => [t.id, t.wins]), [[log.winnerId, 1]]);
    await pass(game, 6);
    assert.equal(game.state('r').phase, 'waiting');
    assert.notEqual(game.state('r').commit, s.commit);
  });
}

test('запреты: повторный вход, двойной буст, выход после старта, нехватка снежков', async () => {
  const { game, store } = await setup(await freshPg(), ...ABCD);
  await game.act('a', 'r', 'join');
  await assert.rejects(game.act('a', 'r', 'join'), /уже в раунде/);
  await game.act('a', 'r', 'boost');
  await assert.rejects(game.act('a', 'r', 'boost'), /уже удвоен/);
  await game.act('a', 'r', 'leave');
  assert.equal(await bal(store, 'a'), 500);
  await joinAll(game);
  await assert.rejects(game.act('a', 'r', 'leave'), /выйти нельзя/);
  await (store as PgStore).tx(async (t) => t.save({ ...(await t.lock(['b'])).get('b')!, balance: 10 }));
  await assert.rejects(game.act('b', 'r', 'boost'), /Не хватает/);
  await assert.rejects(game.act('b', 'r', 'equip', 'nordic'), /купите/);
  await game.act('a', 'r', 'daily');
  await assert.rejects(game.act('a', 'r', 'daily'), /уже собраны/);
});

test('одновременные нажатия не списывают и не начисляют дважды', async () => {
  const { game, store } = await setup(await freshPg(), 'a');
  const ok = async (n: number, fn: (i: number) => Promise<unknown>) =>
    (await Promise.allSettled(Array.from({ length: n }, (_, i) => fn(i)))).filter((x) => x.status === 'fulfilled').length;
  assert.equal(await ok(8, () => game.act('a', 'r', 'join')), 1);
  assert.equal(await ok(8, (i) => game.act('a', `room${i}`, 'daily')), 1);
  assert.equal(await bal(store, 'a'), 650);
  // 650 хватает ровно на 13 входов, сколько бы комнат ни открыли разом
  assert.equal(await ok(20, (i) => game.act('a', `x${i}`, 'join')), 13);
  assert.equal(await bal(store, 'a'), 0);
});

test('реферальный бонус один раз и обоим', async () => {
  const { game, store, add } = await setup(await freshPg(), 'a', 'c', 'd');
  await add('b', 'a');
  for (let i = 0; i < 2; i++) {
    const before = await sum(store, ABCD);
    await joinAll(game);
    await pass(game, 60); await pass(game, 7);
    assert.equal(await sum(store, ABCD) - before, -40 + (i === 0 ? 100 : 0));
    await pass(game, 6);
  }
});

test('брошенная комната возвращает ставки, начатый раунд — нет', async () => {
  const { game, store } = await setup(await freshPg(), ...ABCD, 'e');
  await game.act('e', 'small', 'join'); await game.act('e', 'small', 'boost');
  await game.dissolve('small');
  assert.equal(await bal(store, 'e'), 500);
  assert.equal(game.rooms.has('small'), false);
  await joinAll(game);
  await game.dissolve('r');
  assert.equal(game.state('r').phase, 'countdown');
  assert.equal(await bal(store, 'a'), 450);
});

test('после падения сервера ставки возвращаются один раз', async () => {
  const { game, store } = await setup(await freshPg(), 'a');
  await game.act('a', 'r', 'join'); await game.act('a', 'r', 'boost');
  await (store as PgStore).refundUnfinished();
  await (store as PgStore).refundUnfinished();
  assert.equal(await bal(store, 'a'), 500);
});

test('остановка сервера: набор возвращается, показанный розыгрыш выплачивается', async () => {
  const { game, store } = await setup(await freshPg(), ...ABCD, 'e');
  await joinAll(game);
  await pass(game, 60);
  assert.equal(game.state('r').phase, 'spinning');
  await game.act('e', 'other', 'join');
  await game.shutdown();
  assert.equal(await bal(store, 'e'), 500);
  assert.equal(await sum(store, ABCD), 2000 - 40);
  assert.equal((await store.rounds('r')).length, 1);
  await assert.rejects(game.act('e', 'other', 'join'), /обновляется/);
});

test('выкладка: новый сервер вернул ставки, старый не платит второй раз', async () => {
  const { game: old, store } = await setup(await freshPg(), ...ABCD);
  await joinAll(old);
  await (store as PgStore).refundUnfinished();
  await old.act('a', 'r', 'boost'); // ставка, сделанная на старом сервере уже после возврата
  await pass(old, 60); await pass(old, 7);
  assert.equal(await sum(store, ABCD), 2000);
  assert.equal((await store.rounds('r')).length, 0);
  assert.equal(old.state('r').phase, 'waiting');
});

test('сбой базы при выплате: повтор доводит дело до конца, приз один', async () => {
  const { game, store } = await setup(await freshPg(), ...ABCD);
  await joinAll(game);
  await pass(game, 60);
  const tx = store.tx.bind(store), log = console.error;
  console.error = () => {};
  store.tx = async () => { throw new Error('нет связи'); };
  await pass(game, 7);
  assert.equal(game.state('r').phase, 'spinning');
  // Записалось, но ответ потерялся
  store.tx = async (fn: any) => { await tx(fn); throw new Error('обрыв'); };
  await pass(game, 2);
  assert.equal(game.state('r').phase, 'spinning');
  store.tx = tx;
  console.error = log;
  await pass(game, 2);
  assert.equal(game.state('r').phase, 'result');
  assert.equal(await sum(store, ABCD), 2000 - 40);
});

test('вход: два соединения нового игрока создают одного', async () => {
  const store = await freshPg();
  const game = engine(store);
  const us = await Promise.all([1, 2, 3].map(() => store.login(777, 'Аня', () => game.newUser(hex(6), 'Аня'))));
  assert.equal(new Set(us.map((u) => u.pid)).size, 1);
  assert.equal((await store.login(777, 'Анна', () => assert.fail())).name, 'Анна');
  assert.equal(await store.pidOf(777), us[0].pid);
});

test('шансы: вес 2 выигрывает вдвое чаще, соло возвращает 72%', () => {
  let a = 0;
  const n = 40_000;
  for (let i = 0; i < n; i++) if (drawFrom(`s${i}`, 'x|a:2,b:1,c:1').id === 'a') a++;
  assert.ok(Math.abs(a / n - 0.5) < 0.01);
  assert.ok(Math.abs(TROPHIES.reduce((s, t) => s + t.chance, 0) - 1) < 1e-9);
  assert.ok(Math.abs(rtp() - 0.7205) < 1e-9);
  let v = 0;
  for (let i = 0; i < n; i++) v += drawSolo(`s${i}`, 'p', i).value;
  assert.ok(Math.abs(v / n / 100 - 0.72) < 0.02);
});

test('подпись initData', () => {
  const token = '1:abc';
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: '{"id":7,"first_name":"Аня"}', start_param: 'room1' });
  const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const sign = createHmac('sha256', createHmac('sha256', 'WebAppData').update(token).digest()).update(text).digest('hex');
  assert.equal(checkInitData(`${p}&hash=${sign}`, token)?.user.id, 7);
  assert.equal(checkInitData(`${p}&hash=${sign}`, '1:other'), null);
  assert.equal(checkInitData(`${p}&hash=${sign}`, token, 86400, Date.now() + 2 * 86400e3), null);
  assert.deepEqual(parseStart('abcd-0123456789ab'), { room: 'abcd', ref: '0123456789ab' });
  assert.equal(parseStart('../x').room, 'lobby');
});

test('Stars: проверка счёта, одна выдача, возврат владельцем отзывает скин', async () => {
  const store = await freshPg();
  const game = engine(store);
  await store.login(7, 'Аня', () => game.newUser('p7', 'Аня'));
  await store.addOrder({ id: 'o1', pid: 'p7', tg: 7, item: 'nordic', stars: 50, status: 'new', charge: null });
  const calls: any[] = [];
  const h = makeHandler({ store, game, admin: 1, username: async () => 'bot', call: (async (m: string, b: any) => { calls.push([m, b]); }) as any });
  const pre = (from: number, amount: number) => h({ pre_checkout_query: { id: 'q', from: { id: from }, currency: 'XTR', total_amount: amount, invoice_payload: 'o1' } });
  await pre(7, 1); await pre(8, 50); await pre(7, 50);
  assert.deepEqual(calls.map((c) => c[1].ok), [false, false, true]);
  const paid = { message: { chat: { type: 'private', id: 7 }, successful_payment: { invoice_payload: 'o1', telegram_payment_charge_id: 'ch', total_amount: 50, currency: 'XTR' } } };
  await Promise.all([h(paid), h(paid)]);
  assert.deepEqual((await store.get('p7'))!.skins, ['none', 'nordic']);

  const text = (id: number, t: string) => h({ message: { chat: { type: 'private', id }, from: { id }, message_id: 5, text: t } });
  await text(7, '/refund ch');
  assert.equal(calls.at(-1)[0], 'forwardMessage'); // не владелец: просто обращение
  assert.ok(!calls.some((c) => c[0] === 'refundStarPayment'));
  await text(1, '/refund ch');
  assert.deepEqual(calls.at(-2), ['refundStarPayment', { user_id: 7, telegram_payment_charge_id: 'ch' }]);
  const back = { message: { chat: { type: 'private', id: 7 }, refunded_payment: { telegram_payment_charge_id: 'ch' } } };
  await h(back); await h(paid);
  assert.deepEqual((await store.get('p7'))!.skins, ['none']);
  assert.equal((await store.get('p7'))!.skin, 'none');

  await h({ inline_query: { id: 'i', from: { id: 7 }, query: '' } });
  assert.match(calls.at(-1)[1].results[0].reply_markup.inline_keyboard[0][0].url, /^https:\/\/t\.me\/bot\?startapp=[a-f0-9]{10}-p7$/);
});
