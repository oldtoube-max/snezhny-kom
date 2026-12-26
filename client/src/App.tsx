import { useCallback, useEffect, useRef, useState } from 'react';
import type { Me, RoomState, Winner } from '../../shared/game.ts';
import { api } from './api.ts';
import { Flake } from './art.tsx';
import { Cases } from './Cases.tsx';
import { Lobby } from './Lobby.tsx';
import { Profile } from './Profile.tsx';
import { Win } from './Win.tsx';

export type Ctx = { me: Me; s: RoomState; skew: number; run: <T>(p: () => Promise<T>) => Promise<T | null>; say(m: string): void; hold(v: boolean): void };
const TABS = [
  ['round', 'Раунд', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M3 12h18'],
  ['cases', 'Кейсы', 'M4 10h16v10H4zM3 6h18v4H3zM12 6v14M12 6C7 6 7 2 9.500 2S12 6 12 6s0-4 2.500-4S17 6 12 6'],
  ['profile', 'Профиль и топ', 'M7 4h10v6a5 5 0 0 1-10 0zM7 6H3c0 4 2 5 4 5M17 6h4c0 4-2 5-4 5M12 15v5M8 20h8'],
] as const;

export function App() {
  const [s, setS] = useState<RoomState | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [skew, setSkew] = useState(0);
  const [status, setStatus] = useState<string | null>('Подключаемся');
  const [tab, setTab] = useState<string>('round');
  const [toast, setToast] = useState('');
  // Пока крутится барабан, новый баланс не показываем, чтобы не выдать результат
  const held = useRef(false);
  const late = useRef<Me | null>(null);
  const timer = useRef(0);
  // Победа живёт отдельно от раунда: окно не закрывается само и дожидается игрока с другой вкладки
  const [won, setWon] = useState<Winner | null>(null);
  const seen = useRef('');

  useEffect(() => api.connect({
    state: (x) => { setSkew(x.now - Date.now()); setS(x); },
    me: (m) => { if (held.current) late.current = m; else setMe(m); },
    status: setStatus,
  }), []);
  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);
  const hold = useCallback((v: boolean) => {
    held.current = v;
    if (!v && late.current) { setMe(late.current); late.current = null; }
  }, []);
  const run = useCallback(async <T,>(p: () => Promise<T>) => {
    try { return await p(); } catch (e) { say((e as Error).message); return null; }
  }, [say]);

  const myWin = s?.phase === 'result' && s.winner && s.entries[s.winner.index].id === me?.pid ? s.winner : null;
  useEffect(() => {
    if (!s || !myWin || seen.current === s.roundId) return;
    seen.current = s.roundId;
    setWon(myWin);
    if (tab !== 'round') say(`Вы выиграли раунд: ${myWin.prize} снежков`);
  }, [s, myWin, tab, say]);

  if (!s || !me) return <main className="grid min-h-dvh place-items-center bg-sky p-8 text-center font-display text-xl">{status ?? 'Подключаемся'}</main>;
  const ctx: Ctx = { me, s, skew, run, say, hold };
  return (
    <div className="flex min-h-dvh flex-col bg-sky pb-[calc(72px+env(safe-area-inset-bottom))]">
      <header className="mx-auto flex w-full max-w-[520px] items-center gap-3 px-4 pt-3 pb-2">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink font-bold text-white" aria-hidden="true">{[...me.name][0]}</span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold">{me.name}</div>
          <div className="num flex items-center gap-1 font-display text-lg"><Flake />{me.balance.toLocaleString('ru')}</div>
        </div>
        <button className="min-h-11 rounded-full bg-white px-4 text-[15px] font-semibold" onClick={() => {
          if (!api.invite(s.room)) say('В Telegram здесь откроется выбор чата');
        }}>Позвать друга</button>
      </header>
      {status && <p role="status" className="bg-ink px-4 py-2 text-center text-sm text-white">{status}</p>}
      {tab === 'round' && <Lobby {...ctx} />}
      {tab === 'round' && won && <Win title="Ком ваш!" trophy={won.trophy} value={won.prize} close={() => setWon(null)} />}
      {tab === 'cases' && <Cases {...ctx} />}
      {tab === 'profile' && <Profile {...ctx} />}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-40 text-center">
        {toast && <span className="inline-block rounded-2xl bg-ink px-4 py-3 text-[15px] text-white">{toast}</span>}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-frost bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-[520px] grid-cols-3">
          {TABS.map(([id, label, d]) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); window.scrollTo(0, 0); }}
              className={`grid h-[70px] place-content-center justify-items-center gap-1 text-[13px] font-semibold ${tab === id ? 'text-wool' : 'text-dim'}`}>
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>{label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
