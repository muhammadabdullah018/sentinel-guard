import { defang } from "./marks.ts";
import type { MailItem, MailState, MailStep } from "./types";

/** A subject or a sender for one line of a list. It is hostile text: links cannot work and the length is limited. */
export function oneLine(text: string, max = 160): string {
  const plain = defang(text.slice(0, max * 2)).replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

export const subjectOf = (m: MailItem) => oneLine(m.subject) || "(no subject)";

export const PLACES: Record<MailItem["place"], string> = { inbox: "Inbox", spam: "Spam", bin: "Deleted", erased: "Erased" };

const KINDS = { phishing: "Phishing test", safe: "Good mail test", changed: "Changed on the way test" };

/** The kind stays hidden until the verdict is there, so the people watching can guess first. */
export function kindOf(m: Pick<MailItem, "test_kind" | "verdict">): string {
  if (!m.test_kind) return "Real mail";
  return m.verdict ? KINDS[m.test_kind] : "Checking…";
}

/** What stands in the place of a verdict that is missing. Never "Safe" (BR-18). */
export const unchecked = (m: Pick<MailItem, "steps">) => (m.steps.some((s) => s.step === "failed") ? "Not checked" : "Not checked yet");

export const WARNINGS: Record<MailItem["warnings"][number], string> = {
  body_changed: "The text was changed after the sender signed it.",
  signature_failed: "The signature on this mail is not valid.",
  sender_failed: "Gmail could not confirm that the mail comes from the sender it names.",
  link_mismatch: "A link shows one site but opens another.",
};

export const STEPS: Record<MailStep["step"], string> = {
  arrived: "Arrived",
  scored: "Scored by the models",
  checked: "Checked for changes on the way",
  kept: "Left in the inbox",
  spam: "Moved to Spam",
  bin: "Moved to the Bin",
  opened: "Opened",
  restored: "Put back in the inbox",
  erased: "Erased",
  failed: "Failed",
};

/** The mail to report as closed, or null. Only the one the test sender waits for matters. */
export const closing = (open: string | null, state: MailState | null) => (open && state?.waiting_for === open ? open : null);

/** An app password without the spaces Google shows, or null. The normal Google password must not be sent by mistake. */
export function appPassword(typed: string): string | null {
  const letters = typed.replace(/\s+/g, "");
  return /^[a-z]{16}$/i.test(letters) ? letters : null;
}

/** What the test sender waits for, in one line. Null when it waits for nobody. */
export function waitingText(state: MailState, open: string | null): string | null {
  if (!state.running || !state.waiting_for) return null;
  const elsewhere = state.mailbox === "gmail" ? ", or open it in Gmail" : "";
  if (open === state.waiting_for) return `The next test mail comes when you close this one${elsewhere}, or on its own after 10 seconds.`;
  return "The next test mail comes on its own in about 10 seconds.";
}

/** One sentence for screen readers about the newest change, or null when nothing changed. */
export function newsOf(before: MailState | null, now: MailState): string | null {
  if (!before) return null;
  if (before.mailbox !== now.mailbox) return now.mailbox === "gmail" ? `Gmail is connected: ${now.address}` : "Gmail is disconnected. The practice inbox is in use.";
  if (before.running !== now.running) return now.running ? "Mail Guard is running." : "Mail Guard has stopped.";
  const known = new Map(before.items.map((m) => [m.mail_id, m]));
  const m = now.items.find((m) => {
    const old = known.get(m.mail_id);
    return !old || old.verdict !== m.verdict || old.place !== m.place;
  });
  return m ? `${m.verdict ?? unchecked(m)}, now in ${PLACES[m.place]}: ${subjectOf(m)}` : null;
}

/** Where a mail is, inside a sentence. */
export const WHERE: Record<MailItem["place"], string> = { inbox: "in the inbox", spam: "in Spam", bin: "deleted", erased: "erased" };
