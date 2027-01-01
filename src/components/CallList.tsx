import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '@/lib/data';
import { SURE, TOPICS, daysUntil, niceDate } from '@/lib/score';
import type { Person, Prediction, Verdict } from '@/lib/types';
import { Face, Mark, VERDICT } from './bits';
import { byWeight } from './Podium';
import './CallList.css';

const OUTCOMES: Verdict[] = ['right', 'close', 'wrong', 'open'];
const ORDERS = [{ id: 'newest', label: 'Newest' }, { id: 'due', label: 'Due soonest' }, { id: 'boldest', label: 'Boldest' }] as const;
const PAGE = 40;
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase();
const sureness = (p: Prediction) => (p.percent ? `${p.percent}% sure` : SURE.find((s) => s.id === p.sure)!.label);
const topicName = (p: Prediction) => TOPICS.find((t) => t.id === p.topic)!.label;

interface Props {
  rows: Prediction[];
  /** The list mixes people: show faces, names and the person filter. */
  mixed?: boolean;
  /** Group by the year said when ordered by newest. */
  years?: boolean;
  /** Sits above the filters and is told how many predictions match. */
  heading?: (count: number) => ReactNode;
}

/** A list of predictions with its filters. The filters live in the address, so a link keeps them. */
export function CallList({ rows, mixed, years, heading }: Props) {
  const data = useData();
  const today = data.meta.asOf;
  const people = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data]);
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const outcome = OUTCOMES.find((v) => v === params.get('outcome')) ?? null;
  const topic = TOPICS.find((t) => t.id === params.get('topic'))?.id ?? '';
  const person = mixed && people.has(params.get('person') ?? '') ? params.get('person')! : '';
  const order = ORDERS.find((o) => o.id === params.get('order'))?.id ?? 'newest';

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v); else next.delete(k);
    // Keep the hash and state: changing a filter must not move the page.
    navigate({ search: next.toString(), hash: location.hash }, { replace: true, state: location.state });
  };

  // The field keeps its own text so typing never waits for the address.
  const [text, setText] = useState(q);
  const written = useRef(q);
  useEffect(() => { if (q !== written.current) { written.current = q; setText(q); } }, [q]);
  const type = (v: string) => { setText(v); written.current = v; set({ q: v }); };

  const haystack = useMemo(() => new Map(rows.map((r) => [r.id, fold([r.claim, r.quote, people.get(r.person)?.name, r.what].join(' \n '))])), [rows, people]);
  const found = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return rows.filter((r) => (!topic || r.topic === topic) && (!person || r.person === person) && words.every((w) => haystack.get(r.id)!.includes(w)));
  }, [rows, haystack, q, topic, person]);
  const counts = useMemo(() => Object.fromEntries(OUTCOMES.map((v) => [v, found.filter((r) => r.verdict === v).length])) as Record<Verdict, number>, [found]);
  const sorted = useMemo(() => {
    const list = found.filter((r) => !outcome || r.verdict === outcome);
    const newest = (a: Prediction, b: Prediction) => b.said.localeCompare(a.said) || a.id.localeCompare(b.id);
    if (order === 'boldest') return list.sort(byWeight);
    if (order === 'due') {
      // Still to come first, nearest at the top; then what has already fallen due, latest first.
      const ahead = (r: Prediction) => r.verdict === 'open' && r.by >= today;
      return list.sort((a, b) => Number(ahead(b)) - Number(ahead(a)) || (ahead(a) ? a.by.localeCompare(b.by) : b.by.localeCompare(a.by)) || newest(a, b));
    }
    return list.sort(newest);
  }, [found, outcome, order, today]);

  const [peek, setPeek] = useState<Verdict | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [q, outcome, topic, person, order]);

  // A link to one prediction (#id) opens it and brings it into view.
  const go = (location.state as { go?: number } | null)?.go ?? 0;
  const [jump, setJump] = useState<{ id: string; smooth: boolean } | null>(null);
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const i = sorted.findIndex((r) => r.id === id);
    if (i < 0) return;
    setShown((n) => Math.max(n, i + 6));
    setOpen(id);
    setJump({ id, smooth: go > 0 });
    // Only when the link changes, not when the list does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, go]);
  useEffect(() => {
    if (!jump) return;
    let frame = 0;
    document.fonts.ready.then(() => {
      frame = requestAnimationFrame(() => {
        const el = document.getElementById(jump.id);
        el?.scrollIntoView({ block: 'start', behavior: jump.smooth ? 'smooth' : 'instant' });
        el?.querySelector('button')?.focus({ preventScroll: true });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [jump]);

  // Opening one row closes another; the row that was clicked stays where it is.
  const anchor = useRef<{ el: Element; top: number } | null>(null);
  const toggle = (id: string, el: Element) => {
    anchor.current = { el, top: el.getBoundingClientRect().top };
    setOpen((o) => (o === id ? null : id));
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    const moved = a.el.getBoundingClientRect().top - a.top;
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
  }, [open]);

  useEffect(() => {
    if (!outcome) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement)) set({ outcome: '' }); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  const visible = sorted.slice(0, shown);
  const groups: { year: string; rows: Prediction[] }[] = [];
  if (years && order === 'newest') {
    for (const r of visible) {
      const year = r.said.slice(0, 4);
      if (groups.at(-1)?.year !== year) groups.push({ year, rows: [] });
      groups.at(-1)!.rows.push(r);
    }
  } else if (visible.length) groups.push({ year: '', rows: visible });

  return (
    <>
      {heading?.(sorted.length)}
      <div className={`cl${mixed ? ' cl-mixed' : ''}`}>
        <div className="cl-filters" role="search">
          <label className="cl-f-search">
            <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M13 13l5 5" stroke="currentColor" strokeWidth="2.8" /></svg>
            <span className="sr">Search predictions</span>
            <input type="search" value={text} placeholder="Search" onChange={(e) => type(e.target.value)} />
          </label>
          <div className="cl-f-outcomes" role="group" aria-label="Outcome">
            {OUTCOMES.map((v) => (
              <button key={v} type="button" aria-pressed={outcome === v} onClick={() => { setPeek(null); set({ outcome: outcome === v ? '' : v }); }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setPeek(v)} onPointerLeave={() => setPeek(null)} onFocus={(e) => e.target.matches(':focus-visible') && setPeek(v)} onBlur={() => setPeek(null)}>
                <Mark v={v} size={20} /><span>{VERDICT[v]}</span><b className="num">{counts[v]}</b>
              </button>
            ))}
          </div>
          <Select label="Topic" value={topic} onChange={(v) => set({ topic: v })} options={[['', 'All topics'], ...TOPICS.map((t) => [t.id, t.label] as [string, string])]} />
          {mixed && <Select label="Person" value={person} onChange={(v) => set({ person: v })} options={[['', 'Everyone'], ...[...data.people].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.id, p.name] as [string, string])]} />}
          <Select label="Order" value={order} on={false} onChange={(v) => set({ order: v === 'newest' ? '' : v })} options={ORDERS.map((o) => [o.id, o.label])} />
        </div>

        <div className={`cl-sheets${peek && !outcome ? ` cl-peek-${peek}` : ''}`}>
          {groups.map((g) => (
            <section key={g.year || 'all'} className={g.year ? 'cl-year' : undefined} aria-label={g.year || undefined}>
              {g.year && <h2 className="poster num">{g.year}</h2>}
              <ol className="cl-sheet card">
                {g.rows.map((r) => <Row key={r.id} r={r} person={people.get(r.person)!} mixed={mixed} today={today} open={open === r.id} toggle={toggle} />)}
              </ol>
            </section>
          ))}
        </div>

        {!sorted.length && (
          <div className="cl-none card">
            <p className="poster">Nothing matches</p>
            {(q || outcome || topic || person) && <button type="button" className="cl-btn" onClick={() => { setText(''); written.current = ''; set({ q: '', outcome: '', topic: '', person: '' }); }}>Clear</button>}
          </div>
        )}
        {sorted.length > shown && <button type="button" className="cl-btn cl-more" onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
      </div>
    </>
  );
}

function Select({ label, value, options, onChange, on = value !== '' }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; on?: boolean }) {
  return (
    <label className={`cl-f-select${on ? ' cl-f-on' : ''}`}>
      <span className="sr">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
      <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>
    </label>
  );
}

function Row({ r, person, mixed, today, open, toggle }: { r: Prediction; person: Person; mixed?: boolean; today: string; open: boolean; toggle: (id: string, el: Element) => void }) {
  return (
    <li id={r.id} className={`cl-call cl-v-${r.verdict}${open ? ' cl-call-open' : ''}`}>
      <button type="button" className="cl-call-head" aria-expanded={open} aria-controls={`${r.id}-slip`} onClick={(e) => toggle(r.id, e.currentTarget)}>
        <span className="cl-call-mark"><Mark v={r.verdict} size={32} /><span className="sr">{VERDICT[r.verdict]}.</span></span>
        {mixed && <Face person={person} size={52} />}
        <span className="cl-call-main">
          {mixed && <span className="cl-call-who">{person.name}</span>}
          <span className="cl-call-claim cond">{r.claim}</span>
        </span>
        <span className="cl-call-dates num">
          <span><i>Said</i> {niceDate(r.said)}</span>
          <span><i>Due</i> {niceDate(r.by)}</span>
        </span>
        <span className="cl-call-kind">
          <b>{sureness(r)}</b>
          <span>{topicName(r)}</span>
        </span>
      </button>
      {open && <Slip r={r} person={person} mixed={mixed} today={today} />}
    </li>
  );
}

function Slip({ r, person, mixed, today }: { r: Prediction; person: Person; mixed?: boolean; today: string }) {
  return (
    <div className="cl-slip" id={`${r.id}-slip`}>
      <figure className="cl-slip-said">
        <blockquote className="cond">“{r.quote}”</blockquote>
        <figcaption className="small"><Source link={r.source} date={r.source.date ?? r.said} /></figcaption>
      </figure>
      <Timeline r={r} today={today} />
      {r.verdict !== 'open' && r.what && (
        <div className="cl-slip-what">
          <h3 className="small">What happened</h3>
          <p className="cond">{r.what}</p>
          {r.outcome && <p className="small"><Source link={r.outcome} date={r.outcome.date} /></p>}
        </div>
      )}
      <p className="cl-slip-foot small quiet">
        {mixed && <Link to={`/person/${person.id}`}>More from {person.name}</Link>}
        {r.judged && <span>{r.judged === 'review' ? 'Two models disagreed, a stronger one decided' : r.judged === 'reader' ? 'Judged by one model' : 'Two models agreed'}</span>}
        {r.repeats > 0 && <span>Said again {r.repeats === 1 ? 'once' : `${r.repeats} times`}</span>}
        {r.ownCompany && <span>About their own company</span>}
      </p>
    </div>
  );
}

function Source({ link, date }: { link: Prediction['source']; date?: string }) {
  return (
    <a className="cl-src" href={link.url} target="_blank" rel="noreferrer" title={link.title}>
      {link.site}{date ? `, ${niceDate(date)}` : ''}
      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 10L10 2M4 2h6v6" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
      <span className="sr">, opens in a new tab</span>
    </a>
  );
}

const LABEL = 112; // room one date label takes on the line
/** Said, due and happened, placed to scale. An open call shows how far along today is. */
function Timeline({ r, today }: { r: Prediction; today: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const set = () => setWidth(el.clientWidth);
    set();
    const o = new ResizeObserver(set);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const settled = r.verdict !== 'open';
  const happened = settled ? r.on || r.by : '';
  const points = [
    { key: 'said', label: 'Said', date: r.said },
    { key: 'due', label: 'Due', date: r.by },
    ...(settled ? [{ key: 'happened', label: 'Happened', date: happened }] : today > r.said && today < r.by ? [{ key: 'today', label: 'Today', date: today }] : []),
  ];
  const span = Math.max(1, ...points.map((p) => daysUntil(p.date, r.said)));
  const at = (date: string) => Math.max(0, Math.min(1, daysUntil(date, r.said) / span));
  // Labels go above the line unless they would run into one already there.
  const lanes: [number, number][][] = [[], [], []];
  const placed = points.map((p) => {
    const x = at(p.date);
    const px = x * width;
    const align = px < LABEL / 2 ? 'start' : px > width - LABEL / 2 ? 'end' : 'mid';
    const from = align === 'start' ? px : align === 'end' ? px - LABEL : px - LABEL / 2;
    let lane = lanes.findIndex((l) => l.every(([a, b]) => from >= b || from + LABEL <= a));
    if (lane < 0) lane = 2;
    lanes[lane].push([from, from + LABEL]);
    return { ...p, x, align, lane };
  });
  const solid = settled ? at(r.by) : at(today);

  return (
    <div ref={ref} className={`cl-line cl-line-${lanes[2].length ? 3 : lanes[1].length ? 2 : 1}`} role="img" aria-label={points.map((p) => `${p.label} ${niceDate(p.date)}`).join(', ')}>
      <span className="cl-line-rest" />
      <span className="cl-line-run" style={{ width: `${solid * 100}%` }} />
      {placed.map((p) => (
        <span key={p.key} className={`cl-pt cl-pt-${p.key} cl-pt-${p.align} cl-lane-${p.lane}`} style={{ '--x': `${p.x * 100}%` } as CSSProperties}>
          <span className="cl-pt-dot">{p.key === 'happened' && <Mark v={r.verdict} size={20} />}</span>
          <span className="cl-pt-label num"><i>{p.label}</i>{niceDate(p.date)}</span>
        </span>
      ))}
    </div>
  );
}
