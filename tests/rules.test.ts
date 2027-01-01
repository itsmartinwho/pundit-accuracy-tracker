import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { lateLimit, mustLast, problem, sounded, statedPercent, surety, verdictProblem } from '../scripts/pipeline/lib/rules.mjs';
// @ts-expect-error plain JavaScript
import { barred } from '../scripts/pipeline/lib/evidence.mjs';
// @ts-expect-error plain JavaScript
import { signedBy } from '../scripts/pipeline/lib/byline.mjs';
// @ts-expect-error plain JavaScript
import { candidates, mendQuote, quoteInText, sameWords, sentences, speakers, wholeQuote, yearlyList } from '../scripts/pipeline/lib/text.mjs';

const good = { claim: 'Joe Biden wins the 2020 US presidential election', quote: 'Biden will win in November', deadline: '2020-11-03', topic: 'elections', certainty: 'certain', percent: 0 };
const page = { said: '2020-08-01', sentence: 'I think “Biden will win in November,” and it will not be close.' };

describe('what counts', () => {
  it('accepts a dated claim whose quote is in the page', () => expect(problem(good, page)).toBeNull());
  it('refuses a quote that is not in the page', () => expect(problem({ ...good, quote: 'Biden is certain to win' }, page)).toBe('quote is not in the page'));
  it('refuses a deadline that had passed', () => expect(problem({ ...good, deadline: '2020-07-01' }, page)).toBe('deadline before the statement'));
  it('refuses a date that does not exist', () => expect(problem({ ...good, deadline: '2020-02-31' }, page)).toBe('no deadline'));
  it('refuses a missing date', () => expect(problem({ ...good, deadline: '' }, page)).toBe('no deadline'));
  it('refuses a long quote', () => {
    const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen';
    expect(problem({ ...good, quote: long }, { ...page, sentence: long })).toBe('quote length');
  });
  it('refuses a chance of half or less', () => expect(problem({ ...good, percent: 40 }, page)).toBe('percent'));
});

describe('quotes', () => {
  it('ignores curly quotes, case and spacing', () => expect(quoteInText('it’s going   to Fall', 'He said: "It\'s going to fall."')).toBe(true));
  it('does not accept changed words', () => expect(quoteInText('it is going to fall', 'It\'s going to fall')).toBe(false));
  it('does not accept a fragment too short to mean anything', () => expect(quoteInText('fall', 'It will fall')).toBe(false));
});

describe('how sure', () => {
  it('uses the words when there is no number', () => expect(surety({ certainty: 'likely', percent: 0 })).toBe('likely'));
  it.each([[95, 'certain'], [90, 'certain'], [89, 'likely'], [70, 'likely'], [69, 'leaning'], [51, 'leaning']])('puts %i%% under %s', (percent, group) => expect(surety({ certainty: 'certain', percent })).toBe(group));
});

describe('verdicts', () => {
  const today = '2026-12-22';
  it('gives a late arrival as long again as they had given themselves', () => expect(lateLimit('2020-01-01', '2020-03-01')).toBe('2020-04-30'));
  it('never gives more than a year', () => expect(lateLimit('2016-01-01', '2020-01-01')).toBe('2020-12-31'));
  it('refuses "close" for something that came too late', () => expect(verdictProblem({ said: '2020-01-01', deadline: '2020-03-01', verdict: 'close', happenedOn: '2021-01-01' }, today)).toBe('too late to be close'));
  it('refuses "open" once the date has passed', () => expect(verdictProblem({ said: '2020-01-01', deadline: '2020-03-01', verdict: 'open' }, today)).toBe('open after its deadline'));
  it('refuses something settled before it was said', () => expect(verdictProblem({ said: '2020-02-01', deadline: '2020-03-01', verdict: 'right', happenedOn: '2020-01-01' }, today)).toBe('settled before it was said'));
  it('refuses an early verdict without a date', () => expect(verdictProblem({ said: '2026-02-01', deadline: '2027-03-01', verdict: 'wrong' }, today)).toBe('settled early without a date'));
});

