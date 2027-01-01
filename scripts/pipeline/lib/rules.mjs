// The parts of docs/RULES.md that code can check. Used by the pipeline and by the tests.
import { quoteInText, words } from './text.mjs';

export const TOPICS = ['elections', 'politics', 'economy', 'technology', 'world', 'society'];
export const CERTAINTY = ['certain', 'likely', 'leaning'];
export const BOLDNESS = ['safe', 'split', 'bold'];
export const VERDICTS = ['right', 'close', 'wrong', 'open'];
export const POINTS = { right: 1, close: 0.5, wrong: 0 };

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const yearsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 31557600000;

/** Why an extracted prediction cannot be used, or null when it can. */
export function problem(x, { sentence, said }) {
  if (!isDate(said)) return 'no date for the statement';
  if (!isDate(x.deadline)) return 'no deadline';
  if (x.deadline < said) return 'deadline before the statement';
  if (yearsBetween(said, x.deadline) > 15) return 'deadline too far away';
  if (!quoteInText(x.quote, sentence)) return 'quote is not in the page';
  if (words(x.quote) > 14 || words(x.quote) < 3) return 'quote length';
  if (words(x.claim) < 4 || words(x.claim) > 26) return 'claim length';
  if (!TOPICS.includes(x.topic)) return 'topic';
  if (!CERTAINTY.includes(x.certainty)) return 'certainty';
  if (x.percent && (x.percent < 51 || x.percent > 100)) return 'percent';
  return null;
}

/** The plain words in and just before the quote outrank a model's ear for tone. */
export function sounded(certainty, quote, sentence = '') {
  const at = sentence.indexOf(quote.slice(0, 40)), words = (at > 0 ? sentence.slice(Math.max(0, at - 40), at) : '') + quote;
  if (/\b(?:almost certain|all but certain|very confident|no doubt|guarantee|definitely|absolutely|no way|no chance)/i.test(words)) return 'certain';
  if (/\b(?:I|we)(?: (?:do|do not|don['’]t|still|also|just|personally))* think\b/i.test(words)) return 'leaning';
  if (certainty === 'certain' && /\b(?:probably|likely|expect|believe|belief|bet|should)\b/i.test(words)) return 'likely';
  return certainty;
}

/** A stated percentage decides the group; otherwise the words do. */
export const surety = ({ certainty, percent }) => (percent ? (percent >= 90 ? 'certain' : percent >= 70 ? 'likely' : 'leaning') : certainty);

/** The latest date on which a late arrival can still be "close": as long again as they had given, at most a year. */
export function lateLimit(said, deadline) {
  const span = Math.min(Date.parse(deadline) - Date.parse(said), 365 * 86400000);
  return new Date(Date.parse(deadline) + span).toISOString().slice(0, 10);
}

/** A verdict must agree with its own dates. Returns the reason it does not, or null. */
export function verdictProblem({ said, deadline, verdict, happenedOn }, today) {
  if (verdict === 'open' && deadline <= today) return 'open after its deadline';
  if (verdict === 'open' && happenedOn) return 'open but settled';
  if (verdict !== 'open' && happenedOn && happenedOn < said) return 'settled before it was said';
  if (verdict !== 'open' && deadline > today && !happenedOn) return 'settled early without a date';
  if (verdict === 'close' && happenedOn && happenedOn > lateLimit(said, deadline)) return 'too late to be close';
  return null;
}

/** A claim that something lasts, or never happens, cannot be right before its last day: "divided government for the next two years" is still running. */
export const mustLast = (claim) => /\b(?:for|over|during|throughout) (?:the )?(?:next|coming|rest|whole|entire|full)\b|\bfor (?:at least )?(?:\w+|\d+) (?:more )?(?:months|years|terms)\b|\b(?:until|through|throughout|remains?|stays?|keeps?|continues?|never|not|no|neither|nobody|none)\b/i.test(claim);

/** A percentage counts only if the number is in what they said: "I am certain" is not "100%". A number that is part of the claim itself, such as "90% of them vote for", says nothing about how sure they were. */
export const statedPercent = (percent, said, claim = '') => {
  const has = (n, text) => new RegExp(`(?<![\\d.])${n}(?![\\d]|\\.\\d)`).test(text);
  return percent > 50 && percent <= 100 && !has(percent, claim) && [percent, 100 - percent].some((n) => has(n, said)) ? percent : 0;
};
