import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { appendLine, byId, readLines } from '../scripts/pipeline/lib/util.mjs';
// @ts-expect-error plain JavaScript
import { chance, fit } from '../scripts/pipeline/lib/weigh.mjs';
// @ts-expect-error plain JavaScript
import { box, places } from '../scripts/pipeline/lib/wiki.mjs';
// @ts-expect-error plain JavaScript
import { allows } from '../scripts/pipeline/lib/robots.mjs';
// @ts-expect-error plain JavaScript
import { cardProblem } from '../scripts/pipeline/3-cards.mjs';
// @ts-expect-error plain JavaScript
import { reason, wasSettled } from '../scripts/pipeline/4-accept.mjs';
// @ts-expect-error plain JavaScript
import { answersAList, betterQuote, onlyDaysOnThePage } from '../scripts/pipeline/lib/text.mjs';
import { chancesFrom, hasDecider } from '../scripts/pipeline/lib/models.mjs';
// @ts-expect-error plain JavaScript
import { quotedBlocks, whose } from '../scripts/pipeline/lib/quoted.mjs';
// @ts-expect-error plain JavaScript
import { together } from '../scripts/pipeline/5-settle.mjs';
// @ts-expect-error plain JavaScript
import { rests } from '../scripts/pipeline/collect.mjs';

describe('a card', () => {
  const row = { person: 'nobody', doc: 'none', said: '2022-03-01', title: 'Notes', before: 'Rates are low.', sentence: 'I expect the Fed to raise rates above 4 percent by the end of 2022.', after: 'We will see.' };
  const card = { speaker: 'person', mode: 'forecast', strength: 'probable', condition: '', limit: 'by the end of 2022', known: 'open', test: 'clear', claim: 'The Federal Reserve raises its rate above 4 percent by the end of 2022', deadline: '2022-12-31', quote: 'I expect the Fed to raise rates above 4 percent', percent: 0 };
  const why = (x = {}) => cardProblem({ ...card, ...x }, row);
  it('passes when everything is there', () => expect(why()).toBe(''));
  it('fails when someone else speaks', () => expect(why({ speaker: 'other' })).toBe('speaker: other'));
  it('fails with an "if"', () => expect(why({ condition: 'if inflation stays high' })).toBe('a condition'));
  it('fails when it only might happen', () => expect(why({ strength: 'possible' })).toBe('only possible'));
  it('fails without words that set a day', () => expect(why({ limit: '' })).toBe('no limit'));
  it('fails when those words are not on the page', () => expect(why({ limit: 'before next summer' })).toBe('limit not on the page'));
  it('fails when it was already arranged', () => expect(why({ known: 'arranged' })).toBe('arranged'));
  it('fails when the quote is not theirs', () => expect(why({ quote: 'The central bank is bound to go up fast' })).toMatch(/quote/));
});

describe('settling', () => {
  const claim = { said: '2022-03-01', deadline: '2022-12-31' }, page = [{ url: 'https://en.wikipedia.org/wiki/X', title: 'X', text: 'On 2 November 2022 the bank raised the rate to 4 percent.' }];
  const read = { verdict: 'right', item: 1, proof: 'the bank raised the rate to 4 percent', happened_on: '2022-11-02', what_happened: 'The bank raised the rate to 4 percent on 2 November 2022.' };
  const fast = (choice: string) => ({ choice, probabilities: { [choice]: 0.9 } });
  it('counts when both agree and the words are there', () => expect(together(claim, read, fast('right'), page).verdict).toBe('right'));
  it('stays unsettled when they disagree', () => expect(together(claim, read, fast('wrong'), page).verdict).toBeNull());
  it('stays unsettled when the proof is not on the page', () => expect(together(claim, { ...read, proof: 'rates were raised all year long' }, fast('right'), page).verdict).toBeNull());
  it('stays unsettled when nothing was found', () => expect(together(claim, { ...read, verdict: 'cannot_tell' }, fast('cannot_tell'), page).verdict).toBeNull());
  const late = { ...read, verdict: 'late', happened_on: '2023-02-01', what_happened: 'The bank raised the rate to 4 percent on 1 February 2023.' }, unsure = { choice: 'wrong', probabilities: { wrong: 0.5, close: 0.4, right: 0.1 } };
  it('goes by the calendar when something came late', () => expect(together(claim, late, unsure, page).verdict).toBe('close'));
  it('calls it wrong when it came later than the time they had given', () => expect(together({ said: '2022-12-01', deadline: '2022-12-31' }, late, unsure, page).verdict).toBe('wrong'));
  it('stays unsettled when it happened before it was said', () => expect(together(claim, { ...read, happened_on: '2021-11-02' }, fast('right'), page).verdict).toBeNull());
});