describe('finding sentences', () => {
  it('does not cut at abbreviations', () => expect(sentences('Mr. Trump will win. It is over.')).toEqual(['Mr. Trump will win.', 'It is over.']));
  it('knows who is talking in a transcript', () => expect(speakers(['HANNITY: Hello.', 'It will rain.', 'GINGRICH: No.'])).toEqual(['HANNITY', 'HANNITY', 'GINGRICH']));
  it('uses no line of a conversation that has no name on it', () => {
    const doc = { text: 'Rogan talks to a guest.\nROGAN: Hello there.\nGUEST: Hello.\n...\nWithin the next two years Rogan and I will see robots in every hospital.' };
    expect(candidates(doc, { surname: 'Rogan', own: false, limit: 10 })).toEqual([]);
  });
  it('leaves out what another speaker says', () => {
    const doc = { text: 'HANNITY: Republicans will win the House this November.\nGINGRICH: Democrats will win the Senate this November.' };
    expect(candidates(doc, { surname: 'Hannity', own: false, limit: 10 }).map((c: { sentence: string }) => c.sentence)).toEqual(['HANNITY: Republicans will win the House this November.']);
  });
});

describe('a quote with a slip in it', () => {
  const page = 'He thought about it for a while. We will have more than one million robotaxis on the road by next year, he said to the room.';
  it('is replaced by the words on the page', () => {
    const q = mendQuote('We will have over one million robotaxis on the road', 'Tesla has more than a million robotaxis on the road in 2020', page);
    expect(quoteInText(q, page)).toBe(true);
    expect(q).toContain('one million robotaxis on the road');
  });
  it('is cut to fourteen words', () => {
    const q = mendQuote('We will have more than one million robotaxis on the road by next year, he said to the room', 'Tesla has a million robotaxis', page);
    expect(q!.split(/\s+/).length).toBeLessThanOrEqual(14);
    expect(quoteInText(q, page)).toBe(true);
  });
  it('is not invented when the page does not say it', () => { expect(mendQuote('Bitcoin reaches one hundred thousand dollars', 'Bitcoin reaches $100,000', page)).toBeNull(); });
});

describe('a page of predictions for a year', () => {
  it('is known by its title', () => { expect(yearlyList('My 2024 predictions')).toBe(true); expect(yearlyList('What to expect in AI in 2026')).toBe(true); });
  it('is not a look back at one', () => { expect(yearlyList('A look back at my predictions for 2022')).toBe(false); expect(yearlyList('A Decade of Predictions')).toBe(false); });
  it('lends its year to every line', () => {
    const doc = { title: 'My predictions for 2024', text: 'Hello all of you.\n- A large airline goes bankrupt and is sold' };
    expect(candidates(doc, { surname: 'Silver', own: true, limit: 10 }).map((c: { sentence: string }) => c.sentence)).toEqual(['- A large airline goes bankrupt and is sold']);
  });
});

describe('a stated percentage', () => {
  it('counts when the number was said', () => { expect(statedPercent(70, 'I give it a 70% chance')).toBe(70); });
  it('counts when the other side of it was said', () => { expect(statedPercent(80, 'Trump has a 20 percent chance')).toBe(80); });
  it('does not count when they only sounded sure', () => { expect(statedPercent(100, 'I am certain we will not have to wait')).toBe(0); });
  it('does not count when the number is part of the claim', () => { expect(statedPercent(90, 'they will vote roughly 90% for the Democrats', 'They vote roughly 90% for Democrats')).toBe(0); });
  it('is not taken from a year or a decimal', () => { expect(statedPercent(80, 'by 2080 it will be 80.5')).toBe(0); });
});

describe('the same statement in two reports', () => {
  it('is recognised by the words inside the quotation marks', () => {
    expect(sameWords('Robert Reich made a bold prediction in his latest newsletter: “ Biden will win in 2024.”', '“Biden will win in 2024,” Reich concluded.')).toBe(true);
  });
  it('is not confused with another election', () => { expect(sameWords('Biden will win Georgia in 2020', 'Biden will win in 2024')).toBe(false); });
});

