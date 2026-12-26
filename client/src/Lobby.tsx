import { useEffect, useState } from 'react';
import { TROPHIES } from '../../shared/config.ts';
import type { Ctx } from './App.tsx';
import { api } from './api.ts';
import { Flake, TrophyArt } from './art.tsx';
import { Wheel } from './Wheel.tsx';

const people = (n: number) => {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? 'игрок' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'игрока' : 'игроков'}`;
};

export function Lobby({ s, me, skew, run }: Ctx) {
  const [, beat] = useState(0);
  useEffect(() => { const t = setInterval(() => beat((x) => x + 1), 250); return () => clearInterval(t); }, []);
  const c = s.rules;
  const mine = s.entries.find((e) => e.id === me.pid);
  const total = s.entries.reduce((n, e) => n + e.weight, 0);
  const left = Math.max(0, Math.ceil((s.endsAt - Date.now() - skew) / 1000));
  const need = c.minPlayers - s.entries.length;
  const winner = s.winner && s.entries[s.winner.index];
  const act = (a: string) => { api.buzz(); void run(() => api.act(a)); };
  const open = s.phase === 'waiting' || s.phase === 'countdown';

  return (
    <main className="flex flex-1 flex-col">
      <section className="px-4 pt-7 pb-14">
        <Wheel s={s} meId={me.pid} skew={skew}>
          {s.phase === 'waiting' && <div className="px-3"><div className="font-display text-xl leading-tight">Ждём</div><div className="text-sm leading-tight">ещё {people(need)}</div></div>}
          {s.phase === 'countdown' && <div><div className="num font-display text-[44px] leading-none">{left}</div><div className="text-sm">секунд</div></div>}
          {s.phase === 'spinning' && <div className="font-display text-lg">Катится</div>}
          {s.phase === 'result' && winner && <div className="max-w-full px-3"><div className="text-sm">Победа</div><div className="font-display text-base leading-tight break-words">{winner.id === me.pid ? 'Вы!' : winner.name}</div></div>}
        </Wheel>
      </section>
      <section className="relative flex-1 bg-white">
        <svg viewBox="0 0 400 44" preserveAspectRatio="none" className="absolute inset-x-0 bottom-full -mb-px h-9 w-full" aria-hidden="true"><path d="M0 44V26C70-4 150 2 220 22s120 18 180-6v28z" fill="#fff" /></svg>
        <div className="mx-auto max-w-[520px] px-4 pb-5">
          <div className="flex items-center gap-3">
            <TrophyArt id={s.trophy} className="size-16 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="num flex items-center gap-1.5 font-display text-2xl leading-tight">{s.prize}<Flake className="size-5" /></div>
              <div className="text-sm leading-snug text-dim">и «{TROPHIES.find((t) => t.id === s.trophy)!.name}» победителю. В коме {s.pot}, тает {c.melt * 100}%</div>
            </div>
            <div className="shrink-0 text-right leading-tight"><div className="num font-display text-lg">{mine ? `${Math.round((mine.weight / total) * 100)}%` : '–'}</div><div className="text-[13px] text-dim">ваш шанс</div></div>
          </div>
          <div className="mt-4">
            {!open ? <button className="knit" disabled>{s.phase === 'spinning' ? 'Колесо крутится' : 'Готовим новый раунд'}</button>
              : !mine ? <button className="knit" onClick={() => act('join')}>Войти за {c.ticket} <Flake className="size-5 align-[-3px]" /></button>
                : mine.weight < 2 ? <button className="knit" onClick={() => act('boost')}>Удвоить шанс за {c.boost} <Flake className="size-5 align-[-3px]" /></button>
                  : <button className="knit" disabled>Вы в игре, шанс удвоен</button>}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {s.phase === 'waiting' && mine
              ? <button className="soft" onClick={() => act('leave')}>Выйти, вернуть {mine.paid} <Flake /></button>
              : <button className="soft" disabled={!mine || s.phase !== 'countdown' || s.freezes >= c.maxFreezes} onClick={() => act('freeze')}>+{c.freezeSec} секунд за {c.freeze} <Flake /></button>}
            <button className="soft" disabled={!me.dailyReady} onClick={() => act('daily')}>{me.dailyReady ? <>Собрать {c.daily} <Flake /></> : 'Снежки собраны, ждём завтра'}</button>
          </div>
          {s.entries.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[15px]" aria-label="Участники раунда">
              {s.entries.map((e) => <li key={e.id} className={e.id === me.pid ? 'font-bold' : ''}>{e.name}{e.bot && <span className="text-dim"> бот</span>} <span className="num text-dim">{Math.round((e.weight / total) * 100)}%</span></li>)}
            </ul>
          )}
          {api.demo && <p className="mt-4 text-sm text-dim">Демо: соперники — боты, раунд идёт {c.roundSec} секунд, узоры выдаются без оплаты.</p>}
        </div>
      </section>
    </main>
  );
}
