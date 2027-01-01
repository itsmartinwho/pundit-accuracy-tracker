import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { surname, useData } from '@/lib/data';
import { pct, rank, type Ranked } from '@/lib/score';
import { Bust, Mark, bustRatio } from './bits';
import { byWeight } from './Podium';
import './BoldMap.css';

interface Point { r: Ranked; bold: number; share: number; bolds: number }
interface Placed extends Point { tx: number; ty: number; x: number; y: number }
interface Box { x0: number; y0: number; x1: number; y1: number }

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2; };

/** Where each face stands: on its true point if there is room, otherwise nudged just far enough. */
function place(points: Point[], W: number, H: number, w: number, h: number) {
  const cx = median(points.map((p) => p.bold)), cy = median(points.map((p) => p.share));
  const rx = Math.max(0.1, ...points.map((p) => Math.abs(p.bold - cx))) * 1.04, ry = Math.max(0.1, ...points.map((p) => Math.abs(p.share - cy))) * 1.04;
  const padX = w / 2 + 14, padY = h / 2 + 36;
  const sx = (v: number) => W / 2 + ((v - cx) / rx) * (W / 2 - padX);
  const sy = (v: number) => H / 2 - ((v - cy) / ry) * (H / 2 - padY);
  const out: Placed[] = points.map((p) => ({ ...p, tx: sx(p.bold), ty: sy(p.share), x: sx(p.bold), y: sy(p.share) }));
  // The words on the chart are kept clear.
  const cw = W < 600 ? 92 : 190, ch = W < 600 ? 44 : 34;
  const words: Box[] = [
    { x0: 0, y0: 0, x1: cw, y1: ch }, { x0: W - cw, y0: 0, x1: W, y1: ch }, { x0: 0, y0: H - ch, x1: cw, y1: H }, { x0: W - cw, y0: H - ch, x1: W, y1: H },
    { x0: W / 2 - 58, y0: 0, x1: W / 2 + 58, y1: 30 }, { x0: W / 2 - 58, y0: H - 30, x1: W / 2 + 58, y1: H },
    { x0: 0, y0: H / 2 - 18, x1: 56, y1: H / 2 + 18 }, { x0: W - 56, y0: H / 2 - 18, x1: W, y1: H / 2 + 18 },
  ];
  const needX = w * 0.98, needY = h * 1.01;
  for (let n = 0; n < 400; n++) {
    const pull = n < 300 ? 0.012 : 0;
    for (const p of out) { p.x += (p.tx - p.x) * pull; p.y += (p.ty - p.y) * pull; }
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      const dx = b.x - a.x, dy = b.y - a.y, ox = needX - Math.abs(dx), oy = needY - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      // Hemmed in above and below by the words, faces in a column only come apart sideways.
      if (n >= 200) { const m = Math.min(ox, 6) * (dx < 0 || (dx === 0 && i % 2) ? -1 : 1) * 0.3; a.x -= m; b.x += m; }
      if (ox / needX < oy / needY) { const m = (ox / 2) * (dx < 0 ? -1 : 1) * 0.6; a.x -= m; b.x += m; }
      else { const m = (oy / 2) * (dy < 0 ? -1 : 1) * 0.6; a.y -= m; b.y += m; }
    }
    for (const p of out) {
      for (const q of words) {
        const l = p.x + w / 2 - q.x0, r = q.x1 - (p.x - w / 2), t = p.y + h / 2 - q.y0, b = q.y1 - (p.y - h / 2);
        if (l <= 0 || r <= 0 || t <= 0 || b <= 0) continue;
        if (Math.min(l, r) < Math.min(t, b)) p.x += l < r ? -l : r;
        else p.y += t < b ? -t : b;
      }
      p.x = Math.max(w / 2, Math.min(W - w / 2, p.x));
      p.y = Math.max(h / 2, Math.min(H - h / 2, p.y));
    }
  }
  const step = ry > 0.3 ? 0.2 : 0.1;
  const ticks: { v: number; y: number }[] = [];
  for (let k = 0; k <= 1.0001; k += step) { const y = sy(k); if (y > 56 && y < H - 56 && Math.abs(y - H / 2) > 40) ticks.push({ v: Math.round(k * 100), y }); }
  return { out, ticks };
}

