// Whether a site's robots.txt lets anyone read an address, and how long it asks to wait between requests.
import { getText } from './util.mjs';

const rule = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
/** Reads the part of robots.txt meant for everyone: the longest rule that fits an address decides, as in RFC 9309. */
export function allows(robots, path) {
  let mine = false, open = false, wait = 0; const rules = [];
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow|crawl-delay)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { mine = open ? mine || v === '*' : v === '*'; open = true; continue; }
    open = false;
    if (!mine) continue;
    if (k === 'crawl-delay') wait = Number(v) || 0;
    else if (v) rules.push({ ok: k === 'allow', v });
  }
  const best = rules.filter((r) => rule(r.v).test(path)).sort((a, b) => b.v.length - a.v.length || b.ok - a.ok)[0];
  return { ok: !best || best.ok, wait };
}
export async function mayRead(host, path) {
  let text = '';
  try { text = await getText(`https://${host}/robots.txt`, { timeout: 20_000, tries: 2 }); } catch (e) { if (e.status !== 404 && e.status !== 410) return { ok: false, wait: 0, why: e.message.slice(0, 80) }; }
  return allows(text, path);
}
