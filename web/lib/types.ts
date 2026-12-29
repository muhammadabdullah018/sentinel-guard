export type Verdict = "Safe" | "Suspicious" | "Malicious";

export type ScanResult = {
  event_id: string;
  verdict: Verdict;
  nlp_score: number;
  url_score: number | null;
  composite_score: number;
  low_confidence: boolean;
  urls_truncated: boolean;
  language: string;
  language_confidence: number;
  indicators: { text: string[]; url: string[] };
  nlp_model_version: string;
  url_model_version: string;
  processing_time_ms: number;
};

export type ScanEvent = Omit<ScanResult, "processing_time_ms"> & {
  created_at: string;
  payload_text: string | null;
  payload_hash: string;
};

export type Settings = {
  malicious_threshold: number;
  suspicious_threshold: number;
  w_nlp: number;
  w_url: number;
};

export type Slot = { at: string; safe: number; suspicious: number; malicious: number };

export type Usage = {
  calls_this_month: number;
  daily: { day: string; calls: number }[];
  today: { total: number; flagged: number; mean_score: number | null };
  stream: { malicious: number; caught: number; safe: number; false_alarms: number };
  by_day: Slot[];
  recent: Slot[]; // five minutes each, the last two hours
  languages: { language: string; total: number; malicious: number }[];
  mail: { total: number; inbox: number; spam: number; bin: number; erased: number } | null; // today
};

/** Mail Guard, as agreed in docs/MAIL-GUARD.md. */
export type MailStep = { at: string; step: "arrived" | "scored" | "checked" | "kept" | "spam" | "bin" | "opened" | "restored" | "erased" | "failed"; note: string };

export type MailItem = {
  mail_id: string;
  event_id: string | null;
  created_at: string;
  sender: string;
  subject: string;
  test_kind: "phishing" | "safe" | "changed" | null; // null = real mail
  verdict: Verdict | null; // null = not checked, never Safe
  place: "inbox" | "spam" | "bin" | "erased";
  warnings: ("body_changed" | "signature_failed" | "sender_failed" | "link_mismatch")[];
  steps: MailStep[];
  // From the stored scan. Null when the mail was not scored.
  payload_text: string | null;
  nlp_score: number | null;
  url_score: number | null;
  composite_score: number | null;
  language: string | null;
  low_confidence: boolean | null;
  indicators: { text: string[]; url: string[] } | null;
};

export type MailState = {
  mailbox: "gmail" | "practice";
  address: string | null;
  running: boolean;
  protect_all: boolean;
  problem: string | null;
  test_mails: number;
  waiting_for: string | null;
  items: MailItem[];
};
