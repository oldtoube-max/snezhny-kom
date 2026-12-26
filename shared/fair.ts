import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { TROPHIES, type Trophy } from './config.ts';

// Схема: до ставок публикуем commit = sha256(seed), после розыгрыша раскрываем seed.
// Любой игрок повторяет расчёт и убеждается, что seed не подменили.
export const commitOf = (seed: string) => bytesToHex(sha256(utf8ToBytes(seed)));
const digest = (seed: string, msg: string) => bytesToHex(hmac(sha256, utf8ToBytes(seed), utf8ToBytes(msg)));

export type Weighted = { id: string; weight: number };
export const listOf = (roundId: string, e: Weighted[]) =>
  `${roundId}|${e.map((x) => `${x.id}:${x.weight}`).join(',')}`;

export function drawFrom(seed: string, list: string) {
  const entries = list.split('|')[1].split(',').map((s) => {
    const i = s.lastIndexOf(':');
    return { id: s.slice(0, i), weight: Number(s.slice(i + 1)) };
  });
  const h = digest(seed, list);
  const total = entries.reduce((s, e) => s + e.weight, 0);
  let ticket = Number(BigInt('0x' + h.slice(0, 16)) % BigInt(total));
  const index = entries.findIndex((e) => (ticket -= e.weight) < 0);
  // Где внутри сектора остановится стрелка. Только для анимации.
  const offset = 0.15 + 0.7 * (parseInt(h.slice(16, 24), 16) / 0xffffffff);
  return { index, id: entries[index].id, offset };
}

export function drawSolo(seed: string, pid: string, nonce: number, table: Trophy[] = TROPHIES): Trophy {
  let r = parseInt(digest(seed, `solo|${pid}|${nonce}`).slice(0, 13), 16) / 2 ** 52;
  for (const t of table) if ((r -= t.chance) < 0) return t;
  return table[0];
}
