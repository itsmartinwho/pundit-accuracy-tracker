// Exa search: ten pages with their text for each question. Every answer is cached, so a second run costs nothing.
// With EXA_API_KEY it uses the API ($0.004 a search; the free plan covers about 2,500 a month). Without a key it uses
// Exa's public search server, which is free, needs no sign-in, and has a daily limit; when that limit is reached
// the run stops cleanly and can be continued later or with a key.
import { appendLine, domain, hash, http, key, readLines, retry, sleep, work } from './util.mjs';
import { BLOCKED } from '../config.mjs';

const FILE = work('exa.jsonl');
let cache;
const load = () => (cache ??= new Map(readLines(FILE).map((r) => [r.id, r])));
export const spent = () => [...load().values()].reduce((n, r) => n + (r.cost || 0), 0);
export const searchesMade = () => load().size;

async function viaApi({ query, focus, from, to, results, chars }) {
  const body = {
    query, type: 'lite', numResults: results, excludeDomains: BLOCKED,
    ...(from ? { startPublishedDate: `${from}T00:00:00.000Z` } : {}),
    ...(to ? { endPublishedDate: `${to}T23:59:59.000Z` } : {}),
    // The start of the page, and the parts of it that match: a two-hour transcript is mostly about something else.
    contents: { text: { maxCharacters: chars }, highlights: { maxCharacters: 8000, query: focus || query } },
  };
  const headers = { 'x-api-key': key('EXA_API_KEY'), 'Content-Type': 'application/json' };
  const json = await retry(async () => (await http('https://api.exa.ai/search', { method: 'POST', headers, body: JSON.stringify(body) })).json(), 5);
  return {
    cost: json.costDollars?.total ?? 0.004,
    results: (json.results || []).map((r) => ({ url: r.url, title: r.title || '', author: r.author || '', date: (r.publishedDate || '').slice(0, 10), text: [r.text || '', ...(r.highlights || [])].join('\n\n') })),
  };
}

// The public server gets one question at a time, with a pause between them.
let turn = Promise.resolve();
function politely(fn) {
  const p = turn.then(fn);
  turn = p.catch(() => {}).then(() => sleep(1200));
  return p;
}

export function parseMcp(text) {
  const none = (s) => (s === 'N/A' ? '' : s);
  return text.split(/\n---\n+(?=Title: )/).map((block) => {
    const get = (k) => none(new RegExp(`^${k}: (.*)$`, 'm').exec(block)?.[1]?.trim() ?? '');
    return { url: get('URL'), title: get('Title'), author: get('Author'), date: get('Published').slice(0, 10), text: block.split(/\nHighlights:\n/)[1]?.trim() ?? '' };
  }).filter((r) => r.url);
}

async function viaPublicServer({ query, objective, results }) {
  return politely(async () => {
    const res = await retry(() => http('https://mcp.exa.ai/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'web_search_exa', arguments: { query, objective, numResults: results } } }),
    }), 2);
    const raw = await res.text();
    const json = JSON.parse(raw.startsWith('{') ? raw : raw.split('\n').find((l) => l.startsWith('data: ')).slice(6));
    const text = json.result?.content?.map((c) => c.text).join('\n') ?? '';
    if (json.error || json.result?.isError) {
      const message = json.error?.message || text;
      throw Object.assign(new Error(`Exa: ${message.slice(0, 200)}`), { fatal: true, limit: /rate|limit|quota/i.test(message) });
    }
    return { cost: 0, results: parseMcp(text) };
  });
}

/** from / to are checked again by the caller, because the public server has no date filter. */
export async function search({ query, objective, focus, from = '', to = '', results = 10, chars = 12000 }) {
  const id = hash(JSON.stringify({ query, from, to, results }));
  const hit = load().get(id);
  if (hit) return hit;
  const got = key('EXA_API_KEY') ? await viaApi({ query, focus, from, to, results, chars }) : await viaPublicServer({ query, objective: objective || query, results });
  const row = { id, query, from, to, cost: got.cost, results: got.results.filter((r) => !BLOCKED.some((b) => domain(r.url).endsWith(b))) };
  appendLine(FILE, row);
  cache.set(id, row);
  return row;
}