describe('weighing answers', () => {
  it('is not thrown off by an answer that is always the same', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ f: { same: 5.293, tells: i % 2 }, y: i % 2 })), m = fit(rows);
    expect(chance(m, { same: 5.293, tells: 1 })).toBeGreaterThan(chance(m, { same: 5.293, tells: 0 }));
  });
  const rows = Array.from({ length: 60 }, (_, i) => ({ f: { useful: i % 2 ? 2 : -2, noise: (i * 7) % 5 }, y: i % 2 }));
  const model = fit(rows, { pull: 1 });
  it('learns which answers matter', () => expect(Math.abs(model.b[0])).toBeGreaterThan(5 * Math.abs(model.b[1])));
  it('gives a high chance to one and a low chance to the other', () => { expect(chance(model, { useful: 2, noise: 2 })).toBeGreaterThan(0.85); expect(chance(model, { useful: -2, noise: 2 })).toBeLessThan(0.15); });
  it('takes a missing answer as an average one', () => expect(chance(model, { useful: 2 })).toBeGreaterThan(0.85));
});

describe('free pages', () => {
  it('reads the box at the top of an article', () => {
    const b = box("{{Infobox election\n| election_date = November 5, 2024\n| nominee1 = '''[[Donald Trump]]'''\n| electoral_vote1 = 312<ref>AP</ref>\n| image1 = {{CSS image crop|x=1}}\n}}\nThe text.");
    expect(b).toBe('election date: November 5, 2024; nominee1: Donald Trump; electoral vote1: 312');
  });
  it('is empty without one', () => expect(box('Just text.')).toBe(''));
  it('finds the place that talks about the claim', () => expect(places(`${'Something else entirely happened there. '.repeat(40)}Georgia elected Raphael Warnock in the runoff on 6 December. ${'More of the same followed. '.repeat(40)}`, 'Raphael Warnock wins the Georgia runoff')).toContain('elected Raphael Warnock'));
  it('stays out where a site says so', () => { expect(allows('User-agent: *\nDisallow: /feed/', '/feed/').ok).toBe(false); expect(allows('User-agent: *\nDisallow: /private/', '/feed/').ok).toBe(true); });
});

describe('files written over days', () => {
  it('skips a line cut short by a crash and goes on after it', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rows-')), 'x.jsonl');
    fs.writeFileSync(f, '{"id":"a","v":1}\n{"id":"b","v":');
    appendLine(f, { id: 'c', v: 3 }); appendLine(f, { id: 'a', v: 4 });
    expect(readLines(f).length).toBe(3);
    expect(byId(f).get('a').v).toBe(4);
    expect(byId(f).get('c').v).toBe(3);
  });
});

describe('words inside a quoted block', () => {
  const page = '<p>Matt adds a point.</p><blockquote><p>The odds seem off to me.</p><blockquote><p>Deep down.</p></blockquote><p>I will be genuinely shocked if Democrats hold the House.</p></blockquote><p>This strikes me as right. Republicans will win the House &amp; the Senate.</p>';
  it('finds every block, one inside another included', () => {
    expect(quotedBlocks(page)).toHaveLength(1);
    expect(quotedBlocks(page)[0]).toContain('Deep down.');
    expect(quotedBlocks('<p>None here</p>')).toEqual([]);
  });
  it('tells their own words from words they quote', () => {
    expect(whose(page, 'I will be genuinely shocked if Democrats hold the House.')).toBe('quoted');
    expect(whose(page, 'Republicans will win the House & the Senate.')).toBe('own');
    expect(whose(page, 'Something the page never said.')).toBe('gone');
  });
});

