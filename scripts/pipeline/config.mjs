// Everything a person might want to change about a run: who, what is asked, how much, and which models.
export const TODAY = process.env.RUN_DATE || new Date().toISOString().slice(0, 10);
export const SINCE = '2016-01-01';

// Candidates. All get the same questions and the same document limits. Only people who reach
// LIMITS.minSettled settled predictions get a page. `own` is where the person publishes freely, if anywhere.
export const PEOPLE = [
  { id: 'tucker-carlson', name: 'Tucker Carlson', role: 'Host, formerly of Fox News', own: null },
  { id: 'rachel-maddow', name: 'Rachel Maddow', role: 'Host, MSNBC (now MS NOW)', own: null },
  { id: 'elon-musk', name: 'Elon Musk', role: 'Head of Tesla and SpaceX, owner of X', own: null },
  { id: 'nate-silver', name: 'Nate Silver', role: 'Forecaster, founder of FiveThirtyEight', own: { type: 'substack', host: 'www.natesilver.net' } },
  { id: 'sean-hannity', name: 'Sean Hannity', role: 'Host, Fox News', own: null },
  { id: 'anderson-cooper', name: 'Anderson Cooper', role: 'Anchor, CNN', own: null },
  { id: 'ben-shapiro', name: 'Ben Shapiro', role: 'Host, co-founder of The Daily Wire', own: null },
  { id: 'ezra-klein', name: 'Ezra Klein', role: 'Columnist and host, The New York Times', own: null },
  { id: 'joe-rogan', name: 'Joe Rogan', role: 'Podcast host', own: null },
  { id: 'krystal-ball', name: 'Krystal Ball', role: 'Co-host, Breaking Points', own: null },
  { id: 'paul-krugman', name: 'Paul Krugman', role: 'Economist, formerly of The New York Times', own: { type: 'substack', host: 'paulkrugman.substack.com' } },
  { id: 'matt-yglesias', name: 'Matthew Yglesias', aliases: ['Matt Yglesias'], role: 'Writer, Slow Boring', own: { type: 'substack', host: 'www.slowboring.com' } },
  { id: 'robert-reich', name: 'Robert Reich', role: 'Former US labor secretary, writer', own: { type: 'substack', host: 'robertreich.substack.com' } },
  { id: 'scott-galloway', name: 'Scott Galloway', role: 'Professor and podcast host', own: { type: 'wordpress', host: 'www.profgalloway.com' } },
  { id: 'peter-zeihan', name: 'Peter Zeihan', role: 'Geopolitics writer and speaker', own: { type: 'wordpress', host: 'zeihan.com' } },
  { id: 'jim-cramer', name: 'Jim Cramer', role: 'Host, CNBC', own: null },
  { id: 'cathie-wood', name: 'Cathie Wood', role: 'Fund manager, ARK Invest', own: null },
  { id: 'peter-schiff', name: 'Peter Schiff', role: 'Broker and gold advocate', own: null },
  { id: 'nouriel-roubini', name: 'Nouriel Roubini', role: 'Economist', own: null },
  { id: 'gary-marcus', name: 'Gary Marcus', role: 'AI researcher and critic', own: { type: 'substack', host: 'garymarcus.substack.com' } },
  { id: 'ann-coulter', name: 'Ann Coulter', role: 'Columnist', own: { type: 'wordpress', host: 'anncoulter.com' } },
  { id: 'newt-gingrich', name: 'Newt Gingrich', role: 'Former US House speaker, commentator', own: { type: 'wordpress', host: 'gingrich360.com' } },
  { id: 'victor-davis-hanson', name: 'Victor Davis Hanson', role: 'Historian and columnist', own: { type: 'wordpress', host: 'victorhanson.com' } },
];

// Questions several people are likely to have answered. Fixed before collecting. `yes` is the statement a
// prediction agrees or disagrees with.
export const SHARED = [
  { id: 'president-2016', ask: 'who wins the 2016 presidential election, Trump or Clinton', yes: 'Donald Trump wins the 2016 US presidential election', due: '2016-11-08' },
  { id: 'house-2018', ask: 'whether Democrats win the House in the 2018 midterms', yes: 'Democrats win control of the US House in the 2018 midterms', due: '2018-11-06' },
  { id: 'president-2020', ask: 'who wins the 2020 presidential election, Trump or Biden', yes: 'Joe Biden wins the 2020 US presidential election', due: '2020-11-03' },
  { id: 'house-2022', ask: 'a red wave in the 2022 midterms', yes: 'Republicans win a large majority (a "red wave") in the 2022 midterms', due: '2022-11-08' },
  { id: 'recession-2023', ask: 'a US recession in 2023', yes: 'The United States enters a recession in 2023', due: '2023-12-31' },
  { id: 'biden-nominee-2024', ask: 'whether Biden will be the Democratic nominee in 2024', yes: 'Joe Biden is the Democratic nominee for president in November 2024', due: '2024-08-22', known: '2024-07-20' },
  { id: 'president-2024', ask: 'who wins the 2024 presidential election, Trump or Harris', yes: 'Donald Trump wins the 2024 US presidential election', due: '2024-11-05' },
  { id: 'recession-2025', ask: 'a recession in 2025 after the tariffs', yes: 'The United States enters a recession in 2025', due: '2025-12-31' },
  { id: 'ukraine-ends-2025', ask: 'whether the war in Ukraine ends in 2025', yes: 'The war in Ukraine ends or reaches a lasting ceasefire by the end of 2025', due: '2025-12-31' },
  { id: 'house-2026', ask: 'who wins the House in the 2026 midterms', yes: 'Democrats win control of the US House in the 2026 midterms', due: '2026-11-03' },
];

