// Collect: the long unattended run. Goes round and round through picking, reading, checking, accepting and settling
// until everyone has enough, there is nothing left to read, or someone stops it. It costs nothing: with PAY=yes the
// short questions go to a paid model instead, and `--dollars` then says how much it may spend.
//   node scripts/pipeline/collect.mjs start [--enough 40] [--each 1500] [--round 40] [--hours 72]
//   node scripts/pipeline/collect.mjs status        where it stands
//   node scripts/pipeline/collect.mjs stop          finishes the item in hand, then stops
//   node scripts/pipeline/collect.mjs mark 3 ok     a sample was read and passed (or: failed)
// `start` lets go of the terminal and the app that started it, so closing either changes nothing. Every finished item is
// saved at once and never done again: after a crash or a restart, `start` goes on from there. The computer is kept
// awake only while this runs, and no setting is changed. On a battery below 40% it rests until it is plugged in,
// and plugged in it still rests below 25%: a small charger gives less than a working model takes.
// Every 100 accepted predictions make a batch in work/batches/. A random 25 of each are set aside to be read by people
// beside their page. Nothing reaches the site from a batch that has not passed, and a failed one stops the run.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { PAYING, arg, appendLine, at, byId, hash, log, readJson, readLines, sleep, work, writeJson } from './lib/util.mjs';

const LOCK = work('collect.pid'), STOP = work('stop'), WAIT = work('wait'), PROGRESS = work('progress.json'), LOG = work('collect.log'), BATCH = 100, SAMPLE = 25, WAITING = 6;
/** The run and the step it is in, if they are still going. A number alone is not enough: after a restart it may belong to another program. */
const alive = (pid) => Boolean(pid) && spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout.includes('scripts/pipeline/');
const running = () => { const [run, now] = fs.existsSync(LOCK) ? fs.readFileSync(LOCK, 'utf8').split(' ').map(Number) : []; return alive(run) ? run : alive(now) ? now : 0; };
export const batches = () => (fs.existsSync(work('batches')) ? fs.readdirSync(work('batches')).filter((f) => /^\d+\.json$/.test(f)).map((f) => readJson(work('batches', f))).sort((a, b) => a.n - b.n) : []);
const DUE = ['right', 'close', 'wrong'];
/** Dollars spent on the decision model by the steps of this run: four cents per million tokens. */
const spent = () => readLines(work('spent.jsonl')).reduce((s, r) => s + r.tokens, 0) * 0.04 / 1e6;

export function standing() {
  const cards = [...byId(work('cards.jsonl')).values()], accepted = [...byId(work('accepted.jsonl')).values()], settled = [...byId(work('settled.jsonl')).values()], good = accepted.filter((r) => !r.out);
  const people = {}, of = (id) => (people[id] ??= { read: 0, accepted: 0, due: 0, open: 0 });
  for (const c of cards) of(c.person).read++;
  for (const c of good) of(c.person).accepted++;
  for (const r of settled) if (DUE.includes(r.verdict)) of(r.person).due++; else if (r.verdict === 'open') of(r.person).open++;
  return { read: cards.length, accepted: good.length, settled: settled.filter((r) => DUE.includes(r.verdict)).length, open: settled.filter((r) => r.verdict === 'open').length, unsettled: settled.filter((r) => !r.verdict).length, dollars: +spent().toFixed(3), people };
}
/** Puts finished predictions that are in no batch yet into the next one, once there are enough, and draws its sample. */
function batch(last = false) {
  const all = batches(), taken = new Set(all.flatMap((b) => b.ids)), rows = [...byId(work('settled.jsonl')).values()].filter((r) => r.verdict && !taken.has(r.id));
  while (rows.length >= BATCH || (last && rows.length)) {
    const n = (all.at(-1)?.n ?? 0) + 1, ids = rows.splice(0, BATCH).map((r) => r.id), sample = [...ids].sort((a, b) => hash(`${n}${a}`).localeCompare(hash(`${n}${b}`))).slice(0, SAMPLE);
    const b = { n, on: new Date().toISOString(), mark: 'waiting', sample, ids };
    writeJson(work('batches', `${n}.json`), b); all.push(b);
    log(`batch ${n}: ${ids.length} predictions, ${sample.length} set aside to be read`);
  }
}
const step = (file, ...rest) => new Promise((done) => {
  const child = spawn(process.execPath, [at('scripts/pipeline', file), ...rest.map(String)], { stdio: 'inherit' });
  fs.writeFileSync(LOCK, `${process.pid} ${child.pid}`);
  child.on('error', () => done(false)).on('exit', (code) => done(code === 0));
});

/** Whether to rest, from what `pmset -g batt` says and whether it is resting now. Once it rests it goes on only when plugged in and back at 50%. */
export function rests(batt, resting) {
  const unplugged = batt.includes("'Battery Power'"), left = Number(/(\d+)%/.exec(batt)?.[1] ?? 100);
  return resting ? unplugged || left < 50 : left < (unplugged ? 40 : 25);
}
/** Keeps a laptop awake while there is work or while it charges for more, and lets it sleep while it rests on its battery. Returns what ends it. */
function power() {
  if (process.platform !== 'darwin') return () => {};
  let awake = null;
  const look = () => {
    const batt = spawnSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }).stdout ?? '', was = fs.existsSync(WAIT), rest = rests(batt, was), up = !rest || !batt.includes("'Battery Power'");
    if (rest && !was) { log('the battery is low, resting until it has charged'); fs.writeFileSync(WAIT, ''); }
    if (!rest && was) { log('on again'); fs.rmSync(WAIT, { force: true }); }
    if (!up && awake) { awake.kill(); awake = null; }
    if (up && !awake) { awake = spawn('caffeinate', ['-is', '-w', String(process.pid)], { stdio: 'ignore' }); awake.on('error', () => {}); }
  };
  look();
  const timer = setInterval(look, 60_000);
  return () => { clearInterval(timer); awake?.kill(); fs.rmSync(WAIT, { force: true }); };
}

