// Judge: find out what happened, then have two different models decide, each without seeing the other's answer
// or who made the prediction. If they agree, that stands. If not, both look again with more evidence. What is
// still split goes to work/queue.json for a person or a stronger model, whose decisions live in data/review.json.
//   node scripts/pipeline/5-judge.mjs [--only a,b] [--limit 100] [--workers 3]
// Writes work/judged.jsonl. Restarting continues where it stopped.
import fs from 'node:fs';
import { TODAY } from './config.mjs';
import { decide, local } from './lib/models.mjs';
import { verdictProblem } from './lib/rules.mjs';
import { barred, gather } from './lib/evidence.mjs';
import { appendLine, arg, at, byId, log, pool, readJson, work, writeJson } from './lib/util.mjs';
import { MERGED } from './4-merge.mjs';

export const JUDGED = work('judged.jsonl');
const PROMPT = fs.readFileSync(at('scripts/pipeline/prompts/judge.md'), 'utf8');
export const VERDICT_TEXT = {
  right: 'The evidence shows it happened as the claim says, on or before the deadline. What matters is when it happened, not when it was reported: a vote held on the deadline is in time even if the count or the news came later. A claim that something will not happen is right when the deadline passed without it.',
  close: 'The thing itself happened, but after the deadline (by no more than the time between said_on and deadline, and never more than a year), or a number was off by up to a quarter with the direction right, or one of two parts came true.',
  wrong: 'The deadline has passed and the evidence shows it had not happened, or the evidence shows the opposite happened.',
  not_yet: 'The deadline is after today and nothing in the evidence has settled it for good.',
  cannot_tell: 'The evidence does not show what happened. Polls, forecasts and plans are not proof.',
};
const SCHEMA = { type: 'object', properties: { verdict: { type: 'string', enum: Object.keys(VERDICT_TEXT) }, what_happened: { type: 'string' }, happened_on: { type: 'string' }, evidence: { type: 'integer' } }, required: ['verdict', 'what_happened', 'happened_on', 'evidence'] };

export async function judgeFast(c, evidence) {
  const state = { today: TODAY, claim: c.claim, said_on: c.said, deadline: c.deadline, evidence: evidence.map((e, i) => ({ number: i + 1, date: e.date, title: e.title, text: e.text })) };
  const a = await decide(state, { verdict: { type: 'choice', instructions: 'Using only `evidence`, did `claim` come true by `deadline`?', criteria: VERDICT_TEXT } });
  return { verdict: a.verdict.choice, p: a.verdict.probabilities[a.verdict.choice] };
}
export async function judgeLocal(c, evidence, model) {
  const items = evidence.map((e, i) => `[${i + 1}] ${e.date} ${e.title}\n${e.text}`).join('\n\n');
  return local(PROMPT, `TODAY: ${TODAY}\nSAID ON: ${c.said}\nDEADLINE: ${c.deadline}\nCLAIM: ${c.claim}\n\nEVIDENCE\n${items || '(nothing found)'}`, SCHEMA, { maxTokens: 300, ctx: 8192, ...(model ? { model } : {}) });
}
const asOpen = (v) => (v === 'not_yet' ? 'open' : v);

export async function judgeOne(c) {
  let evidence = await gather(c, TODAY);
  for (let round = 1; ; round++) {
    const [a, b] = await Promise.all([judgeFast(c, evidence), judgeLocal(c, evidence)]);
    const happenedOn = /^\d{4}-\d{2}-\d{2}$/.test(b.happened_on) ? b.happened_on : '';
    const cited = evidence[b.evidence - 1];
    const agree = a.verdict === b.verdict && a.p >= 0.45;
    const clash = agree && verdictProblem({ said: c.said, deadline: c.deadline, verdict: asOpen(b.verdict), happenedOn }, TODAY);
    const settled = agree && !clash && (b.verdict === 'not_yet' || (['right', 'close', 'wrong'].includes(b.verdict) && cited && b.what_happened));
    const row = { fast: a.verdict, fastP: a.p, local: b.verdict, what: b.what_happened, happenedOn, cited: cited ? { url: cited.url, title: cited.title, date: cited.date } : null, round, clash: clash || '' };
    if (settled) return { ...row, verdict: asOpen(b.verdict), by: 'two models' };
    // Both say it came late, and it came later than the rules allow.
    if (agree && b.verdict === 'close' && clash === 'too late to be close' && cited && b.what_happened) return { ...row, verdict: 'wrong', by: 'two models' };
    if (round === 2) return { ...row, verdict: null, by: '', evidence };
    const more = await gather(c, TODAY, true);
    evidence = [...evidence, ...more.filter((m) => !evidence.some((e) => e.url === m.url))].slice(0, 10);
  }
}

if (process.argv[1]?.endsWith('5-judge.mjs')) {
  const only = arg('--only').split(',').filter(Boolean);
  const done = byId(JUDGED);
  const all = readJson(MERGED, []);
  // A claim whose words or deadline changed since is judged again, and so is one settled by a page that may no longer decide.
  const judgedAsIs = (c) => { const j = done.get(c.id); return j?.claim === c.claim && j.deadline === c.deadline && !(j.cited && barred(j.cited.url)); };
  const todo = all.filter((c) => !judgedAsIs(c) && (!only.length || only.includes(c.person)));
  const limit = Number(arg('--limit', '0')) || todo.length;
  log(`${todo.length} to judge`);
  let n = 0, stop = false;
  await pool(todo.slice(0, limit), Number(arg('--workers', '3')), async (c) => {
    if (stop) return;
    try { appendLine(JUDGED, { id: c.id, person: c.person, claim: c.claim, deadline: c.deadline, ...(await judgeOne(c)) }); } catch (e) { log(c.id, e.message); if (e.status === 429 || e.limit) stop = true; }
    if (++n % 25 === 0) log(`${n}/${Math.min(limit, todo.length)}`);
  });
  const judged = byId(JUDGED);
  writeJson(work('queue.json'), all.filter((c) => judged.get(c.id) && !judged.get(c.id).verdict && judged.get(c.id).claim === c.claim).map((c) => ({ id: c.id, person: c.person, claim: c.claim, said: c.said, deadline: c.deadline, ...judged.get(c.id) })));
  const v = [...judged.values()];
  log(`${v.length} judged: ${v.filter((x) => x.verdict).length} agreed, ${v.filter((x) => !x.verdict).length} in the queue`);
}
