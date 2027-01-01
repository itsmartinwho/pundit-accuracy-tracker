// Who signed a post on someone's own site. A newsletter with a famous name on it also prints its staff and guests.
import { getJson, work, byId, appendLine, sleep } from './util.mjs';

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim();
/** Is one of the names this person's? A post with no names at all is taken to be the owner's. */
export const signedBy = (names, person) => !names.length || names.some((n) => [person.name, ...(person.aliases ?? [])].some((a) => plain(n) === plain(a) || plain(n).split(' ').at(-1) === plain(a).split(' ').at(-1)));

const FILE = work('bylines.jsonl');
let cache;
/** The names on a Substack post, asked once and kept. */
export async function names(person, url) {
  if (person.own?.type !== 'substack' || new URL(url).host !== person.own.host) return [];
  const slug = new URL(url).pathname.match(/^\/p\/([^/]+)/)?.[1];
  if (!slug) return [];
  cache ??= byId(FILE);
  if (!cache.has(url)) {
    const post = await getJson(`https://${person.own.host}/api/v1/posts/${slug}`);
    const row = { id: url, names: (post.publishedBylines ?? []).map((b) => b.name) };
    cache.set(url, row);
    appendLine(FILE, row);
    await sleep(1000);
  }
  return cache.get(url).names;
}
