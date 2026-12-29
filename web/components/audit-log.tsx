"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { problemOf, request, type Problem } from "@/lib/client";
import { dayOf, LANGUAGES, LINK_REASONS, percent, score, script, timeOf } from "@/lib/format";
import { dangerOf, defang, whyOf } from "@/lib/marks";
import { WHERE } from "@/lib/mail";
import type { ScanEvent, Verdict } from "@/lib/types";
import { useMail, useNewScans } from "@/lib/use-live";
import { Exhibit, Links, Loading, LowConfidence, Notice, PageHead, ScoreBar, VerdictWord, Why } from "./parts";

const PAGE = 25;

export function AuditLog({ url, publishableKey }: { url: string; publishableKey: string }) {
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [verdict, setVerdict] = useState<Verdict | "">("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<ScanEvent[] | null>(null);
  const [total, setTotal] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [open, setOpen] = useState<ScanEvent | null>(null);
  const [saving, setSaving] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const filters = new URLSearchParams({ ...(q && { q }), ...(verdict && { verdict }) }).toString();

  // The address keeps the search, so a reload or a shared link shows the same list.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const from = new URLSearchParams(location.search);
    const v = from.get("verdict");
    setTyped(from.get("q") ?? "");
    setQ(from.get("q") ?? "");
    if (v === "Safe" || v === "Suspicious" || v === "Malicious") setVerdict(v);
    setPage(Math.max(0, Math.floor(Number(from.get("page")) || 1) - 1));
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) history.replaceState(null, "", `?${filters}${page ? `&page=${page + 1}` : ""}`);
  }, [ready, filters, page]);

  // Search a moment after typing stops.
  useEffect(() => {
    if (!ready || typed.trim() === q) return;
    const wait = setTimeout(() => { setQ(typed.trim()); setPage(0); }, 300);
    return () => clearTimeout(wait);
  }, [ready, typed, q]);

  const fetchPage = useCallback(async (signal?: AbortSignal) => {
    try {
      const answer = await request(`events?offset=${page * PAGE}&limit=${PAGE}&${filters}`, { signal });
      const found = Number(answer.headers.get("x-total-count") ?? 0);
      setTotal(found);
      setProblem(null);
      if (page > 0 && page * PAGE >= found) return setPage(Math.max(0, Math.ceil(found / PAGE) - 1));
      setRows(await answer.json());
    } catch (error) {
      if (signal?.aborted) return;
      setRows(null); // rows of an older filter would be wrong under the new one
      setTotal(0);
      setProblem(problemOf(error));
    }
  }, [page, filters]);

  useEffect(() => {
    if (!ready) return;
    const stop = new AbortController();
    fetchPage(stop.signal);
    return () => stop.abort();
  }, [ready, fetchPage]);

  // New scans join the first page on their own. Later pages stay as they are, or the rows would move while someone reads.
  const live = useNewScans(url, publishableKey, () => { if (ready && page === 0) fetchPage(); });
  const mail = useMail();
  const mailed = useMemo(() => new Map(mail?.items.map((m) => [m.event_id, m.place])), [mail]);

  async function download() {
    setSaving(true);
    try {
      const file = await (await request(`events/export?${filters}`)).blob();
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: "sentinel-guard-events.csv" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setSaving(false);
    }
  }

  function close() {
    setOpen(null);
    opener.current?.focus();
  }

  const last = Math.max(0, Math.ceil(total / PAGE) - 1);
  return (
    <div className="mx-auto max-w-[1500px] p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHead title="Audit Log">Every scan that was made, with its scores and reasons. Open a row to see why.</PageHead>
        <span role="status" className="flex items-center gap-2 text-small font-bold"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${live ? "beat bg-signal" : "bg-edge"}`} />{live ? "Live" : "Connecting…"}</span>
      </div>
      <div className="mb-6 mt-6 flex flex-wrap items-end gap-4 text-small">
        <label className="flex min-w-[240px] flex-1 flex-col gap-1 font-bold sm:max-w-[420px]">Search the messages
          <input type="search" className="field font-normal" value={typed} maxLength={200} dir="auto" onChange={(e) => setTyped(e.target.value)} placeholder="Whole words, in any language" />
        </label>
        <label className="flex flex-col gap-1 font-bold">Verdict
          <select className="field w-44 font-normal" value={verdict} onChange={(e) => { setVerdict(e.target.value as Verdict | ""); setPage(0); }}>
            <option value="">All verdicts</option><option>Safe</option><option>Suspicious</option><option>Malicious</option>
          </select>
        </label>
        <button className="button button-quiet ms-auto" onClick={download} disabled={saving || !total}>{saving ? "Preparing…" : "Download CSV"}</button>
      </div>
      {problem && <div className="mb-4"><Notice problem={problem} retry={() => fetchPage()} /></div>}

      <div className={`grid items-start gap-6 ${open ? "xl:grid-cols-[minmax(0,1fr)_420px]" : ""}`}>
        <div className="min-w-0">
          {!rows && !problem && <Loading rows={10} />}
          {rows && !rows.length && <p className="card p-12 text-center text-ink-2">{q || verdict ? "Nothing matches. Try other words or another verdict." : "No scans are stored yet. Run one on the Threat Scan screen."}</p>}
          {rows && rows.length > 0 && (
            <div className="card">
              <table className="w-full table-fixed border-collapse text-small">
                <caption className="sr-only">Stored scans, newest first. Times are in Pakistan time.</caption>
                <thead className="text-left text-caption text-ink-2">
                  <tr className="border-b border-line [&>th]:px-4 [&>th]:py-3">
                    <th scope="col" className="w-[132px]">Time (Pakistan)</th>
                    <th scope="col" className="w-[124px]">Verdict</th>
                    <th scope="col">Message</th>
                    <th scope="col" className="hidden w-[148px] lg:table-cell">Language</th>
                    <th scope="col" className="hidden w-[112px] text-right md:table-cell">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => {
                    const { lang, dir } = script(e.language);
                    const chosen = open?.event_id === e.event_id;
                    return (
                      <tr key={e.event_id} aria-selected={chosen} onClick={(x) => { opener.current = x.currentTarget.querySelector("button"); setOpen(e); }}
                        className={`row group cursor-pointer border-b border-line last:border-0 [&>td]:px-4 [&>td]:py-2 ${chosen ? "bg-ground" : ""}`}>
                        <td className="number text-ink-2"><span className="block">{timeOf(e.created_at)}</span><span className="block text-caption">{dayOf(e.created_at)}</span></td>
                        <td><VerdictWord verdict={e.verdict} /><span className="block ps-2"><LowConfidence on={e.low_confidence} /></span></td>
                        <td>
                          <button className="block min-h-11 w-full min-w-0 text-start" aria-expanded={chosen}>
                            <span lang={lang} dir={dir} className="script-line block transition-transform duration-hover ease-out group-hover:translate-x-1.5 group-focus-within:translate-x-1.5 motion-reduce:transform-none">
                              {e.payload_text === null ? "Text removed after 30 days" : defang(e.payload_text.slice(0, 300)).slice(0, 160)}
                            </span>
                          </button>
                        </td>
                        <td className="hidden text-ink-2 lg:table-cell">{LANGUAGES[e.language] ?? e.language}{mailed.has(e.event_id) && <span className="block text-caption font-bold text-accent">Mail, {WHERE[mailed.get(e.event_id)!]}</span>}</td>
                        <td className="number hidden whitespace-nowrap text-right md:table-cell">{score(e.composite_score)}<span aria-hidden="true" className="go ps-2">→</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {total > 0 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4 text-small">
              <p className="number text-ink-2">{page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} of {total}</p>
              <div className="flex gap-2">
                <button className="button button-quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
                <button className="button button-quiet" disabled={page >= last} onClick={() => setPage(page + 1)}>Older</button>
              </div>
            </nav>
          )}
        </div>
        {open && <Detail key={open.event_id} event={open} onClose={close} />}
      </div>
    </div>
  );
}

function Detail({ event: e, onClose }: { event: ScanEvent; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: matchMedia("(min-width: 1280px)").matches }), []);
  return (
    <aside ref={box} tabIndex={-1} aria-label="Scan details" data-lenis-prevent onKeyDown={(x) => x.key === "Escape" && onClose()}
      className="appear order-first flex flex-col gap-5 overflow-y-auto rounded-sheet bg-sheet p-6 shadow-lift outline-none xl:sticky xl:top-6 xl:order-none xl:max-h-[calc(100dvh-48px)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <VerdictWord verdict={e.verdict} className="text-lead" />
          <p className="number mt-2 text-small text-ink-2">{dayOf(e.created_at)}, {timeOf(e.created_at)}, Pakistan time</p>
        </div>
        <button className="button button-quiet" onClick={onClose}>Close</button>
      </div>
      {e.payload_text === null ? <p className="text-ink-2">The text was removed after 30 days. The scores and the hash stay.</p> : (
        <>
          <Why>{whyOf(e, e.payload_text)}</Why>
          <Exhibit message={e.payload_text} reasons={e.indicators.text} language={e.language} danger={dangerOf(e)} className="text-small" />
          <Links text={e.payload_text} />
        </>
      )}
      <p className="text-small">Composite score <span className="number font-bold">{score(e.composite_score)}</span></p>
      <ScoreBar title="NLP Threat Score" value={e.nlp_score} />
      <ScoreBar title="URL Risk Score" value={e.url_score} />
      {e.indicators.url.length > 0 && (
        <div className="text-small"><h3 className="mb-1 text-small">Link reasons</h3><ul className="list-disc ps-5">{e.indicators.url.map((r) => <li key={r}>{LINK_REASONS[r] ?? r}</li>)}</ul></div>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-caption">
        <dt className="text-ink-2">Language</dt><dd>{LANGUAGES[e.language] ?? e.language}, {percent(e.language_confidence)} sure</dd>
        <dt className="text-ink-2">Low confidence</dt><dd>{e.low_confidence ? "Yes" : "No"}</dd>
        <dt className="text-ink-2">Models</dt><dd className="number">{e.nlp_model_version}, {e.url_model_version}</dd>
        <dt className="text-ink-2">Event</dt><dd className="number break-all">{e.event_id}</dd>
        <dt className="text-ink-2">Hash</dt><dd className="number break-all">{e.payload_hash}</dd>
      </dl>
    </aside>
  );
}
