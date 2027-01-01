import { Link } from 'react-router-dom';
import { useData } from '@/lib/data';
import { daysUntil, dueNext, monthYear } from '@/lib/score';
import { Bust } from './bits';
import './DueNext.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
const left = (n: number) => (n <= 0 ? 'Today' : n === 1 ? '1 day left' : `${n} days left`);

export function DueNext() {
  const data = useData();
  const open = dueNext(data.predictions, data.meta.asOf);
  if (!open.length) return null;
  // Soonest first. On a day with many, everybody gets a turn before anybody gets a second one.
  const turn = new Map(open.map((p) => [p.id, open.filter((q) => q.person === p.person && q.by === p.by).indexOf(p)]));
  const next = [...open].sort((a, b) => a.by.localeCompare(b.by) || turn.get(a.id)! - turn.get(b.id)! || a.person.localeCompare(b.person)).slice(0, 8);
  const sameMonth = (i: number, j: number) => !!next[j] && next[i].by.slice(0, 7) === next[j].by.slice(0, 7);

  // A row of cards in which no new month starts needs no heading of its own.
  const goesOn = (i: number, across: number) => { const from = i - (i % across); return !next.slice(from, from + across).some((_, k) => !sameMonth(from + k, from + k - 1)); };

  return (
    <section id="due" className="section wrap" aria-labelledby="due-title">
      <header>
        <h2 id="due-title" className="poster">Due next</h2>
        <Link className="dn-all cond" to="/predictions?outcome=open">All {open.length} open</Link>
      </header>
      <ol className="dn">
        {next.map((p, i) => {
          const who = data.people.find((x) => x.id === p.person)!;
          const starts = !sameMonth(i, i - 1);
          return (
            <li key={p.id} className={`${starts ? 'dn-first' : ''}${sameMonth(i, i + 1) ? ' dn-more' : ''}${goesOn(i, 4) ? ' dn-on4' : ''}${goesOn(i, 2) ? ' dn-on2' : ''}`}>
              <h3 className="cond" aria-label={`Due in ${month(p.by)} ${p.by.slice(0, 4)}`}><span>{month(p.by)} {p.by.slice(0, 4)}</span></h3>
              <Link className="dn-card card" to={`/predictions#${p.id}`}>
                <span className="dn-stub">
                  <time className="dn-date poster num" dateTime={p.by}><b>{Number(p.by.slice(8, 10))}</b><span>{month(p.by).slice(0, 3)}</span></time>
                  <span className="dn-left cond num">{left(daysUntil(p.by, data.meta.asOf))}</span>
                </span>
                <span className="dn-claim cond">{p.claim}</span>
                <span className="dn-foot">
                  <span className="dn-by"><b className="cond">{who.name}</b><span className="small quiet">said {monthYear(p.said)}</span></span>
                  <span className="dn-bust"><Bust person={who} /></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
