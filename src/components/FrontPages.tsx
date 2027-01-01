import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '@/lib/data';
import { niceDate } from '@/lib/score';
import type { Person, Prediction } from '@/lib/types';
import { byWeight } from './Podium';
import { Cutout, Stamp } from './bits';
import './FrontPages.css';

const PILE = 8;

/** The boldest first, one to a person, so a pile has many faces in it. */
function onePerPerson(rows: Prediction[]) {
  const seen = new Set<string>();
  return [...rows].sort(byWeight).filter((r) => !seen.has(r.person) && seen.add(r.person)).slice(0, PILE);
}

/** Two piles of old front pages: the brave calls that came off, the sure ones that did not. */
export function FrontPages() {
  const data = useData();
  const [right, wrong] = useMemo(() => {
    const came = data.predictions.filter((r) => r.verdict === 'right');
    let good = onePerPerson(came.filter((r) => r.bold === 'bold'));
    if (good.length < 3) good = onePerPerson(came.filter((r) => r.bold === 'bold' || r.bold === 'split'));
    return [good, onePerPerson(data.predictions.filter((r) => r.verdict === 'wrong' && r.sure === 'certain'))];
  }, [data]);
  if (!right.length && !wrong.length) return null;
  return (
    <section id="calls" className="section wrap calls">
      {right.length > 0 && <Pile title="Bold, and right" rows={right} lean={1} />}
      {wrong.length > 0 && <Pile title="Certain, and wrong" rows={wrong} lean={-1} />}
    </section>
  );
}

/** How a sheet lies at each depth: the top one square, those under it showing their edges. */
const lie = (depth: number, lean: number) => {
  const [x, y, r] = [[0, 0, 0], [9, 9, 1.5], [-8, 17, -1.9], [6, 24, 2.4]][Math.min(depth, 3)];
  return `translate(${x * lean}px, ${y}px) rotate(${r * lean}deg)`;
};

