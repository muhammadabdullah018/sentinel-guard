"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { load, problemOf, type Problem } from "@/lib/client";
import { LANGUAGES, score, scriptOf, timeOf } from "@/lib/format";
import { PLACES, subjectOf } from "@/lib/mail";
import type { MailItem, MailState, Slot, Usage } from "@/lib/types";
import { useMail, useNewScans } from "@/lib/use-live";
import { Loading, Notice, VerdictWord } from "./parts";

const PARTS = [["malicious", "Malicious", "bg-malicious"], ["suspicious", "Suspicious", "bg-watch"], ["safe", "Safe", "bg-calm"]] as const;
const total = (s: Slot) => s.safe + s.suspicious + s.malicious;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Overview({ url, publishableKey }: { url: string; publishableKey: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [own, setOwn] = useState<MailState | null>(null); // the answer to "Put back", until the next poll
  const asked = useMail();
  const mail = own ?? asked;
  useEffect(() => setOwn(null), [asked]);
  const refresh = useCallback(() => load<Usage>("usage").then((u) => { setUsage(u); setProblem(null); }, (e) => setProblem(problemOf(e))), []);
  const live = useNewScans(url, publishableKey, refresh);
  // A mail that moves to Spam or the Bin is not a new scan, so the counts are asked for again here.
  const places = mail?.items.map((m) => m.place).join();
  useEffect(() => { refresh(); }, [refresh, places]);

  const today = usage?.by_day.at(-1);
  const all = today ? total(today) : 0;
  const removed = usage?.mail ? usage.mail.spam + usage.mail.bin : 0;
  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5 p-6 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-title">Overview</h1>
          <p className="mt-1 text-lead text-ink-2">
            {!usage ? "Counting today’s messages…" : !all ? "No message was checked today yet." : <>
              <strong className="text-ink">{today!.malicious} of {plural(all, "message")}</strong> today {today!.malicious === 1 ? "was" : "were"} malicious.
              {usage.mail && usage.mail.total > 0 && <> Mail Guard took <strong className="text-ink">{plural(removed, "mail")}</strong> out of the inbox.</>}</>}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span role="status" className={`me-2 flex items-center gap-2 text-small font-bold ${live ? "text-ink" : "text-ink-2"}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${live ? "beat bg-signal" : "bg-edge"}`} />{live ? "Live" : "Connecting…"}</span>
          <Link href="/lab#try" className="button button-quiet">Scan a message</Link>
          <Link href="/mail" className="button button-primary">Open Mail Guard</Link>
        </div>
      </header>
      {problem && <Notice problem={problem} retry={refresh} />}
      {!usage && !problem && <Loading rows={8} />}
      {usage && today && (
        <>
          <dl className="card grid grid-cols-2 lg:grid-cols-4">
            <Figure name="Checked today" value={all} note={`${usage.calls_this_month.toLocaleString("en")} this month`} />
            <Figure name="Malicious" value={today.malicious} note={all ? `${Math.round((today.malicious / all) * 100)}% of today` : "None yet"} tone="text-malicious" />
            <Figure name="Suspicious" value={today.suspicious} note="Worth a second look" tone="text-suspicious" />
            <Figure name="Mails removed" value={removed} note={usage.mail ? `${usage.mail.spam} in Spam, ${usage.mail.bin} in the Bin` : "Mail Guard is not set up here"} />
          </dl>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Timeline usage={usage} />
            <MailWent mail={usage.mail} />
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Removed mail={mail} onState={setOwn} />
            <Languages rows={usage.languages} />
          </div>
        </>
      )}
    </div>
  );
}

