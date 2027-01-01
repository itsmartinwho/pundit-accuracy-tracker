// Check: open every page the site links to. Is it there, and is the quote still on it?
//   node scripts/pipeline/6-check.mjs
// Writes work/links.jsonl. Pages that refuse automated visitors are recorded as such, not as broken; for those
// the quote was checked against the copy collected in step 1.
import { appendLine, byId, domain, getText, hash, log, pool, readJson, sleep, work } from './lib/util.mjs';
import { htmlToText, quoteInText } from './lib/text.mjs';
import { published } from './8-publish.mjs';

export const LINKS = work('links.jsonl');
const done = byId(LINKS);
const jobs = new Map();
for (const p of published(readJson(work('merged.json'), []))) {
  const a = `${p.url}|${p.quote}`; jobs.set(hash(a), { id: hash(a), kind: 'source', url: p.url, quote: p.quote });
  if (p.outcome?.url) jobs.set(hash(p.outcome.url), { id: hash(p.outcome.url), kind: 'outcome', url: p.outcome.url });
}
const todo = [...jobs.values()].filter((j) => !done.has(j.id));
log(`${jobs.size} links, ${todo.length} to open`);
// One site at a time per site, many sites at once.
const sites = [...Map.groupBy(todo, (j) => domain(j.url)).values()];
await pool(sites, 24, async (list) => {
  for (const j of list) {
    let state, quote = null;
    try {
      const html = await getText(j.url, { timeout: 15_000, tries: 1 });
      state = 'ok';
      if (j.quote) quote = quoteInText(j.quote, htmlToText(html)) || quoteInText(j.quote, html);
    } catch (e) { state = [401, 402, 403, 405, 406, 429, 451, 503].includes(e.status) ? 'refused' : e.status ? `http ${e.status}` : 'no answer'; }
    appendLine(LINKS, { ...j, state, found: quote });
    if (list.length > 3) await sleep(400);
  }
});
const all = [...byId(LINKS).values()].filter((r) => jobs.has(r.id));
for (const kind of ['source', 'outcome']) log(kind, JSON.stringify(Object.fromEntries([...Map.groupBy(all.filter((r) => r.kind === kind), (r) => (r.state === 'ok' && kind === 'source' ? `ok, quote ${r.found ? 'found' : 'not seen'}` : r.state))].map(([k, v]) => [k, v.length]))));
