// The whole run, in order. Every step keeps what it has done in work/, so stopping and starting again is safe.
//   npm run data                    everything
//   npm run data -- --from 5        from one step on
import { spawnSync } from 'node:child_process';
import { arg, at, log } from './lib/util.mjs';

const STEPS = [
  ['1', '1-collect.mjs', 'own'], ['1', '1-collect.mjs', 'search'], ['2', '2-gate.mjs'], ['3', '3-extract.mjs'], ['4', '4-merge.mjs'],
  ['5', '5-judge.mjs'], ['6', '6-check.mjs'], ['7', '7-measure.mjs'], ['8', '8-publish.mjs'],
];
const from = Number(arg('--from', '1'));
for (const [n, file, ...rest] of STEPS.filter(([n]) => Number(n) >= from)) {
  log(`step ${n}: ${file} ${rest.join(' ')}`);
  const r = spawnSync(process.execPath, [at('scripts/pipeline', file), ...rest], { stdio: 'inherit' });
  if (r.status) { log(`step ${n} stopped (exit ${r.status}). Run again with --from ${n} to go on.`); process.exit(r.status); }
}
