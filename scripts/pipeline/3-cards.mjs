// Cards: from picked sentences to predictions nobody has to correct.
//   1. The local model looks through the sentences twenty at a time and names the few worth reading.
//   2. The local model reads the sentence in its page and fills in a card: who speaks, what they are doing, any
//      "if", the words that set a date, whether it was still open, and only then the claim.
//   3. Code checks the card. The local model reads the page once more, says in its own words what was meant, mends the
//      claim and the date, and looks for a reason not to show it.
//   4. It sorts what is left by subject, by how bold it was that day and by how sure the person sounded.
//   5. For what is left, the local model speaks for the person: a joke, a missing "if", old news, words that come apart, a
//      quote that does not show it. Any one of them is enough to drop it.
//   6. Only what passes all of it is accepted, in 4-accept.mjs. Many real predictions are lost on the way: that is the price.
//   node scripts/pipeline/3-cards.mjs screen|ask|read|doubt|check|prove [--only a,b] [--limit 300] [--hours 8] [--enough 40] [--floor 0] [--maybe]
// Writes work/screen.jsonl, cards.jsonl, doubted.jsonl and checked.jsonl, one line per finished item. Restarting goes on from there.
import fs from 'node:fs';
import { PEOPLE } from './config.mjs';
import { MORE } from './people-more.mjs';
import { decide, local, thinking, usage } from './lib/models.mjs';
import { answersAList, mendQuote, norm, quoteInText, words, wholeQuote } from './lib/text.mjs';
import { statedPercent } from './lib/rules.mjs';
import { appendLine, arg, at, byId, each, flag, log, pool, readJson, readLines, work } from './lib/util.mjs';
import { chance, logit } from './lib/weigh.mjs';
import { sieve } from './lib/sieve.mjs';
import { standsIn } from './lib/quoted.mjs';
import { PROVED, reason, wasSettled } from './4-accept.mjs';
import { COUNTS, SORT } from './3-extract.mjs';
import { WORTH } from './2-gate.mjs';

