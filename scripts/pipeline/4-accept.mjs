// Accept: which finished cards may be shown under a real person's name with nobody correcting them.
//   A card is accepted if neither the second nor the third reading found anything against it. Weighing forty more
//   answers about each one was tried too: it dropped a sixth of the cards and no mistake that these two had let through.
//   A person's repeats of the same call are dropped, those already published included.
//   node scripts/pipeline/4-accept.mjs
// Writes work/accepted.jsonl: one line per card, `out` says why it was left out, or is empty.
import { byId, appendLine, at, log, readJson, work } from './lib/util.mjs';
import { decide, usage } from './lib/models.mjs';
import { passage } from './3-cards.mjs';
import { answersAList, betterQuote, onlyDaysOnThePage, overlap } from './lib/text.mjs';
import { sounded } from './lib/rules.mjs';

export const ACCEPTED = work('accepted.jsonl'), PROVED = work('proved.jsonl');
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const SAME = { same: 'Both would come true or fail together: the same event, the same side, the same or nearly the same date.', opposite: 'The same event and date, but they take opposite sides, so only one can be right.', different: 'Different events, different thresholds or clearly different dates.' };
/** Why a card is left out before the third reading, or ''. */
export function reason(x) {
  if (answersAList(x.sentence)) return 'answers a list by somebody else';
  if (x.test === 'loose') return 'loose';
  return x.fault === 'none' ? '' : `second reading: ${x.fault}`;
}
// The model is sparing with these two: among 131 marked cards nearly every good one scored under 0.01.
export const wasSettled = (a) => a.says_done >= 0.3 || a.announced >= 0.03;
/** What the third reading holds against it, or ''. */
export function objection(p) {
  if (p.place) return p.place === 'quoted' ? 'in a quoted block' : 'no longer on the page';
  if (p.tone_is === 'jest') return 'a joke';
  if (p.first_is === 'missing') return 'leaves out what it hangs on';
  if (wasSettled(p) || p.news_is === 'settled') return 'no longer a question that day';
  if (p.literal_is === 'off') return 'the words come apart from the meaning';
  return p.quote_is === 'does not' || /\?\W*$/.test(p.quote) ? 'the quote does not show it' : '';
}

if (process.argv[1]?.endsWith('4-accept.mjs')) {
  const checked = byId(work('checked.jsonl')), done = byId(ACCEPTED), proved = byId(PROVED), picks = byId(work('picks.jsonl'));
  const pairs = byId(work('pairs.jsonl')), published = readJson(at('public/data/predictions.json'), { predictions: [] }).predictions.map((r) => ({ id: r.id, person: r.person, claim: r.claim, deadline: r.by }));
  const kept = Map.groupBy([...published, ...[...done.values()].filter((r) => !r.out)], (r) => r.person);
  const count = {}, todo = [...checked.values()].filter((x) => !done.has(x.id)).sort((a, b) => a.said.localeCompare(b.said) || a.id.localeCompare(b.id));
  for (const x of todo) {
    let out = reason(x);
    if (!out && !proved.has(x.id)) continue; // not ready, so nothing is decided
    out ||= objection(proved.get(x.id));
    if (!out) {
      const mine = kept.get(x.person) ?? [];
      for (const k of mine.filter((k) => days(k.deadline, x.deadline) < 200 && overlap(k.claim, x.claim) >= 0.34).sort((a, b) => overlap(b.claim, x.claim) - overlap(a.claim, x.claim)).slice(0, 8)) {
        const id = `pair:${k.id}:${x.id}`;
        if (!pairs.has(id)) { const row = { id, a: await decide({ first: { claim: k.claim, by: k.deadline }, second: { claim: x.claim, by: x.deadline } }, { rel: { type: 'choice', instructions: 'How do these two predictions relate?', criteria: SAME } }) }; pairs.set(id, row); appendLine(work('pairs.jsonl'), row); }
        if (pairs.get(id).a.rel.choice === 'same') { out = `repeats ${k.id}`; break; }
      }
      if (!out) kept.set(x.person, [...mine, x]);
    }
    if (!out) { x.claim = onlyDaysOnThePage(x.claim, `${x.title} ${passage(picks.get(x.id))}`); x.quote = betterQuote(x.quote, proved.get(x.id).quote, x.claim, x.sentence); if (/\?\W*$/.test(x.quote)) out = 'the quote does not show it'; }
    const { a, speaker, mode, strength, condition, known, test, fault, better, unmended, ...row } = x;
    appendLine(ACCEPTED, { ...row, topic: a.topic, bold: a.bold, own_company: a.own_company >= 0.5, certainty: sounded(a.certainty, x.quote, x.sentence), out });
    const kind = out.split(':')[0].replace(/ [0-9a-f]{12}$/, '') || 'accepted';
    count[kind] = (count[kind] || 0) + 1;
  }
  if (usage.decideTokens) appendLine(work('spent.jsonl'), { on: new Date().toISOString(), step: 'accept', tokens: usage.decideTokens });
  log(`${todo.length} new: ${Object.entries(count).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing ready'}`);
}