function Figure({ name, value, note, tone = "" }: { name: string; value: number; note: string; tone?: string }) {
  const still = useReducedMotion();
  return (
    <div className="figure border-line p-5 [&:nth-child(even)]:border-s [&:nth-child(n+3)]:border-t lg:[&:not(:first-child)]:border-s lg:[&:nth-child(n+3)]:border-t-0">
      <dt className="text-small text-ink-2">{name}</dt>
      <dd className={`number mt-1 overflow-hidden text-hero font-bold ${tone}`}>
        {/* The number is swapped as a whole. Counting up would show values that were never true. */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={value} className="block" initial={still ? false : { y: "60%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={still ? undefined : { y: "-60%", opacity: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>{value}</motion.span>
        </AnimatePresence>
      </dd>
      <dd className="mt-1 text-caption text-ink-2">{note}</dd>
    </div>
  );
}

const Card = ({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) => (
  <section aria-labelledby={id} className="card flex min-w-0 flex-col p-5 lg:p-6">
    <div className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3"><h2 id={id} className="text-heading">{title}</h2>{aside}</div>
    {children}
  </section>
);

function Choice<T extends string>({ name, options, value, onChange }: { name: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={name} className="flex rounded-control bg-ground p-1">
      {options.map(([id, words]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={`min-h-9 rounded-[6px] px-3 text-small transition-colors duration-hover ${value === id ? "bg-sheet font-bold text-ink" : "text-ink-2 hover:text-ink"}`}>{words}</button>
      ))}
    </div>
  );
}

/** A round number at or above the highest bar, so the lines behind it have whole labels. */
const ceiling = (n: number) => { for (let step = 1; ; step *= 10) for (const m of [4, 8, 20]) if (m * step >= n) return m * step; };

function Timeline({ usage }: { usage: Usage }) {
  const [span, setSpan] = useState<"recent" | "days">("recent");
  const [over, setOver] = useState<number | null>(null);
  const slots = span === "recent" ? usage.recent : usage.by_day;
  const top = ceiling(Math.max(...slots.map(total)));
  const label = (s: Slot) => (span === "recent" ? timeOf(s.at).slice(0, 5) : new Date(`${s.at}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
  const shown = over === null ? null : slots[over];
  return (
    <Card id="time" title="Messages over time" aside={<Choice name="Period" value={span} onChange={(v) => { setSpan(v); setOver(null); }} options={[["recent", "Last 2 hours"], ["days", "14 days"]] as const} />}>
      <p className="number mb-3 min-h-6 text-small text-ink-2" aria-hidden="true">
        {shown ? <><strong className="text-ink">{label(shown)}</strong>: {PARTS.map(([k, n]) => `${shown[k]} ${n.toLowerCase()}`).join(", ")}</> : <span className="flex flex-wrap gap-x-5">{PARTS.map(([k, n, c]) => <span key={k} className="flex items-center gap-2"><i className={`h-2.5 w-2.5 rounded-[3px] ${c}`} />{n}</span>)}</span>}
      </p>
      <div className="relative h-52" role="img" aria-label={`Messages ${span === "recent" ? "in the last two hours, five minutes per bar" : "per day for 14 days"}: ${slots.filter(total).map((s) => `${label(s)}, ${s.malicious} malicious, ${s.suspicious} suspicious, ${s.safe} safe`).join("; ") || "none"}`} onMouseLeave={() => setOver(null)}>
        {[1, 0.75, 0.5, 0.25, 0].map((at) => (
          <div key={at} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ bottom: `${at * 100}%` }}><span className="number absolute -top-2.5 left-0 bg-sheet pe-2 text-caption text-ink-2">{top * at}</span></div>
        ))}
        <div className="absolute inset-y-0 left-9 right-0 flex items-end gap-1">
          {slots.map((s, i) => (
            <div key={s.at} className={`flex h-full min-w-0 flex-1 flex-col justify-end transition-opacity duration-hover ${over !== null && over !== i ? "opacity-40" : ""}`} onMouseEnter={() => setOver(i)}>
              {PARTS.map(([k, , c]) => <span key={k} className={`grow-bar w-full first:rounded-t-[3px] ${c}`} style={{ height: `${(s[k] / top) * 100}%` }} />)}
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="number ms-9 mt-2 flex justify-between text-caption text-ink-2"><span>{label(slots[0])}</span><span>{label(slots[Math.floor(slots.length / 2)])}</span><span>{span === "recent" ? "Now, UTC" : "Today"}</span></div>
    </Card>
  );
}

function MailWent({ mail }: { mail: Usage["mail"] }) {
  const rows = mail && ([["Stayed in the inbox", mail.inbox, "bg-calm"], ["Moved to Spam", mail.spam, "bg-watch"], ["Moved to the Bin", mail.bin, "bg-malicious"], ["Erased test mails", mail.erased, "bg-edge"]] as const);
  return (
    <Card id="went" title="Where today’s mails went">
      {!rows || !mail.total ? <p className="text-small text-ink-2">{rows ? "No mail was checked today. Start Mail Guard and the mails appear here." : "Mail Guard runs only on the team’s own computer."}</p> : (
        <ul className="flex flex-1 flex-col justify-between gap-5">
          {rows.map(([name, n, c]) => (
            <li key={name}>
              <div className="mb-1.5 flex items-baseline justify-between gap-4 text-small"><span>{name}</span><strong className="number text-lead">{n}</strong></div>
              <div className="h-2.5 overflow-hidden rounded-full bg-ground"><div className={`h-full origin-left rounded-full transition-transform duration-reveal ease-out ${c}`} style={{ transform: `scaleX(${n / mail.total})` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Removed({ mail, onState }: { mail: MailState | null; onState: (s: MailState) => void }) {
  const [only, setOnly] = useState<"all" | "spam" | "bin">("all");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const still = useReducedMotion();
  const gone = (mail?.items ?? []).filter((m) => m.place === "spam" || m.place === "bin");
  const shown = gone.filter((m) => only === "all" || m.place === only).slice(0, 6);
  async function back(m: MailItem) {
    setBusy(m.mail_id);
    setProblem(null);
    try { onState(await load<MailState>("mail/restore", { method: "POST", body: { mail_id: m.mail_id } })); } catch (error) { setProblem(problemOf(error)); } finally { setBusy(""); }
  }
  const number = (p: string) => gone.filter((m) => m.place === p).length;
  return (
    <Card id="removed" title="Spam and deleted mail" aside={<Choice name="Folder" value={only} onChange={setOnly} options={[["all", `All ${gone.length}`], ["spam", `Spam ${number("spam")}`], ["bin", `Bin ${number("bin")}`]] as const} />}>
      {problem && <div className="mb-4"><Notice problem={problem} /></div>}
      {!shown.length ? <p className="text-small text-ink-2">{gone.length ? "Nothing in this folder." : "No mail was removed. Dangerous mails appear here the moment Mail Guard moves them."}</p> : (
        <ul className="-mx-3">
          <AnimatePresence initial={false}>
            {shown.map((m) => (
              <motion.li key={m.mail_id} layout={still ? false : "position"} initial={still ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-control px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_104px_72px_104px]">
                <div className="min-w-0"><bdi dir="auto" lang={scriptOf(m.subject).lang} className="script-line block text-left font-bold">{subjectOf(m)}</bdi><span className="number text-caption text-ink-2">{timeOf(m.created_at)} UTC{m.composite_score !== null && `, score ${score(m.composite_score)}`}</span></div>
                <span>{m.verdict && <VerdictWord verdict={m.verdict} />}</span>
                <span className="hidden text-small text-ink-2 md:block">{PLACES[m.place]}</span>
                <button className="button button-quiet hidden md:inline-flex" disabled={!mail?.running || busy === m.mail_id} title={mail?.running ? undefined : "Start Mail Guard first"} onClick={() => back(m)}>{busy === m.mail_id ? "Moving…" : "Put back"}</button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Link href="/mail" className="go-link mt-auto inline-flex min-h-11 items-center gap-2 self-start pt-3 text-small font-bold">See every mail and how it was handled <span aria-hidden="true" className="arrow">→</span></Link>
    </Card>
  );
}

function Languages({ rows }: { rows: Usage["languages"] }) {
  const most = Math.max(1, ...rows.map((l) => l.total));
  return (
    <Card id="languages" title="By language, last 14 days">
      {!rows.length ? <p className="text-small text-ink-2">No scans yet.</p> : (
        <ul className="flex flex-col gap-5">
          {rows.map((l) => (
            <li key={l.language}>
              <div className="mb-1.5 flex items-baseline justify-between gap-4 text-small"><span className="font-bold">{LANGUAGES[l.language] ?? l.language}</span><span className="number text-ink-2">{l.malicious} of {l.total} malicious</span></div>
              <div className="flex h-2.5 gap-0.5" aria-hidden="true"><span className="rounded-full bg-malicious transition-[width] duration-reveal ease-out" style={{ width: `${(l.malicious / most) * 100}%` }} /><span className="rounded-full bg-calm transition-[width] duration-reveal ease-out" style={{ width: `${((l.total - l.malicious) / most) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
