// Files, hashing, a polite fetch and a small worker pool. No dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const at = (...p) => path.join(ROOT, ...p);
export const WORK = process.env.PIPELINE_WORK ? path.resolve(process.env.PIPELINE_WORK) : at('work');
export const work = (...p) => path.join(WORK, ...p);

export const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback);
export const writeJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 1) + '\n'); };
/** Rows of a file with one JSON object per line. A line cut short by a crash is skipped, so that piece of work is simply done again. */
export const readLines = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
const opened = new Set();
export const appendLine = (p, v) => {
  if (!opened.has(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    // If the last run died in the middle of a line, start on a fresh one.
    if (fs.existsSync(p) && fs.statSync(p).size) { const f = fs.openSync(p, 'r'), b = Buffer.alloc(1); fs.readSync(f, b, 0, 1, fs.statSync(p).size - 1); fs.closeSync(f); if (b.toString() !== '\n') fs.appendFileSync(p, '\n'); }
    opened.add(p);
  }
  fs.appendFileSync(p, JSON.stringify(v) + '\n');
};
/** Rows of an append-only file, the last one winning for each id. */
export const byId = (p) => new Map(readLines(p).map((r) => [r.id, r]));
export const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

for (const line of fs.existsSync(at('.env')) ? fs.readFileSync(at('.env'), 'utf8').split('\n') : []) {
  const m = /^\s*([A-Z_]+)\s*=\s*"?([^"#\s]+)"?\s*$/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
// Nothing here spends money unless it is started with PAY=yes. Without it a key counts as missing, and the model on this
// machine answers instead.
export const PAYING = process.env.PAY === 'yes';
export const key = (name) => (PAYING ? process.env[name] || '' : '');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } }));
}
export async function retry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (e.fatal || i >= tries - 1) throw e;
      await sleep(Math.min(60_000, (e.wait || 1500) * 2 ** i));
    }
  }
}
export async function http(url, opts = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(opts.timeout || 60_000), ...opts });
  if (!res.ok) {
    const e = new Error(`HTTP ${res.status} ${url.split('?')[0]} ${(await res.text().catch(() => '')).slice(0, 160)}`);
    e.status = res.status;
    e.fatal = res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408;
    e.wait = Number(res.headers.get('retry-after')) * 1000 || 3000;
    throw e;
  }
  return res;
}
const UA = 'Mozilla/5.0 (compatible; prediction-research/1.0)';
export const getJson = (url) => retry(async () => (await http(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })).json(), 8);
export const getText = (url, { timeout = 60_000, tries = 4 } = {}) => retry(async () => (await http(url, { timeout, headers: { 'User-Agent': UA } })).text(), tries);
/** Goes through items in order, `wide` at a time. Five failures in a row mean something is down, so it stops instead of burning through the list. */
export async function each(items, until, fn, { every = 25, tell = '', wide = 1 } = {}) {
  let n = 0, bad = 0;
  await pool(items, wide, async (x) => {
    while (fs.existsSync(work('wait')) && !fs.existsSync(work('stop'))) await sleep(20_000); // the battery is low
    if (bad >= 5 || Date.now() > until || fs.existsSync(work('stop'))) return;
    try { await fn(x); bad = 0; } catch (e) { log(x.id, e.message.slice(0, 160)); if (++bad === 5) { log('five failures in a row, stopping here'); process.exitCode = 1; } }
    if (++n % every === 0) log(`${n}/${items.length} ${tell}`);
  });
  return n;
}
export const arg = (flag, dflt = '') => { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] ?? dflt : dflt; };
export const flag = (f) => process.argv.includes(f);
export const domain = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