export function BoldMap() {
  const data = useData();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [on, setOn] = useState<string | null>(null);

  const points = useMemo<Point[]>(() => rank(data, null).filter((r) => r.rank).flatMap((r) => {
    const rows = r.rows.filter((p) => p.verdict !== 'open' && p.bold !== null);
    if (!rows.length) return [];
    const bolds = rows.filter((p) => p.bold === 'bold').length;
    return [{ r, bolds, bold: (bolds + rows.filter((p) => p.bold === 'split').length / 2) / rows.length, share: r.tally.share! }];
  }), [data]);
  const any = points.length > 0;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const set = () => setW(el.clientWidth);
    set();
    const o = new ResizeObserver(set);
    o.observe(el);
    return () => o.disconnect();
  }, [any]);

  const size = W >= 1000 ? 72 : W >= 640 ? 62 : 44;
  const H = W >= 1000 ? 720 : W >= 640 ? 700 : 640;
  const ratio = Math.min(1.34, Math.max(1.2, ...points.map((p) => bustRatio(p.r.person.id))));
  const tall = size * ratio + 18;
  const map = useMemo(() => (W && points.length ? place(points, W, H, size, tall) : null), [points, W, H, size, tall]);

  if (!any) return null;

  const active = map?.out.find((p) => p.r.person.id === on);
  const call = active?.r.rows.filter((p) => p.verdict === 'right' && p.bold === 'bold').sort(byWeight)[0];
  const popW = Math.min(340, W);
  const popStyle = active && (W < 640
    ? { left: 0, width: W, ...(active.y > H / 2 ? { top: 40 } : { bottom: 40 }) }
    : { width: popW, left: active.x > W / 2 ? active.x - size / 2 - popW - 14 : active.x + size / 2 + 14, ...(active.y > H / 2 ? { bottom: Math.max(0, H - active.y - tall / 2) } : { top: Math.max(0, active.y - tall / 2) }) });

  return (
    <section id="bold" className="section wrap" aria-labelledby="bold-title">
      <header><h2 id="bold-title" className="poster">Safe calls or bold ones</h2></header>
      <div ref={box} className={`bm${on ? ' has-on' : ''}`} style={{ height: H }} onMouseLeave={() => setOn(null)}>
        <div className="bm-best" />
        <span className="bm-corner cond bm-tl">Safe, often right</span>
        <span className="bm-corner cond bm-tr">Bold, often right</span>
        <span className="bm-corner cond bm-bl">Safe, often wrong</span>
        <span className="bm-corner cond bm-br">Bold, often wrong</span>
        <div className="bm-axis bm-across" />
        <div className="bm-axis bm-up" />
        <span className="bm-end poster bm-safe">Safe</span>
        <span className="bm-end poster bm-bold">Bold</span>
        <span className="bm-end poster bm-top">Often right</span>
        <span className="bm-end poster bm-bottom">Often wrong</span>
        {map?.ticks.map((t) => <div key={t.v} className="bm-tick num" style={{ top: t.y }}><span>{t.v}%</span></div>)}
        {map && (
          <svg className="bm-lines" width={W} height={H} aria-hidden="true">
            {map.out.map((p) => Math.hypot(p.x - p.tx, p.y - p.ty) > 8 && (
              <g key={p.r.person.id} className={on === p.r.person.id ? 'is-on' : ''}>
                <line x1={p.tx} y1={p.ty} x2={p.x} y2={p.y} />
                <circle cx={p.tx} cy={p.ty} r="3.5" />
              </g>
            ))}
          </svg>
        )}
        {map?.out.map((p) => (
          <Link
            key={p.r.person.id} to={`/person/${p.r.person.id}`}
            className={`bm-who${on === p.r.person.id ? ' is-on' : ''}`}
            style={{ width: size, height: tall, left: p.x - size / 2, top: p.y - tall / 2 }}
            aria-label={`${p.r.person.name}: ${pct(p.share)}% came true, ${p.bolds} bold calls`}
            onMouseEnter={() => setOn(p.r.person.id)} onFocus={() => setOn(p.r.person.id)} onBlur={() => setOn(null)}
          >
            <span className="bm-face" style={{ height: size * ratio }}><Bust person={p.r.person} /></span>
            <span className="bm-name cond">{surname(p.r.person)}</span>
          </Link>
        ))}
        {active && (
          <div className="bm-pop card" style={popStyle} role="status">
            <b className="cond bm-pop-name">{active.r.person.name}</b>
            <span className="bm-facts">
              <span><b className="poster num">{pct(active.share)}%</b>came true</span>
              <span><b className="poster num">{active.bolds}</b>bold {active.bolds === 1 ? 'call' : 'calls'}</span>
            </span>
            {call && <span className="bm-call"><Mark v="right" size={20} /><span className="cond">{call.claim}</span></span>}
          </div>
        )}
      </div>
    </section>
  );
}
