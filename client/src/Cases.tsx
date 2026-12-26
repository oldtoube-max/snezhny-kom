import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { rtp, TROPHIES, type TrophyId } from '../../shared/config.ts';
import type { Ctx } from './App.tsx';
import { api } from './api.ts';
import { Flake, TrophyArt } from './art.tsx';
import { Win } from './Win.tsx';

const CELL = 112, STOP = 36;
// Лента собирается по реальным шансам: редкое на ней мелькает редко.
const pick = (): TrophyId => {
  let r = Math.random();
  for (const t of TROPHIES) if ((r -= t.chance) < 0) return t.id;
  return TROPHIES[0].id;
};
const strip = () => Array.from({ length: STOP + 5 }, pick);
type Result = { trophy: TrophyId; value: number };

export function Cases({ me, s, run, hold }: Ctx) {
  const [reel, setReel] = useState(strip);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<Result | null>(null);
  const x = useMotionValue(-2 * CELL);
  const calm = useReducedMotion();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; hold(false); }; }, [hold]);
  const cost = s.rules.soloCost;

  const spin = async () => {
    setBusy(true);
    hold(true);
    api.buzz();
    const r = await run(() => api.act<Result>('solo'));
    if (r) {
      const next = strip();
      next[STOP] = r.trophy;
      next[0] = reel[Math.round(-x.get() / CELL)];
      setReel(next);
      x.set(0);
      await animate(x, -STOP * CELL, { duration: calm ? 0 : 4.6, ease: [0.12, 0.7, 0.1, 1] });
      if (alive.current) setWon(r);
    }
    if (alive.current) { hold(false); setBusy(false); }
  };

  return (
    <main className="flex flex-1 flex-col">
      <section className="relative overflow-hidden pt-4 pb-14">
        <h1 className="px-4 text-center font-display text-2xl">Что в сугробе?</h1>
        <div className="relative mt-5 h-[128px] bg-white" aria-hidden="true">
          <motion.div style={{ x }} className="absolute top-2 left-1/2 flex">
            {reel.map((id, i) => <div key={i} className="-ml-[56px] mr-[56px] grid h-[112px] w-[112px] shrink-0 place-items-center"><TrophyArt id={id} className="size-[84px]" /></div>)}
          </motion.div>
          <svg viewBox="0 0 24 14" className="absolute -top-0.5 left-1/2 w-7 -translate-x-1/2"><path d="M0 0h24L12 14z" fill="#c81e3e" /></svg>
          <svg viewBox="0 0 24 14" className="absolute -bottom-0.5 left-1/2 w-7 -translate-x-1/2 rotate-180"><path d="M0 0h24L12 14z" fill="#c81e3e" /></svg>
        </div>
        <div className="mx-auto mt-5 max-w-[520px] px-4">
          <button className="knit" disabled={busy || (!me.freeSpin && me.balance < cost)} onClick={spin}>
            {busy ? 'Копаем' : me.freeSpin ? 'Первая крутка бесплатно' : me.balance < cost ? `Нужно ${cost} снежков` : <>Крутить за {cost} <Flake className="size-5 align-[-3px]" /></>}
          </button>
        </div>
      </section>
      <section className="relative flex-1 bg-white">
        <svg viewBox="0 0 400 44" preserveAspectRatio="none" className="absolute inset-x-0 bottom-full -mb-px h-9 w-full" aria-hidden="true"><path d="M0 44V16c60 24 120 26 190 6S330-4 400 26v18z" fill="#fff" /></svg>
        <div className="mx-auto max-w-[520px] px-4 pb-6">
          <h2 className="font-display text-lg">Шансы</h2>
          <ul className="mt-1">
            {TROPHIES.map((t) => (
              <li key={t.id} className="flex items-center gap-3 border-b border-frost py-2">
                <TrophyArt id={t.id} className="size-10 shrink-0" />
                <span className="min-w-0 flex-1 font-semibold">{t.name}</span>
                <span className="num flex items-center gap-1">{t.value} <Flake /></span>
                <span className="num w-14 text-right text-dim">{(t.chance * 100).toLocaleString('ru')}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-dim">В среднем из {cost} снежков возвращается {Math.round(rtp() * 100)}, трофей остаётся в коллекции. Бесплатная крутка идёт с теми же шансами.</p>
        </div>
      </section>
      {won && <Win title="Нашли в сугробе" trophy={won.trophy} value={won.value} close={() => setWon(null)} />}
    </main>
  );
}
