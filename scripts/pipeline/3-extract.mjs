// Extract: turn sentences that passed the gate into predictions.
//   1. A decision model reads each sentence again, more strictly: their own words, a side taken, no "if", serious;
//      and sorts it by how sure they sounded, by subject, and by how bold it was that day.
//   2. The local model writes the claim, the quote and the deadline. Nothing else is asked of it.
//   3. Code checks the quote and the dates. The decision model checks the claim says what the words say.
//   node scripts/pipeline/3-extract.mjs [--only a,b] [--limit 200] [--workers 1]
// Writes work/read.jsonl (step 1) and work/extract.jsonl. Restarting continues where it stopped.
import fs from 'node:fs';
import { BLOCKED, PEOPLE } from './config.mjs';
import { decide, local, usage } from './lib/models.mjs';
import { BOLDNESS, problem, statedPercent } from './lib/rules.mjs';
import { appendLine, arg, at, byId, domain, log, pool, work } from './lib/util.mjs';
import { mendQuote, norm, sameWords } from './lib/text.mjs';
import { GATE, GATE_AT, passes } from './2-gate.mjs';

export const EXTRACT = work('extract.jsonl'), READ = work('read.jsonl');
const PROMPT = fs.readFileSync(at('scripts/pipeline/prompts/extract.md'), 'utf8');
const nouls = (o) => Object.fromEntries(Object.entries(o).map(([k, instructions]) => [k, { type: 'noul', instructions }]));

