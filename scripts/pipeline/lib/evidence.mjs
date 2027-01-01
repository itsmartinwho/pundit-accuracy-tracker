// Evidence for one claim: news and official pages found by search, and official figures for economic claims.
import { NOT_EVIDENCE, SHARED } from '../config.mjs';
import { at, getText, readJson, work, writeJson, domain } from './util.mjs';
import { norm, sentences } from './text.mjs';
import { search } from './exa.mjs';

// Official series from the St. Louis Fed (free, no key), added when a claim is about them.
export const SERIES = [
  { id: 'USREC', test: /\brecession|economic (?:downturn|contraction)|depression\b/i, name: 'US recession months, as dated by the NBER (1 = recession)' },
  { id: 'CPIAUCSL', test: /\binflation|consumer prices|CPI\b/i, name: 'US consumer prices, change on a year earlier, percent', yoy: true },
  { id: 'UNRATE', test: /\bunemployment|jobless rate\b/i, name: 'US unemployment rate, percent' },
  { id: 'FEDFUNDS', test: /\bfed(?:eral reserve)?\b.*\b(?:rate|cut|hike|raise)|interest rates?|rate (?:cut|hike)s?\b/i, name: 'US federal funds rate, monthly average, percent' },
  { id: 'A191RL1Q225SBEA', test: /\bGDP|economic growth|economy (?:is |will |to |will be )?(?:grow|shrink|contract)/i, name: 'US real GDP growth, quarterly, annualised percent' },
  { id: 'SP500', test: /\bS&P|stock market|stocks\b/i, name: 'S&P 500, month end', monthly: true },
  { id: 'GASREGW', test: /\bgas(?:oline)? prices?|gallon\b/i, name: 'US regular gasoline, dollars a gallon', monthly: true },
  { id: 'CBBTCUSD', test: /\bbitcoin\b/i, name: 'Bitcoin, US dollars, month end', monthly: true },
  { id: 'DFEDTARU', test: /\bbasis points?|bps\b|\bfed(?:eral reserve)?\b.*\b(?:meeting|cuts?|hikes?|raises?|rates?)\b/i, name: 'US federal funds target, upper end, percent, at each change', changes: true },
  { id: 'DGS10', test: /\b10-year|treasury yields?|bond yields?\b/i, name: 'US 10-year Treasury yield, percent, month end', monthly: true },
  { id: 'DGS2', test: /\b2-year|yield curve\b/i, name: 'US 2-year Treasury yield, percent, month end', monthly: true },
  { id: 'DCOILWTICO', test: /\boil\b|\bcrude\b|\bWTI\b/i, name: 'Crude oil (WTI), dollars a barrel, month end', monthly: true },
  { id: 'NASDAQCOM', test: /\bnasdaq|tech stocks\b/i, name: 'Nasdaq Composite, month end', monthly: true },
  { id: 'DJIA', test: /\bdow\b/i, name: 'Dow Jones Industrial Average, month end', monthly: true },
  { id: 'VIXCLS', test: /\bVIX\b/, name: 'VIX volatility index, month end', monthly: true },
  { id: 'DTWEXBGS', test: /\b(?:US|U\.S\.|American|the) dollar\b/i, name: 'US dollar against other currencies, broad index, month end', monthly: true },
  { id: 'PAYEMS', test: /\bpayrolls?|jobs? (?:report|growth|numbers|losses)|(?:million|thousand|\d) jobs\b/i, name: 'US jobs outside farming, thousands' },
  { id: 'CSUSHPISA', test: /\b(?:home|house|housing) prices?\b/i, name: 'US home prices, Case-Shiller index' },
  { id: 'HOUST', test: /\bhousing starts\b/i, name: 'US housing starts, thousands a year' },
  { id: 'MEHOINUSA672N', test: /\bhousehold income\b/i, name: 'US real median household income, dollars, by year' },
  { id: 'FYFSD', test: /\b(?:federal |budget )?deficit\b/i, name: 'US federal surplus or deficit by fiscal year, millions of dollars' },
  { id: 'GFDEBTN', test: /\b(?:national|federal|government) debt\b/i, name: 'US federal debt, millions of dollars, by quarter' },
  { id: 'MORTGAGE30US', test: /\bmortgage rates?\b/i, name: 'US 30-year mortgage rate, percent', monthly: true },
];
export async function officialFigures(claim, from, to) {
  const out = [];
  for (const s of SERIES.filter((x) => x.test.test(claim)).slice(0, 2)) {
    const file = work('fred', `${s.id}.json`);
    let rows = readJson(file);
    if (!rows) {
      const csv = await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${s.id}&cosd=2015-01-01`);
      rows = csv.trim().split('\n').slice(1).map((l) => l.split(',')).filter((r) => r[1] && r[1] !== '.').map(([d, v]) => [d, Number(v)]);
      if (s.yoy) rows = rows.map(([d, v], i) => [d, i >= 12 ? Number((100 * (v / rows[i - 12][1] - 1)).toFixed(1)) : null]).filter((r) => r[1] !== null);
      if (s.changes) rows = rows.filter(([, v], i) => !i || v !== rows[i - 1][1]);
      if (s.monthly) rows = [...new Map(rows.map(([d, v]) => [d.slice(0, 7), [d, v]])).values()];
      writeJson(file, rows);
    }
    const span = rows.filter(([d]) => d >= from && d <= to);
    if (s.changes && !span.length) { const last = rows.filter(([d]) => d < from).at(-1); if (last) span.push(last); }
    if (span.length) out.push({ url: `https://fred.stlouisfed.org/series/${s.id}`, title: s.name, date: span[span.length - 1][0], official: true, text: span.map(([d, v]) => `${s.changes ? d : d.slice(0, 7)}: ${v}`).join('; ') });
  }
  return out;
}

/** The part of a page that talks about the claim. */
export function passage(text, about, chars = 900) {
  const keys = new Set(norm(about).split(/[^a-z0-9%$]+/).filter((w) => w.length > 3));
  const s = sentences(text);
  const score = s.map((x) => { const w = new Set(norm(x).split(/[^a-z0-9%$]+/)); return [...keys].filter((k) => w.has(k)).length; });
  let best = 0, at = 0;
  for (let i = 0; i < s.length; i++) { const v = (score[i] || 0) * 2 + (score[i + 1] || 0) + (score[i + 2] || 0); if (v > best) { best = v; at = i; } }
  let out = '';
  for (let i = at; i < s.length && out.length < chars; i++) out += `${s[i]} `;
  return out.trim().slice(0, chars);
}

/** Questions many people answered have one official answer, looked up once and kept in data/shared.json. */
function officialAnswer(id) {
  const s = SHARED.find((x) => x.id === id), f = readJson(at('data/shared.json'), {})[id];
  return s && f ? [{ url: f.url, title: `${f.title}: the official result`, date: s.due, official: true, text: f.what }] : [];
}

export const barred = (url) => NOT_EVIDENCE.some((b) => domain(url) === b || domain(url).endsWith(`.${b}`));
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export async function gather(c, today, second = false) {
  const to = [addDays(c.deadline, 400), today].sort()[0];
  const query = second ? `What happened: ${c.claim}` : c.lookup || c.claim;
  const objective = `News reports or official pages published between ${c.said} and ${to} that state what actually happened: ${c.claim} (by ${c.deadline}). Put reports of the final result first. Leave out opinion, forecasts, polls and betting markets.`;
  const row = await search({ query, objective, from: c.said, to, results: 10 });
  const seen = new Set();
  const pages = row.results
    .filter((r) => !barred(r.url))
    .filter((r) => r.url !== c.url && r.date > c.said && r.date <= to && !seen.has(domain(r.url) + r.title) && seen.add(domain(r.url) + r.title))
    .map((r) => ({ url: r.url, title: r.title, date: r.date, text: passage(r.text, `${c.claim} ${c.lookup}`) }))
    .filter((r) => r.text.length > 80)
    // Pages from after the deadline can say how it ended; the search order breaks ties.
    .map((r, i) => ({ ...r, order: i - (r.date >= addDays(c.deadline, -3) ? 4 : 0) })).sort((a, b) => a.order - b.order).slice(0, 6);
  return [...officialAnswer(c.shared), ...(await officialFigures(c.claim, c.said.slice(0, 7) + '-01', to)), ...pages.map(({ order, ...r }) => r)];
}
