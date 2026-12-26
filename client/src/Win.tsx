import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { TROPHIES, type TrophyId } from '../../shared/config.ts';
import { Flake, TrophyArt, YARN } from './art.tsx';

export function Win({ title, trophy, value, close }: { title: string; trophy: TrophyId; value: number; close(): void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { btn.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-ink/70 p-5" onKeyDown={(e) => e.key === 'Escape' && close()}>
      {Array.from({ length: 46 }, (_, i) => (
        <i key={i} className="flake" aria-hidden="true" style={{
          left: `${(i * 37) % 100}%`, background: i % 3 ? '#fff' : YARN[i % 8], animationDuration: `${1.8 + ((i * 7) % 20) / 10}s`,
          animationDelay: `${((i * 13) % 12) / 10}s`, '--dx': `${((i * 29) % 120) - 60}px`,
        } as React.CSSProperties} />
      ))}
      <motion.div role="dialog" aria-modal="true" aria-label={title} initial={{ scale: 0.8 }} animate={{ scale: 1 }}
        className="relative w-full max-w-[340px] rounded-[28px] bg-white p-6 text-center">
        <TrophyArt id={trophy} className="mx-auto size-36" />
        <h2 className="mt-3 font-display text-2xl leading-tight">{title}</h2>
        <p className="mt-2 mb-5 text-lg">«{TROPHIES.find((t) => t.id === trophy)!.name}» и <b className="num whitespace-nowrap">{value} <Flake /></b></p>
        <button ref={btn} className="knit" onClick={close}>Забрать в профиль</button>
      </motion.div>
    </div>
  );
}
