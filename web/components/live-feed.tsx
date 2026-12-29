"use client";
import { createBrowserClient } from "@supabase/ssr";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { dateOf, dayOf, LANGUAGES, percent, score, script, timeOf } from "@/lib/format";
import { merge, untilTomorrow } from "@/lib/feed";
import { defang } from "@/lib/marks";
import { WHERE } from "@/lib/mail";
import type { ScanEvent, Usage, Verdict } from "@/lib/types";
import { useMail } from "@/lib/use-live";
import { Loading, LowConfidence, Notice, PageHead, VerdictWord } from "./parts";

const PREVIEW = 140;
type Link = "connecting" | "active" | "lost";

/** Realtime sends numbers of type numeric as text. */
const tidy = (e: ScanEvent): ScanEvent => ({
  ...e, nlp_score: Number(e.nlp_score), composite_score: Number(e.composite_score), url_score: e.url_score === null ? null : Number(e.url_score),
});

export function LiveFeed({ url, publishableKey }: { url: string; publishableKey: string }) {
  const [events, setEvents] = useState<ScanEvent[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const mail = useMail();
  const [link, setLink] = useState<Link>("connecting");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [verdict, setVerdict] = useState<Verdict | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const fresh = useRef(new Set<string>());
  const asked = useRef(0);
  const still = useReducedMotion();

  /** Counters always come from the database, so they cannot drift. An older answer never replaces a newer one. */
  const count = useCallback(async () => {
    const number = ++asked.current;
    const now = await load<Usage>("usage");
    if (number === asked.current) setUsage(now);
  }, []);
  const refresh = useCallback(async () => {
    try {
      const [recent] = await Promise.all([load<ScanEvent[]>("events?limit=100"), count()]);
      setEvents((all) => merge(all ?? [], recent));
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error));
    }
  }, [count]);

  useEffect(() => {
    if (!url) return setLink("lost");
    const supabase = createBrowserClient(url, publishableKey, { cookieOptions: { sameSite: "lax", secure: location.protocol === "https:" } });
    let closed = false;
    let soon: ReturnType<typeof setTimeout> | undefined;
    let midnight: ReturnType<typeof setTimeout> | undefined;
    // One count for a burst of events, half a second after the last one.
    const countSoon = () => { clearTimeout(soon); soon = setTimeout(() => count().catch(() => undefined), 500); };
    const nextDay = () => { midnight = setTimeout(() => { countSoon(); nextDay(); }, untilTomorrow(Date.now()) + 1000); };
    nextDay();
    const channel = supabase.channel("live-events")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scan_events" }, ({ new: row }) => {
        const e = tidy(row as ScanEvent);
        fresh.current.add(e.event_id);
        setEvents((all) => merge(all ?? [], [e]));
        countSoon();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stream_truth" }, countSoon);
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
    // If the socket survived a short break, no new status arrives, so look at the channel itself.
    const online = () => { refresh(); setLink(channel.state === "joined" ? "active" : "connecting"); };
    addEventListener("offline", offline);
    addEventListener("online", online);
    return () => {
      closed = true;
      clearTimeout(soon);
      clearTimeout(midnight);
      removeEventListener("offline", offline);
      removeEventListener("online", online);
      supabase.removeChannel(channel);
    };
  }, [url, publishableKey, refresh, count]);

  const shown = useMemo(() => (events ?? []).filter((e) =>
    (!verdict || e.verdict === verdict) && (!from || dateOf(e.created_at) >= from) && (!to || dateOf(e.created_at) <= to),
  ), [events, verdict, from, to]);

  const mailed = useMemo(() => new Map(mail?.items.map((m) => [m.event_id, m.place])), [mail]);
  const placed = (place: string) => mail?.items.filter((m) => m.place === place).length ?? 0;
  const today = usage?.today;
  const stream = usage?.stream;
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1500px] flex-col px-6 pt-6 text-ink lg:px-8 lg:pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <PageHead title="Live Dashboard">New scans appear here on their own.</PageHead>
        <Status link={link} />
      </header>

      <dl className="card mt-6 grid grid-cols-2 lg:grid-cols-4">
        <Figure name="Total scans today" value={today ? String(today.total) : "–"} note="Since midnight" />
        <Figure name="Flagged" value={today ? String(today.flagged) : "–"} note="Suspicious or Malicious" />
        <Figure name="Detection rate" value={today?.total ? percent(today.flagged / today.total, 1) : "–"} note="Flagged out of all scans" />
        <Figure name="Composite risk score" value={today?.mean_score != null ? score(today.mean_score) : "–"} note="Average of today, 0 to 1" />
      </dl>
      {/* Always one line, so the feed below does not jump when the numbers arrive. */}
      <p className="mt-4 text-small">
        <strong>Live test today:</strong>{" "}
        {!stream ? "–" : stream.malicious + stream.safe === 0 ? "not started." : <>called Malicious <span className="number">{stream.caught}</span> of <span className="number">{stream.malicious}</span> known phishing
          items{stream.malicious > 0 && <> (<span className="number">{percent(stream.caught / stream.malicious, 1)}</span>)</>}, and <span className="number">{stream.false_alarms}</span> of{" "}
          <span className="number">{stream.safe}</span> safe messages wrongly{stream.safe > 0 && <> (<span className="number">{percent(stream.false_alarms / stream.safe, 1)}</span>)</>}. A live count, not a measurement: the tested results are in <Link href="/lab" className="underline underline-offset-4">Model Lab</Link>.</>}
      </p>

      {mail && mail.items.length > 0 && (
        <Link href="/mail" className="card row group mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3 text-small">
          <strong className="flex items-center gap-2">{mail.running && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-signal" />}Mail Guard {mail.running ? "is running" : "is stopped"}</strong>
          <span className="text-ink-2">Last {mail.items.length} mails: <b className="text-malicious">{placed("bin")} deleted</b>, <b className="text-suspicious">{placed("spam")} in Spam</b>, <b className="text-safe">{placed("inbox")} in the inbox</b></span>
          <span className="go ms-auto font-bold">Open Mail Guard →</span>
        </Link>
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
        <p className="ms-auto text-ink-2">Pakistan time</p>
      </div>
      {problem && <div className="mt-4"><Notice problem={problem} retry={refresh} /></div>}

      <section aria-label="Events, newest first" data-lenis-prevent tabIndex={0} className="card mb-6 mt-4 min-h-[320px] flex-1 basis-0 overflow-y-auto overflow-x-hidden">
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
                  className="row grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-5 gap-y-1 relative border-b border-line px-4 py-3 last:border-0 xl:grid-cols-[84px_112px_104px_minmax(0,1fr)_auto]">
                  {isNew && e.verdict === "Malicious" && <span aria-hidden="true" className="pulse-once pointer-events-none absolute inset-0 bg-malicious-tint opacity-0" />}
                  <time dateTime={e.created_at} title={dayOf(e.created_at)} className="number relative text-small text-ink-2">{timeOf(e.created_at)}</time>
                  <span className="relative"><VerdictWord verdict={e.verdict} /><span className="block ps-2"><LowConfidence on={e.low_confidence} /></span></span>
                  <span className="relative col-start-2 text-small text-ink-2 xl:col-start-auto">{LANGUAGES[e.language] ?? e.language}{mailed.has(e.event_id) && <span className="block text-caption font-bold text-accent">Mail, {WHERE[mailed.get(e.event_id)!]}</span>}</span>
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
  const words = { connecting: "Connecting…", active: "Live", lost: "Disconnected: new scans are not shown. Trying again" }[link];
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

function Figure({ name, value, note }: { name: string; value: string; note: string }) {
  return (
    <div className="figure border-line p-4 [&:nth-child(even)]:border-s [&:nth-child(n+3)]:border-t lg:p-5 lg:[&:not(:first-child)]:border-s lg:[&:nth-child(n+3)]:border-t-0">
      <dt className="text-small text-ink-2">{name}</dt>
      <dd className="number mt-1 text-title font-bold">{value}</dd>
      <dd className="mt-0.5 text-caption text-ink-2">{note}</dd>
    </div>
  );
}
