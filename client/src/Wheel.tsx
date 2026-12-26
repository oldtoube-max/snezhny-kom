import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';
import type { RoomState } from '../../shared/game.ts';
import { Patterns, YARN } from './art.tsx';

const C = 160, OUT = 154;
const at = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
function ring(a: number, b: number, r: number) {
  if (b - a >= 359.9) return `M${C} ${C - OUT}A${OUT} ${OUT} 0 1 1 ${C - 0.01} ${C - OUT}ZM${C} ${C - r}A${r} ${r} 0 1 0 ${C + 0.01} ${C - r}Z`;
  const big = b - a > 180 ? 1 : 0;
  return `M${at(a, OUT)}A${OUT} ${OUT} 0 ${big} 1 ${at(b, OUT)}L${at(b, r)}A${r} ${r} 0 ${big} 0 ${at(a, r)}Z`;
}

export function Wheel({ s, meId, skew, children }: { s: RoomState; meId: string; skew: number; children: ReactNode }) {
  const rot = useMotionValue(0);
  const upright = useTransform(rot, (r) => -r); // буквы не крутятся вместе с колесом, иначе их не прочесть
  const calm = useReducedMotion();
  const total = s.entries.reduce((n, e) => n + e.weight, 0);
  let acc = 0;
  const sec = s.entries.map((e) => {
    const from = (acc / total) * 360;
    acc += e.weight;
    return { e, from, to: (acc / total) * 360 };
  });
  // Ком в центре растёт вместе с банком
  const core = 74 + 26 * Math.min(1, s.pot / 1000);
  const win = s.winner;

  useEffect(() => {
    if (!win) { rot.set(0); return; }
    const w = sec[win.index];
    const target = 360 * 7 - (w.from + (w.to - w.from) * win.offset);
    if (s.phase === 'result' || calm) { rot.set(target); return; }
    const left = Math.max(0.3, (s.endsAt - Date.now() - skew) / 1000 - 0.6);
    const run = animate(rot, target, { duration: left, ease: [0.12, 0.65, 0.08, 1] });
    return () => run.stop();
  }, [s.roundId, s.phase]);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[clamp(210px,calc(100dvh-420px),380px)]">
      <motion.div style={{ rotate: rot }} className="absolute inset-0">
        <svg viewBox="0 0 320 320" className="size-full" role="img" aria-label={`Участники: ${s.entries.map((e) => e.name).join(', ') || 'пока никого'}`}>
          <Patterns />
          <circle cx={C} cy={C} r="159" fill="#fff" />
          {!sec.length && <><circle cx={C} cy={C} r={OUT} fill="#5ba6d6" /><circle cx={C} cy={C} r={OUT} fill="url(#stitch)" /></>}
          {sec.map(({ e, from, to }, i) => {
            const mid = (from + to) / 2;
            const [x, y] = at(mid, (core + OUT) / 2 + 3);
            // соседние сектора не совпадают по цвету даже на стыке круга
            const color = YARN[i === sec.length - 1 && i > 0 && i % YARN.length === 0 ? 3 : i % YARN.length];
            const lost = s.phase === 'result' && win && win.index !== i;
            const d = ring(from, to, core - 4);
            return (
              <g key={e.id} opacity={lost ? 0.3 : 1}>
                <path d={d} fill={color} />
                {e.skin !== 'none' && <path d={d} fill={`url(#p-${e.skin})`} />}
                <path d={d} fill="url(#stitch)" stroke="#fff" strokeWidth="3" />
                {to - from > 14 && (
                  <g transform={`translate(${x} ${y})`}><motion.g style={{ rotate: upright }}>
                    <circle r="18" fill="#fff" stroke={e.id === meId ? '#1c2747' : color} strokeWidth={e.id === meId ? 4 : 2} />
                    <text textAnchor="middle" y="5" fontSize="15" fontWeight="700" fill="#1c2747">{e.id === meId ? 'Я' : [...e.name][0]}</text>
                  </motion.g></g>
                )}
              </g>
            );
          })}
        </svg>
      </motion.div>
      <motion.div
        animate={{ width: `${(core / C) * 100}%`, height: `${(core / C) * 100}%` }} initial={false}
        className="absolute inset-0 m-auto grid place-items-center rounded-full text-center"
        style={{ background: 'radial-gradient(circle at 35% 28%, #fff 45%, #dcedf8 78%, #b9d9ec)' }}
      >{children}</motion.div>
      <svg viewBox="0 0 40 46" className="absolute -top-5 left-1/2 w-9 -translate-x-1/2" aria-hidden="true">
        <path d="M20 45L6 18a15 15 0 1 1 28 0z" fill="#1c2747" stroke="#fff" strokeWidth="3" strokeLinejoin="round" /><circle cx="20" cy="15" r="5" fill="#fff" />
      </svg>
    </div>
  );
}
