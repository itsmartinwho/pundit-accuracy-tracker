// Archive: every free post on the sites people run themselves, from the site's own open feed, one after the other.
//   node scripts/pipeline/1-archive.mjs [--only a,b]
// Writes work/archive/<person>.jsonl and, per person, how far it got. Restarting goes on from there.
import { PEOPLE, SINCE, TODAY } from './config.mjs';
import { MORE } from './people-more.mjs';
import { appendLine, arg, byId, getJson, hash, log, pool, readJson, readLines, sleep, work, writeJson } from './lib/util.mjs';
import { decode, htmlToText, words } from './lib/text.mjs';
import { signedBy } from './lib/byline.mjs';
import { mayRead } from './lib/robots.mjs';
import { choose } from './1-collect.mjs';

const only = arg('--only').split(',').filter(Boolean), MOST = Number(arg('--most', '600'));
const people = [...PEOPLE.filter((p) => p.own), ...MORE].filter((p) => !only.length || only.includes(p.id));
const file = (p) => work('archive', `${p.id}.jsonl`), mark = (p) => work('archive', `${p.id}.state.json`);

async function wordpress(p) {
  const state = readJson(mark(p), { page: 1, authors: {} }), have = byId(file(p));
  if (state.done) return;
  const path = (page) => `/wp-json/wp/v2/posts?per_page=50&page=${page}&after=${SINCE}T00:00:00&before=${TODAY}T00:00:00&_fields=id,date,link,title,content,author`;
  const may = await mayRead(p.own.host, path(1));
  if (!may.ok) return log(p.id, `robots.txt says no ${may.why ?? ''}`);
  for (; ; state.page++) {
    let rows;
    try { rows = await getJson(`https://${p.own.host}${path(state.page)}`); } catch (e) { if (e.status === 400) break; throw e; }
    if (!rows.length) break;
    for (const a of new Set(rows.map((r) => r.author).filter(Boolean))) if (!(a in state.authors)) { state.authors[a] = await getJson(`https://${p.own.host}/wp-json/wp/v2/users/${a}?_fields=name`).then((u) => u.name, () => ''); await sleep(1000 * Math.max(3, may.wait)); }
    for (const r of rows) { const id = hash(r.link), text = htmlToText(r.content.rendered); if (!have.has(id) && words(text) > 80) { have.set(id, 1); appendLine(file(p), { id, person: p.id, url: r.link, title: decode(r.title.rendered), author: state.authors[r.author] ?? '', date: r.date.slice(0, 10), own: true, via: 'archive', text }); } }
    writeJson(mark(p), state);
    if (state.page % 20 === 0) log(p.id, `page ${state.page}, ${have.size} posts`);
    await sleep(1000 * Math.max(3, may.wait));
  }
  writeJson(mark(p), { ...state, done: true });
  log(p.id, `${have.size} posts, signed by`, JSON.stringify(state.authors));
}

async function substack(p) {
  const state = readJson(mark(p), {}), have = byId(file(p)), skip = new Set(readLines(work('archive', 'skipped.jsonl')).map((r) => r.id));
  if (state.done) return;
  const may = await mayRead(p.own.host, '/api/v1/archive?sort=new&limit=25');
  if (!may.ok) return log(p.id, `robots.txt says no ${may.why ?? ''}`);
  if (!state.list) {
    const list = [];
    for (let cursor = ''; ;) {
      const page = await getJson(`https://${p.own.host}/api/v1/archive?sort=new&limit=25${cursor && `&cursor=${encodeURIComponent(cursor)}`}`), rows = page.posts || [];
      for (const r of rows) if (r.audience === 'everyone' && r.type !== 'restack' && r.post_date >= SINCE) list.push({ slug: r.slug, title: `${r.title || ''} ${r.subtitle || ''}`.trim(), date: r.post_date.slice(0, 10), url: r.canonical_url });
      await sleep(1500);
      if (!rows.length || rows.at(-1).post_date < SINCE || !page.nextCursor) break;
      cursor = page.nextCursor;
    }
    state.list = choose(list, MOST); state.free = list.length;
    writeJson(mark(p), state);
  }
  const todo = state.list.filter((d) => !have.has(hash(d.url)) && !skip.has(hash(d.url)));
  log(p.id, `${state.free} free posts, ${todo.length} to fetch`);
  for (const d of todo) {
    const post = await getJson(`https://${p.own.host}/api/v1/posts/${d.slug}`), text = htmlToText(post.body_html || ''), by = (post.publishedBylines ?? []).map((b) => b.name);
    if (signedBy(by, p) && by.length < 2 && words(text) > 80) appendLine(file(p), { id: hash(d.url), person: p.id, url: d.url, title: post.title || d.title, author: by[0] ?? p.name, date: d.date, own: true, via: 'archive', text });
    else appendLine(work('archive', 'skipped.jsonl'), { id: hash(d.url), person: p.id, by });
    await sleep(1500);
  }
  writeJson(mark(p), { ...state, done: true });
  log(p.id, `${byId(file(p)).size} posts`);
}

const each = (list, size, fn) => pool(list, size, (p) => fn(p).catch((e) => log(p.id, 'stopped:', e.message.slice(0, 200))));
await Promise.all([ // all Substacks share one rate limit, so they go one after the other
  each(people.filter((p) => p.own.type === 'substack'), 1, substack),
  each(people.filter((p) => p.own.type === 'wordpress'), 5, wordpress),
]);
log('done');
