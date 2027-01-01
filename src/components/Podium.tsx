import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { surname, useData } from '@/lib/data';
import { TOPICS, leaders, pct, rank, type Ranked } from '@/lib/score';
import type { Topic } from '@/lib/types';
import { Bust, Mark, bustRatio } from './bits';
import './Podium.css';

const HEADLINE: Record<Topic | 'all', string> = { all: 'believe', elections: 'believe on elections', politics: 'believe on Washington', economy: 'believe on the economy', technology: 'believe on technology', world: 'believe on the world', society: 'believe on society' };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const set = () => setW(el.clientWidth);
    set();
    const o = new ResizeObserver(set);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** The front of the site: pick a subject, see who is standing highest. */
export function Podium() {
  const data = useData();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const ranked = useMemo(() => rank(data, topic), [data, topic]);
  // A subject in which nobody has enough calls has nothing to stand on here. It stays in the list of predictions.
  const cards = useMemo(() => [null, ...TOPICS.map((t) => t.id)].map((t) => { const all = rank(data, t); return { t, all, first: leaders(all)[0] as Ranked | undefined }; }).filter((c) => !c.t || c.all[0]?.rank), [data]);
  const [ref, width] = useWidth();
  const [grown, setGrown] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGrown(true)); return () => cancelAnimationFrame(id); }, []);

  return (
    <section className="podium wrap" aria-labelledby="podium-title">
      <h1 id="podium-title" className={`poster${topic ? ' asked' : ''}`}><span>Who should you {HEADLINE[topic ?? 'all']}?</span></h1>
      <div className="topics" role="group" aria-label="Subject">
        {cards.map(({ t, first, all }) => (
          <button key={t ?? 'all'} type="button" className={`topic${first ? '' : ' topic-open'}`} aria-pressed={topic === t} onClick={(e) => { setTopic(t); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>
            {first && <span className="topic-face"><Bust person={first.person} eager /></span>}
            <span className="topic-name cond">{t ? TOPICS.find((x) => x.id === t)!.label : 'Everything'}</span>
            <span className="topic-lead">{first ? <>{surname(first.person)} <b className="num">{pct(first.tally.share)}%</b></> : `${all.reduce((n, r) => n + r.tally.settled, 0)} calls`}</span>
          </button>
        ))}
      </div>
      <div className="stand-key">
        <span className="cond">How often their predictions came true</span>
        <span className="key small"><i className="sw sw-right" />Right <i className="sw sw-close" />Close, counts half</span>
      </div>
      <div ref={ref} className="stand">{width > 0 && (width < 700 ? <Bars ranked={ranked} /> : <Stairs ranked={ranked} width={width} grown={grown} hover={hover} setHover={setHover} />)}</div>
    </section>
  );
}

const FEET = 62; // names and counts under the floor
const CROWD = 14; // more ranked people than this stand closer, with their names at a slant and the unranked in a row of their own
const HEAD = 1.32; // heads are wider than the columns, so neighbours overlap and the row has depth
/** Tall enough to look at, short enough that the names are on the first screen. */
function useStageHeight(ref: RefObject<HTMLElement>) {
  const [h, setH] = useState(500);
  useLayoutEffect(() => {
    const set = () => { const top = ref.current!.getBoundingClientRect().top + window.scrollY; setH(Math.max(380, Math.min(600, window.innerHeight - top - FEET - 22))); };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, [ref]);
  return h;
}
function Stairs({ ranked, width, grown, hover, setHover }: { ranked: Ranked[]; width: number; grown: boolean; hover: string | null; setHover: (id: string | null) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const HEIGHT = useStageHeight(stage);
  const up = ranked.filter((r) => r.rank), many = up.length > CROWD, rest = ranked.filter((r) => !r.rank), few = many ? [] : rest;
  const shown = many ? up : ranked;
  const gap = many ? 5 : 8;
  // Those with too few calls stand in a crowd at the right, never wider than a third of the floor.
  const fewStep = few.length ? Math.min(64, (width * 0.3) / few.length) : 0;
  const fewWide = few.length ? fewStep * (few.length - 1) + 76 : 0;
  const room = width - (few.length ? fewWide + 62 : many ? 52 : 0);
  const step = Math.min(132, (room + gap) / Math.max(1, up.length));
  const col = step - gap;
  const headRoom = Math.max(...up.map((r) => bustRatio(r.person.id)), 1.2) * col * HEAD + 6;
  const scale = HEIGHT - headRoom;
  const at = new Map<string, { x: number; w: number }>();
  up.forEach((r, i) => at.set(r.person.id, { x: i * step, w: col }));
  few.forEach((r, i) => at.set(r.person.id, { x: width - fewWide + i * fewStep, w: 76 }));
  const active = hover ? shown.find((r) => r.person.id === hover) : null;
  const order = [...shown].sort((a, b) => a.person.id.localeCompare(b.person.id)); // a steady order, so people slide instead of being rebuilt
  return (
    <>
    <div ref={stage} className={`stairs${many ? ' stairs-many' : ''}`} style={{ height: HEIGHT + FEET }} onMouseLeave={() => setHover(null)}>
      {[0.25, 0.5, 0.75].map((g) => <div key={g} className="grid" style={{ bottom: FEET + g * scale, right: few.length ? fewWide + 14 : 0 }}><span className="num">{g * 100}%</span></div>)}
      <div className="floor" style={{ width: up.length * step - gap }} />
      {few.length > 0 && <div className="floor floor-few" style={{ left: width - fewWide, width: fewWide }}><span>Too few to rank</span></div>}
      {order.map((r) => {
        const p = at.get(r.person.id)!, share = r.rank ? r.tally.share! : 0;
        const solid = r.tally.settled ? r.tally.right / r.tally.settled : 0;
        return (
          <Link
            key={r.person.id} to={`/person/${r.person.id}`}
            className={`who${r.rank ? '' : ' who-few'}${hover && hover !== r.person.id ? ' who-dim' : ''}${hover === r.person.id ? ' who-on' : ''}`}
            style={{ width: p.w, transform: `translateX(${p.x}px)`, '--col': `${p.w}px`, '--head': r.rank ? HEAD : 1, zIndex: hover === r.person.id ? 60 : r.rank ? 2 + up.indexOf(r) : 40 } as CSSProperties}
            aria-label={r.rank ? `${r.person.name}: ${pct(r.tally.share)}% of ${r.tally.settled} predictions came true` : `${r.person.name}: too few settled predictions to rank`}
            onMouseEnter={() => setHover(r.person.id)} onFocus={() => setHover(r.person.id)} onBlur={() => setHover(null)}
          >
            <Bust person={r.person} eager />
            <span className="col" style={{ height: grown ? share * scale : 0 }}>
              <span className="col-close" style={{ height: share ? `${100 * (1 - solid / share)}%` : 0 }} />
              {r.rank && <b className="col-num poster num">{pct(r.tally.share)}</b>}
            </span>
            {r.rank && <span className="who-name"><span className="cond">{surname(r.person)}</span><span className="num">{r.tally.settled} calls</span></span>}
          </Link>
        );
      })}
      {active && <Pop r={active} x={at.get(active.person.id)!.x + at.get(active.person.id)!.w / 2} width={width} />}
    </div>
    {many && rest.length > 0 && <Few people={rest} />}
    </>
  );
}

function Pop({ r, x, width }: { r: Ranked; x: number; width: number }) {
  const best = r.rows.filter((p) => p.verdict === 'right').sort(byWeight)[0], worst = r.rows.filter((p) => p.verdict === 'wrong').sort(byWeight)[0];
  const w = 340, right = x > width / 2;
  return (
    <div className="pop card" style={{ width: w, left: right ? x - w - 60 : x + 60 }} role="status">
      <b className="cond pop-name">{r.person.name}</b>
      <span className="pop-tally num">
        {(['right', 'close', 'wrong'] as const).map((v) => <span key={v}><Mark v={v} size={20} />{r.tally[v]}</span>)}
      </span>
      {[best, worst].map((p) => p && <p key={p.id} className="pop-call"><Mark v={p.verdict} size={20} /><span className="cond">{p.claim}</span></p>)}
    </div>
  );
}
const WEIGHT = { bold: 2, split: 1, safe: 0 }, SURE = { certain: 1.5, likely: .5, leaning: 0 };
export const byWeight = (a: Ranked['rows'][number], b: Ranked['rows'][number]) => (b.bold ? WEIGHT[b.bold] : 0) + SURE[b.sure] - (a.bold ? WEIGHT[a.bold] : 0) - SURE[a.sure] || b.said.localeCompare(a.said);

const Few = ({ people }: { people: Ranked[] }) => (
  <div className="bars-few"><span className="small quiet">Too few to rank</span><div>{people.map((r) => <Link key={r.person.id} to={`/person/${r.person.id}`} title={r.person.name} aria-label={r.person.name}><Bust person={r.person} /></Link>)}</div></div>
);

/** The same thing lying down, for narrow screens. */
function Bars({ ranked }: { ranked: Ranked[] }) {
  const up = ranked.filter((r) => r.rank), few = ranked.filter((r) => !r.rank);
  return (
    <>
      <ol className="bars">
        {up.map((r) => (
          <li key={r.person.id}>
            <Link to={`/person/${r.person.id}`}>
              <span className="bar-name cond">{r.person.name}<span className="bar-calls num">{r.tally.settled} calls</span></span>
              <span className="bar-track">
                <span className="bar" style={{ width: `calc((100% - 58px) * ${r.tally.share})` }}>
                  <span className="col-close" style={{ width: `${100 * (1 - r.tally.right / r.tally.settled / r.tally.share!)}%` }} />
                  <b className="poster num">{pct(r.tally.share)}</b>
                </span>
                <span className="bar-face"><Bust person={r.person} eager /></span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {few.length > 0 && <Few people={few} />}
    </>
  );
}
