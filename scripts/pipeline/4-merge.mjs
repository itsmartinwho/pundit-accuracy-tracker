// Merge: take a last look at each claim beside its page, drop a person's repeats of the same claim, read each one that
// is left again with much more of its page, and tie claims to the questions several people answered.
//   node scripts/pipeline/4-merge.mjs
// Writes work/merged.json, and work/doubts.json: what is left out until data/review.json says keep, drop or how to
// reword it. Decisions of the model are cached in work/pairs.jsonl.
import fs from 'node:fs';
import { BLOCKED, PEOPLE, SHARED } from './config.mjs';
import { decide, local } from './lib/models.mjs';
import { appendLine, at, byId, domain, hash, log, pool, readJson, work, writeJson } from './lib/util.mjs';
import { overlap, quoteInText, wholeQuote } from './lib/text.mjs';
import { names, signedBy } from './lib/byline.mjs';
import { sounded, statedPercent } from './lib/rules.mjs';
import { EXTRACT } from './3-extract.mjs';
import { GATE } from './2-gate.mjs';

export const MERGED = work('merged.json');
const PAIRS = work('pairs.jsonl');
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
// Asked with the finished claim in hand, which makes both easier to see than before it was written.
export const LAST_LOOK = {
  held: { type: 'noul', instructions: 'Is `claim` what `person` themself expected on `said_on`? No if they are recalling what they or others once thought, describing what someone else expects or fears, reading out or quoting another person, or listing one of several possible outcomes.' },
  unsure: { type: 'noul', instructions: 'On `said_on`, could an informed person reasonably have doubted that `claim` would come true? No if it was already officially arranged, was routine, or was only restating what was already happening.' },
  a_call: { type: 'noul', instructions: 'Is `claim` a prediction about how something in public life turns out, which `person` could be right or wrong about? No if it is about their own plans, writing, show, appearances or purchases, a programme schedule, an account of the past, or a description of how things already are.' },
  iffy: { type: 'noul', instructions: 'Does what `person` says only hold if something else happens first, so that they would not be wrong when that does not happen?' },
  limit: { type: 'noul', instructions: 'Is `deadline` a limit that `person` set, by naming a date, a period or an event such as an election, in `sentence`, `before`, `after` or `page_title`? No if they set no limit and the date was only filled in.' },
};
// Asked again with a page's worth of text around the sentence, where a wrong name or a wrong speaker shows.
export const WIDE_LOOK = {
  names: { type: 'noul', instructions: '`claim` names people, places, offices, bodies (House or Senate, which country, which company) and numbers. Read `passage` and `page_title`. Does the passage show that each of them is what `person` meant in `sentence`? No if any of them is a guess, or the passage points to another one, such as the Senate where the claim says the House.' },
  voice: { type: 'noul', instructions: 'Is `sentence` said or written by `person` themself, in their own words? No if it stands in a comment left under the article by someone else, is spoken by a host or guest, or is a reporter\'s description of what `person` thinks without quoting them.' },
  deadline: { type: 'noul', instructions: 'Is `deadline` the last day on which `claim` could still come true in the way `person` meant it, worked out from `sentence`, `passage` and `said_on`? A day or two either way is fine. No if it is weeks too early or too late, or ends before the event it depends on is over.' },
  whole: { type: 'noul', instructions: 'Read by itself, does `quote` point the same way as `claim`? No if words left out of the quote, such as "I don\'t think", turn it round, or if the quote is about something else.' },
};
const doubt = (a) => (a.voice.noul < 0.55 ? 'whose words' : a.whole.noul < 0.55 ? 'quote' : a.names.noul < 0.42 ? 'names' : a.deadline.noul < 0.45 ? 'deadline' : '');
// A last search for the faults a random check still found after all that: a co-host's words under the wrong name, a
// softened sentence cut to a firm one, a scenario told as a story, a copy of an old text with a new date.
// Each question has the answer from which a claim is held back. The limits were set on 183 claims that had been read
// beside their page, so that they catch most real faults and stop about one good claim in four, which is then read.
const FAULTS = {
  other: { from: 0.3, why: 'someone else speaking', instructions: 'The speaker names in `passage` were filled in by a machine and are often wrong. Judge by what is said instead: how the speakers address each other, their age, job and experience. Does anything in `passage` suggest that `quote` was spoken by somebody other than `person`, such as a co-host, a host or a guest?' },
  date: { from: 0.5, why: 'said on another day', instructions: 'Read the events and dates mentioned in `passage`. Do they show that `person` said this at least a week before or after `said_on`, for example because the page is a later copy of an older text or gives a recording date?' },
  softer: { from: 0.6, why: 'softer than that', instructions: 'Compare `claim` with the full sentence that `quote` is cut from. Is what `person` really said weaker or narrower than `claim`: "on the verge of", "the polling suggests", "may", "I hope", "could", or only true under a condition?' },
  story: { from: 0.3, why: 'a story', instructions: 'Is `person` here telling a scenario, describing what someone else plans or wants, or explaining what others expect, instead of saying what `person` expects to happen?' },
  headline: { from: 0.45, why: 'only the headline', instructions: 'Is the only place that makes it a prediction by `person` a headline or a reporter\'s sentence, while the words quoted from `person` are vaguer?' },
  condition: { from: 0.5, why: 'only if', instructions: 'Read all of `passage`. Does `person` say `claim` only for the case that something else happens, continues or fails to happen ("if", "unless", "as long as", "on the current path", "for ignoring this"), and does `claim` leave that out?' },
  reported: { from: 0.3, why: 'a report of what others expect', instructions: 'Is the sentence behind `quote` a report of what polls, markets, models, experts or other people currently show or expect, or a summary of an episode, and not a forecast `person` makes?' },
  after: { from: 0.5, why: 'the page came later', instructions: 'Does `passage` or `page_title` show that the page was made after the outcome was known, or that it keeps score of predictions, for example with a verdict, "missed" or "came true"?' },
  spun: { from: 0.7, why: 'words swapped by a machine', instructions: 'Does `passage` read like a copy of an article whose words were swapped by a machine, with odd synonyms or broken phrases in place of the usual ones?' },
  settled: { below: 0.4, why: 'too loose to check', instructions: 'Would two careful strangers who look up what happened agree on whether `claim` came true? No if it rests on words such as huge, shock, historic, collapse, better or a mood, without saying how much or what exactly.' },
  day: { below: 0.3, why: 'the date', instructions: 'Is `deadline` the last day on which `claim` could still come true, going by the words in `passage` and `said_on`? "Before December" ends on 30 November. "This decade" ends in 2029. An election ends on election day. Being off by more than two weeks is a no.' },
  fair: { below: 0.3, why: 'the quote', instructions: 'Shown alone under `claim`, does `quote` give a fair picture of what `person` said? No if the words just before or after it that were cut off, such as "probably", "at a minimum", "I hope", "as long as" or "currently", change its strength or meaning.' },
  same: { below: 0.5, why: 'not quite what they said', instructions: 'Put `claim` beside everything `person` says in `passage`. Would `person` agree that this is what they predicted, with the same event, direction, number, strength and date, and nothing important left out?' },
};
export const FAULT_QUESTIONS = Object.fromEntries(Object.entries(FAULTS).map(([k, { instructions }]) => [k, { type: 'noul', instructions }]));
const fault = (a) => Object.entries(FAULTS).filter(([k, f]) => (f.from ? a[k].noul >= f.from : a[k].noul < f.below)).map(([, f]) => f.why).join(', ');
// Last, the local model says in its own words who speaks, what they meant and until when. It takes about ten seconds each.
const READ = fs.readFileSync(at('scripts/pipeline/prompts/read.md'), 'utf8');
const READ_SCHEMA = { type: 'object', properties: { speaker: { type: 'string' }, meant: { type: 'string' }, year: { type: 'string' }, last_day: { type: 'string' }, depends_on: { type: 'string' }, differences: { type: 'string' }, problem: { type: 'string', enum: ['person', 'meaning', 'date', 'rules', 'none'] } }, required: ['speaker', 'meant', 'year', 'last_day', 'depends_on', 'differences', 'problem'] };
const misread = (a, deadline) => (a.problem !== 'none' ? `${a.problem}: ${a.differences}` : !/^\W*(?:nothing|none|no)\b/i.test(a.depends_on) ? `only if ${a.depends_on}` : days(a.last_day, deadline) > 15 ? `until ${a.last_day}` : '');
const ELECTION_DAYS = ['2016-11-08', '2018-11-06', '2020-11-03', '2022-11-08', '2024-11-05', '2026-11-03', '2028-11-07'];
// A claim about an election carries its own date, so nobody needs to name it. What someone says their own company
// will deliver looks a little like a plan and counts all the same.
const stands = (a, x) => a.held.noul >= 0.56 && a.unsure.noul >= 0.45 && a.a_call.noul >= (x.own_company ? 0.35 : 0.45) && a.iffy.noul < 0.72
  && (a.limit.noul >= 0.12 || ELECTION_DAYS.includes(x.deadline) || x.topic === 'elections') && !/\b(?:if|unless)\b/i.test(x.claim);
