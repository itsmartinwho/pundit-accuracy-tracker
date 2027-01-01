// Whether a sentence on someone's own site stands inside a block they quote from somebody else.
// The archives hold plain text, where such a block looks like their own words, so the post is fetched once more as the
// site's feed gives it, with its markup, and the sentence is looked for inside its quoted blocks.
import { PEOPLE } from '../config.mjs';
import { MORE } from '../people-more.mjs';
import { htmlToText, norm } from './text.mjs';
import { mayRead } from './robots.mjs';
import { appendLine, byId, getJson, sleep, work } from './util.mjs';

const FILE = work('quoted.jsonl');
/** The text of every quoted block on a page, those inside others included. */
export function quotedBlocks(html) {
  const out = [], open = [];
  for (const m of html.matchAll(/<(\/?)blockquote\b[^>]*>/gi)) {
    if (!m[1]) open.push(m.index);
    else if (open.length) { const from = open.pop(); if (!open.length) out.push(htmlToText(html.slice(from, m.index))); }
  }
  return out;
}
const plain = (t) => norm(t).replace(/[^a-z0-9%$]+/g, ' ').trim();
/** 'quoted', 'own', or 'gone' when the page no longer has the sentence. */
export function whose(html, sentence) {
  const s = plain(sentence).slice(0, 110), has = (t) => plain(t).includes(s);
  return quotedBlocks(html).some(has) ? 'quoted' : has(htmlToText(html)) ? 'own' : 'gone';
}
const rules = new Map(), last = new Map(), own = new Map([...PEOPLE, ...MORE].filter((p) => p.own).map((p) => [p.id, p.own]));
let known;
/** Looks at one picked sentence, once. Pages that are not from the person's own site are left alone: ''. */
export async function standsIn(r) {
  known ??= byId(FILE);
  if (known.has(r.id)) return known.get(r.id).in;
  const site = own.get(r.person), url = new URL(r.url);
  if (!r.own || !site || url.hostname.replace(/^www\./, '') !== site.host.replace(/^www\./, '')) return '';
  const slug = url.pathname.split('/').filter(Boolean).at(-1), path = site.type === 'substack' ? `/api/v1/posts/${slug}` : `/wp-json/wp/v2/posts?slug=${slug}&_fields=content`;
  if (!rules.has(site.host)) rules.set(site.host, await mayRead(site.host, path));
  const may = rules.get(site.host);
  if (!may.ok) return '';
  // Substacks share one limit, so they count as one site.
  const place = site.type === 'substack' ? 'substack' : site.host, pause = Math.max(1500, 1000 * may.wait) - (Date.now() - (last.get(place) ?? 0));
  if (pause > 0) await sleep(pause);
  last.set(place, Date.now());
  let html = '';
  try { const post = await getJson(`https://${site.host}${path}`); html = site.type === 'substack' ? post.body_html ?? '' : post[0]?.content?.rendered ?? ''; } catch (e) { if (![401, 403, 404, 410, 451].includes(e.status)) throw e; }
  const row = { id: r.id, person: r.person, in: whose(html, r.sentence) };
  known.set(r.id, row); appendLine(FILE, row);
  return row.in;
}
