"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { emailProblem } from "@/app/auth/rules";
import { load, problemOf, type Problem } from "@/lib/client";
import { dayOf, LANGUAGES, LINK_REASONS, score, scriptOf, timeOf } from "@/lib/format";
import { appPassword, closing, kindOf, newsOf, oneLine, PLACES, STEPS, subjectOf, unchecked, waitingText, WARNINGS } from "@/lib/mail";
import type { MailItem, MailState } from "@/lib/types";
import { Exhibit, Links, Loading, LowConfidence, Notice, ScoreBar, VerdictWord } from "./parts";

const EASE = [0.16, 1, 0.3, 1] as const;
type Act = (name: string, path: string, body?: object) => Promise<boolean>;

export function MailGuard() {
  const [state, setState] = useState<MailState | null>(null);
  const [off, setOff] = useState(false);
  const [lost, setLost] = useState<Problem | null>(null); // the list could not be loaded
  const [failed, setFailed] = useState<Problem | null>(null); // a button did not work
  const [busy, setBusy] = useState("");
  const [news, setNews] = useState("");
  const [kind, setKind] = useState("");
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
        <div className="mt-5 grid items-start gap-6 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_420px] xl:grid-rows-[minmax(0,1fr)] xl:items-stretch">
          <div className="flex min-w-0 flex-col xl:min-h-0">
            <form className="flex flex-wrap items-end gap-3 text-small" onSubmit={(e) => { e.preventDefault(); if (ready) act("next", "mail/next", { kind: kind || null }); }}>
              <label className="flex flex-col gap-1 font-bold">Test mail
                <select className="field w-44 font-normal" value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">Next in turn</option><option value="phishing">Phishing</option><option value="safe">Safe</option><option value="changed">Changed on the way</option>
                </select>
              </label>
              <button className="button button-quiet" disabled={!ready} aria-disabled={Boolean(busy)}>{busy === "next" ? "Sending…" : "Send next now"}</button>
              <button type="button" ref={eraser} className="button button-quiet sm:ms-auto" aria-expanded={erase} onClick={() => setErase(!erase)}>Remove test mails</button>
            </form>
            {erase && (
              <Confirm text="Erase all test mails from the inbox, Spam and Bin? Real mail is not touched." yes={busy === "erase" ? "Erasing…" : "Erase test mails"} no="Keep them"
                onYes={async () => { await act("erase", "mail/cleanup"); setErase(false); eraser.current?.focus(); }} onNo={() => { setErase(false); eraser.current?.focus(); }} />
            )}
            {!state.test_mails && (
              <div className="mt-4 card p-5">
                <h2 className="text-lead">There are no test mails</h2>
                <p className="mt-1 text-small">Run this in the project folder, then press {running ? "Stop and Start" : "Start"}:</p>
                <p className="number mt-2 break-all rounded-control bg-ground px-3 py-2 text-small">.venv/Scripts/python tools/make_test_mails.py</p>
              </div>
            )}
            {/* Always one line high, so the list does not move when the text changes. */}
            <div className="mt-2 flex min-h-11 flex-wrap items-center justify-between gap-x-6 text-small">
              <p className="text-ink-2">{(!here && waiting) || (state.items.length ? "Newest first. Times are in UTC." : "")}</p>
              {!open && <a href="#changed" className="inline-flex min-h-11 items-center text-accent underline underline-offset-4 xl:hidden">If a link is added on the way</a>}
            </div>
            <MailList state={state} open={open?.mail_id ?? null} fresh={fresh.current} onOpen={show} />
          </div>

          {reading ? (
            <Reader key={reading.mail_id} mail={reading} waiting={here ? waiting : null} running={running} busy={busy} act={act} onClose={close} />
          ) : (
            <div data-lenis-prevent className="grid content-start items-start gap-6 md:grid-cols-2 xl:min-h-0 xl:grid-cols-1 xl:overflow-y-auto">
              <section aria-labelledby="changed" className="card p-6">
                <h2 id="changed" className="text-lead">If a link is added on the way</h2>
                <p className="mt-2 text-small">
                  A signed mail carries a hash of its text. Mail Guard computes it again, so a later change shows. It also compares the address a link shows with its real
                  target, and scores every link without opening it. A mail without a signature has no hash, so only the two models can catch it.
                </p>
                <button className="button button-quiet mt-4" disabled={!ready} aria-disabled={Boolean(busy)} onClick={() => act("changed", "mail/next", { kind: "changed" })}>
                  {busy === "changed" ? "Sending…" : "Send a changed mail"}
                </button>
                {!running && <p className="mt-2 text-caption text-ink-2">Press Start first.</p>}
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
  const words = lost ? "No answer. Trying again" : !running ? "Stopped" : all ? "Running: all new mail" : "Running: test mails only";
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

function MailList({ state, open, fresh, onOpen }: { state: MailState; open: string | null; fresh: Set<string>; onOpen: (mail: MailItem, button: HTMLElement) => void }) {
  const still = Boolean(useReducedMotion());
  if (!state.items.length) {
    return (
      <div className="card p-12 text-center">
        <h2 className="text-lead">{state.running ? "No mail yet" : "Mail Guard is not started"}</h2>
        <p className="mt-1 text-ink-2">
          {!state.running ? (state.test_mails ? "Press Start. The first test mail then arrives here." : "Make the test mails first, then press Start.")
            : state.test_mails ? "The first test mail arrives here in a moment." : "New mail appears here on its own."}
        </p>
      </div>
    );
  }
  return (
    <ol aria-label="Mails, newest first" data-lenis-prevent className="card overflow-x-hidden xl:min-h-0 xl:overflow-y-auto">
      {state.items.map((m) => {
        const isNew = fresh.has(m.mail_id);
        const { lang } = scriptOf(m.subject);
        return (
          <motion.li key={m.mail_id} layout={still ? false : "position"} initial={isNew && !still ? { opacity: 0, x: -28 } : false} animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.28, ease: EASE }} className="row border-b border-line last:border-0">
            {isNew && m.verdict === "Malicious" && <span aria-hidden="true" className="pulse-once pointer-events-none absolute inset-0 bg-malicious-tint opacity-0" />}
            <button aria-expanded={open === m.mail_id} onClick={(e) => onOpen(m, e.currentTarget)}
              className={`group relative grid w-full grid-cols-[88px_minmax(0,1fr)_128px] items-center gap-4 px-4 py-3 text-start transition-colors duration-hover -outline-offset-2 hover:bg-ground ${open === m.mail_id ? "bg-ground" : ""}`}>
              <time dateTime={m.created_at} className="number text-small text-ink-2">{timeOf(m.created_at)}<span className="block text-caption">{dayOf(m.created_at)}</span></time>
              <span className="min-w-0 transition-transform duration-hover ease-out group-hover:translate-x-1.5 group-focus-visible:translate-x-1.5 motion-reduce:transform-none">
                <bdi dir="auto" lang={lang} className="script-line block text-left font-bold">{subjectOf(m)}</bdi>
                <span className="flex min-w-0 gap-2 text-small text-ink-2">
                  <span className="shrink-0">{kindOf(m)}</span><span aria-hidden="true">·</span><bdi dir="auto" className="script-line min-w-0">{oneLine(m.sender, 120)}</bdi>
                </span>
              </span>
              <span className="flex flex-col items-start gap-1">
                <Swap id={m.verdict ?? "none"} still={still}><Verdict mail={m} /></Swap>
                <Swap id={m.place} still={still}><span className="ps-2 text-small text-ink-2">{m.place !== "erased" && "In: "}<strong className="text-ink">{PLACES[m.place]}</strong></span></Swap>
              </span>
            </button>
          </motion.li>
        );
      })}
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
          <Exhibit message={m.payload_text} reasons={m.indicators?.text ?? []} language={m.language ?? "other"} className="text-small" />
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
        <p className="text-caption text-ink-2">Times are in UTC, {dayOf(m.created_at)}.</p>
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