export const PICKS = work('picks.jsonl'), ASKED = work('ask.jsonl'), CARDS = work('cards.jsonl'), CHECKED = work('checked.jsonl'), DOUBTED = work('doubted.jsonl');
const everyone = [...PEOPLE, ...MORE], nameOf = (id) => everyone.find((p) => p.id === id).name;
export const PROMPT = fs.readFileSync(at('scripts/pipeline/prompts/card.md'), 'utf8');
// Asked about every picked sentence, to decide what the local model reads first. On 170 sentences it had read, weighing
// these eight put four good ones in every five at the top, where one in four was good before.
const ask = (instructions) => ({ type: 'noul', instructions });
export const ASK = {
  call: ask('Is `sentence` a forecast by `person` about how something in public life will turn out, which could prove them wrong? No if it is about what `person` or their site will write, publish, update or do, a schedule or calendar, an account of the past, a description of how things are now, or a fact that follows from arithmetic or from rules already in force.'),
  open: WORTH.open, clear: WORTH.clear,
  test: ask('Will there be one public fact that shows whether it came true: who won, who ran or resigned, a number reached, a law passed, a thing launched, a war ended? No if it rests on words such as historic, severe, huge, better, collapse, or on what people will feel or say.'),
  passed_on: ask('Is `person` passing on what polls, markets, officials, companies, models or other people expect, plan or want, instead of saying what `person` expects?'),
  earlier: ask('Is `person` telling what they or somebody else said, thought or did at an earlier time?'),
  when: ask('Do `sentence`, `before`, `after` or `page_title` tie it to a date, a year, a length of time, or to an election, vote or nomination contest that was coming up on `said_on`?'),
  no_if: COUNTS.no_if,
};
const s = { type: 'string' }, one = (...e) => ({ type: 'string', enum: e });
const FIELDS = {
  speaker: one('person', 'other', 'unclear'), mode: one('forecast', 'reports', 'recalls', 'own_plan', 'scenario', 'wish', 'describes'), strength: one('firm', 'probable', 'possible'),
  condition: s, limit: s, known: one('open', 'arranged', 'happening'), test: one('clear', 'loose'), claim: s, deadline: s, quote: s, percent: { type: 'integer' },
};
export const DOUBT = fs.readFileSync(at('scripts/pipeline/prompts/doubt.md'), 'utf8');
export const DOUBTS = { type: 'object', properties: { meant: s, if_not: s, limit: s, open: s, lookup: s, better: s, last_day: s, fault: one('words', 'side', 'condition', 'known', 'vague', 'meaning', 'date', 'quote', 'none') }, required: ['meant', 'if_not', 'limit', 'open', 'lookup', 'better', 'last_day', 'fault'] };
// The third reading speaks for the person, one kind of unfairness at a time. Asked for everything at once, the second
// reading let a joke, a settled matter and a half-shown quote through: 8 of 42 in a fresh test.
export const PROVE = fs.readFileSync(at('scripts/pipeline/prompts/prove.md'), 'utf8');
export const PROOF = { type: 'object', properties: { tone: s, tone_is: one('earnest', 'jest'), first: s, first_is: one('nothing', 'missing'), news: s, news_is: one('open', 'settled'), literal: s, literal_is: one('sound', 'off'), fixed: s, quote: s, quote_is: one('shows it', 'does not') } };
PROOF.required = Object.keys(PROOF.properties);
// Whether it was already settled that day is asked apart, in two short questions. Asked within the long reading above,
// it caught none of eleven such mistakes.
export const ALREADY = {
  says_done: ask('In the words around the marked sentence, does the writer say that `claim` is already guaranteed, settled, over, decided, arranged or a formality?'),
  announced: ask('By `said_on`, had the thing in `claim` been officially announced, scheduled, promised by those who control it, or put into law, so that it only had to be carried out?'),
};
export async function prove(r, x) {
  const already = plain(await decide({ said_on: r.said, claim: x.claim, page_title: r.title, page: passage(r, { before: 500, after: 400, marks: true }) }, ALREADY));
  if (wasSettled(already)) return already;
  return { ...already, ...(await thinking(PROVE, `PERSON: ${nameOf(r.person)}\nSAID ON: ${r.said}\nPREDICTION: ${x.claim}\nLAST DAY: ${x.deadline}\nPAGE TITLE: ${r.title}\n\nPAGE\n${passage(r, { before: 2600, after: 1200, marks: true })}`, PROOF)) };
}
export const CARD = { type: 'object', properties: FIELDS, required: Object.keys(FIELDS) };

