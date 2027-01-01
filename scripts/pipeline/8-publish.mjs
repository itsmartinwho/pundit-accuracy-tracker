// Publish: join the claims, the verdicts and the decisions in data/review.json into the one file the site reads.
//   node scripts/pipeline/8-publish.mjs
// Writes public/data/predictions.json. A prediction without a source page, or a verdict without one, cannot get in.
import { LIMITS, PEOPLE as FIRST, SHARED, TODAY } from './config.mjs';
import { MORE } from './people-more.mjs';
import { searchesMade } from './lib/exa.mjs';
import { overlap, plainDates } from './lib/text.mjs';
import { surety, verdictProblem } from './lib/rules.mjs';
import { at, byId, domain, log, readJson, readLines, work, writeJson } from './lib/util.mjs';

const PEOPLE = [...FIRST, ...MORE], days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const tidy = (s) => plainDates(s.replace(/\s+/g, ' ').trim());
const link = ({ url, title, date }) => ({ url, title: (title || '').replace(/\s+/g, ' ').trim().slice(0, 140), site: domain(url), ...(date ? { date } : {}) });

/** Every prediction that has a verdict, after applying data/review.json (what the stronger model decided, by id). */
export function published(merged) {
  const judged = byId(work('judged.jsonl')), review = readJson(at('data/review.json'), {});
  const gone = new Set([...byId(work('links.jsonl')).values()].filter((l) => /^http 4(04|10)$/.test(l.state)).map((l) => l.url));
  const out = [];
  for (const m of merged) {
    const hand = review[m.id], last = judged.get(m.id);
    const j = last?.claim === m.claim && last.deadline === m.deadline ? last : null; // a claim reworded since is judged again first
    if (hand?.drop || hand?.verdict === 'unclear') continue;
    const v = hand?.verdict ? { verdict: hand.verdict, what: hand.what || '', on: hand.on || '', outcome: hand.url ? { url: hand.url, title: hand.title || '' } : j?.cited ?? null, judged: 'review' }
      : j?.verdict ? { verdict: j.verdict, what: j.what || '', on: j.happenedOn || '', outcome: j.cited, judged: 'two models' } : null;
    if (!v) continue;
    const p = { ...m, ...(hand?.claim ? { claim: hand.claim } : {}), ...(hand?.by ? { deadline: hand.by } : {}), ...v };
    if (p.verdict === 'open') Object.assign(p, { what: '', on: '', outcome: null, judged: '' });
    else if (!p.outcome?.url || !p.what) continue;
    if (gone.has(p.url) || gone.has(p.outcome?.url)) continue; // found missing by 6-check
    if (verdictProblem({ said: p.said, deadline: p.deadline, verdict: p.verdict, happenedOn: p.on }, TODAY)) continue;
    out.push(p);
  }
  return out;
}

if (process.argv[1]?.endsWith('8-publish.mjs')) {
  const merged = readJson(work('merged.json'), []);
  // The second collection, already judged. What the first one has too is not counted again. Some of it was dropped the
  // first time round as too loose, so here only `dropped` and `again` in data/review.json count, not the older `drop`.
  const first = published(merged), review = readJson(at('data/review.json'), {}), more = readJson(at('data/more.json'), { looked: 0, predictions: [] });
  const second = more.predictions.filter((r) => !review[r.id]?.dropped && !first.some((k) => k.id === r.id || (k.person === r.person && days(k.deadline, r.deadline) < 100 && overlap(k.claim, r.claim) >= 0.6))).map((r) => ({ ...r, ...(review[r.id]?.again ?? {}) }));
  const rows = [...first, ...second];
  const settled = (id) => rows.filter((r) => r.person === id && r.verdict !== 'open').length;
  const inn = PEOPLE.filter((p) => settled(p.id) >= LIMITS.minSettled), out = PEOPLE.filter((p) => settled(p.id) < LIMITS.minSettled);
  const photos = readJson(at('data/photos.json'), {}), facts = readJson(at('data/shared.json'), {}), errors = readJson(at('data/key/results.json'), []);
  const ids = new Set(inn.map((p) => p.id));
  const shape = (some) => some.sort((a, b) => b.said.localeCompare(a.said) || a.id.localeCompare(b.id)).map((r) => ({
    id: r.id, person: r.person, said: r.said, claim: tidy(r.claim).replace(/\.$/, ''), quote: r.quote.replace(/^["“”'\s]+|["“”'\s]+$/g, ''), by: r.deadline,
    sure: surety(r), percent: r.percent || 0, topic: r.topic, ownCompany: Boolean(r.own_company), bold: r.boldP >= 0.5 ? r.bold ?? null : null,
    source: link({ url: r.url, title: r.title, date: r.said }), repeats: r.repeats.length,
    verdict: r.verdict, what: tidy(r.what), on: r.on, outcome: r.outcome ? link(r.outcome) : null, judged: r.judged, shared: r.shared ?? null, side: r.side ?? null,
  }));
  const card = (p) => ({ id: p.id, name: p.name, role: p.role, photo: photos[p.id] ?? null });
  const predictions = shape(rows.filter((r) => ids.has(r.person)));
  // Too few predictions for a page and a rank, but their answers to the questions everyone was asked are still shown.
  const guestPredictions = shape(rows.filter((r) => !ids.has(r.person) && r.shared));
  const guests = out.filter((p) => guestPredictions.some((r) => r.person === p.id));
  const gate = byId(work('gate.jsonl')), read = byId(work('read.jsonl')), written = byId(work('extract.jsonl')), docs = Object.fromEntries(PEOPLE.map((p) => [p.id, new Set(['docs', 'archive'].flatMap((d) => [...byId(work(d, `${p.id}.jsonl`)).values()].map((x) => x.url))).size]));
  const count = (it, person) => [...it].filter((x) => x.person === person).length;
  const picks = byId(work('picks.jsonl')), cards = byId(work('cards.jsonl')), of = (id) => rows.filter((r) => r.person === id).length;
  const kept = [...written.values()].filter((x) => x.counts);
  writeJson(at('public/data/predictions.json'), {
    meta: {
      asOf: TODAY, rules: '1.2',
      counts: { searches: searchesMade(), pages: Object.values(docs).reduce((a, b) => a + b, 0), sentences: (readLines(work('totals.jsonl')).at(-1)?.sentences ?? 0) + (readJson(work('archive-totals.json'), {}).sentences ?? 0), asked: gate.size + picks.size, read: read.size + cards.size, counted: kept.length + second.length, unique: merged.length + second.length, settled: rows.filter((r) => r.verdict !== 'open').length, open: rows.filter((r) => r.verdict === 'open').length, unclear: merged.length - first.length },
      perPerson: Object.fromEntries(PEOPLE.map((p) => [p.id, { pages: docs[p.id], asked: count(gate.values(), p.id) + count(picks.values(), p.id), counted: of(p.id) }])),
      leftOut: out.filter((p) => settled(p.id) || FIRST.includes(p)).map((p) => ({ name: p.name, settled: settled(p.id) })).sort((a, b) => b.settled - a.settled),
      errors,
    },
    people: inn.map(card), guests: guests.map(card),
    shared: SHARED.map((s) => ({ id: s.id, due: s.due, ...facts[s.id] })),
    predictions, guestPredictions,
  });
  log(`${predictions.length} predictions by ${inn.length} people; left out: ${out.map((p) => `${p.name} (${settled(p.id)})`).join(', ') || 'nobody'}`);
}