function Pile({ title, rows, lean }: { title: string; rows: Prediction[]; lean: 1 | -1 }) {
  const { people } = useData();
  const [top, setTop] = useState(0);
  const sheets = useRef<(HTMLElement | null)[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const n = rows.length;
  const now = top % n;

  /** The top sheet slides out to one side and tucks in underneath, or the bottom one comes back over. */
  function turn(by: 1 | -1, side: number = by) {
    if (n < 2) return;
    const next = (now + by + n) % n;
    const moving = sheets.current[by === 1 ? now : next];
    setTop(next);
    if (!moving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const last = n - 1;
    const under: Keyframe = { transform: lie(last, lean), zIndex: 1, opacity: last > 3 ? 0 : 1 };
    const over: Keyframe = { transform: lie(0, lean), zIndex: n + 1, opacity: 1 };
    const out = `translate(${side * 74}%, -14px) rotate(${side * 9}deg)`;
    const path: Keyframe[] = [over, { transform: out, zIndex: n + 1, opacity: 1, offset: 0.46 }, { transform: out, zIndex: 0, opacity: 1, offset: 0.47 }, under];
    if (by === -1) path.reverse().forEach((k) => { if (k.offset !== undefined) k.offset = 1 - (k.offset as number); });
    moving.getAnimations().forEach((a) => a.cancel());
    moving.animate(path, { duration: 480, easing: 'cubic-bezier(.4, .1, .3, 1)' });
  }

  function keys(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    if (stage.current?.contains(document.activeElement)) stage.current.focus({ preventScroll: true });
    turn(e.key === 'ArrowRight' ? 1 : -1);
  }
  function down(e: PointerEvent) { start.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }
  function up(e: PointerEvent) {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
    swiped.current = true;
    turn(1, Math.sign(dx));
  }

  const id = `pile-${lean === 1 ? 'right' : 'wrong'}`;
  return (
    <div className="pile" onKeyDown={keys}>
      <h2 id={id} className="poster">{title}</h2>
      <div
        ref={stage} className="pile-stage" tabIndex={0} role="group" aria-labelledby={id}
        onPointerDown={down} onPointerUp={up} onPointerCancel={() => { start.current = null; }}
        onClick={(e) => { if (!swiped.current && !(e.target as Element).closest('a') && !window.getSelection()?.toString()) turn(1); }}
      >
        {rows.map((r, i) => {
          const depth = (i - now + n) % n;
          return <Sheet key={r.id} put={(el) => { sheets.current[i] = el; }} row={r} person={people.find((p) => p.id === r.person)!} depth={depth} style={{ transform: lie(depth, lean), zIndex: n - depth, opacity: depth > 3 ? 0 : 1 }} />;
        })}
      </div>
      {n > 1 && (
        <div className="pile-turn">
          <Arrow label="Previous" d="M15 5l-7 7 7 7" onClick={() => turn(-1)} />
          <span className="num cond" aria-live="polite">{now + 1} / {n}</span>
          <Arrow label="Next" d="M9 5l7 7-7 7" onClick={() => turn(1)} />
        </div>
      )}
    </div>
  );
}

const Arrow = ({ label, d, onClick }: { label: string; d: string; onClick: () => void }) => (
  <button type="button" aria-label={label} onClick={onClick}>
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="3" /></svg>
  </button>
);

/** Sets the headline as large as it can go without leaving its box or running behind the person. */
function fit(sheet: HTMLElement) {
  const box = sheet.querySelector<HTMLElement>('.sheet-head')!, head = box.firstElementChild as HTMLElement;
  const man = sheet.querySelector<HTMLElement>('.sheet-who')!;
  const { transform, transition } = sheet.style;
  sheet.style.transition = 'none';
  sheet.style.transform = 'none';
  const s = sheet.getBoundingClientRect(), h = man.offsetHeight, cx = s.right - h * 0.32;
  // Head, then shoulders: the cut-out's picture is mostly empty at the sides.
  const solid = [{ left: cx - h * 0.25, top: s.bottom - h }, { left: cx - h * 0.42, top: s.bottom - h * 0.45 }];
  const range = document.createRange();
  range.selectNodeContents(head);
  // A narrower column can run down beside the person in bigger type, so try a few.
  let best = { size: 0, width: '' };
  for (const width of ['100%', '84%', '70%']) {
    head.style.width = width;
    let low = 20, high = 150;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      head.style.fontSize = `${mid}px`;
      const fits = head.offsetHeight <= box.clientHeight && head.scrollWidth <= head.clientWidth
        && [...range.getClientRects()].every((l) => solid.every((p) => l.right < p.left - 6 || l.bottom - mid * 0.18 < p.top));
      if (fits) low = mid; else high = mid;
    }
    if (low > best.size * 1.04) best = { size: low, width };
  }
  head.style.width = best.width;
  head.style.fontSize = `${best.size}px`;
  sheet.style.transform = transform;
  void sheet.offsetWidth;
  sheet.style.transition = transition;
}

interface SheetProps { row: Prediction; person: Person; depth: number; style: CSSProperties; put: (el: HTMLElement | null) => void }
function Sheet({ row, person, depth, style, put }: SheetProps) {
  const el = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const sheet = el.current!;
    let live = true, width = 0;
    const again = () => { if (live) fit(sheet); };
    const o = new ResizeObserver(() => { if (sheet.offsetWidth !== width) { width = sheet.offsetWidth; again(); } });
    again();
    o.observe(sheet);
    document.fonts.ready.then(again);
    return () => { live = false; o.disconnect(); };
  }, [row.claim]);
  const off = depth ? { inert: '', 'aria-hidden': true } : {};
  return (
    <article ref={(node) => { el.current = node; put(node); }} className={`sheet${depth ? ' sheet-under' : ''}`} style={style} {...off}>
      <div className="sheet-print">
        <header>
          <Link to={`/person/${person.id}`} className="cond">{person.name}</Link>
          <span className="num">{niceDate(row.said)}</span>
        </header>
        <div className="sheet-head"><h3 className="poster">{row.claim}</h3></div>
        <footer>
          {row.quote && <p className="sheet-quote">“{row.quote}”</p>}
          {row.what && <p className="sheet-what">{row.what}</p>}
          <p className="sheet-links">
            <a href={row.source.url} target="_blank" rel="noreferrer">Said here</a>
            {row.outcome && <a href={row.outcome.url} target="_blank" rel="noreferrer">What happened</a>}
          </p>
        </footer>
        <Stamp v={row.verdict} />
        <div className="sheet-clip"><div className="sheet-who"><Cutout person={person} /></div></div>
      </div>
    </article>
  );
}