const docs = new Map();
/** The page around a sentence. `marks` puts the sentence between >>> and <<<. */
export function passage(r, { before = 2200, after = 900, marks = false } = {}) {
  if (!docs.has(r.person)) docs.set(r.person, new Map([...byId(work('docs', `${r.person}.jsonl`)), ...byId(work('archive', `${r.person}.jsonl`))].map(([id, d]) => [id, d.text])));
  const t = docs.get(r.person).get(r.doc) ?? '', i = t.indexOf(r.sentence.slice(0, 80)), end = i + r.sentence.length;
  if (i < 0) return marks ? `${r.before} >>> ${r.sentence} <<< ${r.after}` : `${r.before} ${r.sentence} ${r.after}`;
  return marks ? `${t.slice(Math.max(0, i - before), i)}>>> ${t.slice(i, end)} <<<${t.slice(end, end + after)}` : t.slice(Math.max(0, i - before), end + after);
}
// The dates a small model gets wrong are looked up for it.
const CONTESTS = [['2016-07-21', 'Republican nominee chosen'], ['2016-07-28', 'Democratic nominee chosen'], ['2016-11-08', 'election: president and Congress'], ['2018-11-06', 'election: Congress'], ['2020-08-20', 'Democratic nominee chosen'], ['2020-08-27', 'Republican nominee chosen'], ['2020-11-03', 'election: president and Congress'], ['2022-11-08', 'election: Congress'], ['2024-07-18', 'Republican nominee chosen'], ['2024-08-22', 'Democratic nominee chosen'], ['2024-11-05', 'election: president and Congress'], ['2026-11-03', 'election: Congress'], ['2028-08-31', 'both nominees chosen'], ['2028-11-07', 'election: president and Congress']];
const calendar = (said) => { const y = Number(said.slice(0, 4)), next = CONTESTS.filter(([d]) => d >= said).slice(0, 4); return `this year ends ${y}-12-31, next year ends ${y + 1}-12-31; next in US politics: ${next.map(([d, what]) => `${d} ${what}`).join(', ')}`; };
export const cardText = (r) => `PERSON: ${nameOf(r.person)}\nSAID ON: ${r.said}\nCALENDAR: ${calendar(r.said)}\nOWN PAGE: ${r.own ? 'yes' : 'no'}\nPAGE TITLE: ${r.title}\nADDRESS: ${r.url}\n\nPASSAGE (the marked words are between >>> and <<<)\n${passage(r, { marks: true })}`;

