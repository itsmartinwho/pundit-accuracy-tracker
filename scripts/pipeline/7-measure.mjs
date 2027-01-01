// Measure: compare the pipeline with the answer key in data/key/, which was filled in by a stronger model reading the pages, apart from the run.
//   node scripts/pipeline/7-measure.mjs
// data/key/gate-2.json    sentences about the future drawn at random, with whether each holds a prediction that counts
//                         (gate.json is an earlier draw that was used to set the limits, so it says nothing about the result)
// data/key/claims.json    predictions drawn at random, with whether person, claim and date match the page
// data/key/verdicts.json  settled predictions drawn at random, with the verdict a careful reader gives
// Writes data/key/results.json, which the site shows.
import { GATE } from './2-gate.mjs';
import { EXTRACT } from './3-extract.mjs';
import { published } from './8-publish.mjs';
import { sameWords } from './lib/text.mjs';
import { at, byId, log, readJson, work, writeJson } from './lib/util.mjs';

const key = (name) => readJson(at(`data/key/${name}.json`), []);
const gate = byId(GATE), rows = new Map(published(readJson(work('merged.json'), [])).map((r) => [r.id, r]));
const out = [];

// A real prediction is found when the pipeline wrote it down, from this sentence or from another report of it.
const sentences = key('gate-2'), written = [...byId(EXTRACT).values()].filter((x) => x.counts);
const found = (r) => { const g = gate.get(r.id); return g && written.some((x) => x.person === g.person && (x.id === g.id || (Math.abs(Date.parse(x.said) - Date.parse(g.said)) < 45 * 86400000 && sameWords(x.sentence, g.sentence)))); };
const real = sentences.filter((r) => r.counts);
if (real.length) out.push({ step: 'missed', checked: real.length, wrong: real.filter((r) => !found(r)).length });

const claims = key('claims').filter((r) => rows.has(r.id) || r.removed);
if (claims.length) out.push({ step: 'claim', checked: claims.length, wrong: claims.filter((r) => !r.ok).length });

const verdicts = key('verdicts').filter((r) => rows.has(r.id) || r.removed);
if (verdicts.length) out.push({ step: 'verdict', checked: verdicts.length, wrong: verdicts.filter((r) => r.verdict !== r.given).length });

writeJson(at('data/key/results.json'), out);
for (const r of out) log(`${r.step}: ${r.wrong} wrong of ${r.checked} checked`);
for (const r of real.filter((x) => !found(x))) log('missed:', gate.get(r.id)?.sentence.slice(0, 140));
