"use client";
import { createBrowserClient } from "@supabase/ssr";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { dayOf, LANGUAGES, percent, score, script, timeOf } from "@/lib/format";
import { defang } from "@/lib/marks";
import type { ScanEvent, Usage, Verdict } from "@/lib/types";
import { Loading, Notice, VerdictWord } from "./parts";

const KEEP = 200;
const PREVIEW = 140;
type Link = "connecting" | "active" | "lost";
type Truth = { is_malicious: boolean; event_id: string };

/** Realtime sends numbers of type numeric as text. */
const tidy = (e: ScanEvent): ScanEvent => ({
  ...e, nlp_score: Number(e.nlp_score), composite_score: Number(e.composite_score), url_score: e.url_score === null ? null : Number(e.url_score),
});

export function LiveFeed({ url, publishableKey }: { url: string; publishableKey: string }) {
  const [events, setEvents] = useState<ScanEvent[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [link, setLink] = useState<Link>("connecting");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [verdict, setVerdict] = useState<Verdict | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const fresh = useRef(new Set<string>());
  const seen = useRef(new Map<string, Verdict>());
  const still = useReducedMotion();

  const refresh = useCallback(async () => {
    try {
      const [recent, numbers] = await Promise.all([load<ScanEvent[]>("events?limit=100"), load<Usage>("usage")]);
      recent.forEach((e) => seen.current.set(e.event_id, e.verdict));
      setEvents(recent);
      setUsage(numbers);
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error));
    }
  }, []);

  useEffect(() => {
    if (!url) return setLink("lost");
    const supabase = createBrowserClient(url, publishableKey);
    let closed = false;
    const channel = supabase.channel("live-events")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scan_events" }, ({ new: row }) => {
        const e = tidy(row as ScanEvent);
        if (seen.current.has(e.event_id)) return;
        seen.current.set(e.event_id, e.verdict);
        fresh.current.add(e.event_id);
        setEvents((all) => [e, ...(all ?? [])].slice(0, KEEP));
        setUsage((u) => u && { ...u, today: {
          total: u.today.total + 1,
          flagged: u.today.flagged + (e.verdict === "Safe" ? 0 : 1),
          mean_score: ((u.today.mean_score ?? 0) * u.today.total + e.composite_score) / (u.today.total + 1),
        } });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stream_truth" }, ({ new: row }) => {
        const t = row as Truth;
        const flagged = seen.current.get(t.event_id);
        if (!flagged) return;
        // Only Malicious counts, as in the API: a link sent alone is always at least Suspicious.
        const hit = flagged === "Malicious" ? 1 : 0;
        setUsage((u) => u && { ...u, stream: t.is_malicious
          ? { ...u.stream, malicious: u.stream.malicious + 1, caught: u.stream.caught + hit }
          : { ...u.stream, safe: u.stream.safe + 1, false_alarms: u.stream.false_alarms + hit } });
      });
    // The socket needs the operator's token, or the row rules hide every event.
    supabase.auth.getSession().then(({ data }) => {
      if (closed) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe((status) => {
        if (closed) return;
        setLink(status === "SUBSCRIBED" ? "active" : "lost");
        // Load after every (re)connection, so events missed while offline appear too.
        if (status === "SUBSCRIBED") refresh();
      });
    });
    refresh();
    const offline = () => setLink("lost");
    addEventListener("offline", offline);
    return () => {
      closed = true;
      removeEventListener("offline", offline);
      supabase.removeChannel(channel);
    };
  }, [url, publishableKey, refresh]);

  const shown = useMemo(() => (events ?? []).filter((e) =>
    (!verdict || e.verdict === verdict) && (!from || e.created_at.slice(0, 10) >= from) && (!to || e.created_at.slice(0, 10) <= to),
  ), [events, verdict, from, to]);

  const today = usage?.today;
  const stream = usage?.stream;
  return (
    <div data-world="night" className="flex min-h-dvh flex-col bg-ground px-6 pt-6 text-ink lg:px-8 lg:pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-title">Live Dashboard</h1>
        <Status link={link} />
      </header>

      <dl className="mt-6 grid grid-cols-2 border-y border-line lg:grid-cols-4">
        <Figure name="Total scans today" value={today ? String(today.total) : "–"} />
        <Figure name="Flagged" value={today ? String(today.flagged) : "–"} />
        <Figure name="Detection rate" value={today?.total ? percent(today.flagged / today.total, 1) : "–"} />
        <Figure name="Composite risk score" value={today?.mean_score != null ? score(today.mean_score) : "–"} />
      </dl>
      {stream && stream.malicious + stream.safe > 0 && (
        <p className="mt-4 text-small">
          <strong>Live test today:</strong> called Malicious <span className="number">{stream.caught}</span> of <span className="number">{stream.malicious}</span> known phishing
          items{stream.malicious > 0 && <> (<span className="number">{percent(stream.caught / stream.malicious, 1)}</span>)</>}, and <span className="number">{stream.false_alarms}</span> of{" "}
          <span className="number">{stream.safe}</span> safe messages wrongly{stream.safe > 0 && <> (<span className="number">{percent(stream.false_alarms / stream.safe, 1)}</span>)</>}.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-end gap-4 text-small">
        <label className="flex flex-col gap-1">Verdict
          <select className="field w-44" value={verdict} onChange={(e) => setVerdict(e.target.value as Verdict | "")}>
            <option value="">All verdicts</option><option>Safe</option><option>Suspicious</option><option>Malicious</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">From<input className="field" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="flex flex-col gap-1">To<input className="field" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        {(verdict || from || to) && <button className="button button-quiet" onClick={() => { setVerdict(""); setFrom(""); setTo(""); }}>Clear filters</button>}
        <p className="ms-auto text-ink-2">Times are in UTC</p>
      </div>
      {problem && <div className="mt-4"><Notice problem={problem} retry={refresh} /></div>}

      <section aria-label="Events, newest first" data-lenis-prevent tabIndex={0} className="mt-4 min-h-[320px] flex-1 basis-0 overflow-y-auto overflow-x-hidden">
        {!events && !problem && <Loading />}
        {events && !shown.length && (
          <p className="py-16 text-center text-ink-2">{events.length ? "No events match these filters." : "No scans yet. The next one appears here on its own."}</p>
        )}
        <ol>
          <AnimatePresence initial={false}>
            {shown.map((e) => {
              const isNew = fresh.current.has(e.event_id);
              const { lang, dir } = script(e.language);
              const text = e.payload_text === null ? null : defang(e.payload_text.slice(0, PREVIEW * 2)).slice(0, PREVIEW);
              return (
                <motion.li key={e.event_id} layout={still ? false : "position"} initial={isNew ? (still ? { opacity: 0 } : { opacity: 0, x: -28 }) : false}
                  animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="relative grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-5 gap-y-1 border-b border-line py-3 xl:grid-cols-[84px_112px_104px_minmax(0,1fr)_auto]">
                  {isNew && e.verdict === "Malicious" && <span aria-hidden="true" className="pulse-once pointer-events-none absolute inset-0 bg-malicious-tint" />}
                  <time dateTime={e.created_at} title={dayOf(e.created_at)} className="number relative text-small text-ink-2">{timeOf(e.created_at)}</time>
                  <span className="relative"><VerdictWord verdict={e.verdict} /></span>
                  <span className="relative col-start-2 text-small text-ink-2 xl:col-start-auto">{LANGUAGES[e.language] ?? e.language}</span>
                  <span lang={lang} dir={dir} className="script-line relative col-start-2 min-w-0 xl:col-start-auto">{text ?? "Text removed after 30 days"}</span>
                  <span className="number relative col-start-2 text-small text-ink-2 xl:col-start-auto">
                    Text {score(e.nlp_score)}, link {e.url_score === null ? "none" : score(e.url_score)}
                  </span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      </section>
    </div>
  );
}

function Status({ link }: { link: Link }) {
  const words = { connecting: "Connecting…", active: "Active: new scans appear on their own", lost: "Disconnected: new scans are not shown. Trying again" }[link];
  return (
    <p role="status" className={`flex items-center gap-2.5 text-small font-bold ${link === "active" ? "text-accent" : link === "lost" ? "text-malicious" : "text-ink-2"}`}>
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
        {link === "active" ? <path d="M2 10h4l2-5 4 10 2-5h4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          : <path d="M3 10h4M13 10h4M8 6l4 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />}
      </svg>
      {words}
    </p>
  );
}

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="border-line py-4 pe-4 lg:border-e lg:ps-6 lg:first:ps-0 lg:last:border-e-0">
      <dt className="text-small text-ink-2">{name}</dt>
      <dd className="number text-title font-bold">{value}</dd>
    </div>
  );
}
