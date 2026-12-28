import { num } from "@/lib/site-data";

/** Charts of the research page, drawn in HTML and SVG. Every value is also written out next to its mark. */

/** One whole, split into what went right and what went wrong. */
export function Split({ of, right, wrong }: { of: string; right: { n: number; name: string }; wrong: { n: number; name: string } }) {
  const total = right.n + wrong.n || 1;
  return (
    <figure className="pg-split" data-rise="">
      <figcaption>{of}</figcaption>
      <div className="pg-split-bar" aria-hidden="true" data-grow=""><i style={{ flexGrow: right.n / total }} /><i data-wrong="" style={{ flexGrow: wrong.n / total }} /></div>
      <p><span><b className="figure">{num(right.n)}</b> {right.name}</span><span data-wrong=""><b className="figure">{num(wrong.n)}</b> {wrong.name}</span></p>
    </figure>
  );
}

export type Bar = { name: React.ReactNode; value: number; shown: string; range?: [number, number]; mark?: boolean };

/** Bars from 0 to 100%. A thin line shows the 95% range where the report has one. */
export function Bars({ bars, label }: { bars: Bar[]; label: string }) {
  return (
    <ul className="pg-bars" aria-label={label} data-rise="">
      {bars.map((b, i) => (
        <li key={i} data-mark={b.mark ? "" : undefined}>
          <span className="pg-bars-name">{b.name}</span>
          <span className="pg-bars-line" aria-hidden="true">
            <i data-grow="" style={{ inlineSize: `${b.value * 100}%` }} />
            {b.range && <b style={{ insetInlineStart: `${b.range[0] * 100}%`, inlineSize: `${(b.range[1] - b.range[0]) * 100}%` }} />}
          </span>
          <span className="figure pg-bars-value">{b.shown}{b.range && <small>{(b.range[0] * 100).toFixed(0)} to {(b.range[1] * 100).toFixed(0)}%</small>}</span>
        </li>
      ))}
    </ul>
  );
}

/** Points lost under each trick, around a zero line, with the limit that was set before the test. */
export function Losses({ rows, limit }: { rows: { name: string; points: number }[]; limit: number }) {
  const low = Math.min(0, ...rows.map((r) => r.points));
  const high = Math.max(limit, ...rows.map((r) => r.points)) * 1.06;
  const at = (v: number) => ((v - low) / (high - low)) * 100;
  return (
    <div className="pg-losses" data-rise="" style={{ "--limit": at(limit) / 100 } as React.CSSProperties}>
      <ul aria-label="Loss under each trick, in percentage points">
        {rows.map((r) => (
          <li key={r.name} data-mark={r.points > limit ? "" : undefined}>
            <span className="pg-losses-name">{r.name}</span>
            <span className="pg-losses-line" aria-hidden="true">
              <i data-grow="" style={{ insetInlineStart: `${at(Math.min(0, r.points))}%`, inlineSize: `max(2px, ${Math.abs(at(r.points) - at(0))}%)` }} />
            </span>
            <span className="figure">{r.points.toFixed(1).replace("-", "\u2212")}</span>
          </li>
        ))}
      </ul>
      <p className="pg-losses-limit"><span>Limit, {limit} points</span></p>
    </div>
  );
}

type Point = { score: number; actual: number; count: number };

/** On the grey diagonal a score means what it says: of all items scored 0.7, 70% are phishing. */
export function Calibration({ title, points, error }: { title: string; points: Point[]; error?: number }) {
  const S = 300, x = (v: number) => v * S, y = (v: number) => S - v * S;
  const most = Math.max(...points.map((p) => p.count));
  const say = points.map((p) => `score ${p.score.toFixed(2)}, phishing ${(p.actual * 100).toFixed(0)}%`).join("; ");
  return (
    <figure className="pg-cal" data-rise="">
      <figcaption>{title}{error !== undefined && <span>Calibration error <b className="figure">{error.toFixed(4)}</b></span>}</figcaption>
      <svg viewBox="-44 -14 366 366" role="img" aria-label={`${title}: ${say}.`}>
        {[0, 0.5, 1].map((t) => (
          <g key={t} className="pg-cal-grid">
            <path d={`M0 ${y(t)}H${S}M${x(t)} 0V${S}`} />
            <text x={-10} y={y(t) + 4} textAnchor="end">{t * 100}%</text>
            <text x={x(t)} y={S + 20} textAnchor={t === 1 ? "end" : t ? "middle" : "start"}>{t}</text>
          </g>
        ))}
        <path className="pg-cal-ideal" d={`M0 ${S}L${S} 0`} />
        <path className="pg-cal-line" d={`M${points.map((p) => `${x(p.score).toFixed(1)} ${y(p.actual).toFixed(1)}`).join("L")}`} />
        {points.map((p) => <circle key={p.score} cx={x(p.score)} cy={y(p.actual)} r={3.5 + 5 * Math.sqrt(p.count / most)}><title>{`Score ${p.score.toFixed(2)}: ${(p.actual * 100).toFixed(0)}% phishing, ${num(p.count)} items`}</title></circle>)}
        <text className="pg-cal-axis" x={S / 2} y={S + 42} textAnchor="middle">Score the model gave</text>
      </svg>
    </figure>
  );
}
