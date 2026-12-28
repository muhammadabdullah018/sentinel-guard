/** Splits a message into plain pieces, links and the words the model used. Text only, never markup. */
export type Piece = { text: string; reason?: number; link?: boolean };

const LINK = /(?:https?:\/\/|(?<![\p{L}\p{N}_.@/-])www\.)[^\s<>"`{}|\\^]+/giu;
// Every repeat is bounded, so a hostile message cannot make the search slow.
const GAP = "[^\\p{L}\\p{N}]{0,20}";
const LETTER = /[\p{L}\p{N}]/u;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** How the API stores links that were sent beside the message. */
const SUBMITTED = "\n\nLinks submitted:\n";

function parts(text: string): { message: string; submitted: string[] } {
  const at = text.lastIndexOf(SUBMITTED);
  return at < 0 ? { message: text, submitted: [] } : { message: text.slice(0, at), submitted: text.slice(at + SUBMITTED.length).split("\n").filter(Boolean) };
}

export function linksIn(text: string) {
  const { message, submitted } = parts(text);
  return [...new Set([...[...message.matchAll(LINK)].map((m) => m[0]), ...submitted])];
}

export function defangLink(link: string) {
  const [, scheme, host, rest] = /^(\w+:\/\/)?([^/?#]*)(.*)$/s.exec(link)!;
  const dots = (s: string) => s.replace(/(?<!\[)\./g, "[.]");
  // The second and third step reach links hidden inside the link.
  return ((scheme ?? "") + dots(host) + rest)
    .replace(/http(?=s?:\/\/)/gi, "hxxp")
    .replace(/(?:hxxps?:\/\/|www)[^/?#\s]+/gi, dots);
}

/** A sender can forge this part of a message, so a line may hold any text and not only a link. */
export const defangLine = (line: string) => line.split(/(\s+)/).map(defangLink).join("").replace(LINK, defangLink);

/** Written so that it cannot be clicked or copied as a working address (FR-48). */
export function defang(text: string) {
  const { message, submitted } = parts(text);
  const plain = message.replace(LINK, defangLink);
  return submitted.length ? plain + SUBMITTED + submitted.map(defangLine).join("\n") : plain;
}

function pattern(reason: string) {
  const words = reason.split(" ").filter((w) => w && w !== "<URL>" && w !== "<EMAIL>" && !/^<|>$/.test(w) || w === "<NUM>");
  if (!words.length) return null;
  return words.map((w) => (w === "<NUM>" ? "\\p{N}[\\p{N}.,:]{0,30}" : escape(w))).join(GAP);
}

export function split(text: string, reasons: string[], limit = 60): Piece[] {
  const { message, submitted } = parts(text);
  const patterns = reasons.map((r) => pattern(r) ?? "(?!)");
  const words = patterns.length ? new RegExp(patterns.map((p) => `(${p})`).join("|"), "giu") : null;
  const linkReason = reasons.indexOf("<URL>");
  const out: Piece[] = [];
  let marks = 0;

  const plain = (text: string) => {
    let last = 0;
    if (words) {
      for (const m of text.matchAll(words)) {
        if (marks >= limit) break;
        if (!m[0] || m.index < last) continue;
        // A reason can be a piece of a word. Mark the whole word, so it can be read.
        let from = m.index;
        let to = m.index + m[0].length;
        while (from > last && LETTER.test(text[from - 1])) from--;
        while (to < text.length && LETTER.test(text[to])) to++;
        if (from > last) out.push({ text: text.slice(last, from) });
        out.push({ text: text.slice(from, to), reason: m.slice(1).findIndex((g) => g !== undefined) });
        last = to;
        marks++;
      }
    }
    if (last < text.length) out.push({ text: text.slice(last) });
  };

  let last = 0;
  for (const m of message.matchAll(LINK)) {
    plain(message.slice(last, m.index));
    out.push({ text: defangLink(m[0]), link: true, ...(linkReason >= 0 ? { reason: linkReason } : {}) });
    last = m.index + m[0].length;
  }
  plain(message.slice(last));
  if (submitted.length) out.push({ text: SUBMITTED }, ...submitted.map((link) => ({ text: `${defangLine(link)}\n`, link: true })));
  return out;
}

/** The words a reason stands for in this message. The model may only have used a piece of one. */
export function readable(message: string, reasons: string[]): string[] {
  const pieces = split(message, reasons);
  return reasons.map((r, i) => {
    const seen = pieces.find((p) => p.reason === i && !p.link)?.text;
    return seen ?? r.replace(/<NUM>/g, "a number").replace(/<URL>/g, "a link").replace(/<EMAIL>/g, "an email address");
  });
}

/** Characters an attacker can hide in a message, for the UV lamp. */
const HIDDEN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff]/u;
const LATIN = /\p{Script=Latin}/u;
const LOOK_ALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;

export type Glow = { text: string; kind?: "hidden" | "look-alike" };

/** With the original at hand, every letter that was swapped glows, in any script. */
export function glow(text: string, original?: string): Glow[] {
  const out: Glow[] = [];
  const push = (t: string, kind?: Glow["kind"]) => {
    const previous = out[out.length - 1];
    if (previous && previous.kind === kind && kind !== "hidden") previous.text += t;
    else out.push(kind ? { text: t, kind } : { text: t });
  };
  if (original !== undefined && original.length === text.length) {
    [...Array(text.length).keys()].forEach((i) => push(text[i], text[i] === original[i] ? undefined : "look-alike"));
    return out;
  }
  // A look-alike letter only counts inside a word that also has Latin letters.
  for (const word of text.split(/(\s+)/)) {
    const mixed = LATIN.test(word) && LOOK_ALIKE.test(word);
    for (const c of word) push(c, HIDDEN.test(c) ? "hidden" : mixed && LOOK_ALIKE.test(c) ? "look-alike" : undefined);
  }
  return out;
}
