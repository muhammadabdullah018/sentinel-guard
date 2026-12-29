import { LINK_REASONS } from "./format.ts";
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

/** Characters an attacker can hide in a message, for the UV lamp and for the search for links. */
const HIDDEN = /[\0-\x08\x0e-\x1b\x7f-\x84\x86-\x9f\p{Cf}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u3164\uffa0\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u;

const clean = (c: string) => (HIDDEN.test(c) ? "" : c.normalize("NFKC"));

type Found = { from: number; to: number; link: string };
const plainLinks = (text: string, at = 0): Found[] => [...text.matchAll(LINK)].map((m) => ({ from: at + m.index, to: at + m.index + m[0].length, link: m[0] }));

/** The API cleans a message before it looks for links, so an invisible or wide letter inside "http" hides nothing. Same here. */
function findLinks(message: string): Found[] {
  if (/^[\t\n\r -~]*$/.test(message)) return plainLinks(message);
  let cleaned = "";
  const origin: number[] = []; // for each place in the clean text, where it came from
  let at = 0;
  for (const c of message) {
    const kept = clean(c);
    for (let i = 0; i < kept.length; i++) origin.push(at);
    cleaned += kept;
    at += c.length;
  }
  const out: Found[] = [];
  let last = 0;
  const upTo = (to: number) => out.push(...plainLinks(message.slice(last, to), last)); // what only the raw text shows
  for (const m of plainLinks(cleaned)) {
    const end = origin[m.to - 1];
    const to = end + String.fromCodePoint(message.codePointAt(end)!).length;
    if (origin[m.from] < last) continue; // one character that became two links
    upTo(origin[m.from]);
    out.push({ from: origin[m.from], to, link: m.link });
    last = to;
  }
  upTo(message.length);
  return out;
}

export function linksIn(text: string) {
  const { message, submitted } = parts(text);
  return [...new Set([...findLinks(message).map((m) => m.link), ...submitted])];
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
export const defangLine = (line: string) => [...line].map(clean).join("").split(/(\s+)/).map(defangLink).join("").replace(LINK, defangLink);

/** Written so that it cannot be clicked or copied as a working address (FR-48). */
export function defang(text: string) {
  const { message, submitted } = parts(text);
  let plain = "";
  let last = 0;
  for (const { from, to, link } of findLinks(message)) {
    plain += message.slice(last, from) + defangLink(link);
    last = to;
  }
  plain += message.slice(last);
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
  for (const { from, to, link } of findLinks(message)) {
    plain(message.slice(last, from));
    out.push({ text: defangLink(link), link: true, ...(linkReason >= 0 ? { reason: linkReason } : {}) });
    last = to;
  }
  plain(message.slice(last));
  if (submitted.length) out.push({ text: SUBMITTED }, ...submitted.map((link) => ({ text: `${defangLine(link)}\n`, link: true })));
  return out;
}

/** Which part of a message made it dangerous: its words, its links or both. The models score the two apart. */
export type Danger = { words: boolean; links: boolean };
export function dangerOf(scan: { verdict: string | null; nlp_score: number | null; url_score: number | null }): Danger {
  if (scan.verdict !== "Malicious" && scan.verdict !== "Suspicious") return { words: false, links: false };
  const words = scan.nlp_score ?? 0;
  const links = scan.url_score ?? 0;
  const calm = words < 0.2; // under the released line for Suspicious (0.2222), so the words are not the cause
  return { words: !calm && words >= links / 2, links: scan.url_score !== null && (calm || links >= words / 2) };
}

const LINE_END = /(?<=[.!?\u06d4\u061f]\s|\n)/u; // also the Urdu full stop and the Arabic question mark
const MOST_LINES = 3;

/** The message line by line. "hot" lines hold most of what raised the score. For the reader only: the models score the whole message. */
export function lines(pieces: Piece[], danger: Danger): { pieces: Piece[]; hot: boolean }[] {
  const out: Piece[][] = [[]];
  for (const piece of pieces) {
    for (const text of piece.link || piece.reason !== undefined ? [piece.text] : piece.text.split(LINE_END)) {
      out[out.length - 1].push({ ...piece, text });
      if (/(?:[.!?\u06d4\u061f]\s|\n)$/u.test(text)) out.push([]);
    }
  }
  const heat = out.map((line) => {
    const reasons = new Set(danger.words ? line.filter((p) => !p.link && p.reason !== undefined).map((p) => p.reason) : []);
    return reasons.size + (danger.links && line.some((p) => p.link) ? 1 : 0);
  });
  const hottest = heat.map((h, i) => [h, i]).filter(([h]) => h > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, MOST_LINES).map(([, i]) => i);
  return out.map((line, i) => ({ pieces: line, hot: hottest.includes(i) })).filter((l) => l.pieces.length > 0);
}

/** The words a reason stands for in this message. The model may only have used a piece of one. */
export function readable(message: string, reasons: string[]): string[] {
  const pieces = split(message, reasons);
  return reasons.map((r, i) => {
    const seen = pieces.find((p) => p.reason === i && !p.link)?.text;
    return seen ?? r.replace(/<NUM>/g, "a number").replace(/<URL>/g, "a link").replace(/<EMAIL>/g, "an email address");
  });
}

type Judged = { verdict: string | null; nlp_score: number | null; url_score: number | null; low_confidence: boolean | null; urls_truncated?: boolean; indicators: { text: string[]; url: string[] } | null };
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** The verdict in one or two plain sentences, made only from what the models gave back. `changed`: Mail Guard saw a sign of a change on the way. */
export function whyOf(scan: Judged, message: string, changed = false): string {
  if (!scan.verdict) return "The models gave no answer, so it is not called Safe.";
  if (scan.verdict === "Safe") return scan.url_score === null ? "The wording does not read like a scam, and there is no link." : "Neither the wording nor the links look dangerous enough together.";
  const danger = dangerOf(scan);
  const why: string[] = [];
  if (danger.words) {
    const words = readable(defang(message), scan.indicators?.text.filter((r) => r !== "<URL>") ?? []).filter((w) => !/hxxp|\[\.\]/i.test(w));
    why.push(`The wording reads like a scam${words.length ? `: ${list(words.map((w) => `\u201c\u2068${w}\u2069\u201d`))} raised the score most` : ""}.`);
  }
  if (danger.links) {
    const signs = (scan.indicators?.url ?? []).map((r) => LINK_REASONS[r]).filter(Boolean).slice(0, 2);
    why.push(`A link looks like known phishing links${signs.length ? `. What stood out: ${list(signs.map((x) => x[0].toLowerCase() + x.slice(1)))}` : ""}.`);
  }
  if (changed) why.push("The mail was changed after it was sent.");
  if (scan.verdict === "Suspicious" && scan.low_confidence) why.push("The models know too little of this text to call it Safe.");
  if (scan.urls_truncated) why.push("Only the first 20 links were checked.");
  return why.join(" ") || "The two scores together are over the line.";
}

/** Takes the next item in random order. Nothing comes twice before all were used, and never twice in a row. */
export function draw<T>(bag: T[], all: T[], last?: T, random = Math.random): T {
  if (!bag.length) {
    bag.push(...all);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop()!);
  }
  return bag.pop()!;
}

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
