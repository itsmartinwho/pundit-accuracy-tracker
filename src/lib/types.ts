// The shape of public/data/predictions.json, written by scripts/pipeline/8-publish.mjs.
export type Verdict = 'right' | 'close' | 'wrong' | 'open';
export type Sure = 'certain' | 'likely' | 'leaning';
export type Bold = 'safe' | 'split' | 'bold';
export type Topic = 'elections' | 'politics' | 'economy' | 'technology' | 'world' | 'society';

export interface Link { url: string; title: string; site: string; date?: string }
export interface Person {
  id: string; name: string; role: string;
  photo: { file: string; author: string; license: string; licenseUrl: string; page: string } | null;
}
export interface Prediction {
  id: string; person: string; said: string; claim: string; quote: string; by: string;
  sure: Sure; percent: number; topic: Topic; ownCompany: boolean; bold: Bold | null;
  source: Link; repeats: number;
  verdict: Verdict; what: string; on: string; outcome: Link | null; judged: 'two models' | 'review' | 'reader' | '';
  shared: string | null; side: 'yes' | 'no' | null;
}
export interface SharedQuestion { id: string; title: string; yes: string; no: string; due: string; answer: 'yes' | 'no' | null; what: string; url: string }
export interface Meta {
  asOf: string; rules: string;
  counts: { searches: number; pages: number; sentences: number; asked: number; read: number; counted: number; unique: number; settled: number; open: number; unclear: number };
  perPerson: Record<string, { pages: number; asked: number; counted: number }>;
  leftOut: { name: string; settled: number }[];
  errors: { step: string; checked: number; wrong: number }[];
}
export interface Dataset {
  meta: Meta; people: Person[]; shared: SharedQuestion[]; predictions: Prediction[];
  /** People with too few settled predictions for a page, and only their answers to the shared questions. */
  guests: Person[]; guestPredictions: Prediction[];
}