export const COUNTS = nouls({
  own_words: 'Are the words in `sentence` that make the prediction the words of `person`, because they wrote the page, are the one speaking at this line, or are quoted word for word inside quotation marks? No if a reporter, an editor, a headline or a summary is describing what they said, if someone else is speaking, or if `person` is only passing on what others expect.',
  side: 'Does `person` commit to it happening, or to it not happening? No for could, might, may, possible, a risk, a question, or "it would not surprise me".',
  no_if: 'Does it stand without an "if"? No if it only holds when something else, not yet known on `said_on`, happens first, or if it only imagines something, such as an election held today.',
  serious: 'Is `person` seriously saying this will happen, rather than joking, being sarcastic, exaggerating for effect, wishing, or urging someone to do it?',
  one_outcome: 'Does `sentence`, read with `before` and `after`, name one definite outcome that a stranger could look up later and answer yes or no: a winner, a number, a law passed, a price reached, a thing happening or not? No for moods, blame, decline, chaos, "will struggle", "will be worse", what people will say or feel.',
  last_day: 'Can the last day on which it could come true be worked out, because `sentence`, `before` or `after` gives a date, a year, a length of time, or an event with a known date such as an election?',
  future: 'On `said_on`, was it still ahead and not yet decided or officially scheduled?',
});
const choice = (instructions, criteria) => ({ type: 'choice', instructions, criteria });
export const SORT = {
  certainty: choice('How sure does `person` sound in `sentence`?', { certain: 'No doubt left: will, going to, guaranteed, no way, never, definitely.', likely: 'Expects it, with some room: probably, I expect, should, most likely.', leaning: 'Only a slight lean: I think maybe, a slight edge, more likely than not.' }),
  topic: choice('Which subject is the prediction in `sentence` about?', { elections: 'Who wins or runs in votes and nominations, turnout, seats.', politics: 'Congress, courts, presidents, government, investigations, law.', economy: 'Growth, inflation, jobs, interest rates, markets, prices, share prices, sales.', technology: 'What technology, products, AI, science or space flight will do.', world: 'Wars, other countries, foreign policy, trade between countries.', society: 'Health, crime, education, culture, media, sport.' }),
  bold: choice('On `said_on`, how did the prediction in `sentence` compare with what most well-informed people expected? Judge it as of that day, never by what happened later.', { safe: 'Most of them expected the same.', split: 'Opinion was divided.', bold: 'Most of them expected otherwise.' }),
  own_company: { type: 'noul', instructions: 'Is it about what a company run by `person` will make, sell, launch or achieve?' },
};
// How sure the decision model must be on each point. Whose words they are is strict; the rest is looked at again
// once the claim is written, so a doubtful one goes through.
export const COUNTS_AT = { own_words: 0.5, side: 0.33, no_if: 0.3, serious: 0.4, one_outcome: 0.4, last_day: 0.45, future: 0.38 };
// Below this, about one in ten turned out to be a prediction with a date.
const promise = ({ checks: { one_outcome, last_day, side } }) => Math.max(one_outcome * last_day * side / 0.2, one_outcome * last_day / 0.36);
// "My guess is" takes a side, though it sounds as if it does not.
const BET = /\b(?:my|best) (?:guess|bet|gut|prediction)\b|\bI(?:['’]d| would) bet\b/i;
export const failing = (checks, sentence = '') => Object.keys(COUNTS_AT).find((k) => checks[k] < COUNTS_AT[k] && !(k === 'side' && BET.test(sentence))) || '';
const PROBLEMS = ['no_date', 'vague', 'no_side', 'conditional', 'not_theirs', 'already_known'];
const text = { type: 'string' };
// Either one word saying why there is nothing to write down, or the whole prediction.
const WHOLE = (problem) => ({ type: 'object', properties: { problem: { type: 'string', enum: [problem] }, claim: text, quote: text, deadline: text, percent: { type: 'integer' }, lookup: text }, required: ['problem', 'claim', 'quote', 'deadline', 'percent', 'lookup'], additionalProperties: false });
const SCHEMA = { anyOf: [{ type: 'object', properties: { problem: { type: 'string', enum: PROBLEMS } }, required: ['problem'], additionalProperties: false }, WHOLE('')] };
export const CHECKS = nouls({
  same: '`claim` is what must turn out true for `person` to have been right. Does it name the outcome `person` predicts in `sentence`: the same people or things, the same direction, the same numbers, the same year? It is written without who said it and without how sure they were, and names and years are filled in from `before`, `after`, `page_title` and `said_on`; none of that counts as a difference.',
  wrong: 'Does `claim` get something wrong about what `person` predicts in `sentence`: another year, another person, the opposite direction, another number, or a prediction they did not make?',
  specific: 'Could two strangers, reading only `claim` and `deadline`, later look it up and agree on whether it came true?',
  date_fits: 'Is `deadline` the right last day for this prediction, given `sentence`, `before` and `said_on`?',
});
// Loose on purpose: the list is read once more before anything is judged, and a good claim lost here is lost for good.
const FINE = { same: (p) => p >= 0.68, wrong: (p) => p < 0.8, specific: (p) => p >= 0.5, date_fits: (p) => p >= 0.45 };
/** The first check a written prediction fails, or ''. */
export const checkFailed = (checks) => Object.keys(FINE).find((k) => !FINE[k](checks[k])) || '';

const nameOf = (id) => PEOPLE.find((p) => p.id === id).name;
const state = (r) => ({ person: nameOf(r.person), said_on: r.said, page_title: r.title, page_written_by_person: r.own, speaker_label: r.speaker || undefined, before: r.before, sentence: r.sentence, after: r.after });
// The dates a small model gets wrong are worked out for it.
const VOTES = [['2016-11-08', 'president and Congress'], ['2018-11-06', 'Congress'], ['2020-11-03', 'president and Congress'], ['2022-11-08', 'Congress'], ['2024-11-05', 'president and Congress'], ['2026-11-03', 'Congress'], ['2028-11-07', 'president and Congress']];
const calendar = (said) => { const y = Number(said.slice(0, 4)), next = VOTES.filter(([d]) => d >= said); return `this year ends ${y}-12-31, next year ends ${y + 1}-12-31, next US general election ${next[0].join(' (')})${next[0][1] === 'Congress' ? `, next presidential election ${next[1][0]}` : ''}`; };
export const userText = (r) => `PERSON: ${nameOf(r.person)}\nSAID ON: ${r.said}\nCALENDAR: ${calendar(r.said)}\nPAGE: ${r.title}\n\nBEFORE: ${r.before}\n\nSENTENCE: ${r.sentence}\n\nAFTER: ${r.after}`;

/** Pages often repeat each other. The same sentence by the same person is read once, from the earliest page. */
export function readable(gate) {
  const first = new Map();
  for (const g of [...gate].sort((a, b) => a.said.localeCompare(b.said))) {
    if (passes(g) < GATE_AT || BLOCKED.some((b) => domain(g.url).endsWith(b))) continue;
    const key = `${g.person}:${norm(g.sentence).replace(/[^a-z0-9]/g, '').slice(0, 90)}`;
    if (!first.has(key)) first.set(key, g);
  }
  return [...first.values()];
}

export async function readOne(r) {
  const a = await decide(state(r), { ...COUNTS, ...SORT });
  const checks = Object.fromEntries(Object.keys(COUNTS).map((k) => [k, a[k].noul]));
  return { checks, certainty: a.certainty.choice, topic: a.topic.choice, bold: BOLDNESS.includes(a.bold.choice) ? a.bold.choice : null, boldP: a.bold.probabilities[a.bold.choice], own_company: a.own_company.noul >= 0.5 };
}

// What to say when the first answer failed. A second answer has to be a whole prediction; the checks decide if it holds.
const TRY_AGAIN = {
  same: 'A check found that your claim does not say what the sentence says. Read who and which year it is about again: SAID ON is the day it was said.',
  wrong: 'A check found something wrong in your claim: the year, the person, the direction or a number. Read again: SAID ON is the day it was said.',
  specific: 'A stranger could not look your claim up. Name the exact thing, place, number and year, if the page gives them.',
  date_fits: 'Your deadline does not fit. Work it out again from SAID ON, CALENDAR and the lines around the sentence.',
  no_date: 'There may be a last day after all: a year, a length of time, or an event with a known date in the sentence, the lines around it or the page title.',
  vague: 'There may be an outcome to look up after all: who wins, what happens or does not, a number.',
  no_side: 'They may take a side after all. Write down what they expect.',
  quote: 'Your quote was not copied word for word from SENTENCE, or was not 4 to 14 words long. Copy one unbroken run of words.',
};
/** What code finds wrong with a written prediction, after mending a quote that was copied with a slip. */
export function mend(x, r) {
  const page = { said: r.said, sentence: `${r.before} ${r.sentence} ${r.after}` };
  let bad = problem(x, page);
  if (/quote/.test(bad ?? '')) { const q = mendQuote(x.quote, x.claim, page.sentence); if (q) { x.quote = q; bad = problem(x, page); } }
  return bad;
}
async function attempt(r, sorted, last) {
  const again = last && `\n\nYOUR LAST ANSWER: ${last.claim ? `${last.claim} (by ${last.deadline}), quote "${last.quote}"` : last.why}\n${TRY_AGAIN[last.fix]} Write the whole prediction now.`;
  const x = { ...(await local(PROMPT, userText(r) + (again || ''), last ? WHOLE('') : SCHEMA, { maxTokens: 300 })), certainty: sorted.certainty, topic: sorted.topic, bold: sorted.bold, boldP: sorted.boldP, own_company: sorted.own_company };
  if (x.problem) return { counts: false, why: x.problem, fix: x.problem };
  x.percent = statedPercent(x.percent, `${r.before} ${r.sentence} ${r.after}`);
  const bad = mend(x, r);
  if (bad) return { ...x, counts: false, why: bad, fix: /quote/.test(bad) ? 'quote' : /deadline|date/.test(bad) ? 'date_fits' : /claim/.test(bad) ? 'same' : '' };
  return { ...x, ...(await check(r, x)) };
}
/** Asks the decision model whether a written prediction says what the page says. */
export async function check(r, x) {
  const a = await decide({ ...state(r), claim: x.claim, deadline: x.deadline }, CHECKS);
  const checks = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.noul])), fix = checkFailed(checks);
  return { checks, counts: !fix, why: fix && `check: ${fix}`, fix };
}
/** One sentence, with one more try when a check says what was wrong with the first. */
export async function writeOne(r, sorted) {
  const one = await attempt(r, sorted);
  const { fix, ...x } = TRY_AGAIN[one.fix] ? { ...(await attempt(r, sorted, one)), first: one.why, tries: 2 } : one;
  return x;
}