describe('a page that may decide an outcome', () => {
  it('is not one that keeps score of predictions, or that readers cannot check', () => {
    expect(barred('https://avow.ai/elon-musk/x')).toBe(true);
    expect(barred('https://www.politifact.com/x')).toBe(true);
    expect(barred('https://exa.ai/library/election/contest/x')).toBe(true);
  });
  it('can be a news or official page', () => { expect(barred('https://apnews.com/article/x')).toBe(false); expect(barred('https://www.archives.gov/electoral-college/2020')).toBe(false); });
});

describe('who signed a post', () => {
  const silver = { name: 'Nate Silver' }, hanson = { name: 'Victor Davis Hanson', aliases: ['Victor Hanson'] };
  it('is the person', () => { expect(signedBy(['Nate Silver'], silver)).toBe(true); expect(signedBy(['Victor Hanson'], hanson)).toBe(true); });
  it('is not a colleague on the same site', () => expect(signedBy(['Eli McKown-Dawson'], silver)).toBe(false));
  it('can be shared', () => expect(signedBy(['Eli McKown-Dawson', 'Nate Silver'], silver)).toBe(true));
  it('is taken to be the owner when there is no name', () => expect(signedBy([], silver)).toBe(true));
});

describe('a quote that was cut short', () => {
  it('gets back how sure they were', () => expect(wholeQuote("he's going to win that", "I think he's going to win that.")).toBe("I think he's going to win that"));
  it('gets back the start of a long sentence', () => expect(wholeQuote('Republicans will lose the House', 'After everything that has happened to the party over this year and the last, I think Republicans will lose the House in November.')).toBe('I think Republicans will lose the House in November'));
  it('stops where the reporter speaks', () => expect(wholeQuote('Tesla will be profitable', 'The company said nothing, but “Tesla will be profitable this year,” Musk wrote on Friday.')).toBe('Tesla will be profitable this year'));
  it('never passes fourteen words', () => {
    const long = 'I would be shocked if we do not achieve full self-driving safer than human this year in every city';
    expect(wholeQuote('full self-driving safer than human this year', long).split(' ').length).toBeLessThanOrEqual(14);
  });
  it('is not turned round by a lone "not"', () => expect(wholeQuote('full self-driving safer than human this year', 'I would be shocked if we do not achieve full self-driving safer than human this year.')).not.toMatch(/^not/));
  it('stays as it is when the sentence is not there', () => expect(wholeQuote('something else entirely', 'I think it will rain.')).toBe('something else entirely'));
});

describe('how sure they sounded', () => {
  it('hears "I think" as leaning', () => { expect(sounded('certain', 'I think Trump will get reelected')).toBe('leaning'); });
  it('hears it when it comes just before the quote', () => { expect(sounded('certain', 'the Fed will cut', 'Well, I don’t think the Fed will cut this week')).toBe('leaning'); });
  it('does not hear one that is about something else', () => { expect(sounded('certain', 'the Fed will cut next week', 'I think you are lovely and we all had a very good evening here, and the Fed will cut next week')).toBe('certain'); });
  it('never takes "probably" for certain', () => { expect(sounded('certain', 'that is probably next month')).toBe('likely'); });
  it('hears "almost certainly" as certain', () => { expect(sounded('likely', 'he almost certainly isn’t going to win the state')).toBe('certain'); });
  it('leaves the rest as it was read', () => { expect(sounded('likely', 'he will win')).toBe('likely'); });
});

describe('claims that have to last', () => {
  it('are known by their words', () => {
    for (const c of ['The United States will have divided government for the next two years', 'Rates stay above 3% through 2028', 'Tesla does not ship it by 2028', 'He is president for three more years']) expect(mustLast(c), c).toBe(true);
    for (const c of ['Republicans win the House in 2028', 'Gold reaches $5,000 by the end of 2027', 'The Fed cuts rates in 2027']) expect(mustLast(c), c).toBe(false);
  });
});
