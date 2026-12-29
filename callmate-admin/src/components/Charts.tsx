import { LANG, type LangId } from '@callmate/shared';
import { fmtInt } from '../lib/format';

interface DailyCalls { date: string; out: number; in: number; spam: number }

const SERIES = [
  { key: 'out', label: 'Outbound', color: 'var(--ai)' },
  { key: 'in', label: 'Screened', color: 'var(--brand)' },
  { key: 'spam', label: 'Spam', color: 'var(--danger)' },
] as const;

const dayLabel = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Stacked daily bars, hand-drawn SVG (no chart library). Out = marigold, in = teal, spam = danger. */
export function StackedBarChart({ data }: { data: DailyCalls[] }) {
  const W = 640, H = 220, padL = 32, padB = 26, padT = 10;
  const max = Math.max(1, ...data.map(d => d.out + d.in + d.spam));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const plotH = H - padB - padT, plotW = W - padL;
  const slot = plotW / Math.max(1, data.length);
  const bw = Math.min(28, slot * 0.62);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const total = data.reduce((s, d) => s + d.out + d.in + d.spam, 0);

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Calls per day for the last ${data.length} days, ${fmtInt(total)} in total`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          let acc = 0;
          const sum = d.out + d.in + d.spam;
          return (
            <g key={d.date}>
              <title>{`${dayLabel(d.date)}: ${d.out} outbound, ${d.in} screened, ${d.spam} spam`}</title>
              {SERIES.map(s => {
                const v = d[s.key];
                if (!v) return null;
                const y1 = y(acc + v), h = y(acc) - y1;
                acc += v;
                return <rect key={s.key} x={x} y={y1} width={bw} height={Math.max(0, h - 1.5)} rx={4} fill={s.color} />;
              })}
              {sum === 0 && <rect x={x} y={y(0) - 2} width={bw} height={2} rx={1} fill="var(--line)" />}
              {(i % 2 === data.length % 2 || data.length <= 7) && (
                <text x={x + bw / 2} y={H - 8} className="axis" textAnchor="middle">{dayLabel(d.date)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="legend">
        {SERIES.map(s => (
          <span key={s.key}><i style={{ background: s.color }} aria-hidden="true" />{s.label} <b>{fmtInt(data.reduce((a, d) => a + d[s.key], 0))}</b></span>
        ))}
      </figcaption>
    </figure>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p);
}

/** Horizontal bars of calls per language, labelled in each language's own script. */
export function LanguageBars({ data }: { data: { language: LangId; calls: number }[] }) {
  const sorted = [...data].sort((a, b) => b.calls - a.calls);
  const max = Math.max(1, ...sorted.map(d => d.calls));
  const total = sorted.reduce((s, d) => s + d.calls, 0);
  return (
    <ul className="lbars">
      {sorted.map(d => (
        <li key={d.language}>
          <span className="lb-name"><span lang={d.language} className={`script-${d.language}`}>{LANG[d.language]?.native ?? d.language}</span> <small>{LANG[d.language]?.name}</small></span>
          <span className="lb-track" aria-hidden="true"><i style={{ width: `${(d.calls / max) * 100}%` }} /></span>
          <span className="lb-val">{fmtInt(d.calls)}<small>{total ? ` · ${Math.round((d.calls / total) * 100)}%` : ''}</small></span>
        </li>
      ))}
    </ul>
  );
}
