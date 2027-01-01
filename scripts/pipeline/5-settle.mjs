// Settle: find out how each accepted prediction ended, from free open pages and official figures.
//   1. The local model says where the answer would stand. It is not asked what the answer is.
//   2. Code fetches those articles, official series and results already looked up, and cuts out the parts that matter.
//   3. They are read twice, without knowing whose prediction it is: once slowly, copying the words that settle it, and once
//      as a short question that does not see the first answer. With PAY=yes a second model answers that one.
//   4. It counts only if both agree, the words are really there and the dates fit. Where they do not agree, a stronger
//      reader gets the same evidence from work/disputed.jsonl and decides in data/review.json. The rest stays unsettled.
//   node scripts/pipeline/5-settle.mjs [--limit 100] [--hours 8] [--ids file]
// Writes work/settled.jsonl. Restarting continues where it stopped.
import fs from 'node:fs';
import { SHARED, TODAY } from './config.mjs';
import { decide, local, thinking, usage } from './lib/models.mjs';
import { officialFigures } from './lib/evidence.mjs';
import { lateLimit, mustLast, verdictProblem } from './lib/rules.mjs';
import { overlap, quoteInText } from './lib/text.mjs';
import { appendLine, arg, at, byId, each, log, readJson, work } from './lib/util.mjs';
import { find, places, read } from './lib/wiki.mjs';
import { VERDICT_TEXT } from './5-judge.mjs';

export const SETTLED = work('settled.jsonl'), WHERE = work('where.jsonl'), DISPUTED = work('disputed.jsonl');
const prompt = (name) => fs.readFileSync(at(`scripts/pipeline/prompts/${name}.md`), 'utf8');
const s = { type: 'string' }, object = (properties) => ({ type: 'object', properties, required: Object.keys(properties) });
const PLACES = object({ pages: { type: 'array', items: s, maxItems: 4 }, search: s, event: s });
const ANSWER = object({ needs: s, proof: s, item: { type: 'integer' }, happened_on: s, verdict: { type: 'string', enum: ['right', 'late', 'near', 'wrong', 'not_yet', 'cannot_tell'] }, what_happened: s });
const add = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10);
const facts = readJson(at('data/shared.json'), {}), days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

