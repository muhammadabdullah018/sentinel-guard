"use client";
import { useEffect, useRef, useState } from "react";
import { percent } from "@/lib/format";

/** Charts draw once, when their chapter arrives. */
export function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), watch.disconnect()), { rootMargin: "0px 0px -12% 0px" });
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} data-seen={seen} className={`reveal ${className}`}>{children}</div>;
}

export type BarRow = { name: string; value: number; label?: string; strong?: boolean; note?: string };

export function Bars({ rows, max = 1, caption }: { rows: BarRow[]; max?: number; caption: string }) {
  return (
    <Reveal>
      <table className="w-full border-separate border-spacing-y-2 text-small">
        <caption className="mb-2 text-left text-ink-2">{caption}</caption>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.name}>
              <th scope="row" className={`w-[38%] pe-4 text-left align-middle ${r.strong ? "font-bold" : "font-normal"}`}>{r.name}{r.note && <span className="block text-caption font-normal text-ink-2">{r.note}</span>}</th>
              <td className="align-middle">
                <div className="flex items-center gap-3">
                  <div className="h-5 min-w-0 flex-1">
                    <div className={`bar h-full rounded-e-[4px] ${r.strong ? "bg-accent" : "bg-edge"}`} style={{ width: `${Math.max(0.5, (r.value / max) * 100)}%`, animationDelay: `${i * 60}ms` }} />
                  </div>
                  <span className="number w-[5.5rem] shrink-0 text-right">{r.label ?? r.value.toFixed(4)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Reveal>
  );
}

export type Range = { name: string; value: number; low: number; high: number; n: number };

/** A measured share with its 95% interval, and the target as a line. */
export function Intervals({ rows, target, targetName, caption, max = 1 }: { rows: Range[]; target?: number; targetName?: string; caption: string; max?: number }) {
  const at = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  return (
    <Reveal>
      <p className="mb-3 text-small text-ink-2">{caption}</p>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[6.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 text-small" title={r.high > r.low ? `95% interval ${percent(r.low, 1)} to ${percent(r.high, 1)}, ${r.n} items` : `${r.n} items`}>
            <span className="font-bold">{r.name}<span className="number block text-caption font-normal text-ink-2">{r.n.toLocaleString("en")} items</span></span>
            <span className="relative h-6" aria-hidden="true">
              <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
              {target !== undefined && <span className="absolute inset-y-0 w-0.5 bg-suspicious" style={{ left: at(target) }} />}
              <span className="bar absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent opacity-35" style={{ left: at(r.low), width: `calc(${at(r.high)} - ${at(r.low)})` }} />
              <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-sheet" style={{ left: at(r.value) }} />
            </span>
            <span className="number text-right">{percent(r.value, 1)}{r.high > r.low && <span className="block text-caption text-ink-2">{percent(r.low, 0)}–{percent(r.high, 0)}</span>}</span>
          </li>
        ))}
      </ul>
      {target !== undefined && <p className="mt-3 flex items-center gap-2 text-caption text-ink-2"><span aria-hidden="true" className="inline-block h-3.5 w-0.5 bg-suspicious" />{targetName}</p>}
    </Reveal>
  );
}

export function Matrix({ m, title }: { m: { tp: number; fp: number; fn: number; tn: number }; title: string }) {
  const most = Math.max(m.tp, m.fp, m.fn, m.tn, 1);
  const cell = (n: number, right: boolean) => (
    <td className="relative h-20 w-1/3 p-0 text-center">
      <span aria-hidden="true" className={`absolute inset-0.5 rounded-sheet ${right ? "bg-accent" : "bg-suspicious"}`} style={{ opacity: 0.08 + 0.24 * (n / most) }} />
      <span className="number relative text-lead font-bold">{n.toLocaleString("en")}</span>
    </td>
  );
  return (
    <table className="w-full table-fixed text-small">
      <caption className="mb-2 text-left font-bold">{title}</caption>
      <thead><tr className="text-left"><td /><th scope="col" className="px-2 text-center font-normal">Flagged</th><th scope="col" className="px-2 text-center font-normal">Not flagged</th></tr></thead>
      <tbody>
        <tr><th scope="row" className="pe-3 text-left font-normal">Really malicious</th>{cell(m.tp, true)}{cell(m.fn, false)}</tr>
        <tr><th scope="row" className="pe-3 text-left font-normal">Really safe</th>{cell(m.fp, false)}{cell(m.tn, true)}</tr>
      </tbody>
    </table>
  );
}

export type Bin = { score: number; actual: number; count: number };

/** Predicted against real. A perfect model sits on the diagonal. */
export function Reliability({ bins, title, ece }: { bins: Bin[]; title: string; ece: number }) {
  const S = 260;
  const P = 34;
  const x = (v: number) => P + v * (S - P - 20);
  const y = (v: number) => S - P - v * (S - P - 20);
  return (
    <figure>
      <figcaption className="mb-2 text-small"><strong>{title}</strong><br /><span className="text-ink-2">Average gap <span className="number">{ece.toFixed(4)}</span></span></figcaption>
      <Reveal>
        <svg viewBox={`0 0 ${S} ${S}`} className="w-full max-w-[360px]" role="img" aria-label={`${title}. ${bins.map((b) => `Predicted ${percent(b.score)}, really ${percent(b.actual)}, ${b.count} items`).join(". ")}`}>
          {[0, 0.5, 1].map((t) => (
            <g key={t} style={{ fill: "var(--text-2)", fontSize: 11 }}>
              <line x1={x(t)} x2={x(t)} y1={y(0)} y2={y(1)} style={{ stroke: "var(--divider)" }} />
              <line x1={x(0)} x2={x(1)} y1={y(t)} y2={y(t)} style={{ stroke: "var(--divider)" }} />
              <text x={x(t)} y={S - P + 16} textAnchor="middle">{percent(t)}</text>
              <text x={P - 6} y={y(t) + 4} textAnchor="end">{percent(t)}</text>
            </g>
          ))}
          <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} style={{ stroke: "var(--border)" }} strokeDasharray="4 4" />
          <polyline className="trace" pathLength={1} points={bins.map((b) => `${x(b.score)},${y(b.actual)}`).join(" ")} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth="2.5" strokeLinejoin="round" />
          {bins.map((b) => (
            <circle key={b.score} cx={x(b.score)} cy={y(b.actual)} r="5" style={{ fill: "var(--accent)", stroke: "var(--surface)" }} strokeWidth="2">
              <title>{`Predicted ${percent(b.score, 1)}, really ${percent(b.actual, 1)} (${b.count} items)`}</title>
            </circle>
          ))}
          <text x={(S + P) / 2} y={S - 2} textAnchor="middle" style={{ fill: "var(--text-2)", fontSize: 11 }}>What the model said</text>
        </svg>
      </Reveal>
    </figure>
  );
}
