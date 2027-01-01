import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { surname, useData } from '@/lib/data';
import { niceDate } from '@/lib/score';
import type { Person, Prediction, SharedQuestion } from '@/lib/types';
import { Bust, Mark } from './bits';
import './SameQuestion.css';

type Side = 'yes' | 'no';
interface Answer { person: Person; row: Prediction }
interface Row { q: SharedQuestion; sides: Record<Side, Answer[]> }
interface Shown { key: string; person: string; x: number; y: number }

/** One face to a person: the side they were on the last time they spoke before it was settled. */
function answers(q: SharedQuestion, people: Person[], predictions: Prediction[]): Row {
  const last = new Map<string, Prediction>();
  for (const p of predictions) {
    if (p.shared !== q.id || !p.side || p.said > q.due) continue;
    const had = last.get(p.person);
    if (!had || p.said > had.said) last.set(p.person, p);
  }
  const sides: Row['sides'] = { yes: [], no: [] };
  for (const person of people) {
    const row = last.get(person.id);
    if (row) sides[row.side!].push({ person, row });
  }
  return { q, sides };
}

/** Questions several people answered, and which of them had it. */
export function SameQuestion() {
  const data = useData();
  const rows = useMemo(() => data.shared
    .map((q) => answers(q, [...data.people, ...data.guests], [...data.predictions, ...data.guestPredictions]))
    .filter((r) => r.sides.yes.length + r.sides.no.length >= 3)
    .sort((a, b) => b.q.due.localeCompare(a.q.due))
    .slice(0, 10), [data]);
  const [shown, setShown] = useState<Shown | null>(null);
  const touch = useRef(false);
  const go = useNavigate();
  const guest = (p: Person) => data.guests.includes(p);

  useEffect(() => {
    if (!shown) return;
    const away = (e: globalThis.PointerEvent) => { if (!(e.target as Element).closest('.same-face')) setShown(null); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setShown(null); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', escape); };
  }, [shown]);

  if (!rows.length) return null;

  /** Where the card goes: above the face, kept inside its row. */
  function show(el: HTMLElement, key: string, person: string) {
    const face = el.getBoundingClientRect(), row = el.closest('.same-row')!.getBoundingClientRect();
    setShown({ key, person, x: face.left + face.width / 2 - row.left, y: row.bottom - face.top + 6 });
  }

  return (
    <section id="same-question" className="section wrap same" aria-labelledby="same-title">
      <header><h2 id="same-title" className="poster">Same question, who got it</h2></header>
      <ol>
        {rows.map(({ q, sides }) => {
          const order: Side[] = q.answer === 'no' ? ['no', 'yes'] : ['yes', 'no'];
          const year = q.due.slice(0, 4);
          return (
            <li key={q.id} className="same-row card" style={shown?.key.startsWith(`${q.id}/`) ? { zIndex: 5 } : undefined}>
              <div className="same-q">
                <h3 className="cond">{q.title}</h3>
                {!q.answer ? <span className="cond num">Due {niceDate(q.due)}</span> : !q.title.includes(year) && <span className="cond num">{year}</span>}
              </div>
              {order.map((side) => {
                const got = q.answer && side === q.answer;
                const state = !q.answer ? 'open' : got ? 'got' : 'missed';
                return (
                  <div key={side} className={`same-side same-${state}`}>
                    <ul className={sides[side].length <= 6 ? 'same-few' : undefined} style={{ '--n': Math.max(2, sides[side].length) } as CSSProperties}>
                      {sides[side].map(({ person, row }) => {
                        const key = `${q.id}/${person.id}`;
                        return (
                          <li key={person.id}>
                            <a
                              // Someone without a page of their own leads to where they said it.
                              href={guest(person) ? row.source.url : `/person/${person.id}`}
                              className={`same-face${shown && shown.person !== person.id ? ' same-dim' : ''}${shown?.person === person.id ? ' same-on' : ''}`}
                              aria-label={`${person.name} said ${q[side]} on ${niceDate(row.said)}: ${row.claim || row.quote}`}
                              onPointerDown={(e: PointerEvent) => { touch.current = e.pointerType === 'touch'; }}
                              onPointerEnter={(e) => { if (e.pointerType !== 'touch') show(e.currentTarget, key, person.id); }}
                              onPointerLeave={(e) => { if (e.pointerType !== 'touch') setShown(null); }}
                              onFocus={(e) => { if (!touch.current) show(e.currentTarget, key, person.id); }}
                              onBlur={() => { if (!touch.current) setShown(null); }}
                              // On touch, the first tap shows the card and the second follows the link.
                              onClick={(e: MouseEvent<HTMLAnchorElement>) => {
                                if (touch.current && shown?.key !== key) { e.preventDefault(); show(e.currentTarget, key, person.id); }
                                else if (!guest(person) && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(`/person/${person.id}`); }
                              }}
                            >
                              <Bust person={person} />
                              {sides[side].length <= 6 && <span className="cond">{surname(person)}</span>}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="same-label cond">
                      {q.answer && <Mark v={got ? 'right' : 'wrong'} size={22} />}
                      {q[side]}
                      {q.answer && <span className="sr">{got ? ', came true' : ', did not come true'}</span>}
                    </p>
                  </div>
                );
              })}
              {shown?.key.startsWith(`${q.id}/`) && <Card shown={shown} answer={[...sides.yes, ...sides.no].find((a) => a.person.id === shown.person)!} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Card({ shown, answer: { person, row } }: { shown: Shown; answer: Answer }) {
  return (
    <div className="same-card card" style={{ '--x': `${shown.x}px`, bottom: shown.y } as CSSProperties} aria-hidden="true">
      <b className="cond">{person.name}</b>
      <span className="small quiet num">{niceDate(row.said)}</span>
      <p className="cond">{row.claim || `“${row.quote}”`}</p>
    </div>
  );
}
