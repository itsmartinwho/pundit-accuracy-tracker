import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '@/lib/data';
import { SURE, niceDate, pct, rank, tally } from '@/lib/score';
import type { Prediction, Verdict } from '@/lib/types';
import { Face, Mark, VERDICT } from './bits';
import './SureField.css';

type Settled = Exclude<Verdict, 'open'>;
const OUTCOMES: Settled[] = ['right', 'close', 'wrong'];
const ORDER: Record<Verdict, number> = { right: 0, close: 1, wrong: 2, open: 3 };

interface Spot { p: Prediction; x: number; y: number; scale: number; on: boolean; row: number; i: number; lines: number }
interface Layout { base: number; heights: number[]; rows: Spot[][] }

/** Marks fill each column from the top, then the next, so a row reads left to right as right, close, wrong. */
function lay(groups: Prediction[][], person: string | null, width: number): Layout {
  const most = Math.max(1, ...groups.map((g) => g.length));
  const small = width < 600;
  const pitch = Math.max(small ? 10.5 : 9, Math.min(17, width / Math.ceil(most / 5)));
  const cols = Math.floor(width / pitch);
  const heights = groups.map((g) => Math.max(1, Math.ceil(g.length / cols)) * pitch);
  const mine = groups.map((g) => (person ? g.filter((p) => p.person === person) : g));
  // One person has far fewer calls, so their marks can grow as long as every row keeps its height.
  let big = pitch;
  if (person) for (let s = 30; s > pitch; s -= 0.5) if (mine.every((g, r) => Math.ceil(g.length / Math.floor(width / s)) * s <= Math.max(heights[r], small ? 56 : 80))) { big = s; break; }
  const base = pitch - 2;
  return {
    base,
    heights: heights.map((h) => Math.max(h, small ? 56 : 80)),
    rows: groups.map((g, row) => {
      const lines = Math.max(1, Math.ceil(mine[row].length / Math.floor(width / big)));
      const allLines = Math.max(1, Math.ceil(g.length / cols));
      let k = 0;
      return g.map((p, j) => {
        const on = !person || p.person === person;
        const i = on ? k++ : -1;
        return on
          ? { p, row, i, lines, on, x: Math.floor(i / lines) * big, y: (i % lines) * big, scale: (big - (big > 20 ? 3 : 2)) / base }
          : { p, row, i, lines, on, x: Math.floor(j / allLines) * pitch, y: (j % allLines) * pitch, scale: 0.2 };
      });
    }),
  };
}

const Marks = memo(function Marks({ spots, base, names }: { spots: Spot[]; base: number; names: Map<string, string> }) {
  return (
    <>
      {spots.map((s) => (
        <a
          key={s.p.id} data-id={s.p.id} href={`/predictions#${s.p.id}`} tabIndex={-1}
          className={`sf-m sf-${s.p.verdict}${s.on ? '' : ' sf-off'}`}
          aria-hidden={s.on ? undefined : true}
          aria-label={`${VERDICT[s.p.verdict]}. ${names.get(s.p.person)}: ${s.p.claim}`}
          style={{ width: base, height: base, transform: `translate(${s.x}px, ${s.y}px) scale(${s.scale})` }}
        />
      ))}
    </>
  );
});