const near = (c, w, p, more) => ({ title: p.title, url: p.url, text: `${p.box ? `${p.box.slice(0, 900)} … ` : ''}${places(p.text, `${c.claim} ${w.event} ${w.search}`, more)}` });
/** Everything to read about a claim: at most seven short pieces, official ones first. */
export async function evidence(c, w, more) {
  const out = [], to = [add(c.deadline, 400), TODAY].sort()[0];
  for (const q of SHARED.filter((q) => facts[q.id] && q.due <= TODAY && days(q.due, c.deadline) < 60)) if (overlap(q.yes, c.claim) >= 0.5) out.push({ title: `${facts[q.id].title}: the official result`, url: facts[q.id].url, text: facts[q.id].what });
  for (const f of await officialFigures(c.claim, `${c.said.slice(0, 7)}-01`, to)) out.push({ title: f.title, url: f.url, text: f.text });
  for (const t of [...new Set([...w.pages, ...(await find(w.search, 4))])].slice(0, 7)) {
    const p = await read(t);
    if (p && out.length < 7 && !out.some((e) => e.url === p.url)) out.push(near(c, w, p, more));
  }
  return out;
}
// Below this the second reading was wrong in several of ten cases on outcomes that were known; above it, in one of 44.
// With the model on the laptop for both, 35 of 60 known outcomes were settled, 34 of them rightly.
const SURE = 0.65;
const AS = { late: 'close', near: 'close', not_yet: 'open' };
/** Puts the two readings together. `verdict` is null when they do not settle it, with the reason in `why`. */
export function together(c, a, fast, items) {
  const verdict = AS[a.verdict] ?? a.verdict, cited = items[a.item - 1], on = /^\d{4}-\d{2}-\d{2}$/.test(a.happened_on) ? a.happened_on : '';
  const f = AS[fast.choice] ?? fast.choice, row = { local: a.verdict, fast: fast.choice, p: fast.probabilities[fast.choice], proof: a.proof, what: a.what_happened, on, cited: cited ? { url: cited.url, title: cited.title } : null };
  const no = (why) => ({ ...row, verdict: null, why });
  if (verdict === 'cannot_tell') return no('nothing found');
  if (verdict === 'open') return c.deadline > TODAY ? { ...row, verdict: 'open', why: '' } : no('open after its deadline');
  const there = cited && a.what_happened && quoteInText(a.proof, cited.text), notRight = (fast.probabilities.close ?? 0) + (fast.probabilities.wrong ?? 0);
  // Late is a matter of dates, not of opinion: once both say it had not happened in time, the calendar decides between close and wrong.
  if (a.verdict === 'late' && there && on > c.deadline && notRight >= SURE) return { ...row, verdict: on <= lateLimit(c.said, c.deadline) ? 'close' : 'wrong', why: '' };
  if (verdict === 'right' && c.deadline > TODAY && mustLast(c.claim)) return { ...row, verdict: 'open', why: '' };
  if (f !== verdict) return no(`the two disagree: ${a.verdict} and ${fast.choice}`);
  if (row.p < SURE) return no('not sure enough');
  if (!cited || !a.what_happened) return no('no page');
  if (!there && !/fred\.stlouisfed/.test(cited.url)) return no('the proof is not on the page');
  const clash = verdictProblem({ said: c.said, deadline: c.deadline, verdict, happenedOn: on }, TODAY);
  return clash ? no(clash) : { ...row, verdict, why: '' };
}
const asText = (c, items) => `TODAY: ${TODAY}\nSAID ON: ${c.said}\nDEADLINE: ${c.deadline}\nCLAIM: ${c.claim}\n\nEVIDENCE\n${items.map((e, i) => `[${i + 1}] ${e.title}\n${e.text}`).join('\n\n') || '(nothing found)'}`;
/** Two readings of the same evidence. */
export async function judge(c, items) {
  const a = await thinking(prompt('settle'), asText(c, items), ANSWER);
  // Nothing found is nothing found: no need to ask the other one.
  if (a.verdict === 'cannot_tell') return together(c, a, { choice: 'cannot_tell', probabilities: { cannot_tell: 1 } }, items);
  const d = await decide({ today: TODAY, claim: c.claim, said_on: c.said, deadline: c.deadline, evidence: items.map((e, i) => ({ number: i + 1, title: e.title, text: e.text })) }, { verdict: { type: 'choice', instructions: 'Using only `evidence`, did `claim` come true by `deadline`?', criteria: VERDICT_TEXT } });
  return together(c, a, d.verdict, items);
}
export async function settle(c, where) {
  if (!where.has(c.id)) { const w = { id: c.id, ...(await local(prompt('where'), `CLAIM: ${c.claim}\nSAID ON: ${c.said}\nDEADLINE: ${c.deadline}`, PLACES, { maxTokens: 200 })) }; where.set(c.id, w); appendLine(WHERE, w); }
  // A second try with other pages was tested on outcomes that were known: three of the four it settled were wrong. So there is none.
  // Reading more of each page, tables, news headlines and a slow third reading were tried on known outcomes as well. The
  // first three found next to nothing, and the last was wrong in three of twelve.
  const items = await evidence(c, where.get(c.id)), r = await judge(c, items);
  if (!r.verdict && r.why !== 'nothing found') appendLine(DISPUTED, { id: c.id, claim: c.claim, said: c.said, deadline: c.deadline, readings: [r.local, r.fast], why: r.why, evidence: items });
  return { id: c.id, person: c.person, claim: c.claim, deadline: c.deadline, ...r };
}

if (process.argv[1]?.endsWith('5-settle.mjs')) {
  const done = byId(SETTLED), where = byId(WHERE), limit = Number(arg('--limit', '0')) || Infinity, until = Date.now() + Number(arg('--hours', '999')) * 36e5;
  const some = arg('--ids') ? new Set(readJson(at(arg('--ids')))) : null;
  const todo = [...byId(work('accepted.jsonl')).values()].filter((c) => !c.out && done.get(c.id)?.claim !== c.claim && (!some || some.has(c.id))).slice(0, limit);
  log(`${todo.length} to settle`);
  let got = 0;
  // Three at a time: while one waits for the model, the others wait for pages.
  const n = await each(todo, until, async (c) => { const r = await settle(c, where); appendLine(SETTLED, r); if (r.verdict) got++; }, { tell: 'looked up', wide: 3 });
  appendLine(work('spent.jsonl'), { on: new Date().toISOString(), step: 'settle', tokens: usage.decideTokens });
  log(`done: ${n}, ${got} settled`);
}