describe('the quote under a claim', () => {
  const s = 'I predict that the S & P will top on January 15, 2016, at 2142, and then crumple below 1000 by June.';
  it('takes the run that shows the claim', () => expect(betterQuote('the S & P will top on January 15, 2016, at 2142', 'crumple below 1000 by June', 'The S&P falls below 1000 by June 2016', s)).toBe('crumple below 1000 by June'));
  it('keeps the old one when the words before the new one turn it round', () => {
    const t = 'Makers are unlikely to be able to generate more than 100 million doses in calendar year 2020.';
    expect(betterQuote('unlikely to be able to generate more than 100 million doses', 'generate more than 100 million doses in calendar year 2020', 'Makers generate no more than 100 million doses in calendar year 2020', t)).toBe('unlikely to be able to generate more than 100 million doses');
  });
  it('keeps the old one when the new one is not on the page or shows no more', () => {
    expect(betterQuote('will top on January 15', 'falls under 1000 by June', 'The S&P falls below 1000 by June 2016', s)).toBe('will top on January 15');
    expect(betterQuote('crumple below 1000 by June', 'then crumple below 1000 by June', 'The S&P falls below 1000 by June 2016', s)).toBe('crumple below 1000 by June');
  });
});

describe('what a claim may not add', () => {
  it('turns a day the page never names into its month', () => {
    expect(onlyDaysOnThePage('Green Bay wins against Detroit on 2021-09-19', 'I think Green Bay will win this weekend.')).toBe('Green Bay wins against Detroit in September 2021');
    expect(onlyDaysOnThePage('The caucus votes against it on January 6, 2021', 'They will vote against it on Wednesday.')).toBe('The caucus votes against it in January 2021');
  });
  it('keeps a day the page names, however it is written', () => {
    expect(onlyDaysOnThePage('The Fed cuts at the meeting on September 17, 2025', 'The meeting ends on Sept. 17.')).toBe('The Fed cuts at the meeting on September 17, 2025');
    expect(onlyDaysOnThePage('It passes by December 20, 2024', 'It will pass by Friday.')).toBe('It passes by December 20, 2024');
  });
  it('knows an answer to a list from a forecast', () => {
    expect(answersAList("WHO will designate another variant by year's end (75%): HOLD")).toBe(true);
    expect(answersAList('China will not reopen (80%): BUY to 90%')).toBe(true);
    expect(answersAList('I will hold my shares and expect gold to rise in 2024.')).toBe(false);
  });
});

describe('the free stand-in for the paid model', () => {
  it('is what runs unless somebody asks to pay', () => expect(hasDecider()).toBe(false));
  it('reads the chance of each answer off its tokens', () => {
    const t = (token: string, ...top: [string, number][]) => ({ token, logprob: 0, top_logprobs: top.map(([x, p]) => ({ token: x, logprob: Math.log(p) })) });
    const questions = { open: { type: 'noul' }, verdict: { type: 'choice', criteria: { right: '', wrong: '' } } };
    const p = chancesFrom([t('{"'), t('open'), t('":'), t(' false', [' false', 0.6], [' true', 0.2]), t(','), t(' "'), t('verdict'), t('":'), t(' "'), t('right', ['right', 0.9], ['wrong', 0.1]), t('"}')], questions);
    expect(p.open).toBeCloseTo(0.25); expect(p.verdict.right).toBeCloseTo(0.9);
  });
});

describe('what lets a card through', () => {
  const card = { sentence: 'Trump will win.', test: 'clear', fault: 'none' };
  it('stops at any fault found by the second reading', () => {
    expect(reason(card)).toBe('');
    expect(reason({ ...card, fault: 'known' })).toBe('second reading: known');
    expect(reason({ ...card, test: 'loose' })).toBe('loose');
  });
  it('drops what the writer calls settled or what had been announced', () => {
    expect(wasSettled({ says_done: 0.9, announced: 0 })).toBe(true);
    expect(wasSettled({ says_done: 0, announced: 0.05 })).toBe(true);
    expect(wasSettled({ says_done: 0.02, announced: 0.004 })).toBe(false);
  });
});

describe('resting on a low battery', () => {
  const batt = (from: string, left: number) => `Now drawing from '${from} Power'\n -InternalBattery-0 (id=1)\t${left}%; charging`;
  it('rests early when unplugged, late when a small charger cannot keep up', () => {
    expect([rests(batt('Battery', 41), false), rests(batt('Battery', 39), false)]).toEqual([false, true]);
    expect([rests(batt('AC', 26), false), rests(batt('AC', 24), false)]).toEqual([false, true]);
  });
  it('goes on once it is plugged in and has charged', () => {
    expect([rests(batt('Battery', 90), true), rests(batt('AC', 40), true), rests(batt('AC', 50), true)]).toEqual([true, true, false]);
  });
  it('never rests on a computer without a battery', () => expect(rests("Now drawing from 'AC Power'", false)).toBe(false));
});