/** "Gary Marcus predicts that X" is about X. */
const plain = (claim, name) => { const c = claim.replace(new RegExp(`^${name} (?:predicts|guarantees|says|expects|believes)(?: that)? `), ''); return c[0].toUpperCase() + c.slice(1); };
/** Someone has looked at this one: it stays, as it was or as they reworded it. */
const decided = (h) => Boolean(h && (h.keep || h.claim || h.by || h.quote || h.source));
const SAME = { same: 'Both would come true or fail together: the same event, the same side, the same or nearly the same date.', opposite: 'The same event and date, but they take opposite sides, so only one can be right.', different: 'Different events, different thresholds or clearly different dates.' };

if (process.argv[1]?.endsWith('4-merge.mjs')) {
  const cache = byId(PAIRS);
  const ask = async (id, state, questions) => {
    if (!cache.has(id)) { const row = { id, a: await decide(state, questions) }; cache.set(id, row); appendLine(PAIRS, row); }
    return cache.get(id).a;
  };
  const gate = byId(GATE), rows = [];
  const counted = [...byId(EXTRACT).values()].filter((x) => x.counts);
  await pool(counted, 24, async (x) => {
    const g = gate.get(x.id);
    const a = await ask(hash(`look3:${x.id}:${x.claim}`), { person: PEOPLE.find((p) => p.id === x.person).name, said_on: x.said, page_title: x.title, page_written_by_person: x.own, before: g.before, sentence: x.sentence, after: g.after, claim: x.claim, deadline: x.deadline }, LAST_LOOK);
    if (stands(a, x)) rows.push({ ...x, claim: plain(x.claim, PEOPLE.find((p) => p.id === x.person).name), percent: statedPercent(x.percent, `${g.before} ${x.sentence} ${g.after}`, x.claim) });
  });
  // A post on the person's own site that a colleague or guest signed is not theirs.
  const others = new Set();
  await pool(PEOPLE, 1, async (p) => { for (const r of rows.filter((x) => x.person === p.id)) if (!signedBy(await names(p, r.url), p)) others.add(r.id); });
  rows.splice(0, rows.length, ...rows.filter((r) => !others.has(r.id)));
  rows.sort((a, b) => a.id.localeCompare(b.id));
  const kept = [];
  await pool(PEOPLE, 6, async (p) => {
    const mine = rows.filter((r) => r.person === p.id).sort((a, b) => a.said.localeCompare(b.said) || a.id.localeCompare(b.id));
    const mineKept = [];
    for (const r of mine) {
      let hit = null;
      const near = mineKept.filter((k) => days(k.deadline, r.deadline) < 200 && overlap(k.claim, r.claim) >= 0.34).sort((a, b) => overlap(b.claim, r.claim) - overlap(a.claim, r.claim)).slice(0, 8);
      for (const k of near) {
        const a = await ask(hash(`pair:${k.claim}|${k.deadline}|${r.claim}|${r.deadline}`), { first: { claim: k.claim, by: k.deadline }, second: { claim: r.claim, by: r.deadline } }, { rel: { type: 'choice', instructions: 'How do these two predictions relate?', criteria: SAME } });
        if (a.rel.choice === 'same') { hit = k; break; }
      }
      if (hit) hit.repeats.push({ said: r.said, url: r.url });
      else mineKept.push({ ...r, repeats: [] });
    }
    kept.push(...mineKept);
  });
  // The list is read once by a stronger model before anything is judged: what it drops or rewords is in data/review.json, with the reason.
  const review = readJson(at('data/review.json'), {}), found = kept.length;
  kept.splice(0, kept.length, ...kept.filter((k) => !review[k.id]?.drop).map((k) => ({ ...k, claim: review[k.id]?.claim ?? k.claim, deadline: review[k.id]?.by ?? k.deadline, quote: review[k.id]?.quote ?? wholeQuote(k.quote, k.sentence), topic: review[k.id]?.topic ?? k.topic, ...(review[k.id]?.bold ? { bold: review[k.id].bold, boldP: 1 } : {}), ...review[k.id]?.source })).map((k) => ({ ...k, certainty: review[k.id]?.certainty ?? sounded(k.certainty, k.quote, k.sentence) })).filter((k) => !BLOCKED.some((b) => domain(k.url).endsWith(b))));
  const pages = new Map(), doubts = [];
  const passage = (r) => {
    const g = gate.get(r.id);
    if (!pages.has(r.person)) pages.set(r.person, byId(work('docs', `${r.person}.jsonl`)));
    const t = pages.get(r.person).get(g.doc)?.text ?? '', i = t.indexOf(r.sentence.slice(0, 80));
    return i < 0 ? `${g.before} ${r.sentence} ${g.after}` : t.slice(Math.max(0, i - 1800), i + r.sentence.length + 700);
  };
  // Whoever reworded a quote or named a better page is held to the same rule: the words have to be there.
  for (const r of kept.filter((k) => review[k.id]?.quote || review[k.id]?.source)) {
    passage(r);
    const page = [...pages.get(r.person).values()].filter((d) => d.url === r.url);
    if (!page.some((d) => quoteInText(r.quote, d.text))) log(`${r.id}: the quote in data/review.json is not on the page: "${r.quote}"`);
    if (r.quote.split(/\s+/).length > 14) throw new Error(`${r.id}: the quote in data/review.json has fifteen words or more`);
  }
  await pool(kept.filter((r) => !decided(review[r.id])), 24, async (r) => {
    const a = await ask(hash(`wide1:${r.id}:${r.claim}:${r.deadline}:${r.quote}`), { person: PEOPLE.find((p) => p.id === r.person).name, said_on: r.said, page_title: r.title, passage: passage(r), sentence: r.sentence, quote: r.quote, claim: r.claim, deadline: r.deadline }, WIDE_LOOK);
    const why = doubt(a);
    if (why) doubts.push({ id: r.id, person: r.person, said: r.said, why, claim: r.claim, deadline: r.deadline, quote: r.quote, title: r.title, url: r.url, passage: passage(r) });
  });
  // This one is asked about everything, also what was decided before, until someone has read it beside its page.
  await pool(kept.filter((r) => !review[r.id]?.checked && !doubts.some((d) => d.id === r.id)), 24, async (r) => {
    const a = await ask(hash(`fault2:${r.id}:${r.claim}:${r.deadline}:${r.quote}:${r.said}`), { person: PEOPLE.find((p) => p.id === r.person).name, said_on: r.said, deadline: r.deadline, claim: r.claim, quote: r.quote, page_title: r.title, passage: passage(r) }, FAULT_QUESTIONS);
    const why = fault(a);
    if (why) doubts.push({ id: r.id, person: r.person, said: r.said, why, claim: r.claim, deadline: r.deadline, quote: r.quote, title: r.title, url: r.url, passage: passage(r) });
  });
  const left = kept.filter((r) => !review[r.id]?.checked && !doubts.some((d) => d.id === r.id));
  if (left.length) log(`${left.length} for the local model to read beside their page`);
  await pool(left, 2, async (r) => {
    const id = hash(`read1:${r.id}:${r.claim}:${r.deadline}:${r.quote}`);
    if (!cache.has(id)) { const row = { id, a: await local(READ, `PERSON: ${PEOPLE.find((p) => p.id === r.person).name}\nSAID ON: ${r.said}\nCLAIM: ${r.claim}\nDEADLINE: ${r.deadline}\nQUOTE: ${r.quote}\nPAGE TITLE: ${r.title}\n\nPAGE\n${passage(r)}`, READ_SCHEMA, { maxTokens: 600 }) }; cache.set(id, row); appendLine(PAIRS, row); }
    const why = misread(cache.get(id).a, r.deadline);
    if (why) doubts.push({ id: r.id, person: r.person, said: r.said, why, claim: r.claim, deadline: r.deadline, quote: r.quote, title: r.title, url: r.url, passage: passage(r) });
  });
  writeJson(work('doubts.json'), doubts);
  const read = kept.length, out = new Set(doubts.map((d) => d.id));
  kept.splice(0, kept.length, ...kept.filter((k) => !out.has(k.id)));
  await pool(kept, 12, async (r) => {
    if (review[r.id]?.shared) { r.shared = review[r.id].shared; r.side = review[r.id].side; return; }
    // A call only counts on a shared question if it came before the answer was known.
    const near = SHARED.filter((s) => days(s.due, r.deadline) < 100 && r.said <= (s.known ?? s.due));
    if (!near.length) return;
    const qs = Object.fromEntries(near.map((s) => [s.id, { type: 'choice', instructions: `Compare \`claim\` with this statement: "${s.yes}".`, criteria: { agrees: 'The claim says exactly this, or cannot be true without it.', denies: 'The claim says this does not happen, or cannot be true if it does.', other: 'The claim is about something else, or could be true either way.' } }]));
    const a = await ask(hash(`shared:${r.claim}|${near.map((s) => s.id)}`), { claim: r.claim, by: r.deadline }, qs);
    // "Harris beats Trump" also says Biden is not the nominee; the question with the nearest date is the one it answers.
    const hits = near.filter((s) => a[s.id].choice !== 'other' && a[s.id].probabilities[a[s.id].choice] >= 0.7).sort((x, y) => days(x.due, r.deadline) - days(y.due, r.deadline));
    if (hits.length) { r.shared = hits[0].id; r.side = a[hits[0].id].choice === 'agrees' ? 'yes' : 'no'; }
  });
  kept.sort((a, b) => a.person.localeCompare(b.person) || a.said.localeCompare(b.said));
  writeJson(MERGED, kept);
  const ids = new Set(rows.map((r) => r.id)), stale = Object.keys(review).filter((id) => !kept.some((k) => k.id === id) && !out.has(id) && !review[id].drop);
  if (stale.length) log(`in data/review.json but no longer in the list: ${stale.map((id) => `${id}${ids.has(id) ? ' (now a repeat)' : ''}`).join(', ')}`);
  log(`${counted.length} predictions, ${rows.length} after a last look (${others.size} were signed by someone else), ${found} after removing repeats, ${read} after reading them once, ${doubts.length} of those in doubt and left out, ${kept.filter((k) => k.shared).length} on shared questions`);
}
