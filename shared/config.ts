// Вся экономика игры в одном файле. Валюта — снежки: их нельзя купить, продать или вывести.
export const CONFIG = {
  ticket: 50,          // вход в раунд
  boost: 40,           // удваивает вес игрока, снежки идут в общий ком
  freeze: 25,          // +15 секунд к таймеру, снежки сгорают
  freezeSec: 15,
  maxFreezes: 2,       // на раунд, иначе таймер можно держать вечно
  minPlayers: 4,
  maxPlayers: 24,
  roundSec: 60,
  spinSec: 7,
  resultSec: 6,
  melt: 0.2,           // доля кома, которая «тает»: сток снежков, чтобы они не обесценивались
  startBalance: 500,
  daily: 200,
  referral: 50,        // один билет обоим, когда друг сыграл первый раунд
  soloCost: 100,
};
export type Config = typeof CONFIG;

export type TrophyId = 'mitten' | 'hat' | 'skate' | 'lantern' | 'snowman' | 'sled' | 'globe' | 'comet';
export type Trophy = { id: TrophyId; name: string; value: number; chance: number };

// Соло-режим. value — сколько снежков вернётся вместе с трофеем. Сумма chance = 1.
export const TROPHIES: Trophy[] = [
  { id: 'mitten',  name: 'Варежка',         value: 20,  chance: 0.28 },
  { id: 'hat',     name: 'Шапка с помпоном', value: 40,  chance: 0.22 },
  { id: 'skate',   name: 'Коньки',          value: 60,  chance: 0.18 },
  { id: 'lantern', name: 'Фонарик',         value: 80,  chance: 0.12 },
  { id: 'snowman', name: 'Снеговик',        value: 100, chance: 0.09 },
  { id: 'sled',    name: 'Санки',           value: 150, chance: 0.06 },
  { id: 'globe',   name: 'Снежный шар',     value: 250, chance: 0.035 },
  { id: 'comet',   name: 'Комета',          value: 700, chance: 0.015 },
];
export const rtp = (table = TROPHIES, cost = CONFIG.soloCost) =>
  table.reduce((s, t) => s + t.chance * t.value, 0) / cost;

// Трофей раунда растёт вместе с комом.
export const trophyForPot = (pot: number): TrophyId =>
  pot >= 1200 ? 'comet' : pot >= 800 ? 'globe' : pot >= 550 ? 'sled' : pot >= 350 ? 'snowman' : 'lantern';

// Продаётся за Stars. Покупатель заранее видит, что получит; на шансы скины не влияют.
export type SkinId = 'none' | 'stripes' | 'nordic' | 'snowfall';
export type Skin = { id: SkinId; name: string; stars: number };
export const SKINS: Skin[] = [
  { id: 'none', name: 'Гладкая пряжа', stars: 0 },
  { id: 'stripes', name: 'Полоска', stars: 25 },
  { id: 'nordic', name: 'Скандинавский узор', stars: 50 },
  { id: 'snowfall', name: 'Снегопад', stars: 75 },
];
