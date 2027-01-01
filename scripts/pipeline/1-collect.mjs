// Collect: the same searches and the same number of pages for every person.
//   node scripts/pipeline/1-collect.mjs own      free archives of the people who have one (Substack, WordPress)
//   node scripts/pipeline/1-collect.mjs search   the searches in config.mjs, through Exa (EXA_API_KEY)
//   options: --only nate-silver,ben-shapiro
// Writes work/docs/<person>.jsonl, one page per line. That is other people's writing: it is never committed.
import fs from 'node:fs';
import { LIMITS, PEOPLE, SINCE, TODAY, personQueries } from './config.mjs';
import { appendLine, arg, byId, domain, getJson, hash, log, pool, sleep, work } from './lib/util.mjs';
import { decode, htmlToText, words } from './lib/text.mjs';
import { signedBy } from './lib/byline.mjs';
import { search, searchesMade, spent } from './lib/exa.mjs';

const mode = process.argv[2];
const only = arg('--only').split(',').filter(Boolean);
const people = PEOPLE.filter((p) => !only.length || only.includes(p.id));
const file = (p) => work('docs', `${p.id}.jsonl`);

// Posts whose title is about the future are read first, then an even spread over the years.
const ABOUT_FUTURE = /predict|forecast|odds|outlook|bold|will |won['’]t|20(1[6-9]|2[0-9])|next year|midterm|election|recession|what (?:comes|happens) next|nominee|win\b/i;
export function choose(list, n) {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted.filter((d) => ABOUT_FUTURE.test(d.title));
  const spread = (rows, k) => (rows.length <= k ? rows : Array.from({ length: k }, (_, i) => rows[Math.floor((i * rows.length) / k)]));
  const a = spread(first, Math.floor(n / 2));
  const rest = sorted.filter((d) => !a.includes(d));
  return [...a, ...spread(rest, n - a.length)];
}

async function substack(p, have) {
  const list = [];
  let cursor = '';
  do { // pages by cursor, at most 25 at a time
    const page = await getJson(`https://${p.own.host}/api/v1/archive?sort=new&limit=25${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    const rows = page.posts || [];
    for (const r of rows) if (r.audience === 'everyone' && r.type !== 'restack' && r.post_date >= SINCE) list.push({ slug: r.slug, title: `${r.title || ''} ${r.subtitle || ''}`.trim(), date: r.post_date.slice(0, 10), url: r.canonical_url });
    cursor = rows.length && rows[rows.length - 1].post_date >= SINCE ? page.nextCursor : '';
    await sleep(1000);
  } while (cursor);
  const todo = choose(list, LIMITS.ownDocs).filter((d) => !have.has(hash(d.url)));
  log(p.id, `archive ${list.length} free posts, fetching ${todo.length}`);
  for (const d of todo) {
    try {
      const post = await getJson(`https://${p.own.host}/api/v1/posts/${d.slug}`);
      if (!signedBy((post.publishedBylines ?? []).map((b) => b.name), p)) { await sleep(1000); continue; }
      const text = htmlToText(post.body_html || '');
      if (words(text) > 80) appendLine(file(p), { id: hash(d.url), person: p.id, url: d.url, title: post.title || d.title, author: p.name, date: d.date, own: true, via: 'archive', text });
    } catch (e) { log(p.id, d.slug, e.message); }
    await sleep(1000);
  }
}

async function wordpress(p, have) {
  const list = [];
  for (let page = 1; page < 60; page++) {
    let rows;
    try { rows = await getJson(`https://${p.own.host}/wp-json/wp/v2/posts?per_page=50&page=${page}&after=${SINCE}T00:00:00&_fields=id,date,link,title,content`); } catch (e) { if (e.status === 400) break; log(p.id, `page ${page}`, e.message); if (e.fatal) break; continue; }
    if (!rows.length) break;
    for (const r of rows) list.push({ title: decode(r.title.rendered), date: r.date.slice(0, 10), url: r.link, text: htmlToText(r.content.rendered) });
    await sleep(3000);
  }
  const usable = list.filter((d) => words(d.text) > 80);
  const chosen = choose(usable, LIMITS.ownDocs).filter((d) => !have.has(hash(d.url)));
  log(p.id, `archive ${usable.length} posts, keeping ${chosen.length}`);
  for (const d of chosen) appendLine(file(p), { id: hash(d.url), person: p.id, url: d.url, title: d.title, author: p.name, date: d.date, own: true, via: 'archive', text: d.text });
}

let stop = false; // set when the free search limit is reached
async function searches(p, have) {
  let pages = 0;
  await pool(personQueries(p.name), 4, async (q) => {
    if (stop) return;
    const from = q.from || SINCE;
    const to = q.to && q.to < TODAY ? q.to : TODAY;
    const objective = `Pages from ${from} to ${to} that quote ${p.name} in their own words saying what will happen, with a date. Put interviews, transcripts, columns and news reports first. Leave out pages looking back afterwards. Pull the exact sentences ${p.name} said.`;
    const row = await search({ query: q.query, objective, focus: `${p.name} says what will happen, with a date`, from, to }).catch((e) => {
      log(p.id, e.message);
      if (e.status === 429 || e.limit) stop = true;
    });
    for (const r of row?.results ?? []) {
      const id = hash(r.url);
      if (have.has(id) || !r.date || r.date < SINCE || r.date > to) continue;
      const own = r.author.toLowerCase().includes(p.name.toLowerCase()) || (p.own && domain(r.url) === domain(`https://${p.own.host}`));
      if (!own && !r.text.toLowerCase().includes(p.name.split(' ').pop().toLowerCase())) continue;
      have.set(id, true);
      pages++;
      appendLine(file(p), { id, person: p.id, url: r.url, title: r.title, author: r.author, date: r.date, own: Boolean(own), via: q.key, text: r.text });
    }
  });
  log(p.id, `${pages} new pages`);
}

if (process.argv[1]?.endsWith('1-collect.mjs')) {
  if (!['own', 'search'].includes(mode)) { console.error('usage: 1-collect.mjs own|search [--only a,b]'); process.exit(2); }
  const each = (list, size, fn) => pool(list, size, (p) => fn(p, byId(file(p))).catch((e) => log(p.id, 'stopped:', e.message)));
  if (mode === 'search') await each(people, 3, searches);
  else await Promise.all([ // all Substacks share one rate limit, so they go one after the other
    each(people.filter((p) => p.own?.type === 'substack'), 1, substack),
    each(people.filter((p) => p.own?.type === 'wordpress'), 4, wordpress),
  ]);
  if (mode === 'search') log(`Exa so far: ${searchesMade()} searches, $${spent().toFixed(2)}`);
  for (const p of people) if (fs.existsSync(file(p))) log(p.id, byId(file(p)).size, 'pages');
}
