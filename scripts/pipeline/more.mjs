// More: takes in the second collection, finished by a reader (Claude Sonnet 5.6) who had each passage and looked up
// the outcome. Its packs are in work/final: in-N.json has the passages, out-N.json what was made of them.
//   node scripts/pipeline/more.mjs
// Writes data/more.json, which 8-publish.mjs joins with the first collection. A decision in data/review.json outranks it.
import fs from 'node:fs';
import { PEOPLE, TODAY } from './config.mjs';
import { MORE } from './people-more.mjs';
import { barred } from './lib/evidence.mjs';
import { problem, sounded, statedPercent, verdictProblem } from './lib/rules.mjs';
import { overlap } from './lib/text.mjs';
import { at, domain, log, readJson, work, writeJson } from './lib/util.mjs';

const everyone = [...PEOPLE, ...MORE], days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const dir = work('final'), packs = fs.readdirSync(dir).map((f) => /^out-(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
const count = { looked: 0, used: 0 }, no = (why) => { count[why] = (count[why] ?? 0) + 1; }, rows = [];
for (const n of packs) {
  const by = new Map(readJson(`${dir}/in-${n}.json`).rows.map((r) => [r.id, r]));
  for (const x of readJson(`${dir}/out-${n}.json`)) {
    const r = by.get(x.id);
    count.looked++;
    if (!r || !x.use) { no('left out'); continue; }
    if (x.verdict === 'unclear') { no('no clear outcome'); continue; }
    const wrong = problem({ ...x, deadline: x.by }, { sentence: r.passage.replace(/>>> ?| ?<<</g, ''), said: r.said_on }) || verdictProblem({ said: r.said_on, deadline: x.by, verdict: x.verdict, happenedOn: x.on || '' }, TODAY) || (x.verdict !== 'open' && (!x.outcome_url || !x.what || barred(x.outcome_url)) ? 'no page for the outcome' : '');
    if (wrong) { no(wrong); continue; }
    rows.push({
      id: x.id, person: everyone.find((p) => p.name === r.person).id, said: r.said_on, url: r.url, title: r.page_title, claim: x.claim.trim(), quote: x.quote, deadline: x.by,
      percent: statedPercent(x.percent || 0, r.passage, x.claim), certainty: sounded(x.certainty, x.quote, r.passage), topic: x.topic, bold: x.bold, boldP: 1, own_company: Boolean(x.own_company), repeats: [],
      verdict: x.verdict, what: x.verdict === 'open' ? '' : x.what, on: x.verdict === 'open' ? '' : x.on || '', outcome: x.verdict === 'open' ? null : { url: x.outcome_url, title: x.outcome_title || domain(x.outcome_url) }, judged: 'reader',
    });
  }
}
// The same call twice counts once, on the day it was first said.
const kept = [];
for (const r of rows.sort((a, b) => a.said.localeCompare(b.said) || a.id.localeCompare(b.id))) {
  if (kept.some((k) => k.person === r.person && days(k.deadline, r.deadline) < 100 && overlap(k.claim, r.claim) >= 0.6)) { no('repeats'); continue; }
  kept.push(r); count.used++;
}
writeJson(at('data/more.json'), { looked: count.looked, predictions: kept });
log(JSON.stringify(count));
