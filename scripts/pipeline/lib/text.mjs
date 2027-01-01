// Turning pages into plain text, text into sentences, and checking that a quote is really there.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

export const htmlToText = (html) => decode(html
  .replace(/<(script|style|svg|noscript|figure|form|button)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section|article|pre)>/gi, '\n\n')
  .replace(/<[^>]+>/g, ' '))
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Dates as people write them: "by 2026-11-03" becomes "by 3 November 2026". */
export const plainDates = (s) => s.replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (m, y, mo, d) => (MONTHS[mo - 1] ? `${Number(d)} ${MONTHS[mo - 1]} ${y}` : m));
export const norm = (s) => s.replace(/[‘’‚‛`]/g, "'").replace(/[“”„‟]/g, '"').replace(/…/g, '...').replace(/[–—]/g, '-').replace(/[*_#]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase();
export const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
/** The quote is in the text word for word, ignoring curly quotes, dashes, case and spacing. */
export const quoteInText = (quote, text) => {
  const q = norm(quote).replace(/^["'.\s]+|["'.,;\s]+$/g, '');
  return q.length >= 8 && norm(text).includes(q);
};

/** A model's quote with a slip in it, or one too long, becomes the run of at most fourteen words on the page that matches it best. Null when nothing does. */
export function mendQuote(quote, claim, page) {
  const run = page.split(/\s+/).filter(Boolean), clean = (w) => norm(w).replace(/[^a-z0-9%$]/g, '');
  const want = new Set(quote.split(/\s+/).map(clean).filter(Boolean)), about = new Set(claim.split(/\s+/).map(clean).filter((w) => w.length > 2));
  let best = null, top = 0;
  for (let i = 0; i < run.length; i++) for (let n = 5; n <= 14 && i + n <= run.length; n++) {
    const w = run.slice(i, i + n).map(clean), hit = new Set(w.filter((x) => want.has(x))).size;
    const score = hit + new Set(w.filter((x) => about.has(x))).size - 0.3 * w.filter((x) => !want.has(x)).length;
    if (hit >= Math.min(want.size, 14) * 0.7 && score >= top) { top = score; best = run.slice(i, i + n).join(' '); }
  }
  return best && best.replace(/^[^\w$“"'‘]+|[^\w%”"'’.!?)]+$/g, '');
}

// How people begin a prediction: what follows is weaker, or firmer, without it.
const LEAD = /^(?:(?:I|we)(?:['’]d)? (?:[a-z'’]+ ){0,3}?(?:think|believe|guess|expect|predict|suspect|bet|doubt|hope)\b|my (?:guess|bet|prediction|baseline)\b|(?:we['’]re |it['’]s |it will |will )?(?:probably|likely|very likely|most likely|hopefully|maybe|perhaps)\b|at (?:a minimum|least)\b|as long as\b|in all likelihood\b|in my view\b)/i;
const FILLER = /^(?:uh|um|well|and|so|but|look|now|yeah|ok|okay|because)[,.]?$/i;
const LOOSE = /^(?:below|above|of|to|the|an?|in|on|for|with|by|that|than|over|and|or|at|from|will|be)$/i;
const GOES_ON = /^(?:and|but|so|or|which|when|while|with|because|as|even|instead|though|he|she|it|they|we|I)$/i;
/** Give a quote back what was cut off it, such as "I think" or "by next year": the whole sentence or clause when that stays within fourteen words. */
export function wholeQuote(quote, sentence, most = 14) {
  const run = sentence.split(/\s+/).filter(Boolean), q = quote.split(/\s+/).filter(Boolean), bare = (w) => norm(w).replace(/[^a-z0-9%$]/g, '');
  let from = -1;
  for (let i = 0; i + q.length <= run.length && from < 0; i++) if (q.every((w, k) => bare(w) === bare(run[i + k]))) from = i;
  if (from < 0) return quote;
  let to = from + q.length, start = from, end = to;
  const opens = (w) => /^[^\w]*["“‘]/.test(w), closes = (w) => /["”][^\w]*$/.test(w) || /[.!?;][)’']?$/.test(w);
  while (start > 0 && !opens(run[start]) && !closes(run[start - 1]) && !/[:*>]/.test(run[start - 1]) && /\w/.test(run[start - 1])) start--;
  while (start < from && FILLER.test(run[start])) start++;
  while (end < run.length && !closes(run[end - 1]) && !/[*<]/.test(run[end])) end++;
  if (LOOSE.test(bare(run[to - 1]))) while (to < end && to - from < most) to++;
  if (to - start <= most) from = start;
  else for (let i = Math.max(start, to - most); i < from; i++) if (LEAD.test(run.slice(i, from).join(' '))) { from = i; break; }
  if (end - from <= most) to = end;
  else for (let i = to - 1; i < from + most && i < end - 1; i++) if (/,$/.test(run[i]) && GOES_ON.test(run[i + 1])) { to = i + 1; break; }
  return run.slice(from, to).join(' ').replace(/^[^\w$]+(?=[\w$])/, (x) => (x.includes('$') ? '$' : '')).replace(/[^\w%?!)]+$/, '');
}

const ABBR = /\b(?:Mr|Mrs|Ms|Dr|Sen|Rep|Gov|Gen|Lt|Col|St|Jr|Sr|vs|No|Inc|Corp|Co|U\.S|U\.K|D\.C|a\.m|p\.m|e\.g|i\.e|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\.$/;
export function sentences(text) {
  const out = [];
  for (const para of text.split(/\n+/)) {
    let start = 0;
    const re = /[.!?]["”’)]*(?=\s+["“‘([]?[A-Z0-9])/g;
    let m;
    while ((m = re.exec(para))) {
      const end = m.index + m[0].length;
      if (ABBR.test(para.slice(start, m.index + 1))) continue;
      out.push(para.slice(start, end).trim());
      start = end;
    }
    const rest = para.slice(start).trim();
    if (rest) out.push(rest);
  }
  return out.filter(Boolean);
}

const FUTURE = /\b(will|won['’]t|(?:i|we|you|he|she|it|they|that|there)['’]ll|shall|going to|gonna|predict(?:s|ed|ion|ions|ing)?|forecast(?:s|ing)?|expect(?:s|ed)?|bet(?:ting)?|odds|chance|probability|percent|likely|unlikely|probably|guarantee(?:d)?|never|inevitabl[ey]|headed (?:for|to)|on track|see(?:s|ing)? .{0,30} by|by (?:the end of|next|20\d\d)|would (?:be|win|lose|hit|reach|happen))\b/i;
const TIMED = /\b(20[12]\d|this (?:year|month|week|fall|summer|winter|spring|november|cycle|term)|next (?:year|month|week|fall|summer|winter|spring|election|president|few|couple|two|three|five|ten|decade|quarter)|by (?:the end|year|christmas|summer|election|january|february|march|april|may|june|july|august|september|october|november|december)|within|tonight|tomorrow|midterms?|election|nominee|nomination|primary|primaries|inaugurat\w+|year-?end|end of the year|in (?:one|two|three|four|five|six|ten|\d+) (?:years?|months?|weeks?|days?)|before)\b/i;

const LISTED = /^(?:[-•*►]|\d{1,2}[.):]|\(\d{1,2}\))\s*\S/;
const LABEL = /^(?:\*\*)?(?:►\s*)?([A-Z][\w.’' -]{2,40}?)(?:\*\*)?\s*(?:·|\||:|\(\d|\[\d|\d{1,2}:\d{2})/;
/** Who is speaking at each line of a transcript, when the page says so ("**Ben Shapiro · 01:37**", "HANNITY:").
 *  After a cut ("...") nobody knows until the next label. */
export function speakers(list) {
  let who = '';
  return list.map((s) => {
    if (/^(?:\.{3}|…)$/.test(s)) return (who = '');
    const m = LABEL.exec(s);
    if (m && words(m[1]) <= 4 && (/·|\d{1,2}:\d{2}/.test(s.slice(0, m[0].length + 14)) || m[1] === m[1].toUpperCase())) who = m[1].trim();
    return who;
  });
}

export const severalVoices = (text, who = speakers(sentences(text))) => new Set(who.filter(Boolean)).size > 1 || /^- \*\*Guests:\*\*/m.test(text);

/** "My predictions for 2024": on such a page the year stands in the title, so no line needs to repeat it. */
export const yearlyList = (title) => /\bpredict(?:s|ions?)\b|\bwhat to expect\b/i.test(title) && /\b20\d\d\b/.test(title) && !/look(?:ing)? back|review|past|graded?|how (?:did|my)|decade of/i.test(title);

/** Sentences worth showing to a model: they talk about the future, and time or a dated event is near.
 *  Pages by someone else also need the person's surname close by. */
export function candidates(doc, { surname, own, limit }) {
  const s = sentences(doc.text);
  const near = new RegExp(`\\b${surname}\\b`, 'i');
  const rows = [], seen = new Set(), who = speakers(s);
  // A conversation: a line without a name on it could be anyone's, so it is not used.
  const talk = severalVoices(doc.text, who), list = yearlyList(doc.title ?? '');
  s.forEach((sentence, i) => {
    const n = words(sentence);
    if (n < 5 || n > 90 || /\?["”]?$/.test(sentence) || !(FUTURE.test(sentence) || (list && LISTED.test(sentence)))) return;
    const around = s.slice(Math.max(0, i - 2), i + 2).join(' ');
    const timed = TIMED.test(sentence) ? 2 : TIMED.test(around) || list ? 1 : 0;
    if (!timed || seen.has(sentence)) return;
    seen.add(sentence);
    if (talk && !who[i]) return;
    if (who[i] && !near.test(who[i]) && !/unidentified|speaker/i.test(who[i])) return; // someone else is talking
    const close = own || near.test(who[i]) || near.test(s.slice(Math.max(0, i - 4), i + 3).join(' '));
    if (!close) return;
    const score = timed + (/\b(i|we)\b/i.test(sentence) ? 1 : 0) + (/predict|forecast|bet|odds|percent|%|guarantee|chance/i.test(sentence) ? 1 : 0) + (/["“”]/.test(around) && !own ? 1 : 0) + (near.test(around) && !own ? 1 : 0);
    rows.push({ i, sentence, speaker: who[i], before: s.slice(Math.max(0, i - 3), i).join(' ').slice(-600), after: s.slice(i + 1, i + 3).join(' ').slice(0, 300), score });
  });
  return rows.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).sort((a, b) => a.i - b.i);
}

const STOP = new Set('the a an of in to by and or is are be will not no does do for on at than more it its with from their his her as that this'.split(' '));
const bag = (s) => new Set(norm(s).split(/[^a-z0-9%$.]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w.length > 1 && !STOP.has(w)));
const shared = (x, y) => [...x].filter((w) => y.has(w)).length;
/** How much of the shorter text is in the longer one, 0 to 1. */
export const overlap = (a, b) => { const x = bag(a), y = bag(b); return shared(x, y) / Math.max(1, Math.min(x.size, y.size)); };
/** The words inside the quotation marks, if there are any: reports of one statement differ only around them. */
const spoken = (s) => (norm(s).match(/"([^"]{12,})"?/)?.[1] ?? s);
/** Whether two sentences are the same statement, reported twice. */
export const sameWords = (a, b) => { const x = bag(spoken(a)), y = bag(spoken(b)); return shared(x, y) / Math.max(1, x.size, y.size) >= 0.75; };

const TURNS = /\b(?:not|never|no|none|nobody|neither|nor|without|unlikely|hardly|doubt|shocked|surprised|fail(?:s|ed)?|refuse[sd]?|\w+n['’]t|cannot|zero|less|fewer)\b/i;
/** Of two runs from one sentence, the one that shows the claim better. The new one is refused when the words left out before it turn its meaning round, as in "unlikely to". */
export function betterQuote(old, fresh, claim, sentence) {
  const q = fresh.trim().replace(/^(?:and|but|so|or)\s+(?=\w)/i, '').replace(/^[^\w$“"'‘]+|[^\w%?!)”"’]+$/g, ''), n = words(q);
  if (n < 4 || n > 14 || !quoteInText(q, sentence) || overlap(claim, q) < overlap(claim, old) + 0.1) return old;
  const all = norm(sentence), before = all.slice(0, Math.max(0, all.indexOf(norm(q)))).split(' ').slice(-9).join(' ');
  return TURNS.test(before) && !TURNS.test(q) ? old : q;
}

/** "Rain by June (70%): HOLD" answers a forecast from somebody else's list, so the words are not the writer's own. */
export const answersAList = (sentence) => /\b(?:BUY|SELL|HOLD)\b[^.]{0,14}$/.test(sentence.trim());

const DAY = new RegExp(`\\bon (?:(20\\d\\d)-(\\d\\d)-(\\d\\d)|(${MONTHS.join('|')}) (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)|(\\d{1,2}) (${MONTHS.join('|')}) (20\\d\\d))\\b`, 'g');
/** A claim may name the day of something only if the page does. A day worked out by the model, "this weekend" made into "on 19 September", becomes the month. */
export function onlyDaysOnThePage(claim, page) {
  const p = norm(page);
  return plainDates(claim.replace(DAY, (all, y1, m1, d1, mName, d2, y2, d3, mName3, y3) => {
    const month = m1 ? MONTHS[m1 - 1] : mName ?? mName3, day = Number(d1 ?? d2 ?? d3), short = month.slice(0, 3).toLowerCase();
    const there = new RegExp(`\\b${short}[a-z]*\\.? 0?${day}(?:st|nd|rd|th)?\\b|\\b0?${day}(?:st|nd|rd|th)? (?:of )?${short}`).test(p) || p.includes(`${MONTHS.indexOf(month) + 1}/${day}`);
    return there ? all : `in ${month} ${y1 ?? y2 ?? y3}`;
  }));
}