/** What code finds wrong with a card, or ''. A quote copied with a slip is mended first. */
export function cardProblem(x, r) {
  if (x.speaker !== 'person') return `speaker: ${x.speaker}`;
  if (answersAList(r.sentence)) return 'answers a list by somebody else';
  if (x.mode !== 'forecast') return `mode: ${x.mode}`;
  if (x.strength === 'possible') return 'only possible';
  // "Even if" says the opposite of a condition: it holds either way.
  if (x.condition.trim() && !/^even (?:if|though|when)\b/i.test(x.condition.trim())) return 'a condition';
  if (!x.limit.trim()) return 'no limit';
  if (x.known !== 'open') return x.known;
  // Of 132 cards the first reading called loose, the second let 3 through. Not worth nearly half of all second readings.
  if (x.test === 'loose') return 'loose';
  const text = passage(r);
  if (!quoteInText(x.quote, r.sentence)) { const q = mendQuote(x.quote, x.claim, r.sentence); if (!q) return 'quote not in the sentence'; x.quote = q; }
  x.quote = wholeQuote(x.quote, r.sentence);
  if (words(x.quote) > 14 || words(x.quote) < 4) return 'quote length';
  // "in 2024" is short but says enough; what matters is that it is there.
  const limit = norm(x.limit).replace(/^["'.\s]+|["'.,;:\s]+$/g, ''), page = norm(`${r.title} ${text}`);
  if (limit.length < 3 || !(page.includes(limit) || limit.split(/ ?\.\.\.? ?/).every((p) => p.length > 2 && page.includes(p)))) return 'limit not on the page';
  x.claim = plainly(x.claim);
  return dateProblem(x.deadline, r.said) || claimProblem(x.claim);
}
/** How sure they were is kept elsewhere, so the claim itself does not repeat it. */
const plainly = (claim) => claim.trim().replace(/ (?:will )?(?:probably|likely|almost certainly|definitely) /i, (m) => (/will/i.test(m) ? ' will ' : ' '));
const dateProblem = (day, said) => (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) ? 'no deadline' : day <= said ? 'deadline before it was said' : Date.parse(day) - Date.parse(said) > 12 * 365 * 864e5 ? 'too far away' : '');
const claimProblem = (claim) => (words(claim) < 5 || words(claim) > 28 ? 'claim length' : /\b(?:if|unless|could|may|might|probably|likely)\b/i.test(claim) ? 'claim hedges' : /["“”?]/.test(claim) ? 'claim quotes' : '');
/** The claim and the date as the second reading left them. `moved` is how many days the two readings are apart. */
export function mended(card, second, said) {
  const claim = plainly(second.better), better = !claimProblem(claim), day = !dateProblem(second.last_day, said);
  return { claim: better ? claim : card.claim, deadline: day ? second.last_day : card.deadline, moved: day ? Math.abs(Date.parse(second.last_day) - Date.parse(card.deadline)) / 864e5 : 0, unmended: better ? '' : claimProblem(claim) };
}
const STATE = (r) => ({ person: nameOf(r.person), said_on: r.said, page_title: r.title, page_written_by_person: r.own, before: r.before, sentence: r.sentence, after: r.after });
const plain = (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.noul ?? v.choice]));
/** How promising a sentence is, 0 to 1, from the answers to ASK. The weights are in data/rank.json. */
const RANK = readJson(at('data/rank.json'), null);
export const promise = (a) => (RANK ? chance(RANK, Object.fromEntries(Object.entries(a).map(([k, v]) => [k, logit(v)]))) : a.call * a.open * a.clear * a.test * a.when * a.no_if);
// The free way to choose what is read: the local model looks through twenty sentences at a time and names the few that
// hold a forecast with a date, four a second. On 1,485 sentences the paid questions had also been asked about, it named
// 192 and kept 31 of the 40 that ended up accepted.
export const SCREENED = work('screen.jsonl');
const SCREEN = fs.readFileSync(at('scripts/pipeline/prompts/screen.md'), 'utf8'), SCREEN_SIZE = 20;
const numbers = { type: 'array', items: { type: 'integer' } }, SORTED = { type: 'object', properties: { good: numbers, maybe: numbers }, required: ['good', 'maybe'] };
/** 2 for a sentence that looks right, 1 for one that misses a little, 0 for the rest. */
export async function screen(rows) {
  const a = await local(SCREEN, `PERSON: ${nameOf(rows[0].person)}\n\n${rows.map((r, i) => `${i + 1}. [${r.said}; ${r.title.slice(0, 90)}] …${r.before.slice(-160)} >>> ${r.sentence.slice(0, 420)} <<<`).join('\n\n')}`, SORTED, { maxTokens: 300 });
  return rows.map((r, i) => ({ id: r.id, person: r.person, l: a.good.includes(i + 1) ? 2 : a.maybe.includes(i + 1) ? 1 : 0 }));
}
// Below this, 2 of 131 sentences read ended up accepted; above it, one in ten of the worst batch and one in three of the best.
const WORTH_READING = 0.3, WORTH_A_TRY = 0.1;
// Dollars per sentence asked about, as measured.
const PER_SENTENCE = 0.000038;
/** How many predictions with a known outcome a person has, those already published included. */
export function settledFor() {
  const n = new Map(), known = ['right', 'close', 'wrong'], add = (r) => { if (known.includes(r.verdict)) n.set(r.person, (n.get(r.person) ?? 0) + 1); };
  readJson(at('public/data/predictions.json'), { predictions: [] }).predictions.forEach(add);
  byId(work('settled.jsonl')).forEach(add);
  return (id) => n.get(id) ?? 0;
}

/** Best first by the free filter, taking the years in turn, without those it thinks hopeless. */
export function bestFirst(rows, score, floor = 0.08) {
  const years = [...Map.groupBy(rows.map((r) => ({ r, z: score(r) })).filter((x) => x.z >= floor), (x) => x.r.said.slice(0, 4)).values()], out = [];
  for (const y of years) y.sort((a, b) => b.z - a.z);
  for (let i = 0; years.some((y) => i < y.length); i++) out.push(...years.filter((y) => i < y.length).map((y) => y[i]).sort((a, b) => b.z - a.z));
  return out.map((x) => x.r);
}

if (process.argv[1]?.endsWith('3-cards.mjs')) {
  const step = process.argv[2], only = arg('--only').split(',').filter(Boolean), limit = Number(arg('--limit', '0')) || Infinity, enough = Number(arg('--enough', '0')) || Infinity, until = Date.now() + Number(arg('--hours', '999')) * 36e5;
  const picks = readLines(PICKS).filter((r) => !only.length || only.includes(r.person)), byPick = new Map(picks.map((r) => [r.id, r]));
  const save = (file, row) => appendLine(file, row);
  let n = 0;
  if (step === 'screen') {
    // A person's best sentences first, and only for people who lack settled predictions and have few left to read.
    const seen = byId(SCREENED), asked = byId(ASKED), read = byId(CARDS), ahead = Number(arg('--ahead', '0')) || Infinity, has = settledFor(), score = sieve(promise);
    const waiting = Map.groupBy([...seen.values()].filter((r) => r.l === 2 && !read.has(r.id)), (r) => r.person);
    const lists = [...Map.groupBy(picks.filter((r) => !seen.has(r.id) && !asked.has(r.id)), (r) => r.person)].filter(([id]) => has(id) < enough && (waiting.get(id)?.length ?? 0) < ahead).map(([, g]) => bestFirst(g, score, Number(arg('--floor', '0.08'))).slice(0, Math.min(ahead * 10, limit)));
    const groups = lists.flatMap((g) => Array.from({ length: Math.ceil(g.length / SCREEN_SIZE) }, (_, i) => ({ id: g[i * SCREEN_SIZE].id, rows: g.slice(i * SCREEN_SIZE, (i + 1) * SCREEN_SIZE) })));
    log(`${lists.flat().length} sentences to look through, for ${lists.length} people`);
    let good = 0;
    await each(groups, until, async ({ rows }) => { for (const row of await screen(rows)) { save(SCREENED, row); good += row.l === 2; } }, { tell: `groups of ${SCREEN_SIZE}` });
    log(`${good} worth reading`);
  } else if (step === 'ask') {
    // Only about the sentences the screen named, one in ten, so it costs next to nothing. It more than doubles what
    // reading yields: of 38 named sentences it thought least of, none was accepted; of the 102 it liked, 31 were.
    const done = byId(ASKED), seen = byId(SCREENED), most = Math.floor(Number(arg('--dollars', '999')) / PER_SENTENCE);
    const todo = picks.filter((r) => seen.get(r.id)?.l === 2 && !done.has(r.id)).slice(0, Math.min(limit, Math.max(0, most)));
    log(`${todo.length} sentences to ask about`);
    await pool(todo, 24, async (r) => {
      try { save(ASKED, { id: r.id, person: r.person, a: plain(await decide(STATE(r), ASK)) }); } catch (e) { log(r.id, e.message.slice(0, 160)); }
      if (++n % 1000 === 0) log(`${n}/${todo.length}, ${usage.decideTokens} tokens`);
    });
    appendLine(work('spent.jsonl'), { on: new Date().toISOString(), step, tokens: usage.decideTokens });
    log(`asked ${n}, ${usage.decideTokens} tokens`);
  } else if (step === 'read') {
    const done = byId(CARDS), asked = byId(ASKED), seen = byId(SCREENED);
    // Named by the screen and not thought hopeless by the questions, or liked by the questions alone.
    // Those named but not asked about yet come last.
    // With --maybe also those the screen was not sure of.
    const named = (r) => seen.get(r.id)?.l >= (flag('--maybe') ? 1 : 2), score = sieve(promise);
    const good = picks.filter((r) => asked.has(r.id) || named(r)).map((r) => ({ ...r, p: asked.has(r.id) ? promise(asked.get(r.id).a) : WORTH_A_TRY })).filter((r) => r.p >= (named(r) ? WORTH_A_TRY : WORTH_READING));
    // Everyone gets their turn, those with the fewest settled predictions first: the most promising unread sentence
    // of each, round after round. Whoever has enough is left alone.
    const has = settledFor();
    const lists = [...Map.groupBy(good.filter((r) => !done.has(r.id) && has(r.person) < enough), (r) => r.person).values()].map((g) => g.map((r) => ({ ...r, s: score(r) })).sort((a, b) => b.p - a.p || b.s - a.s)).sort((a, b) => has(a[0].person) - has(b[0].person)), order = [];
    for (let i = 0; lists.some((g) => i < g.length); i++) for (const g of lists) if (g[i]) order.push(g[i]);
    const some = arg('--ids') ? new Set(readJson(at(arg('--ids')))) : null, todo = order.filter((x) => !some || some.has(x.id)).slice(0, limit);
    log(`${good.length} hold up, ${order.length} still to read, ${todo.length} now`);
    await each(todo, until, async (r) => {
      const place = await standsIn(r);
      if (place === 'quoted' || place === 'gone') return save(CARDS, { id: r.id, person: r.person, p: r.p, why: place === 'quoted' ? 'in a quoted block' : 'no longer on the page' });
      const card = await thinking(PROMPT, cardText(r), CARD), why = cardProblem(card, r);
      save(CARDS, { id: r.id, person: r.person, p: r.p, why, card });
    }, { tell: 'read' });
  } else if (step === 'doubt') {
    const done = byId(DOUBTED), todo = [...byId(CARDS).values()].filter((c) => !c.why && !done.has(c.id) && byPick.has(c.id)).slice(0, limit);
    log(`${todo.length} to read once more`);
    await each(todo, until, async ({ id, card }) => {
      const r = byPick.get(id);
      save(DOUBTED, { id, person: r.person, ...(await thinking(DOUBT, `PERSON: ${nameOf(r.person)}\nSAID ON: ${r.said}\nCLAIM: ${card.claim}\nDEADLINE: ${card.deadline}\nQUOTE: ${card.quote}\nPAGE TITLE: ${r.title}\nWRITTEN BY PERSON: ${r.own ? 'yes' : 'no'}\n\nPAGE\n${passage(r, { before: 2600, after: 1200, marks: true })}`, DOUBTS)) });
    }, { tell: 'read again' });
  } else if (step === 'check') {
    const done = byId(CHECKED), cards = byId(CARDS), todo = [...byId(DOUBTED).values()].filter((d) => !done.has(d.id) && byPick.has(d.id) && cards.has(d.id));
    log(`${todo.length} to put together`);
    await each(todo, until, async (second) => {
      const { id } = second, r = byPick.get(id), { card } = cards.get(id), text = passage(r, { before: 1800, after: 700 }), now = mended(card, second, r.said);
      const a = second.fault === 'none' ? plain(await decide({ ...STATE(r), passage: text, quote: card.quote, claim: now.claim, deadline: now.deadline }, SORT)) : {};
      save(CHECKED, { id, person: r.person, said: r.said, url: r.url, title: r.title, own: r.own, sentence: r.sentence, ...card, ...now, first: card.claim, fault: second.fault, percent: statedPercent(card.percent, text, now.claim), a });
    }, { tell: 'put together' });
    appendLine(work('spent.jsonl'), { on: new Date().toISOString(), step, tokens: usage.decideTokens });
    log(`checked ${todo.length}, ${usage.decideTokens} tokens`);
  } else if (step === 'prove') {
    const done = byId(PROVED), todo = [...byId(CHECKED).values()].filter((x) => !done.has(x.id) && byPick.has(x.id) && !reason(x));
    log(`${todo.length} to read for the last time`);
    await each(todo, until, async (x) => { const r = byPick.get(x.id), place = await standsIn(r); save(PROVED, { id: x.id, person: x.person, claim: x.claim, ...(['quoted', 'gone'].includes(place) ? { place } : await prove(r, x)) }); }, { tell: 'proved' });
    appendLine(work('spent.jsonl'), { on: new Date().toISOString(), step, tokens: usage.decideTokens });
  } else { console.error('usage: 3-cards.mjs screen|ask|read|doubt|check|prove'); process.exit(2); }
}
