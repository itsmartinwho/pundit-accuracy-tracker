import type { CSSProperties } from 'react';
import sizes from '../../public/portraits/sizes.json';
import { surname } from '@/lib/data';
import type { Person, Verdict } from '@/lib/types';
import './bits.css';

type Sizes = Record<string, { wide: [number, number]; bust: [number, number] }>;
const SIZES = sizes as unknown as Sizes;
/** Height of a head-and-neck cut-out for each unit of its width. */
export const bustRatio = (id: string) => (SIZES[id] ? SIZES[id].bust[1] / SIZES[id].bust[0] : 1.3);
export const wideRatio = (id: string) => (SIZES[id] ? SIZES[id].wide[1] / SIZES[id].wide[0] : 0.8);

// Where no freely licensed photograph exists: a head cut from the same ink, with the initials on it.
const BUST = 'M165 6c78 0 122 58 118 142-3 74-34 128-60 150v40c12 30 66 38 105 62v30H2v-30c39-24 93-32 105-62v-40c-26-22-57-76-60-150C43 64 87 6 165 6z';
const WIDE = 'M450 10c92 0 143 66 139 165-3 82-37 142-69 168v58c22 40 92 58 162 82 86 30 128 92 134 237H84c6-145 48-207 134-237 70-24 140-42 162-82v-58c-32-26-66-86-69-168C307 76 358 10 450 10z';
const initials = (name: string) => name.replace(/["“].*?["”]/g, '').split(/\s+/).filter((w) => /^[A-Z]/i.test(w) && !/^(Jr|X)\.?$/.test(w)).map((w) => w[0].toUpperCase()).filter((_, i, a) => i === 0 || i === a.length - 1).join('');
const Shape = ({ person, className, box, d, y, size }: { person: Person; className: string; box: string; d: string; y: number; size: number }) => {
  const [, , w, h] = box.split(' ').map(Number);
  return <svg className={`${className} shape`} viewBox={box} width={w} height={h} aria-hidden="true"><path d={d} /><text x={w / 2} y={y} fontSize={size} textAnchor="middle" className="poster">{initials(person.name)}</text></svg>;
};
/** Head and neck, cut out, meant to stand on something. Fills the width it is given. */
export function Bust({ person, eager }: { person: Person; eager?: boolean }) {
  if (!person.photo) return <Shape person={person} className="bust" box="0 0 330 430" d={BUST} y={225} size={150} />;
  const [w, h] = SIZES[person.id]?.bust ?? [330, 430];
  return <img className="bust" src={`/portraits/${person.id}-bust.webp`} width={w} height={h} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />;
}
/** Shoulders up, cut out. */
export function Cutout({ person, className = '' }: { person: Person; className?: string }) {
  if (!person.photo) return <Shape person={person} className={`cutout ${className}`} box="0 0 900 720" d={WIDE} y={250} size={170} />;
  const [w, h] = SIZES[person.id]?.wide ?? [900, 720];
  return <img className={`cutout ${className}`} src={`/portraits/${person.id}.webp`} width={w} height={h} alt={person.name} decoding="async" draggable={false} />;
}
/** A small face in a tab that the head breaks out of. */
export function Face({ person, size = 48, title }: { person: Person; size?: number; title?: boolean }) {
  return (
    <span className="face" style={{ '--s': `${size}px` } as CSSProperties} title={title ? person.name : undefined}>
      <Bust person={person} />
    </span>
  );
}

export const VERDICT: Record<Verdict, string> = { right: 'Right', close: 'Close', wrong: 'Wrong', open: 'Open' };
/** The four outcomes. The shape says it as well as the colour: solid tick, striped tick, hollow cross, clock. */
export function Mark({ v, size = 22 }: { v: Verdict; size?: number }) {
  return (
    <svg className={`mark mark-${v}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {v === 'right' && <><rect width="24" height="24" rx="4" fill="var(--right)" /><path d="M6 12.6l4 4 8.2-9" fill="none" stroke="#fff" strokeWidth="3.2" /></>}
      {v === 'close' && <><defs><pattern id="stripes" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.6" height="5" fill="var(--right)" /></pattern></defs><rect x="1.25" y="1.25" width="21.5" height="21.5" rx="3" fill="url(#stripes)" stroke="var(--right)" strokeWidth="2.5" /></>}
      {v === 'wrong' && <><rect x="1.25" y="1.25" width="21.5" height="21.5" rx="3" fill="#fff6f1" stroke="var(--wrong)" strokeWidth="2.5" /><path d="M7.3 7.3l9.4 9.4M16.7 7.3l-9.4 9.4" stroke="var(--wrong)" strokeWidth="3" /></>}
      {v === 'open' && <><circle cx="12" cy="12" r="10.6" fill="none" stroke="var(--ink-2)" strokeWidth="2.4" /><path d="M12 6v6.4l4 2.4" fill="none" stroke="var(--ink-2)" strokeWidth="2.4" /></>}
    </svg>
  );
}
/** A rubber stamp across a headline. */
export function Stamp({ v }: { v: Verdict }) {
  return <span className={`stamp stamp-${v} poster`}>{VERDICT[v]}</span>;
}
export const nameOf = surname;
