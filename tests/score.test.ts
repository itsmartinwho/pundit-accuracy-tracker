import { describe, expect, it } from 'vitest';
import { byYear, daysUntil, dueNext, leaders, niceDate, pct, rank, tally } from '../src/lib/score';
import type { Dataset, Prediction, Verdict } from '../src/lib/types';

let n = 0;
const call = (person: string, verdict: Verdict, more: Partial<Prediction> = {}): Prediction => ({
  id: String(++n), person, said: '2020-01-01', claim: 'c', quote: 'q', by: '2020-12-31', sure: 'likely', percent: 0, topic: 'economy', ownCompany: false, bold: null,
  source: { url: 'https://example.com', title: '', site: 'example.com' }, repeats: 0, verdict, what: '', on: '', outcome: null, judged: '', shared: null, side: null, ...more,
});
const many = (person: string, right: number, close: number, wrong: number, more: Partial<Prediction> = {}) => [
  ...Array.from({ length: right }, () => call(person, 'right', more)), ...Array.from({ length: close }, () => call(person, 'close', more)), ...Array.from({ length: wrong }, () => call(person, 'wrong', more)),
];
const data = (predictions: Prediction[]): Dataset => ({
  predictions, shared: [], meta: {} as Dataset['meta'],
  people: [...new Set(predictions.map((p) => p.person))].map((id) => ({ id, name: id, role: '', photo: {} as never })),
});

describe('score', () => {
  it('counts right as one, close as half, wrong as nothing, and leaves open out', () => {
    const t = tally([...many('a', 2, 1, 1), call('a', 'open')]);
    expect(t).toMatchObject({ right: 2, close: 1, wrong: 1, open: 1, settled: 4, share: 0.625 });
  });
  it('has no score without settled predictions', () => { expect(tally([call('a', 'open')]).share).toBeNull(); expect(pct(null)).toBe('–'); });
});

describe('ranking', () => {
  it('puts the most often right first and does not rank fewer than ten', () => {
    const r = rank(data([...many('few', 9, 0, 0), ...many('good', 8, 0, 2), ...many('bad', 2, 0, 8)]), null);
    expect(r.map((x) => [x.person.id, x.rank])).toEqual([['good', 1], ['bad', 2], ['few', null]]);
  });
  it('gives equal percentages the same place', () => expect(rank(data([...many('a', 5, 0, 5), ...many('b', 10, 0, 10), ...many('c', 1, 0, 9)]), null).map((x) => x.rank)).toEqual([1, 1, 3]));
  it('needs five settled in a subject', () => {
    const r = rank(data([...many('a', 4, 0, 0, { topic: 'world' }), ...many('b', 3, 0, 2, { topic: 'world' })]), 'world');
    expect(r.map((x) => [x.person.id, x.rank])).toEqual([['b', 1], ['a', null]]);
  });
});

describe('being first', () => {
  const field = (n: number) => Array.from({ length: n }, (_, i) => many(`p${i}`, 5 - i, 0, i, { topic: 'world' })).flat();
  it('takes two ranked people in a subject', () => { expect(leaders(rank(data(field(1)), 'world'))).toEqual([]); expect(leaders(rank(data(field(2)), 'world')).map((x) => x.person.id)).toEqual(['p0']); });
  it('names nobody when the best is wrong more than half the time', () => expect(leaders(rank(data([...many('a', 2, 0, 4, { topic: 'world' }), ...many('b', 1, 0, 5, { topic: 'world' })]), 'world'))).toEqual([]));
  it('names everyone level at the top', () => expect(leaders(rank(data([...field(3), ...many('q', 5, 0, 0, { topic: 'world' })]), 'world')).map((x) => x.person.id)).toEqual(['p0', 'q']));
});

describe('time', () => {
  it('keeps empty years so gaps show', () => expect(byYear([call('a', 'right', { said: '2018-03-01' }), call('a', 'wrong', { said: '2020-03-01' })]).map((y) => [y.year, y.tally.settled])).toEqual([[2018, 1], [2019, 0], [2020, 1]]));
  it('lists open predictions soonest first', () => expect(dueNext([call('a', 'open', { by: '2028-01-01' }), call('a', 'open', { by: '2027-01-01' }), call('a', 'right')], '2026-12-22').map((p) => p.by)).toEqual(['2027-01-01', '2028-01-01']));
  it('counts days and writes dates', () => { expect(daysUntil('2026-12-31', '2026-12-22')).toBe(9); expect(niceDate('2026-01-05')).toBe('5 Jan 2026'); });
});
