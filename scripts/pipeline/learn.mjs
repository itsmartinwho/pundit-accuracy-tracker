// Learn: sets what is read first when the short questions of the `ask` step were put to every sentence (PAY=yes).
//   node scripts/pipeline/learn.mjs
// Reads work/good.jsonl, which says of sentences whether they held a real prediction, and writes data/rank.json.
import { at, byId, hash, log, work, writeJson } from './lib/util.mjs';
import { chance, fit, logit } from './lib/weigh.mjs';

const ask = byId(work('ask.jsonl')), rows = [...byId(work('good.jsonl')).values()].filter((g) => ask.has(g.id)).map((g) => ({ id: g.id, y: g.y, f: Object.fromEntries(Object.entries(ask.get(g.id).a).map(([k, v]) => [k, logit(v)])) }));
// Every row is weighed by a model that never saw it: ten parts, each left out once.
const part = (r) => parseInt(hash(r.id).slice(0, 6), 16) % 10;
for (let k = 0; k < 10; k++) { const m = fit(rows.filter((r) => part(r) !== k), { pull: 5 }); for (const r of rows) if (part(r) === k) r.p = chance(m, r.f); }
for (const bar of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) { const k = rows.filter((r) => r.p >= bar), g = k.filter((r) => r.y).length; console.log(`  from ${bar}: ${k.length} read, ${g} good (${(100 * g / k.length).toFixed(0)}%), ${rows.filter((r) => r.y).length - g} good ones missed`); }
writeJson(at('data/rank.json'), { learnedFrom: rows.length, ...fit(rows, { pull: 5 }) });
log('written to data/rank.json');