async function run() {
  const enough = arg('--enough', '40'), each = arg('--each', '1500'), round = arg('--round', '40'), until = Date.now() + Number(arg('--hours', '72')) * 36e5, dollars = Number(arg('--dollars', '0'));
  fs.writeFileSync(LOCK, String(process.pid));
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => fs.writeFileSync(STOP, ''));
  const rest = power();
  const first = spent();
  let failed = 0, idle = 0, why = '';
  for (let k = 1; !why; k++) {
    const before = standing(), t = Date.now();
    if (PAYING && spent() - first >= dollars) { why = 'the money is spent'; break; }
    if (k === 1) await step('2-pick.mjs', '--each', each);
    await step('3-cards.mjs', 'screen', '--enough', enough, '--ahead', '8') && PAYING && await step('3-cards.mjs', 'ask');
    const ok = await step('3-cards.mjs', 'read', '--limit', round, '--enough', enough) && await step('3-cards.mjs', 'doubt') && await step('3-cards.mjs', 'check') && await step('3-cards.mjs', 'prove') && await step('4-accept.mjs') && await step('5-settle.mjs');
    batch();
    const now = standing(), waiting = batches().filter((b) => b.mark === 'waiting').length;
    writeJson(PROGRESS, { on: new Date().toISOString(), pid: process.pid, round: k, minutes: +((Date.now() - t) / 6e4).toFixed(1), waiting, ...now });
    log(`round ${k}: ${now.read} read, ${now.accepted} accepted, ${now.settled} settled, ${now.open} still open, ${now.unsettled} without an answer, $${now.dollars}`);
    failed = ok ? 0 : failed + 1; idle = now.read === before.read && now.settled + now.unsettled === before.settled + before.unsettled ? idle + 1 : 0;
    if (fs.existsSync(STOP)) why = 'asked to stop';
    else if (batches().some((b) => b.mark === 'failed')) why = 'a sample failed';
    else if (Date.now() > until) why = 'time is up';
    else if (failed >= 12) why = 'the steps keep failing';
    else if (idle >= 3 && ok) why = 'nothing left to read';
    else if (waiting >= WAITING) why = `${waiting} samples are waiting to be read`;
    else if (!ok || idle) for (let i = 0; i < 60 && !fs.existsSync(STOP); i++) await sleep(ok ? 1000 : 5000); // the model or the network may be back in a while
  }
  if (why === 'nothing left to read') batch(true);
  log(`stopped: ${why}`);
  writeJson(PROGRESS, { ...readJson(PROGRESS, {}), stopped: why });
  rest();
  fs.rmSync(LOCK, { force: true });
}

if (process.argv[1]?.endsWith('collect.mjs')) {
  const what = process.argv[2];
  if (what === 'run') await run();
  else if (what === 'start') {
    if (running()) { console.log(`still running (${running()})`); process.exit(0); }
    fs.rmSync(STOP, { force: true });
    const out = fs.openSync(LOG, 'a'), child = spawn(process.execPath, [at('scripts/pipeline/collect.mjs'), 'run', ...process.argv.slice(3)], { detached: true, stdio: ['ignore', out, out], cwd: at() });
    child.unref();
    console.log(`started (${child.pid}), log in work/collect.log`);
  } else if (what === 'stop') { fs.writeFileSync(STOP, ''); console.log(running() ? 'will stop after the item in hand' : 'was not running'); }
  else if (what === 'mark') {
    const n = process.argv[3], b = readJson(work('batches', `${n}.json`)), mark = process.argv[4];
    if (!b || !['ok', 'failed', 'waiting'].includes(mark)) { console.error('usage: collect.mjs mark <batch> ok|failed|waiting'); process.exit(2); }
    writeJson(work('batches', `${n}.json`), { ...b, mark }); appendLine(work('marks.jsonl'), { n: Number(n), mark, on: new Date().toISOString() }); console.log(`batch ${n}: ${mark}`);
  } else {
    const s = standing(), pid = running();
    console.log(pid ? `running (${pid})${fs.existsSync(WAIT) ? ', resting until the laptop has charged' : ''}` : `not running: ${readJson(PROGRESS, {}).stopped ?? 'never finished a round'}`);
    const { people, ...rest } = s; console.log(rest);
    console.log(Object.entries(people).sort((a, b) => b[1].due - a[1].due).map(([id, p]) => `${id.padEnd(22)} read ${String(p.read).padStart(4)}  accepted ${String(p.accepted).padStart(3)}  due ${String(p.due).padStart(3)}  open ${p.open}`).join('\n'));
    for (const b of batches()) console.log(`batch ${b.n}: ${b.ids.length}, ${b.mark}`);
  }
}
