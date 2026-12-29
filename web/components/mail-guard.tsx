"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { emailProblem } from "@/app/auth/rules";
import { load, problemOf, type Problem } from "@/lib/client";
import { dayOf, LANGUAGES, LINK_REASONS, score, scriptOf, timeOf } from "@/lib/format";
import { appPassword, closing, kindOf, newsOf, oneLine, PLACES, STEPS, subjectOf, unchecked, waitingText, WARNINGS } from "@/lib/mail";
import { dangerOf, whyOf } from "@/lib/marks";
import type { MailItem, MailState } from "@/lib/types";
import { Exhibit, Links, Loading, LowConfidence, Notice, ScoreBar, VerdictWord, Why } from "./parts";

const EASE = [0.16, 1, 0.3, 1] as const;
type Act = (name: string, path: string, body?: object) => Promise<boolean>;

export function MailGuard() {
  const [state, setState] = useState<MailState | null>(null);
  const [off, setOff] = useState(false);
  const [lost, setLost] = useState<Problem | null>(null); // the list could not be loaded
  const [failed, setFailed] = useState<Problem | null>(null); // a button did not work
  const [busy, setBusy] = useState("");
  const [news, setNews] = useState("");
  const [folder, setFolder] = useState<Folder>("all");
  const [erase, setErase] = useState(false);
  const [protect, setProtect] = useState(false); // chosen before the start, and off again after every reload
  const [connecting, setConnecting] = useState(false);
  const [open, setOpen] = useState<MailItem | null>(null);
  const latest = useRef<MailState | null>(null);
  const fresh = useRef(new Set<string>());
  const opener = useRef<HTMLElement | null>(null);
  const mailbox = useRef<HTMLButtonElement>(null);
  const eraser = useRef<HTMLButtonElement>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const poll = useRef<AbortController | null>(null);
  const acting = useRef(false);

  /** All calls wait in one line, so an older answer can never replace a newer one. An action does not wait for a poll. */
  const ask = useCallback((path: string, body?: object) => {
    poll.current?.abort();
    const stop = body ? null : (poll.current = new AbortController());
    const job = line.current.then(async () => {
      const now = await load<MailState>(path, body ? { method: "POST", body } : { signal: stop!.signal });
      if (stop?.signal.aborted) return;
      const before = latest.current;
      if (before) now.items.forEach((m) => before.items.some((b) => b.mail_id === m.mail_id) || fresh.current.add(m.mail_id));
      latest.current = now;
      setState(now);
      setLost(null);
      const change = newsOf(before, now);
      if (change) setNews(change);
    });
    line.current = job.catch(() => undefined);
    return job;
  }, []);

  const refresh = useCallback(async () => {
    try {
      await ask("mail");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      const problem = problemOf(error);
      if (problem.status === 404) setOff(true);
      else setLost(problem);
    }
  }, [ask]);

  const running = state?.running ?? false;
  useEffect(() => {
    if (off) return;
    let round = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = async () => {
      const mine = ++round;
      clearTimeout(timer);
      if (document.hidden) return poll.current?.abort();
      await refresh();
      if (mine === round) timer = setTimeout(go, running ? 2000 : 10_000);
    };
    go();
    document.addEventListener("visibilitychange", go);
    return () => {
      round++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", go);
    };
  }, [off, running, refresh]);

  const act: Act = useCallback(async (name, path, body = {}) => {
    if (acting.current) return false;
    acting.current = true;
    setBusy(name);
    setFailed(null);
    try {
      await ask(path, body);
      return true;
    } catch (error) {
      setFailed(problemOf(error));
      return false;
    } finally {
      acting.current = false;
      setBusy("");
    }
  }, [ask]);

  /** Tells the test sender that this mail is finished. It never waits for another button. */
  const leave = useCallback((mail: MailItem | null) => {
    const id = closing(mail?.mail_id ?? null, latest.current);
    if (id) ask("mail/closed", { mail_id: id }).catch((error) => setFailed(problemOf(error)));
  }, [ask]);

  function show(mail: MailItem, button: HTMLElement) {
    opener.current = button;
    if (open?.mail_id === mail.mail_id) return;
    leave(open);
    setOpen(mail);
  }
  const close = useCallback(() => {
    leave(open);
    setOpen(null);
    opener.current?.focus();
  }, [leave, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target instanceof HTMLSelectElement)) close(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, close]);

  if (off) {
    return (
      <div className="mx-auto max-w-[1500px] p-6 lg:p-8">
        <h1 className="text-title">Mail Guard</h1>
        <p className="mt-4 text-lead">Mail Guard runs only on the team’s own computer.</p>
      </div>
    );
  }

  const gmail = state?.mailbox === "gmail";
  const all = running ? state!.protect_all : protect;
  // The open mail stays open even when it is no longer among the newest 50.
  const reading = open && (state?.items.find((m) => m.mail_id === open.mail_id) ?? open);
  const waiting = state && waitingText(state, open?.mail_id ?? null);
  const here = Boolean(open) && open!.mail_id === state?.waiting_for; // the sender waits for the open mail
  const ready = Boolean(running && state?.test_mails);
  return (
    <div className="mx-auto max-w-[1500px] p-6 lg:p-8 xl:flex xl:h-dvh xl:flex-col xl:overflow-hidden xl:py-6">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <h1 className="text-title">Mail Guard</h1>
          {state && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Status running={running} all={state.protect_all} lost={Boolean(lost)} />
              <button className="button button-primary min-h-12 min-w-[132px] text-body" aria-disabled={Boolean(busy)}
                onClick={async () => { if (await act("main", running ? "mail/stop" : "mail/start", running ? {} : { protect_all: gmail && protect })) setProtect(false); }}>
                {busy === "main" ? (running ? "Stopping…" : "Starting…") : running ? "Stop" : "Start"}
              </button>
            </div>
          )}
        </div>
        {state && (
          <div className="card mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 p-4 lg:px-5">
            <div className="min-w-0 flex-1 basis-[300px]">
              <p className="font-bold">{gmail ? <>Gmail: <bdi className="break-all">{state.address}</bdi></> : "Practice inbox"}</p>
              <p className="text-small text-ink-2">{gmail ? "Connected. The password is kept in memory only." : "Mails stay on this computer. Connect Gmail to see it work in your real mailbox."}</p>
            </div>
            <button ref={mailbox} className={`button ${gmail || running ? "button-quiet" : "button-primary"}`} disabled={running} aria-disabled={Boolean(busy)} aria-expanded={gmail ? undefined : connecting} aria-describedby={running ? "mailbox-hint" : undefined}
              onClick={() => { if (gmail) act("disconnect", "mail/disconnect"); else setConnecting(!connecting); }}>
              {!gmail ? "Connect Gmail" : busy === "disconnect" ? "Disconnecting…" : "Disconnect"}
            </button>
            {running && <p id="mailbox-hint" className="text-caption text-ink-2">Press Stop to change the mailbox.</p>}
          </div>
        )}
      </header>
      <p role="status" className="sr-only">{news}</p>

      <div className="mt-4 flex flex-col gap-3 empty:hidden">
        {lost && <Notice problem={lost} retry={refresh} />}
        {failed && <Notice problem={failed} />}
        {state?.problem && <Notice problem={{ title: "Mail Guard needs attention", message: oneLine(state.problem, 400) }} />}
      </div>
      {state && connecting && !gmail && !running && (
        <Connect busy={busy === "connect"} onCancel={() => { setConnecting(false); mailbox.current?.focus(); }}
          onSend={async (address, app_password) => {
            const done = await act("connect", "mail/connect", { address, app_password });
            if (done) { setConnecting(false); mailbox.current?.focus(); }
            return done;
          }} />
      )}
      {!state && !lost && <div className="mt-6"><Loading rows={8} /></div>}

      {state && (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[196px_minmax(0,1fr)] xl:min-h-0 xl:flex-1 xl:grid-cols-[196px_minmax(0,1fr)_400px] xl:grid-rows-[minmax(0,1fr)] xl:items-stretch">
          <div className="flex min-w-0 flex-col gap-5 lg:row-span-2 xl:row-span-1 xl:min-h-0 xl:overflow-y-auto" data-lenis-prevent>
            <nav aria-label="Mail folders">
              <ul className="flex gap-1 overflow-x-auto lg:flex-col">
                {FOLDERS.map(([id, name, d]) => (
                  <li key={id} className="shrink-0">
                    <button type="button" aria-pressed={folder === id} onClick={() => setFolder(id)}
                      className={`nav flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-small transition-colors duration-hover ${folder === id ? "bg-sheet font-bold text-ink" : "text-ink-2 hover:bg-chosen hover:text-ink"}`}>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`nav-icon shrink-0 ${folder === id ? "text-accent" : ""}`}><path d={d} /></svg>
                      <span className="flex-1 text-start">{name}</span>
                      <span className="number text-caption">{inFolder(state.items, id).length}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <div>
              <h2 className="mb-2 px-3 text-caption font-normal text-ink-2">Send a test mail now</h2>
              <div className="flex flex-wrap gap-2 lg:flex-col">
                {([["safe", "Good mail"], ["phishing", "Phishing"], ["changed", "Changed on the way"]] as const).map(([k, name]) => (
                  <button key={k} type="button" className="button button-quiet lg:justify-start" disabled={!ready} aria-disabled={Boolean(busy)} onClick={() => act(k, "mail/next", { kind: k })}>{busy === k ? "Sending…" : name}</button>
                ))}
              </div>
              {!running && <p className="mt-2 px-3 text-caption text-ink-2">Press Start first.</p>}
            </div>
            <button type="button" ref={eraser} className="min-h-11 self-start px-3 text-small text-ink-2 underline decoration-line underline-offset-4 transition-colors duration-hover hover:text-malicious hover:decoration-malicious" aria-expanded={erase} onClick={() => setErase(!erase)}>Remove test mails</button>
          </div>
          <div className="flex min-w-0 flex-col xl:min-h-0">
            {erase && (
              <Confirm text="Erase all test mails from the inbox, Spam and Bin? Real mail is not touched." yes={busy === "erase" ? "Erasing…" : "Erase test mails"} no="Keep them"
                onYes={async () => { await act("erase", "mail/cleanup"); setErase(false); eraser.current?.focus(); }} onNo={() => { setErase(false); eraser.current?.focus(); }} />
            )}
            {!state.test_mails && (
              <div className="card mb-4 p-5">
                <h2 className="text-lead">There are no test mails</h2>
                <p className="mt-1 text-small">Run this in the project folder, then press {running ? "Stop and Start" : "Start"}:</p>
                <p className="mt-2 break-all rounded-control bg-ground px-3 py-2 text-small">.venv/Scripts/python tools/make_test_mails.py</p>
              </div>
            )}
            <MailList state={state} folder={folder} open={open?.mail_id ?? null} fresh={fresh.current} onOpen={show} />
            <p className="mt-2 min-h-6 text-caption text-ink-2">{(!here && waiting) || "Times are in Pakistan time."}</p>
          </div>

          {reading ? (
            <Reader key={reading.mail_id} mail={reading} waiting={here ? waiting : null} running={running} busy={busy} act={act} onClose={close} />
          ) : (
            <div data-lenis-prevent className="grid content-start items-start gap-4 md:grid-cols-2 lg:col-start-2 xl:col-start-auto xl:min-h-0 xl:grid-cols-1 xl:overflow-y-auto">
              <section aria-labelledby="changed" className="card p-6">
                <h2 id="changed" className="text-lead">If a link is added on the way</h2>
                <p className="mt-2 text-small">
                  Mail Guard compares the mail with its signature, compares the address a link shows with its real target, and scores every link without opening it. Press
                  “Changed on the way” to see it. A mail without a signature can only be judged by the two models.
                </p>
              </section>
              <Protect gmail={gmail} running={running} on={all} busy={busy === "protect"}
                onChange={async (next) => { if (running) await act("protect", "mail/start", { protect_all: next }); else setProtect(next); }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Status({ running, all, lost }: { running: boolean; all: boolean; lost: boolean }) {
  const words = lost ? "No answer. Trying again" : !running ? "Stopped" : all ? "Running: test mails and your real mail" : "Running: good and dangerous test mails";
  return (
    <p className={`flex items-center gap-2.5 text-small font-bold ${lost ? "text-malicious" : running ? "text-accent" : "text-ink-2"}`}>
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        <path d={lost ? "M3 10h4M13 10h4M8 6l4 8" : running ? "M2 10h4l2-5 4 10 2-5h4" : "M2 10h16"} />
      </svg>
      {words}
    </p>
  );
}

/** A second click in the page. The safe answer has the focus. */
function Confirm({ text, yes, no, onYes, onNo }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <div role="group" aria-label={text} className="appear mt-3 rounded-sheet bg-suspicious-tint p-4">
      <p className="text-small font-bold">{text}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="button button-primary" onClick={onYes}>{yes}</button>
        <button type="button" className="button button-quiet" onClick={onNo} autoFocus>{no}</button>
      </div>
    </div>
  );
}

/** Slides its content in when `id` changes. The first one is simply there. */
function Swap({ id, still, children }: { id: string; still: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      <motion.span key={id} className="block" initial={still ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE }}>{children}</motion.span>
    </AnimatePresence>
  );
}

function Verdict({ mail, className = "" }: { mail: MailItem; className?: string }) {
  if (mail.verdict) return <VerdictWord verdict={mail.verdict} className={className} />;
  return <span className={`inline-block whitespace-nowrap rounded-sheet border border-dashed border-edge px-2 py-0.5 text-small font-bold text-ink ${className}`}>{unchecked(mail)}</span>;
}

type Folder = "all" | "inbox" | "spam" | "bin";
const FOLDERS: [Folder, string, string][] = [
  ["all", "All mail", "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM22 7.500l-9 5.700a2 2 0 0 1-2 0L2 7.500"],
  ["inbox", "Inbox", "M22 13h-6l-2 3h-4l-2-3H2M5.500 5h13L22 13v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"],
  ["spam", "Spam", "M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v5M12 16.500v.01"],
  ["bin", "Deleted", "M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14M10 10v6M14 10v6"],
];
const inFolder = (items: MailItem[], folder: Folder) => items.filter((m) => folder === "all" || m.place === folder);
const EMPTY: Record<Folder, string> = { all: "", inbox: "No mail is in the inbox.", spam: "No mail is in Spam. Suspicious mail comes here.", bin: "Nothing was deleted. Malicious mail comes here, by way of Spam." };

/** The first words after the subject, the way mail programs show them. */
const snippet = (m: MailItem) => (m.payload_text ? oneLine(m.payload_text.slice(m.subject.length, m.subject.length + 400), 140) : "");

function MailList({ state, folder, open, fresh, onOpen }: { state: MailState; folder: Folder; open: string | null; fresh: Set<string>; onOpen: (mail: MailItem, button: HTMLElement) => void }) {
  const still = Boolean(useReducedMotion());
  const items = inFolder(state.items, folder);
  if (!items.length) {
    return (
      <div className="card p-12 text-center">
        <h2 className="text-lead">{state.items.length ? EMPTY[folder] : state.running ? "No mail yet" : "Mail Guard is not started"}</h2>
        {!state.items.length && (
          <p className="mt-1 text-ink-2">
            {!state.running ? (state.test_mails ? "Press Start. The first mail then arrives here." : "Make the test mails first, then press Start.")
              : state.test_mails ? "The first mail arrives here in a moment." : "New mail appears here on its own."}
          </p>
        )}
      </div>
    );
  }
  return (
    <ol aria-label="Mails, newest first" data-lenis-prevent className="card overflow-x-hidden p-1.5 xl:min-h-0 xl:overflow-y-auto">
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((m) => {
          const isNew = fresh.has(m.mail_id);
          return (
            <motion.li key={m.mail_id} layout={still ? false : "position"} initial={isNew && !still ? { opacity: 0, y: -16 } : false} animate={{ opacity: 1, y: 0 }} exit={still ? undefined : { opacity: 0, x: 40 }}
              transition={{ duration: 0.28, ease: EASE }} className="relative">
              {isNew && m.verdict === "Malicious" && <span aria-hidden="true" className="pulse-once pointer-events-none absolute inset-0 rounded-control bg-malicious-tint opacity-0" />}
              <button aria-expanded={open === m.mail_id} onClick={(e) => onOpen(m, e.currentTarget)}
                className={`group relative grid w-full grid-cols-[6px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-control px-3 py-2.5 text-start transition-colors duration-hover hover:bg-ground ${open === m.mail_id ? "bg-ground" : ""}`}>
                <span aria-hidden="true" className={`h-9 w-1.5 rounded-full transition-transform duration-hover ease-out group-hover:scale-y-110 ${m.verdict === "Malicious" ? "bg-malicious" : m.verdict === "Suspicious" ? "bg-watch" : m.verdict === "Safe" ? "bg-safe" : "bg-calm"}`} />
                <span className="min-w-0">
                  <bdi dir="auto" lang={scriptOf(m.subject).lang} className="script-line block text-left font-bold">{subjectOf(m)}</bdi>
                  <span className="flex min-w-0 gap-2 text-small text-ink-2">
                    <span className="shrink-0 font-bold">{kindOf(m)}</span><bdi dir="auto" lang={scriptOf(snippet(m)).lang} className="script-line min-w-0">{m.test_kind ? snippet(m) : oneLine(m.sender, 120)}</bdi>
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <time dateTime={m.created_at} title={dayOf(m.created_at)} className="number text-caption text-ink-2">{timeOf(m.created_at)}</time>
                  <Swap id={`${m.verdict}${m.place}`} still={still}><span className="flex items-center gap-2"><span className="text-caption text-ink-2">{PLACES[m.place]}</span><Verdict mail={m} /></span></Swap>
                </span>
              </button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

function Reader({ mail: m, waiting, running, busy, act, onClose }: {
  mail: MailItem; waiting: string | null; running: boolean; busy: string; act: Act; onClose: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  const still = Boolean(useReducedMotion());
  useEffect(() => box.current?.focus({ preventScroll: matchMedia("(min-width: 1280px)").matches }), []);
  const moved = m.place === "spam" || m.place === "bin";
  return (
    <aside ref={box} tabIndex={-1} aria-labelledby="subject" data-lenis-prevent
      className="appear order-first flex min-w-0 flex-col gap-5 overflow-y-auto card p-6 outline-none xl:order-none xl:min-h-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Swap id={m.verdict ?? "none"} still={still}><Verdict mail={m} className="text-lead" /></Swap>
          <p className="mt-1.5 text-small">{m.place === "erased" ? "Erased from the mailbox" : <>Now in: <strong>{PLACES[m.place]}</strong></>}{m.low_confidence && <>, <LowConfidence on /></>}</p>
        </div>
        <button className="button button-quiet" onClick={onClose}>Close</button>
      </div>
      <div>
        <h2 id="subject" className="break-words text-lead"><bdi dir="auto" lang={scriptOf(m.subject).lang} className="script block">{oneLine(m.subject, 300) || "(no subject)"}</bdi></h2>
        <p className="mt-1 break-words text-small text-ink-2">From <bdi dir="auto">{oneLine(m.sender, 300)}</bdi></p>
        <p className="text-small text-ink-2">{kindOf(m)}</p>
      </div>
      {waiting && <p className="rounded-control bg-ground px-4 py-3 text-small">{waiting}</p>}
      {moved && (
        <div>
          <button className="button button-primary" disabled={!running} aria-disabled={Boolean(busy)}
            onClick={async () => { if (await act("restore", "mail/restore", { mail_id: m.mail_id })) box.current?.focus(); }}>
            {busy === "restore" ? "Putting back…" : "Put back in the inbox"}
          </button>
          {!running && <p className="mt-2 text-caption text-ink-2">Press Start first. The mailbox is closed.</p>}
        </div>
      )}
      {m.warnings.length > 0 && (
        <section aria-labelledby="warnings" className="rounded-sheet bg-suspicious-tint p-4 text-small">
          <h3 id="warnings" className="text-body">Signs of a change on the way</h3>
          <ul className="mt-2 list-disc ps-5">{m.warnings.map((w) => <li key={w}>{WARNINGS[w] ?? w}</li>)}</ul>
          <p className="mt-2">One of these signs is enough to make a mail at least Suspicious.</p>
        </section>
      )}
      {m.payload_text !== null ? (
        <>
          {m.verdict && <Why>{whyOf({ ...m, low_confidence: Boolean(m.low_confidence) }, m.payload_text, m.warnings.length > 0)}</Why>}
          <Exhibit message={m.payload_text} reasons={m.indicators?.text ?? []} language={m.language ?? "other"} danger={dangerOf(m)} className="text-small" />
          <Links text={m.payload_text} />
        </>
      ) : (
        <p className="text-small text-ink-2">
          {m.event_id ? "The text was removed after 30 days. The scores stay." : unchecked(m) === "Not checked" ? "The models gave no answer for this mail, so it is not called Safe." : "The text and the scores appear here after the check."}
        </p>
      )}
      {m.nlp_score !== null && (
        <>
          {m.composite_score !== null && <p className="text-small">Composite score <span className="number font-bold">{score(m.composite_score)}</span></p>}
          <ScoreBar title="NLP Threat Score" value={m.nlp_score} />
          <ScoreBar title="URL Risk Score" value={m.url_score} />
        </>
      )}
      {Boolean(m.indicators?.url.length) && (
        <div className="text-small"><h3 className="mb-1 text-small">Link reasons</h3><ul className="list-disc ps-5">{m.indicators!.url.map((r) => <li key={r}>{LINK_REASONS[r] ?? r}</li>)}</ul></div>
      )}
      {m.language && <p className="text-small text-ink-2">Language: {LANGUAGES[m.language] ?? m.language}</p>}
      <section aria-labelledby="handled">
        <h3 id="handled" className="text-body">How it was handled</h3>
        <ol className="mt-3 flex flex-col">
          {m.steps.map((s, i) => (
            <li key={`${s.at}${s.step}${i}`} className="grid grid-cols-[72px_16px_minmax(0,1fr)] gap-x-3 text-small">
              <time dateTime={s.at} className="number text-ink-2">{timeOf(s.at)}</time>
              <span aria-hidden="true" className="relative flex justify-center">
                {i < m.steps.length - 1 && <span className="absolute bottom-0 top-2 w-px translate-y-2 bg-edge" />}
                <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${s.step === "failed" ? "border-2 border-malicious" : "bg-ink"}`} />
              </span>
              <span className="pb-3"><strong className="block">{STEPS[s.step] ?? s.step}</strong>{s.note && <bdi dir="auto" className="block break-words text-ink-2">{oneLine(s.note, 300)}</bdi>}</span>
            </li>
          ))}
        </ol>
        <p className="text-caption text-ink-2">Times are in Pakistan time, {dayOf(m.created_at)}.</p>
      </section>
    </aside>
  );
}

function Protect({ gmail, running, on, busy, onChange }: { gmail: boolean; running: boolean; on: boolean; busy: boolean; onChange: (next: boolean) => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const done = () => { setAsking(false); button.current?.focus(); };
  return (
    <section aria-label="Real mail" className="card p-6">
      <button ref={button} role="switch" aria-checked={on} aria-describedby="protect" disabled={!gmail} aria-disabled={busy}
        onClick={() => { if (on) onChange(false); else setAsking(true); }} className="flex min-h-11 w-full items-center justify-between gap-4 text-start text-lead font-bold disabled:cursor-not-allowed">
        <span>Protect all new mail</span>
        <span aria-hidden="true" className="flex shrink-0 items-center gap-2 font-text text-small">
          {on ? "On" : "Off"}
          <span className={`flex h-7 w-12 items-center rounded-control p-1 transition-colors duration-hover ${on ? "bg-accent" : gmail ? "bg-edge" : "bg-line"}`}>
            <span className={`h-5 w-5 rounded-sheet bg-sheet shadow-contact transition-transform duration-hover ease-out ${on ? "translate-x-5" : ""}`} />
          </span>
        </span>
      </button>
      <p id="protect" className="mt-2 text-small text-ink-2">
        {gmail ? "When this is on, every new real mail is read, stored and, if it looks dangerous, moved. The models make mistakes. Every move can be undone. When it is off, only test mails are read."
          : "This needs Gmail. The practice inbox holds test mails only, so there is no real mail to protect."}
      </p>
      {asking && (
        <Confirm text="Read, store and move real mail from now on?" yes={busy ? "Switching on…" : "Yes, protect all"} no="No, test only" onYes={async () => { await onChange(true); done(); }} onNo={done} />
      )}
      {on && !running && <p className="mt-2 text-small font-bold">This begins when you press Start.</p>}
    </section>
  );
}

const google = "text-accent underline underline-offset-4";

/** The password lives in the input only. It is taken out when the form is sent, and never kept in the page or the browser. */
function Connect({ busy, onSend, onCancel }: { busy: boolean; onSend: (address: string, password: string) => Promise<boolean>; onCancel: () => void }) {
  const [errors, setErrors] = useState<{ address?: string; password?: string }>({});
  const address = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const to = address.current!.value.trim();
    const secret = appPassword(password.current!.value);
    const found = { address: emailProblem(to), password: secret ? undefined : "An app password has 16 letters. Do not use your normal Google password." };
    setErrors(found);
    if (found.address || !secret) return (found.address ? address : password).current!.focus();
    password.current!.value = "";
    if (!(await onSend(to, secret))) password.current?.focus();
  }

  return (
    <form id="connect" onSubmit={send} onInput={() => setErrors({})} noValidate aria-labelledby="connect-title" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancel(); } }}
      className="appear mt-6 grid gap-x-12 gap-y-6 card p-6 lg:grid-cols-2 lg:p-8">
      <div className="flex flex-col gap-4">
        <h2 id="connect-title" className="text-lead">Connect Gmail</h2>
        <label className="flex flex-col gap-1 text-small font-bold">Gmail address
          <input ref={address} name="address" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus className="field font-normal" placeholder="name@gmail.com"
            aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? "address-error" : undefined} />
        </label>
        {errors.address && <p id="address-error" role="alert" className="-mt-2 text-small text-malicious">{errors.address}</p>}
        <label className="flex flex-col gap-1 text-small font-bold">App password
          <input ref={password} name="app_password" type="password" autoComplete="off" spellCheck={false} className="field font-normal"
            aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error password-help" : "password-help"} />
        </label>
        {errors.password && <p id="password-error" role="alert" className="-mt-2 text-small text-malicious">{errors.password}</p>}
        <p id="password-help" className="-mt-2 text-small text-ink-2">The password stays in this computer’s memory until the service stops. It is not saved.</p>
        <div className="flex flex-wrap gap-3">
          <button className="button button-primary" aria-disabled={busy}>{busy ? "Connecting…" : "Connect"}</button>
          <button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button>
        </div>
      </div>
      <div className="text-small">
        <h3 className="text-body">Get an app password</h3>
        <ol className="mt-2 flex list-decimal flex-col gap-2 ps-5">
          <li>Turn on <a className={google} href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noreferrer">2-Step Verification<span className="sr-only"> (opens a new tab)</span></a> in your Google account.</li>
          <li>Open <a className={google} href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App passwords<span className="sr-only"> (opens a new tab)</span></a> and create one named “Sentinel-Guard”.</li>
          <li>Copy the 16 letters into the field here.</li>
        </ol>
        <p className="mt-4 text-ink-2">If Google says “The setting that you are looking for is not available for your account”, turn on 2-Step Verification first, or use a personal account, not a school one.</p>
      </div>
    </form>
  );
}
