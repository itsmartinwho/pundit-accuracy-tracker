import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Cutout, Face, Mark, Stamp, VERDICT } from '@/components/bits';
import { CallList } from '@/components/CallList';
import { byWeight } from '@/components/Podium';
import { forename, surname, useData, usePerson } from '@/lib/data';
import { MIN_TOPIC, SURE, TOPICS, byYear, daysUntil, dueNext, monthYear, niceDate, pct, rank, tally, type Ranked, type Tally } from '@/lib/score';
import type { Person as PersonType, Prediction, Topic, Verdict } from '@/lib/types';
import NotFound from './NotFound';
import './Person.css';

export default function Person() {
  const { id = '' } = useParams();
  const person = usePerson(id);
  return person ? <Profile key={person.id} person={person} /> : <NotFound />;
}

const SETTLED = ['right', 'close', 'wrong'] as const;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

function Profile({ person }: { person: PersonType }) {
  const data = useData();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const ranked = useMemo(() => rank(data, null), [data]);
  const at = ranked.findIndex((r) => r.person.id === person.id);
  const me = ranked[at];
  const rows = me.rows;
  const best = useMemo(() => rows.filter((r) => r.verdict === 'right').sort(byWeight)[0], [rows]);
  const worst = useMemo(() => rows.filter((r) => r.verdict === 'wrong').sort(byWeight)[0], [rows]);
  const due = useMemo(() => dueNext(rows, data.meta.asOf), [rows, data.meta.asOf]);

  useEffect(() => {
    const before = document.title;
    document.title = `${person.name} | Pundit Accuracy Tracker`;
    return () => { document.title = before; };
  }, [person.name]);

  const toRecord = () => document.getElementById('record')?.scrollIntoView({ behavior: 'smooth' });
  /** Opens one prediction in the list below, clearing whatever would hide it. */
  const show = (id: string) => navigate({ search: '', hash: `#${id}` }, { replace: true, state: { go: Date.now() } });
  const filter = (change: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    navigate({ search: next.toString(), hash: location.hash }, { replace: true, state: location.state });
    toRecord();
  };

  return (
    <>
      <Cover me={me} of={ranked.filter((r) => r.rank).length} />

      {me.tally.settled > 0 && (
        <>
          <Topics rows={rows} picked={params.get('topic')} pick={(t) => filter({ topic: params.get('topic') === t ? '' : t, q: '', outcome: '' })} />
          <Years rows={rows} show={show} />
          <section className="section wrap pn-calls" aria-label="Best and worst call">
            {best && <BigCall title="Best call" r={best} show={show} />}
            {worst && <BigCall title="Worst call" r={worst} show={show} />}
          </section>
        </>
      )}

      {due.length > 0 && (
        <section className="section wrap" aria-labelledby="due-title">
          <header>
            <h2 id="due-title" className="poster">Due next</h2>
            {due.length > 8 && <button type="button" className="pn-all" onClick={() => filter({ outcome: 'open', order: 'due', q: '', topic: '' })}>All {me.tally.open} open</button>}
          </header>
          <ul className="pn-due">
            {due.slice(0, 8).map((r) => {
              const days = daysUntil(r.by, data.meta.asOf);
              return (
                <li key={r.id}>
                  <button type="button" className="pn-ticket card" onClick={() => show(r.id)}>
                    <span className="pn-ticket-top">
                      <b className="poster num">{monthYear(r.by)}</b>
                      <span className="small num">{days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 60 ? `in ${days} days` : days < 730 ? `in ${Math.round(days / 30.4)} months` : `in ${Math.round(days / 365.25)} years`}</span>
                    </span>
                    <span className="cond">{r.claim}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section id="record" className="section wrap" aria-labelledby="record-title">
        <header><h2 id="record-title" className="poster">On the record</h2></header>
        <CallList rows={rows} />
      </section>

      <nav className="section wrap pn-next" aria-label="Other people">
        {ranked[at - 1] && <Neighbour r={ranked[at - 1]} side="prev" />}
        {ranked[at + 1] && <Neighbour r={ranked[at + 1]} side="next" />}
      </nav>
    </>
  );
}

/** Sizes the two halves of the name so each runs as wide as the page. */
function useFit(first: string, last: string) {
  const box = useRef<HTMLHeadingElement>(null);
  const [size, setSize] = useState({ first: 80, last: 200 });
  useLayoutEffect(() => {
    const el = box.current!;
    let live = true;
    const fit = () => {
      if (!live) return;
      const [a, b] = [...el.children] as HTMLElement[];
      const per = (s: HTMLElement) => s.getBoundingClientRect().width / parseFloat(getComputedStyle(s).fontSize);
      const width = el.clientWidth - 2;
      const big = Math.min(width / per(b), Math.max(150, Math.min(440, window.innerHeight * .39)));
      // Whole pixels, and only when they change, so measuring cannot chase its own tail.
      const next = { last: Math.floor(big), first: Math.floor(Math.min(width / per(a), Math.max(big * .45, 56))) };
      setSize((s) => (Math.abs(s.last - next.last) < 2 && Math.abs(s.first - next.first) < 2 ? s : next));
    };
    fit();
    document.fonts.ready.then(fit);
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => { live = false; o.disconnect(); };
  }, [first, last]);
  return [box, size] as const;
}

function Cover({ me, of }: { me: Ranked; of: number }) {
  const { person, tally: t, rank: place } = me;
  const [box, size] = useFit(forename(person), surname(person));
  const tallies = (
    <ul className="pn-tallies">
      {(['right', 'close', 'wrong', 'open'] as const).map((v) => (
        <li key={v}><Mark v={v} size={26} /><b className="num">{t[v]}</b><span>{VERDICT[v]}</span></li>
      ))}
    </ul>
  );
  return (
    <header className="pn-cover" style={{ '--last': `${size.last}px` } as CSSProperties}>
      <div className="wrap">
        <h1 ref={box} className="pn-name poster">
          <span style={{ fontSize: size.first }}>{forename(person)}</span>{' '}
          <span style={{ fontSize: size.last }}>{surname(person)}</span>
        </h1>
        <div className="pn-stage">
          <div className="pn-figure"><Cutout person={person} /></div>
          <div className="pn-facts">
            {place ? (
              <>
                <p className="pn-share">
                  <b className="poster num">{pct(t.share)}<i>%</i></b>
                  <span className="pn-of">
                    <span className="pn-rank poster num" title="Rank by share of predictions that came true">{ordinal(place)} of {of}</span>
                    <span className="cond">of {t.settled} predictions came true</span>
                  </span>
                </p>
                {tallies}
              </>
            ) : (
              <>
                <p className="pn-few poster">Too few to rank</p>
                {tallies}
              </>
            )}
            <p className="pn-role">{person.role}</p>
          </div>
        </div>
      </div>
    </header>
  );
}

function Key() {
  return <ul className="pn-key">{SETTLED.map((v) => <li key={v}><Mark v={v} size={18} />{VERDICT[v]}</li>)}</ul>;
}

const blocks = (t: Tally) => SETTLED.flatMap((v) => Array.from({ length: t[v] }, (_, i) => <i key={`${v}${i}`} className={`pn-b pn-b-${v}`} />));

/** Six subjects, best first: one block for every settled call. */
function Topics({ rows, picked, pick }: { rows: Prediction[]; picked: string | null; pick: (t: Topic) => void }) {
  const all = TOPICS.map((t) => ({ ...t, tally: tally(rows.filter((r) => r.topic === t.id)) }));
  const enough = all.filter((x) => x.tally.settled >= MIN_TOPIC).sort((a, b) => b.tally.share! - a.tally.share! || b.tally.settled - a.tally.settled);
  const few = all.filter((x) => x.tally.settled < MIN_TOPIC).sort((a, b) => b.tally.settled - a.tally.settled);
  const most = Math.max(1, ...all.map((x) => x.tally.settled));
  const ends = enough.length > 1 ? [enough[0].id, enough[enough.length - 1].id] : enough.map((x) => x.id);
  return (
    <section className="section wrap" aria-labelledby="where-title">
      <header><h2 id="where-title" className="poster">Where they get it right</h2><Key /></header>
      <ul className="pn-topics card" style={{ '--most': most, '--gap': most > 36 ? '1px' : '3px' } as CSSProperties}>
        {[...enough, ...few].map((x) => {
          const ok = x.tally.settled >= MIN_TOPIC, t = x.tally;
          return (
            <li key={x.id}>
              <button type="button" className={`pn-topic${ends.includes(x.id) ? ' pn-topic-end' : ''}${ok ? '' : ' pn-topic-few'}`}
                disabled={!rows.some((r) => r.topic === x.id)} aria-pressed={picked === x.id} onClick={() => pick(x.id)}
                title={t.settled ? `${t.right} right, ${t.close} close, ${t.wrong} wrong` : undefined}
                aria-label={`${x.label}: ${ok ? `${pct(t.share)}% of ${t.settled} came true` : `${t.right} right, ${t.close} close, ${t.wrong} wrong, too few for a share`}`}>
                <span className="pn-topic-name cond">{x.label}</span>
                <span className="pn-strip" aria-hidden="true">{blocks(t)}</span>
                <span className="pn-topic-share poster num">{ok ? <>{pct(t.share)}<i>%</i></> : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One column a year: right and close stand on the line, wrong hangs under it. */
function Years({ rows, show }: { rows: Prediction[]; show: (id: string) => void }) {
  const years = byYear(rows);
  const up = Math.max(1, ...years.map((y) => y.tally.right + y.tally.close));
  const down = Math.max(1, ...years.map((y) => y.tally.wrong));
  const block = Math.max(5, Math.min(24, Math.floor(300 / (up + down))));
  const [tip, setTip] = useState<{ r: Prediction; x: number; y: number; flip: boolean } | null>(null);
  const chart = useRef<HTMLDivElement>(null);
  const point = (r: Prediction, el: HTMLElement) => {
    const a = chart.current!.getBoundingClientRect(), b = el.getBoundingClientRect();
    const half = Math.min(150, a.width / 2);
    setTip({ r, x: Math.max(half, Math.min(a.width - half, b.left - a.left + b.width / 2)), y: b.top - a.top, flip: b.top - a.top < 130 });
  };
  let right = 0, settled = 0;
  const soFar = years.map((y) => {
    right += y.tally.right + y.tally.close / 2;
    settled += y.tally.settled;
    return settled ? right / settled : null;
  });
  const button = (r: Prediction) => (
    <button key={r.id} type="button" className={`pn-yb pn-b pn-b-${r.verdict}`} aria-label={`${VERDICT[r.verdict]}: ${r.claim}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && point(r, e.currentTarget)} onPointerLeave={() => setTip(null)}
      onFocus={(e) => point(r, e.currentTarget)} onBlur={() => setTip(null)} onClick={() => { setTip(null); show(r.id); }} />
  );
  const of = (y: Prediction[], v: Verdict) => y.filter((r) => r.verdict === v);
  return (
    <section className="section wrap" aria-labelledby="years-title">
      <header><h2 id="years-title" className="poster">Year by year</h2><Key /></header>
      <div ref={chart} className="pn-years" style={{ '--block': `${block}px`, '--up': up, '--down': down } as CSSProperties}>
        <div className="pn-years-side" aria-hidden="true"><span>Right so far</span></div>
        {years.map((y, i) => (
          <div key={y.year} className="pn-year">
            <div className="pn-up">{[...of(y.rows, 'right'), ...of(y.rows, 'close')].map(button)}</div>
            <div className="pn-down">{of(y.rows, 'wrong').map(button)}</div>
            <span className="pn-year-n cond num"><span className="pn-century">{String(y.year).slice(0, 2)}</span><span className="pn-apos">’</span>{String(y.year).slice(2)}</span>
            <span className="pn-sofar num"><span className="sr">Right so far: </span>{soFar[i] === null ? '–' : `${pct(soFar[i])}%`}</span>
          </div>
        ))}
        {tip && (
          <div className={`pn-tip card${tip.flip ? ' pn-tip-under' : ''}`} style={{ left: tip.x, top: tip.y }} aria-hidden="true">
            <Mark v={tip.r.verdict} size={22} />
            <span><span className="cond">{tip.r.claim}</span><span className="small quiet num">Said {niceDate(tip.r.said)}</span></span>
          </div>
        )}
      </div>
    </section>
  );
}

function BigCall({ title, r, show }: { title: string; r: Prediction; show: (id: string) => void }): ReactNode {
  return (
    <div className="pn-big">
      <h2 className="poster">{title}</h2>
      <button type="button" className="pn-front" onClick={() => show(r.id)}>
        <span className="pn-front-claim cond">{r.claim}</span>
        <span className="pn-front-foot">
          <span className="num">Said {niceDate(r.said)}<br />{r.percent ? `${r.percent}% sure` : SURE.find((s) => s.id === r.sure)!.label}</span>
          <Stamp v={r.verdict} />
        </span>
      </button>
    </div>
  );
}

function Neighbour({ r, side }: { r: Ranked; side: 'prev' | 'next' }) {
  return (
    <Link to={`/person/${r.person.id}`} className={`pn-near pn-near-${side}`} rel={side}>
      <Face person={r.person} size={104} />
      <span>
        <span className="pn-near-rank num">{side === 'prev' ? '←' : ''} {r.rank ? `${ordinal(r.rank)}, ${pct(r.tally.share)}%` : 'Too few to rank'} {side === 'next' ? '→' : ''}</span>
        <span className="cond">{r.person.name}</span>
      </span>
    </Link>
  );
}
