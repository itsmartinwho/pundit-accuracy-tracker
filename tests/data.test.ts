import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dataset } from '../src/lib/types';
// @ts-expect-error plain JavaScript
import { verdictProblem } from '../scripts/pipeline/lib/rules.mjs';
// @ts-expect-error plain JavaScript
import { barred } from '../scripts/pipeline/lib/evidence.mjs';
// @ts-expect-error plain JavaScript
import { LIMITS, personQueries } from '../scripts/pipeline/config.mjs';
import { MIN_SHOWN } from '../src/lib/score';

const file = 'public/data/predictions.json';
const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Dataset;
const all = [...data.predictions, ...data.guestPredictions];
const settled = data.predictions.filter((p) => p.verdict !== 'open');
const url = /^https?:\/\/[^\s]+\.[^\s]+/;

describe('the published predictions', () => {
  it('have a source page each, and a page for the outcome once settled', () => {
    for (const p of all) expect(p.source.url, p.id).toMatch(url);
    for (const p of all.filter((x) => x.verdict !== 'open')) { expect(p.outcome?.url, p.id).toMatch(url); expect(p.what.length, p.id).toBeGreaterThan(8); }
  });
  it('are settled by news or official pages, not by sites that keep score themselves', () => { for (const p of all) if (p.outcome) expect(barred(p.outcome.url), `${p.id} ${p.outcome.url}`).toBe(false); });
  it('quote fewer than fifteen words', () => { for (const p of all) { const n = p.quote.split(/\s+/).length; expect(n, p.id).toBeLessThan(15); expect(n, p.id).toBeGreaterThan(2); } });
  it('were said before they were due, and not in the future', () => { for (const p of data.predictions) { expect(p.said <= p.by, p.id).toBe(true); expect(p.said <= data.meta.asOf, p.id).toBe(true); } });
  it('follow the rules about dates', () => { for (const p of data.predictions) expect(verdictProblem({ said: p.said, deadline: p.by, verdict: p.verdict, happenedOn: p.on }, data.meta.asOf), p.id).toBeNull(); });
  it('appear once each', () => { expect(new Set(data.predictions.map((p) => p.id)).size).toBe(data.predictions.length); expect(new Set(data.predictions.map((p) => `${p.person} ${p.claim}`)).size).toBe(data.predictions.length); });
  it('come from people who have enough settled ones, with a credited portrait', () => {
    for (const person of data.people) {
      expect(settled.filter((p) => p.person === person.id).length, person.name).toBeGreaterThanOrEqual(MIN_SHOWN);
      if (!person.photo) continue; // drawn as a silhouette with initials
      expect(person.photo.author && person.photo.license && person.photo.page, person.name).toBeTruthy();
      expect(fs.existsSync(`public/portraits/${person.id}.webp`) && fs.existsSync(`public/portraits/${person.id}-bust.webp`), person.name).toBe(true);
    }
    for (const p of data.predictions) expect(data.people.some((x) => x.id === p.person), p.id).toBe(true);
  });
  it('agree with the official answer to a shared question when they say nothing more than that', () => {
    for (const p of all.filter((x) => x.shared && x.verdict === 'right')) expect(data.shared.find((q) => q.id === p.shared)!.answer, `${p.id} ${p.claim}`).toBe(p.side);
  });
  it('show people without a page only on shared questions', () => {
    for (const p of data.guestPredictions) { expect(p.shared, p.id).toBeTruthy(); expect(data.guests.some((g) => g.id === p.person), p.id).toBe(true); expect(data.people.some((x) => x.id === p.person), p.id).toBe(false); }
  });
  it('match what the site says about the work', () => {
    expect(fs.readFileSync('src/pages/How.tsx', 'utf8')).toContain(`SEARCHES = ${personQueries('x').length};`);
    expect(LIMITS.minSettled).toBe(MIN_SHOWN);
  });
  it('contain nothing made up for testing', () => expect(JSON.stringify(data)).not.toMatch(/placeholder|lorem|example\.com|synthetic/i));
});