/** Reports of one statement, days apart, are one group, earliest first. */
export function groups(rows) {
  const out = [];
  for (const r of [...rows].sort((a, b) => a.said.localeCompare(b.said))) {
    const g = out.findLast((x) => x[0].person === r.person && Date.parse(r.said) - Date.parse(x[0].said) < 45 * 86400000 && x.some((y) => sameWords(y.sentence, r.sentence)));
    if (g) g.push(r); else out.push([r]);
  }
  return out;
}

if (process.argv[1]?.endsWith('3-extract.mjs')) {
  const only = arg('--only').split(',').filter(Boolean);
  const rows = readable(byId(GATE).values()).filter((g) => !only.length || only.includes(g.person));
  const read = byId(READ), done = byId(EXTRACT);
  const unread = rows.filter((r) => !read.has(r.id));
  log(`${rows.length} sentences, ${unread.length} still to read`);
  await pool(unread, 32, async (r) => { const x = { id: r.id, person: r.person, ...(await readOne(r)) }; read.set(r.id, x); appendLine(READ, x); });
  const passed = rows.filter((r) => !failing(read.get(r.id).checks, r.sentence));
  const best = (g) => Math.max(...g.map((r) => promise(read.get(r.id))));
  const all = groups(passed), worth = all.filter((g) => best(g) >= 1);
  const settled = (g) => g.some((r) => done.get(r.id)?.counts) || g.slice(0, 3).every((r) => done.has(r.id));
  const todo = worth.filter((g) => !settled(g)).sort((a, b) => best(b) - best(a));
  const limit = Number(arg('--limit', '0')) || todo.length;
  log(`${passed.length} hold up, ${all.length} without copies, ${worth.length} worth writing down, ${todo.length} still to do`);
  let n = 0, kept = 0;
  await pool(todo.slice(0, limit), Number(arg('--workers', '1')), async (g) => {
    for (const r of g.slice(0, 3).filter((r) => !done.has(r.id))) {
      try {
        const x = await writeOne(r, read.get(r.id));
        appendLine(EXTRACT, { id: r.id, person: r.person, said: r.said, url: r.url, title: r.title, own: r.own, sentence: r.sentence, copies: g.length - 1, ...x });
        if (x.counts) { kept++; break; }
      } catch (e) { log(r.id, e.message.slice(0, 160)); }
    }
    if (++n % 50 === 0) log(`${n} written down, ${kept} count`);
  });
  log(`done: ${n}, ${kept} count; ${usage.localCalls} local calls, ${usage.decideTokens} tokens to the decision model`);
}
