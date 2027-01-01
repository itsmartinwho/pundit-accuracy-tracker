import { Fragment, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { surname, useData } from '@/lib/data';
import { MIN_TOPIC, TOPICS, leaders, pct, rank, tally, type Ranked, type Tally } from '@/lib/score';
import type { Topic } from '@/lib/types';
import { Face, Mark } from './bits';
import './TopicGrid.css';

/** Tile sides by how many calls the number rests on: each step is about the same growth in area. */
const STEPS = [{ from: 1, side: 30, label: '1–2' }, { from: 3, side: 38, label: '3–4' }, { from: 5, side: 46, label: '5–9' }, { from: 10, side: 54, label: '10+' }];
const sideOf = (n: number) => [...STEPS].reverse().find((s) => n >= s.from)!.side;
/** One green, pale to deep. */
const tone = (share: number) => `oklch(${(0.915 - 0.545 * share).toFixed(3)} ${(0.035 + 0.065 * Math.sin(share * Math.PI * 0.62)).toFixed(3)} 160)`;

interface Hover { person: string; topic: Topic; x: number; y: number; above: boolean }

export function TopicGrid() {
  const data = useData();
  const [by, setBy] = useState<Topic | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const tops = useRef(new Map<string, number>());

  const { people, cells, best } = useMemo(() => {
    // Ranked on everything, or on one subject: whoever is first on a subject has to be in the table.
    const known = new Set([null, ...TOPICS.map((t) => t.id)].flatMap((t) => rank(data, t).filter((r) => r.rank).map((r) => r.person.id)));
    const people = rank(data, null).filter((r) => known.has(r.person.id));
    const cells = new Map<string, Tally>();
    for (const r of people) for (const t of TOPICS) cells.set(`${r.person.id} ${t.id}`, tally(r.rows.filter((p) => p.topic === t.id)));
    const best = new Set<string>();
    for (const t of TOPICS) for (const r of leaders(rank(data, t.id))) best.add(`${r.person.id} ${t.id}`);
    return { people, cells, best };
  }, [data]);

  const { rows, few } = useMemo(() => {
    const order = rank(data, by), at = (r: Ranked) => order.findIndex((o) => o.person.id === r.person.id);
    const rows = [...people].sort((a, b) => at(a) - at(b));
    return { rows, few: rows.findIndex((r) => !order[at(r)].rank) }; // where those with too few calls begin
  }, [data, by, people]);

  // Rows slide from where they were to where they are now.
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const tr of Array.from(body.current?.rows ?? [])) {
      if (!tr.dataset.id) continue;
      const id = tr.dataset.id, was = tops.current.get(id), now = tr.offsetTop;
      if (!still && was !== undefined && was !== now) tr.animate([{ transform: `translateY(${was - now}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.22,.8,.24,1)' });
      tops.current.set(id, now);
    }
  }, [rows]);

  if (!people.length) return null;

  const show = (person: string, topic: Topic) => (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const c = e.currentTarget.firstElementChild!.getBoundingClientRect(), o = box.current!.getBoundingClientRect();
    const above = c.bottom + 170 > window.innerHeight;
    // Off the corner of the tile, so neither the lit row nor the lit column is covered; centred where there is no room.
    const mid = c.left + c.width / 2 - o.left, side = c.width / 2;
    const x = mid + side + 250 <= o.width ? mid + side : mid - side - 250 >= 0 ? mid - side - 250 : Math.max(0, Math.min(o.width - 250, mid - 125));
    setHover({ person, topic, above, x, y: (above ? c.top - 2 : c.bottom + 2) - o.top });
  };
  const head = (topic: Topic | null, label: string) => (
    <button type="button" className="tg-sort cond" onClick={() => setBy(topic)} aria-label={`Sort by ${label}`}>
      <span>{label}</span>
      <svg viewBox="0 0 10 7" width="10" height="7" aria-hidden="true"><path d="M0 0h10L5 7z" fill="currentColor" /></svg>
    </button>
  );
  const active = hover ? people.find((r) => r.person.id === hover.person) : undefined;

  return (
    <section id="topics" className="section wrap" aria-labelledby="topics-title">
      <header>
        <h2 id="topics-title" className="poster">Who to believe on what</h2>
        <div className="tg-key small">
          <span className="tg-key-group">
            <b>Came true</b>
            <span className="num">0%</span>
            <span className="tg-ramp" aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((s) => <i key={s} style={{ background: tone(s) }} />)}</span>
            <span className="num">100%</span>
          </span>
          <span className="tg-key-group">
            <b>Calls</b>
            {STEPS.map((s) => <span key={s.from} className="tg-size"><i style={{ width: s.side / 2.4, height: s.side / 2.4 }} aria-hidden="true" /><span className="num">{s.label}</span></span>)}
          </span>
        </div>
      </header>
      <div ref={box} className="tg" onMouseLeave={() => setHover(null)}>
        <div className="tg-scroll card" onScroll={() => setHover(null)}>
          <table>
            <caption className="sr">Share of each person&rsquo;s predictions that came true, by subject</caption>
            <thead>
              <tr>
                <th scope="col" className="tg-who" aria-sort={by ? undefined : 'descending'}>{head(null, 'Everything')}</th>
                {TOPICS.map((t) => <th key={t.id} scope="col" className={hover?.topic === t.id ? 'lit' : ''} aria-sort={by === t.id ? 'descending' : undefined}>{head(t.id, t.label)}</th>)}
              </tr>
            </thead>
            <tbody ref={body} className={hover ? 'has-hover' : ''}>
              {rows.map((r, i) => (<Fragment key={r.person.id}>
                {i === few && <tr className="tg-few"><td colSpan={TOPICS.length + 1}><span className="small">Too few to rank</span></td></tr>}
                <tr data-id={r.person.id}>
                  <th scope="row" className={`tg-who${hover?.person === r.person.id ? ' lit' : ''}`}>
                    <Link to={`/person/${r.person.id}`}>
                      <Face person={r.person} size={42} />
                      <span className="cond tg-full">{r.person.name}</span>
                      <span className="cond tg-last" aria-hidden="true">{surname(r.person)}</span>
                    </Link>
                  </th>
                  {TOPICS.map((t) => {
                    const key = `${r.person.id} ${t.id}`, c = cells.get(key)!, lit = hover?.person === r.person.id || hover?.topic === t.id;
                    const win = best.has(key);
                    return (
                      <td key={t.id} className={lit ? 'lit' : ''}>
                        {c.settled > 0 && (
                          <Link
                            to={`/predictions?person=${r.person.id}&topic=${t.id}`}
                            className={`tg-cell${win ? ' tg-win' : ''}`}
                            aria-label={`${r.person.name}, ${t.label}: ${pct(c.share)}% came true. ${c.right} right, ${c.close} close, ${c.wrong} wrong${win ? '. Best on this subject' : ''}`}
                            onMouseEnter={show(r.person.id, t.id)} onFocus={show(r.person.id, t.id)} onBlur={() => setHover(null)}
                          >
                            <span className="tg-tile num" style={{ '--side': `${sideOf(c.settled)}px`, background: tone(c.share!), color: c.share! > 0.57 ? '#fff6f1' : 'var(--ink)' } as CSSProperties}>
                              <b className="poster">{pct(c.share)}</b>
                              {win && <em>1st</em>}
                            </span>
                          </Link>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
        {hover && active && (() => {
          const c = cells.get(`${hover.person} ${hover.topic}`)!;
          return (
            <div className={`tg-pop card${hover.above ? ' is-above' : ''}`} style={{ left: hover.x, top: hover.y }} role="status">
              <b className="cond">{active.person.name}</b>
              <span className="small quiet">{TOPICS.find((t) => t.id === hover.topic)!.label}{c.settled < MIN_TOPIC ? ' · too few to rank' : ''}</span>
              <span className="tg-pop-tally num">
                {(['right', 'close', 'wrong', 'open'] as const).filter((v) => v !== 'open' || c.open).map((v) => <span key={v}><Mark v={v} size={20} />{c[v]}</span>)}
              </span>
            </div>
          );
        })()}
      </div>
    </section>
  );
}
