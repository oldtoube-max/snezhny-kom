import { useEffect, useState } from 'react';
import { SKINS, TROPHIES } from '../../shared/config.ts';
import { commitOf, drawFrom } from '../../shared/fair.ts';
import type { RoundLog, TopRow } from '../../shared/game.ts';
import type { Ctx } from './App.tsx';
import { api } from './api.ts';
import { Flake, Swatch, TrophyArt, YARN } from './art.tsx';

const VIEWS = [['mine', 'Трофеи'], ['skins', 'Узоры'], ['top', 'Топ'], ['log', 'Раунды']] as const;

export function Profile(p: Ctx) {
  const [view, setView] = useState<string>('mine');
  return (
    <main className="flex-1 bg-white">
      <div className="bg-sky px-4 pt-2 pb-4">
        <div className="mx-auto grid max-w-[488px] grid-cols-4 gap-1 rounded-2xl bg-white p-1">
          {VIEWS.map(([id, label]) => <button key={id} aria-pressed={view === id} onClick={() => setView(id)} className={`min-h-11 rounded-xl text-[15px] font-semibold ${view === id ? 'bg-ink text-white' : ''}`}>{label}</button>)}
        </div>
      </div>
      <div className="mx-auto max-w-[520px] px-4 py-5">
        {view === 'mine' && <Mine {...p} />}
        {view === 'skins' && <Skins {...p} />}
        {view === 'top' && <Top {...p} />}
        {view === 'log' && <Log {...p} />}
      </div>
    </main>
  );
}

function Mine({ me }: Ctx) {
  const got = TROPHIES.filter((t) => me.trophies[t.id]).length;
  return <>
    <h1 className="font-display text-xl">Собрано {got} из {TROPHIES.length}</h1>
    <p className="text-dim">Раундов сыграно: {me.played}, побед: {me.wins}</p>
    <ul className="mt-4 grid grid-cols-4 gap-x-2 gap-y-5">
      {TROPHIES.map((t) => {
        const n = me.trophies[t.id] ?? 0;
        return <li key={t.id} className="text-center text-[13px] leading-tight">
          <TrophyArt id={t.id} className={`mx-auto mb-1 w-full max-w-20 ${n ? '' : 'opacity-20 grayscale'}`} />
          {t.name}{n > 0 && <b className="num block">{n} шт.</b>}
        </li>;
      })}
    </ul>
  </>;
}

function Skins({ me, run, say }: Ctx) {
  const [busy, setBusy] = useState(false);
  const tap = async (id: string, owned: boolean) => {
    setBusy(true);
    if (owned) await run(() => api.act('equip', id));
    else if ((await run(() => api.buy(id))) === 'paid') say(api.demo ? 'В демо узор выдан без оплаты' : 'Оплачено, узор сейчас появится');
    setBusy(false);
  };
  return <>
    <h1 className="font-display text-xl">Узор вашего сектора</h1>
    <p className="text-dim">Виден всем в комнате. На шансы не влияет.</p>
    <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5">
      {SKINS.map((k, i) => {
        const owned = me.skins.includes(k.id), on = me.skin === k.id;
        return <li key={k.id} className="flex flex-col">
          <Swatch skin={k.id} color={YARN[i]} className={`w-full rounded-2xl ${on ? 'ring-4 ring-ink ring-offset-2' : ''}`} />
          <div className="mt-2 mb-1.5 flex-1 leading-tight font-semibold">{k.name}</div>
          <button className="soft w-full" disabled={busy || on} onClick={() => tap(k.id, owned)}>{on ? 'Надет' : owned ? 'Надеть' : `Купить за ${k.stars} Stars`}</button>
        </li>;
      })}
    </ul>
  </>;
}

function useLoad<T>(action: string, arg: string, dep: string, run: Ctx['run']) {
  const [data, set] = useState<T | null>(null);
  useEffect(() => {
    let on = true;
    void run(() => api.act<T>(action, arg)).then((r) => { if (on && r) set(r); });
    return () => { on = false; };
  }, [action, arg, dep, run]);
  return data;
}

function Top({ me, s, run }: Ctx) {
  const [scope, setScope] = useState('room');
  const rows = useLoad<TopRow[]>('top', scope, s.phase, run);
  return <>
    <h1 className="font-display text-xl">Кто выиграл больше раундов</h1>
    <div className="mt-3 flex gap-2">
      {[['room', 'Этот чат'], ['all', 'Все игроки']].map(([id, l]) => <button key={id} aria-pressed={scope === id} className={`min-h-11 rounded-full px-4 font-semibold ${scope === id ? 'bg-ink text-white' : 'bg-frost'}`} onClick={() => setScope(id)}>{l}</button>)}
    </div>
    {rows?.length === 0 && <p className="mt-5">Побед пока нет. Войдите в раунд и станьте первым.</p>}
    <ol className="mt-3">{rows?.map((r, i) => (
      <li key={r.id} className={`flex items-center gap-3 border-b border-frost py-3 ${r.id === me.pid ? 'font-bold' : ''}`}>
        <span className="num w-7 font-display">{i + 1}</span><span className="min-w-0 flex-1 truncate">{r.name}</span><span className="num">{r.wins}</span>
      </li>
    ))}</ol>
  </>;
}

function Log({ s, run }: Ctx) {
  const rows = useLoad<RoundLog[]>('history', '', s.phase, run);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  // Расчёт повторяется на устройстве игрока, серверу верить не нужно
  const check = (r: RoundLog) => setChecked((c) => ({ ...c, [r.id]: commitOf(r.seed) === r.commit && drawFrom(r.seed, r.list).id === r.winnerId }));
  return <>
    <h1 className="font-display text-xl">Последние раунды</h1>
    <p className="text-dim">Хеш раунда публикуется до ставок. После розыгрыша открывается ключ, и победителя можно пересчитать.</p>
    <p className="mt-3 text-sm break-all"><b>Хеш текущего раунда:</b> {s.commit}</p>
    {rows?.length === 0 && <p className="mt-5">Здесь ещё не было раундов.</p>}
    <ul className="mt-3">{rows?.map((r) => (
      <li key={r.id} className="border-t border-frost py-3">
        <div className="flex items-center gap-3">
          <TrophyArt id={r.trophy} className="size-11 shrink-0" />
          <div className="min-w-0 flex-1 leading-snug"><b className="block truncate">{r.winner}</b><span className="num text-sm text-dim">{new Date(r.at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}, игроков {r.players}, приз {r.prize}</span></div>
          <button className="soft min-h-11" onClick={() => check(r)}>Проверить</button>
        </div>
        {r.id in checked && <div className="mt-2 text-sm break-all">
          <b className={checked[r.id] ? 'text-pine' : 'text-wool'}>{checked[r.id] ? 'Сошлось: хеш и победитель верны' : 'Не сошлось: раунд изменён'}</b>
          <div className="text-dim">Хеш {r.commit}</div><div className="text-dim">Ключ {r.seed}</div>
        </div>}
      </li>
    ))}</ul>
  </>;
}
