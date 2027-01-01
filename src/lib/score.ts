// Every number on the site is worked out here, from the predictions. See docs/RULES.md.
import type { Dataset, Person, Prediction, Sure, Topic, Verdict } from './types';

export const POINTS: Record<Exclude<Verdict, 'open'>, number> = { right: 1, close: 0.5, wrong: 0 };
/** Fewer settled predictions than this and a person, or a person's topic, is not ranked. */
export const MIN_RANKED = 10;
export const MIN_TOPIC = 5;
/** Fewer than this and a person has no page. The same number as LIMITS.minSettled in scripts/pipeline/config.mjs. */
export const MIN_SHOWN = 5;

/** Being first means something only against others: it takes this many ranked people. */
export const MIN_FIELD = 2;

export const TOPICS: { id: Topic; label: string }[] = [
  { id: 'elections', label: 'Elections' }, { id: 'politics', label: 'Washington' }, { id: 'economy', label: 'Economy' },
  { id: 'technology', label: 'Technology' }, { id: 'world', label: 'World' }, { id: 'society', label: 'Society' },
];

export interface Tally { right: number; close: number; wrong: number; open: number; settled: number; share: number | null }
export function tally(rows: Prediction[]): Tally {
  const t = { right: 0, close: 0, wrong: 0, open: 0 };
  for (const r of rows) t[r.verdict]++;
  const settled = t.right + t.close + t.wrong;
  return { ...t, settled, share: settled ? (t.right * POINTS.right + t.close * POINTS.close) / settled : null };
}
export const pct = (share: number | null) => (share === null ? '–' : String(Math.round(share * 100)));

export interface Ranked { person: Person; rows: Prediction[]; tally: Tally; rank: number | null }
/** People from most to least often right. Those with too few settled predictions come last, unranked. */
export function rank(data: Dataset, topic: Topic | null): Ranked[] {
  const min = topic ? MIN_TOPIC : MIN_RANKED;
  const all = data.people.map((person) => {
    const rows = data.predictions.filter((r) => r.person === person.id && (!topic || r.topic === topic));
    return { person, rows, tally: tally(rows), rank: null as number | null };
  });
  const enough = all.filter((x) => x.tally.settled >= min).sort((a, b) => b.tally.share! - a.tally.share! || b.tally.settled - a.tally.settled || a.person.name.localeCompare(b.person.name));
  enough.forEach((x, i) => { x.rank = i && pct(enough[i - 1].tally.share) === pct(x.tally.share) ? enough[i - 1].rank : i + 1; });
  const few = all.filter((x) => x.tally.settled < min).sort((a, b) => b.tally.settled - a.tally.settled || a.person.name.localeCompare(b.person.name));
  return [...enough, ...few];
}

/** Who is first, everyone level with them included, or nobody while too few are ranked or the best is wrong more than half the time. */
export function leaders(ranked: Ranked[]): Ranked[] {
  return ranked.filter((r) => r.rank).length >= MIN_FIELD ? ranked.filter((r) => r.rank === 1 && r.tally.share! >= 0.5) : [];
}

export const SURE: { id: Sure; label: string }[] = [{ id: 'certain', label: 'Certain' }, { id: 'likely', label: 'Likely' }, { id: 'leaning', label: 'Leaning' }];

/** Settled predictions by the year they were made. */
export function byYear(rows: Prediction[]): { year: number; rows: Prediction[]; tally: Tally }[] {
  const settled = rows.filter((r) => r.verdict !== 'open');
  if (!settled.length) return [];
  const years = settled.map((r) => Number(r.said.slice(0, 4)));
  const out = [];
  for (let y = Math.min(...years); y <= Math.max(...years); y++) {
    const mine = settled.filter((r) => r.said.startsWith(String(y))).sort((a, b) => a.said.localeCompare(b.said));
    out.push({ year: y, rows: mine, tally: tally(mine) });
  }
  return out;
}

/** What is still open, soonest first. */
export const dueNext = (rows: Prediction[], today: string) => rows.filter((r) => r.verdict === 'open' && r.by >= today).sort((a, b) => a.by.localeCompare(b.by) || a.said.localeCompare(b.said));

export const daysUntil = (date: string, today: string) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const niceDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
