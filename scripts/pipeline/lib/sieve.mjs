// A free first filter for large archives: which sentences look like the ones that turned out to be predictions.
// It only knows words and word pairs, learned from the sentences the decision model has answered for.
// It decides what is read first, never what is accepted.
import { byId, work } from './util.mjs';

const SIZE = 1 << 18;
const slot = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) % SIZE; };
/** Titles of posts written to make predictions, which hold many at once. */
export const FORETELLS = /predict|forecast|outlook|what to expect|look(?:ing)? ahead|what will happen|calls? for 20/i;
/** What the filter sees of a sentence: years only as past, this or later, numbers only as numbers. */
export function traits(r) {
  const t = r.sentence.toLowerCase().replace(/’/g, "'").replace(/\b(?:19|20)\d\d\b/g, (y) => ` year${['past', 'now', 'next'][Math.sign(+y - +r.said.slice(0, 4)) + 1]} `).replace(/\d[\d,.]*/g, '#').match(/[a-z']+|#|[%$?"“”]/g) ?? [];
  const f = new Set([slot(`own:${r.own}`), slot(`len:${Math.min(8, t.length >> 3)}`)]);
  t.forEach((w, i) => { f.add(slot(w)); if (t[i + 1]) f.add(slot(`${w} ${t[i + 1]}`)); if (t[i + 2]) f.add(slot(`${w} ${t[i + 1]} ${t[i + 2]}`)); });
  for (const w of (r.title ?? '').toLowerCase().match(/[a-z']+/g) ?? []) f.add(slot(`t:${w}`));
  if (FORETELLS.test(r.title ?? '')) f.add(slot('foretells'));
  for (const w of r.before.toLowerCase().slice(-160).match(/[a-z']+/g) ?? []) f.add(slot(`b:${w}`));
  return [...f];
}
/** Logistic regression over those traits. `label` may be anything from 0 to 1. Returns a function that scores a sentence. */
export function learn(rows, label, { passes = 6, rate = 0.1, shrink = 1e-4 } = {}) {
  const w = new Float32Array(SIZE), seen = new Float32Array(SIZE).fill(1e-2), F = rows.map(traits), y = rows.map(label);
  // Every sentence weighs the same, however long it is.
  const total = (f) => { let z = 0; for (const j of f) z += w[j]; return z / Math.sqrt(f.length); };
  let b = -2;
  for (let e = 0; e < passes; e++) for (let k = 0; k < rows.length; k++) {
    const i = (k * 7919 + e * 104729) % rows.length, f = F[i], err = 1 / (1 + Math.exp(-total(f) - b)) - y[i];
    for (const j of f) { const g = err / Math.sqrt(f.length) + shrink * w[j]; seen[j] += g * g; w[j] -= rate * g / Math.sqrt(seen[j]); }
    b -= 0.01 * err;
  }
  return (r) => total(traits(r)) + b;
}
/** Trained on every sentence the decision model has answered for: `promise` turns its answers into one chance, and the filter guesses that chance. */
export function sieve(promise) {
  const picks = byId(work('picks.jsonl')), rows = [], label = new Map();
  for (const { id, a } of byId(work('ask.jsonl')).values()) if (picks.has(id)) { rows.push(picks.get(id)); label.set(picks.get(id), promise(a)); }
  const score = learn(rows, (r) => label.get(r));
  return (r) => 1 / (1 + Math.exp(-score(r)));
}
