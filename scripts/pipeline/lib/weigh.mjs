// Weighs several answers into one chance: a logistic regression, small enough to be learned from a few hundred examples.
export const logit = (p) => { const q = Math.min(0.995, Math.max(0.005, p)); return Math.log(q / (1 - q)); };
export const chance = (model, f) => 1 / (1 + Math.exp(-model.names.reduce((z, k, j) => z + model.b[j] * ((f[k] ?? model.mean[j]) - model.mean[j]) / model.spread[j], model.start)));

/** rows: [{ f, y, w }]. Adam on the logistic loss with a pull towards zero, so that few examples cannot carry a large weight. */
export function fit(rows, { pull = 30, steps = 600, rate = 0.05 } = {}) {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r.f)))].filter((k) => rows.filter((r) => k in r.f).length > 40 || rows.length < 200), m = names.length, known = (k) => rows.map((r) => r.f[k]).filter((v) => v !== undefined);
  // An answer that was never asked for counts as the average one, so it neither helps nor hurts.
  const mean = names.map((k) => { const v = known(k); return v.reduce((s, x) => s + x, 0) / Math.max(1, v.length); });
  const spread = names.map((k, j) => { const v = known(k); const s = Math.sqrt(v.reduce((s, x) => s + (x - mean[j]) ** 2, 0) / Math.max(1, v.length)); return s > 1e-3 ? s : 1; }); // an answer that is always the same says nothing, and rounding its spread to 0 would break the sum
  const Z = rows.map((r) => names.map((k, j) => ((r.f[k] ?? mean[j]) - mean[j]) / spread[j])), b = Array(m + 1).fill(0), first = Array(m + 1).fill(0), second = Array(m + 1).fill(0);
  for (let t = 1; t <= steps; t++) {
    const g = b.map((v, j) => (j < m ? pull * v : 0));
    Z.forEach((z, i) => { const e = (1 / (1 + Math.exp(-z.reduce((s, v, j) => s + v * b[j], b[m]))) - rows[i].y) * (rows[i].w ?? 1); z.forEach((v, j) => { g[j] += e * v; }); g[m] += e; });
    for (let j = 0; j <= m; j++) { first[j] = 0.9 * first[j] + 0.1 * g[j]; second[j] = 0.999 * second[j] + 0.001 * g[j] ** 2; b[j] -= rate * (first[j] / (1 - 0.9 ** t)) / (Math.sqrt(second[j] / (1 - 0.999 ** t)) + 1e-8); }
  }
  const short = (v) => +v.toFixed(4);
  return { names, mean: mean.map(short), spread: spread.map(short), b: b.slice(0, m).map(short), start: short(b[m]) };
}