// The searches made for every person, word for word the same apart from the name. The answer is up to
// ten pages with their full text.
const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027];
const TOPICS = [
  'predicts how an election will turn out', 'predicts what the economy, inflation or interest rates will do next year',
  'predicts what a stock, the stock market or bitcoin will do by the end of the year', 'predicts when a technology or AI milestone will arrive',
  'predicts how a war or foreign crisis will end', 'predicts what Congress, the courts or the president will do this year',
  'gives odds or a percent chance that something will happen', 'makes a bold prediction with a date',
];
export const personQueries = (name) => [
  ...YEARS.map((y) => ({ kind: 'year', key: String(y), query: `${name} predicts what will happen in ${y}`, from: `${y - 1}-07-01`, to: `${y}-12-31` })),
  ...YEARS.slice(0, 11).map((y) => ({ kind: 'money', key: `m${y}`, query: `${name} says where the economy, stocks, companies or prices will be by the end of ${y}`, from: `${y - 1}-09-01`, to: `${y}-12-31` })),
  ...YEARS.slice(0, 11).filter((y) => y % 2 === 0).map((y) => ({ kind: 'vote', key: `v${y}`, query: `${name} "will win" the ${y} election, prediction`, from: `${y - 1}-06-01`, to: `${y}-11-12` })),
  ...YEARS.slice(0, 11).filter((y) => y % 2).map((y) => ({ kind: 'power', key: `p${y}`, query: `${name} says what the president, Congress, the courts or a war will do before the end of ${y}`, from: `${y - 1}-11-01`, to: `${y}-12-31` })),
  { kind: 'words', key: 'w1', query: `"mark my words" ${name} "is going to" by next year` },
  { kind: 'words', key: 'w2', query: `${name} transcript: "my prediction is"` },
  ...TOPICS.map((t, i) => ({ kind: 'topic', key: `t${i}`, query: `${name} ${t}` })),
  ...SHARED.map((s) => ({ kind: 'shared', key: s.id, query: `${name} prediction: ${s.ask}`, to: s.due })),
];

// minSettled: fewer settled predictions than this and a person gets no page. The site ranks people from MIN_RANKED in src/lib/score.ts.
export const LIMITS = { ownDocs: 150, resultsPerSearch: 10, candidatesPerDoc: 40, minSettled: 5 };

// Pages that repeat, scrape, fake or bet on what people said, and other sites that already grade pundits: their
// verdicts are their own work, and copying them would not be a check.
export const BLOCKED = ['reddit.com', 'quora.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'pinterest.com', 'medium.com', 'polymarket.com', 'kalshi.com', 'manifold.markets',
  'metaculus.com', 'predictit.org', 'babylonbee.com', 'theonion.com', 'wikipedia.org', 'wikiquote.org', 'goodreads.com', 'azquotes.com', 'brainyquote.com', 'infowars.com', 'news.ycombinator.com',
  'missedtakes.co', 'thecountry.news', 'imperium-americanum.com', 'unbiasable.com', 'elonsfaq.org', 'politifact.com', 'predictionscorecard.com',
  'avow.ai', 'wrongagain.net', 'aipredictionindex.com', 'sodoesitmatter.com', 'sipoly.si'];

// Pages that may not decide an outcome either: sites that rewrite the
// news to sell something, and an index whose pages turn away automated readers, so that nobody could check the link.
// Wikipedia is no source for what somebody said, but it is one for who won an election.
export const NOT_EVIDENCE = [...BLOCKED.filter((s) => s !== 'wikipedia.org'), 'exa.ai', 'mexc.co', 'mexc.com', 'u-zu.co.jp', 'cloudspress.com', 'ev-a2z.com'];

export const MODELS = {
  local: process.env.LOCAL_MODEL || 'muse-glimmer-1.5:30b-nvfp4',
  decide: 'jev-latest',
  // Stands in for the decision model when there is no TYPESAFE_API_KEY. It should be a different model from
  // `local`, or the two judges are not independent.
  second: process.env.SECOND_MODEL || process.env.LOCAL_MODEL || 'muse-glimmer-1.5:30b-nvfp4',
};
