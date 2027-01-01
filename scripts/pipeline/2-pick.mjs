// Pick: from the archives, the sentences worth asking about for each person: up to as many for everyone, spread over the
// years, best first by the free filter, none it thinks hopeless. Nothing here knows how anything turned out.
//   node scripts/pipeline/2-pick.mjs [--each 1500]
// Adds to work/picks.jsonl whoever has a complete archive and fewer picks than that. What was picked stays picked.
import { PEOPLE } from './config.mjs';
import { MORE } from './people-more.mjs';
import { appendLine, arg, byId, hash, log, readJson, readLines, work } from './lib/util.mjs';
import { answersAList, candidates, norm, severalVoices } from './lib/text.mjs';
import { signedBy } from './lib/byline.mjs';
import { sieve } from './lib/sieve.mjs';
import { promise } from './3-cards.mjs';

export const PICKS = work('picks.jsonl');
const EACH = Number(arg('--each', '1500')), HOPELESS = 0.08;
const score = sieve(promise);
const COPIED = /^\s*(?:“|")|\b(?:wrote|writes|said|says|reports?|according to)\b[^.]{0,40}[:,]\s*(?:“|")/;
const before = Map.groupBy(readLines(PICKS), (r) => r.person);
let added = 0;
for (const p of [...PEOPLE, ...MORE]) {
  const file = work('archive', `${p.id}.jsonl`);
  const have = before.get(p.id) ?? [];
  if (!readJson(work('archive', `${p.id}.state.json`), {}).done || have.length >= EACH) continue;
  const docs = [...byId(file).values()], signed = new Map();
  for (const d of docs) signed.set(d.author, (signed.get(d.author) ?? 0) + 1);
  // A site's posts carry its owner's name, or that of whoever puts them online: whoever did most of them.
  const usual = [...signed].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mine = docs.filter((d) => signedBy(d.author ? [d.author] : [], p) || d.author === usual).filter((d) => !severalVoices(d.text));
  const same = (t) => norm(t).replace(/[^a-z0-9]/g, '').slice(0, 90);
  const rows = [], seen = new Set(have.map((r) => same(r.sentence)));
  for (const d of mine) for (const c of candidates({ ...d, date: d.date }, { surname: p.name.split(' ').pop(), own: true, limit: 40 })) {
    const k = same(c.sentence);
    if (seen.has(k) || COPIED.test(c.sentence) || answersAList(c.sentence)) continue;
    seen.add(k);
    const r = { id: hash(`${d.id}:${c.sentence}`), person: p.id, doc: d.id, url: d.url, title: d.title, said: d.date, own: true, ...c };
    rows.push({ ...r, z: +score(r).toFixed(3) });
  }
  const years = Map.groupBy(rows.filter((r) => r.z >= HOPELESS), (r) => r.said.slice(0, 4)), chosen = [], room = EACH - have.length;
  for (const y of years.values()) y.sort((a, b) => b.z - a.z);
  while (chosen.length < room && [...years.values()].some((y) => y.length)) for (const y of years.values()) if (y.length && chosen.length < room) chosen.push(y.shift());
  for (const r of chosen) appendLine(PICKS, r);
  added += chosen.length;
  log(p.id, `${docs.length} posts, ${mine.length} their own, ${rows.length} sentences about a dated future, ${chosen.length} picked, weakest ${chosen.at(-1)?.z.toFixed(2)}, years ${years.size}`);
}
log(`${added} sentences added`);
