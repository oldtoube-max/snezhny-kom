import { randomBytes } from 'node:crypto';
import { SKINS, type SkinId } from '../shared/config.ts';
import type { Game } from '../shared/game.ts';
import type { PgStore, PgTx } from './db.ts';
import type { Call } from './telegram.ts';

export async function createInvoice(call: Call, store: PgStore, pid: string, tgId: number, item: string) {
  const skin = SKINS.find((s) => s.id === item && s.stars > 0);
  if (!skin) throw new Error('Такого узора нет');
  const id = randomBytes(12).toString('hex');
  await store.addOrder({ id, pid, tg: tgId, item: skin.id, stars: skin.stars, status: 'new', charge: null });
  return call<string>('createInvoiceLink', {
    title: skin.name, description: 'Узор для вашего сектора в игре «Снежный ком». На шансы не влияет.',
    payload: id, currency: 'XTR', prices: [{ label: skin.name, amount: skin.stars }],
  });
}

export function makeHandler({ store, game, call, username, admin }: { store: PgStore; game: Game; call: Call; username: () => Promise<string>; admin?: number }) {
  const link = async (start: string) => `https://t.me/${await username()}?startapp=${start}`;

  // Возврат делает владелец прямо в чате с ботом: /refund <номер операции из чека игрока>
  const refund = async (charge: string) => {
    const o = await store.orderByCharge(charge);
    if (!o || o.status !== 'paid') return 'Оплаченный заказ с таким номером не найден';
    try {
      await call('refundStarPayment', { user_id: o.tg, telegram_payment_charge_id: charge });
    } catch (e) { return `Telegram не вернул Stars: ${(e as Error).message}`; }
    return `Возвращено Stars: ${o.stars}. Узор отзовётся сам.`;
  };

  return async (u: any): Promise<void> => {
    if (u.pre_checkout_query) {
      const q = u.pre_checkout_query;
      const o = await store.order(q.invoice_payload);
      const owned = !!o && !!(await store.get(o.pid))?.skins.includes(o.item as SkinId);
      const ok = !!o && o.status === 'new' && o.tg === q.from.id && q.currency === 'XTR' && q.total_amount === o.stars && !owned;
      await call('answerPreCheckoutQuery', {
        pre_checkout_query_id: q.id, ok,
        ...(ok ? {} : { error_message: owned ? 'Этот узор у вас уже есть' : 'Счёт устарел, откройте магазин ещё раз' }),
      });
      return;
    }
    if (u.inline_query) {
      const q = u.inline_query;
      const typed = q.query.trim();
      const room = /^[A-Za-z0-9]{4,20}$/.test(typed) ? typed : randomBytes(5).toString('hex');
      const ref = await store.pidOf(q.from.id);
      await call('answerInlineQuery', {
        inline_query_id: q.id, cache_time: 0, is_personal: true,
        results: [{
          type: 'article', id: room, title: 'Позвать в раунд', description: 'Отправить в чат карточку с общей комнатой',
          input_message_content: { message_text: `❄️ Катаем снежный ком!\nВход за ${game.cfg.ticket} снежков, старт от ${game.cfg.minPlayers} игроков.` },
          reply_markup: { inline_keyboard: [[{ text: 'Присоединиться к раунду', url: await link(ref ? `${room}-${ref}` : room) }]] },
        }],
      });
      return;
    }
    const m = u.message;
    if (!m) return;
    if (m.successful_payment) {
      const p = m.successful_payment, charge = p.telegram_payment_charge_id;
      const o = await store.order(p.invoice_payload);
      if (!o) { console.error('оплата без заказа', charge); return; }
      await game.setSkin(o.pid, o.item as SkinId, true, (t) => (t as PgTx).moveOrder(o.id, 'new', 'paid', charge));
      return;
    }
    if (m.refunded_payment) {
      const o = await store.orderByCharge(m.refunded_payment.telegram_payment_charge_id);
      if (o) await game.setSkin(o.pid, o.item as SkinId, false, (t) => (t as PgTx).moveOrder(o.id, 'paid', 'refunded', o.charge!));
      return;
    }
    if (m.chat.type !== 'private' || typeof m.text !== 'string') return;
    const say = (text: string, more: object = {}) => call('sendMessage', { chat_id: m.chat.id, text, ...more });
    if (m.text.startsWith('/paysupport')) {
      await say('Проблема с покупкой? Напишите сюда, что случилось и когда вы платили. Если узор не пришёл, вернём Stars.');
    } else if (m.text.startsWith('/start')) {
      await say('Скидывайтесь снежками, катайте общий ком и собирайте трофеи.\n\nСнежки бесплатные: их нельзя купить или вывести.', {
        reply_markup: { inline_keyboard: [[{ text: 'Играть', url: await link('lobby') }], [{ text: 'Позвать чат', switch_inline_query: '' }]] },
      });
    } else if (admin && m.from?.id === admin && m.text.startsWith('/refund')) {
      await say(await refund(m.text.split(/\s+/)[1] ?? ''));
    } else if (admin && m.chat.id !== admin) {
      await call('forwardMessage', { chat_id: admin, from_chat_id: m.chat.id, message_id: m.message_id });
    }
  };
}
