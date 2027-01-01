// Evidence from Wikipedia's open API: free, no key. One request a second at most, and every page is kept on disk.
import fs from 'node:fs';
import { appendLine, byId, getJson, hash, sleep, work } from './util.mjs';
import { norm, sentences } from './text.mjs';

const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&maxlag=5';
const FILE = work('wiki-search.jsonl'), page = (title) => work('wiki', `${hash(`2:${title}`)}.json`);
let queue = Promise.resolve(), searches;
const slowly = (url) => { const p = queue.then(() => getJson(url)); queue = p.catch(() => {}).then(() => sleep(900)); return p; };

/** Titles of articles about something. */
export async function find(query, n = 5) {
  searches ??= byId(FILE);
  if (!searches.has(query)) {
    const j = await slowly(`${API}&action=query&list=search&srprop=&srlimit=${n}&srsearch=${encodeURIComponent(query.slice(0, 250))}`);
    const row = { id: query, titles: (j.query?.search ?? []).map((s) => s.title) };
    searches.set(query, row); appendLine(FILE, row);
  }
  return searches.get(query).titles;
}
// The box at the top of an article often has the result itself: votes, seats, dates, prices. It comes as wiki markup.
const DULL = /^(?:image|map|logo|flag|alt|caption|.*(?:_|\b)(?:image|map|color|colour|size|alt|caption|link|width|style|ref|footnote)s?\d*$|module|embed|website|coordinates|previous_|next_|prev|next|country$|type$|ongoing$)/i;
export function box(markup) {
  const start = markup.search(/\{\{\s*Infobox/i);
  if (start < 0) return '';
  let depth = 0, end = start;
  for (; end < markup.length; end++) { if (markup.startsWith('{{', end)) { depth++; end++; } else if (markup.startsWith('}}', end)) { depth--; end++; if (!depth) break; } }
  const plain = markup.slice(start, end).replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]+>/g, '')
    .replace(/\{\{(?:start|end|film|release)[ _]date[^|}]*\|([^{}]*)\}\}/gi, (m, d) => d.split('|').filter((x) => /^\d+$/.test(x)).slice(0, 3).join('-'))
    .replace(/\{\{(?:increase|gain|up)[^{}]*\}\}/gi, 'up ').replace(/\{\{(?:decrease|loss|down)[^{}]*\}\}/gi, 'down ').replace(/\{\{[^{}|]*\|([^{}]*)\}\}/g, (m, x) => x.split('|').at(-1)).replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ');
  return plain.split(/\n\s*\|/).slice(1).map((l) => /^\s*([\w -]+?)\s*=\s*([\s\S]*)$/.exec(l)).filter((m) => m && m[2].trim() && m[2].trim().length < 160 && !DULL.test(m[1])).map((m) => `${m[1].replace(/_/g, ' ')}: ${m[2].replace(/\s+/g, ' ').trim()}`).join('; ').slice(0, 1400);
}
/** One article: its text without tables, and what its box says. Null when there is none by that name. */
export async function read(title) {
  const f = page(title);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const j = await slowly(`${API}&action=query&prop=extracts|info|revisions&inprop=url&explaintext=1&rvprop=content&rvslots=main&rvsection=0&redirects=1&titles=${encodeURIComponent(title)}`);
  const p = j.query?.pages?.[0], got = p && !p.missing && p.extract ? { title: p.title, url: p.canonicalurl, text: p.extract, box: box(p.revisions?.[0]?.slots?.main?.content ?? ''), edited: (p.touched || '').slice(0, 10) } : null;
  fs.mkdirSync(work('wiki'), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(got));
  return got;
}
const COMMON = new Set('that this with from will does have been than more before after year years which would their there about over under into first last president united states american'.split(' '));
const keys = (s) => new Set(norm(s).split(/[^a-z0-9%$]+/).filter((w) => (w.length > 3 || /\d/.test(w)) && !COMMON.has(w)));
/** The opening of an article and the few places in it that talk about the claim, in the order of the page. */
export function places(text, about, { lead = 500, chars = 1500, spans = 3 } = {}) {
  const want = keys(about), s = sentences(text.replace(/\n=+ [^\n]* =+\n/g, '\n')), n = new Map();
  const has = s.map((x) => [...keys(x)].filter((w) => want.has(w)));
  for (const h of has) for (const w of h) n.set(w, (n.get(w) ?? 0) + 1);
  const score = has.map((h) => h.reduce((t, w) => t + 1 / Math.log2(2 + n.get(w)), 0));
  const first = s.join(' ').slice(0, lead), picked = [];
  const best = s.map((_, i) => [i, score[i] + 0.5 * (score[i + 1] ?? 0)]).sort((a, b) => b[1] - a[1]);
  for (const [i, v] of best) { if (picked.length >= spans || v < 0.8) break; if (picked.every((j) => Math.abs(i - j) > 3)) picked.push(i); }
  const parts = picked.sort((a, b) => a - b).map((i) => s.slice(Math.max(0, i - 1), i + 3).join(' ').slice(0, chars / spans)).filter((p) => !first.includes(p.slice(0, 60)));
  return [first, ...parts].join(' … ');
}