export function SureField() {
  const data = useData();
  const navigate = useNavigate();
  const [person, setPerson] = useState<string | null>(null);
  const [peek, setPeek] = useState<Settled | null>(null);
  const [held, setHeld] = useState<Settled | null>(null);
  const [pop, setPop] = useState<{ id: string; x: number; y: number; above: boolean } | null>(null);
  const [width, setWidth] = useState(0);
  const field = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const legend = useRef<HTMLDivElement>(null);

  const people = useMemo(() => rank(data, null).filter((r) => r.rank), [data]);
  const names = useMemo(() => new Map(data.people.map((p) => [p.id, p.name])), [data]);
  const groups = useMemo(() => SURE.map((s) => data.predictions.filter((p) => p.sure === s.id && p.verdict !== 'open')
    .sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || a.person.localeCompare(b.person) || a.said.localeCompare(b.said))), [data]);
  const any = groups.some((g) => g.length);
  const layout = useMemo(() => (width ? lay(groups, person, width) : null), [groups, person, width]);
  const shown = useMemo(() => groups.map((g) => tally(person ? g.filter((p) => p.person === person) : g)), [groups, person]);

  useLayoutEffect(() => {
    const el = ruler.current;
    if (!el) return;
    const set = () => setWidth(el.clientWidth);
    set();
    const o = new ResizeObserver(set);
    o.observe(el);
    return () => o.disconnect();
  }, [any]);

  // One mark in the whole field takes the Tab key; the arrows walk from there.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('.sf-m[tabindex="0"]').forEach((m) => (m.tabIndex = -1));
    const first = el.querySelector<HTMLElement>('.sf-m:not(.sf-off)');
    if (first) first.tabIndex = 0;
    setPop(null);
  }, [layout]);

  useEffect(() => {
    if (!held && !pop) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (held && !legend.current?.contains(t)) { setHeld(null); setPeek(null); }
      if (!t.closest('.sf-m, .sf-pop')) setPop(null);
    };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { setHeld(null); setPeek(null); setPop(null); } };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [held, pop]);

  const open = useCallback((el: HTMLElement) => {
    const m = el.getBoundingClientRect(), o = field.current!.getBoundingClientRect();
    const w = Math.min(340, o.width);
    const above = m.bottom + 220 > window.innerHeight;
    setPop({ id: el.dataset.id!, above, x: Math.max(0, Math.min(o.width - w, m.left - o.left + m.width / 2 - w / 2)), y: (above ? m.top - 8 : m.bottom + 8) - o.top });
  }, []);

  if (!any) return null;

  const markOf = (e: SyntheticEvent) => (e.target as Element).closest<HTMLElement>('.sf-m');
  const over = (e: SyntheticEvent) => { const m = markOf(e); if (m && m.dataset.id !== pop?.id) open(m); };
  const click = (e: MouseEvent) => {
    const m = markOf(e);
    if (!m || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    // A finger is wider than a mark: the first tap shows what it is, the card then leads on.
    if (window.matchMedia('(hover: none)').matches) { open(m); return; }
    navigate(`/predictions#${m.dataset.id}`);
  };
  const walk = (e: KeyboardEvent) => {
    const m = markOf(e);
    if (!m || !layout || !e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const live = layout.rows.map((r) => r.filter((s) => s.on));
    const s = live.flat().find((x) => x.p.id === m.dataset.id)!;
    let row = s.row, i = s.i;
    if (e.key === 'ArrowRight') i = Math.min(live[row].length - 1, i + s.lines);
    if (e.key === 'ArrowLeft') i = Math.max(0, i - s.lines);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const d = e.key === 'ArrowDown' ? 1 : -1;
      const line = i % s.lines;
      if (line + d >= 0 && line + d < s.lines && i + d < live[row].length) i += d;
      else {
        let r = row + d;
        while (live[r] && !live[r].length) r += d;
        if (live[r]) { row = r; i = Math.min(i - line, live[r].length - 1); }
      }
    }
    const next = field.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(live[row][i].p.id)}"]`)!;
    m.tabIndex = -1; next.tabIndex = 0; next.focus();
  };

  const only = peek ?? held;
  const total = (v: Settled) => shown.reduce((n, t) => n + t[v], 0);
  const at = pop ? data.predictions.find((p) => p.id === pop.id) : undefined;
  const who = at ? data.people.find((p) => p.id === at.person) : undefined;

  return (
    <section id="sure" className="section wrap" aria-labelledby="sure-title">
      <header>
        <h2 id="sure-title" className="poster">How sure they sounded, <br />how often it came true</h2>
        <div ref={legend} className="sf-legend" role="group" aria-label="Show one outcome">
          {OUTCOMES.map((v) => (
            <button
              key={v} type="button" aria-pressed={held === v} className={only && only !== v ? 'is-dim' : ''}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(v)} onPointerLeave={() => setPeek(null)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && setPeek(v)} onBlur={() => setPeek(null)}
              onClick={() => { setHeld(held === v ? null : v); setPeek(null); }}
            >
              <Mark v={v} size={22} />
              <span className="cond">{VERDICT[v]}</span>
              <b className="num">{total(v)}</b>
            </button>
          ))}
        </div>
      </header>
      <div className="sf-people" role="group" aria-label="Whose predictions">
        <button type="button" className="sf-all cond" aria-pressed={!person} onClick={() => setPerson(null)}>Everyone</button>
        {people.map((r) => (
          <button key={r.person.id} type="button" className="sf-person" aria-pressed={person === r.person.id} aria-label={r.person.name} title={r.person.name} onClick={() => setPerson(person === r.person.id ? null : r.person.id)}>
            <Face person={r.person} size={44} />
          </button>
        ))}
      </div>
      <p className="sf-name cond" aria-live="polite">{person && names.get(person)}</p>
      <div ref={field} className="sf-field" data-only={only ?? undefined} onMouseOver={over} onFocus={over} onClick={click} onKeyDown={walk}
        onMouseLeave={() => window.matchMedia('(hover: hover)').matches && setPop(null)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPop(null); }}>
        {SURE.map((s, r) => (
          <div key={s.id} className="sf-row">
            <div className="sf-label">
              <h3 className="cond">{s.label}</h3>
              <b className="poster num">{pct(shown[r].share)}{shown[r].share !== null && <small>%</small>}</b>
              <span className="small quiet num">{shown[r].settled} {shown[r].settled === 1 ? 'call' : 'calls'}</span>
            </div>
            <div ref={r === 0 ? ruler : undefined} className="sf-marks" style={{ height: layout?.heights[r] }}>
              {layout && <Marks spots={layout.rows[r]} base={layout.base} names={names} />}
            </div>
          </div>
        ))}
        {pop && at && who && (
          <a className={`sf-pop card${pop.above ? ' is-above' : ''}`} style={{ left: pop.x, top: pop.y }} href={`/predictions#${at.id}`} tabIndex={-1}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate(`/predictions#${at.id}`); }}>
            <span className="sf-pop-who">
              <Face person={who} size={44} />
              <span><b className="cond">{who.name}</b><span className="small quiet">Said {niceDate(at.said)}</span></span>
              <Mark v={at.verdict} size={26} />
            </span>
            <span className="cond sf-pop-claim">{at.claim}</span>
          </a>
        )}
      </div>
    </section>
  );
}
