import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Every figure on the public site comes from here: the released report (models/report.json) and the
 * real scores of the four sample messages (lib/exhibits.json). Nothing is typed into a page by hand.
 */

type Split = "train" | "val" | "test" | "stream";
type Metrics = {
  n: number; positives: number; accuracy: number; precision: number; recall: number; fpr?: number; pr_auc?: number; ece: number;
  ci95?: Record<string, [number, number]>;
};
type Report = {
  version: string;
  text_model?: { kind: string; vocabulary: number };
  evaluation?: {
    composite: Metrics;
    by_language: Record<string, Metrics>;
    text: { selected: string; models: Record<string, Metrics> };
    url: { models: Record<string, Metrics>; false_positive_rate_by_safe_source: Record<string, number> };
    newest_links: { all: Metrics; domains_never_seen: Metrics };
    real_roman_urdu: { n: number };
  } | null;
  robustness?: { worst_drop: number; original: { messages: { malicious: number } }; tricks: Record<string, { name: string; changes: string; messages: { malicious: number }; messages_drop: number }> } | null;
  reports: {
    data: { text: Record<string, Record<Split, number>>; urls: Record<string, Record<string, number>>; shared_text: { hash: number; group: number } };
    selection: { text_selected: string; text_candidates: Record<string, { val_pr_auc: number; p95_ms: number }>; thresholds: { malicious: number; suspicious: number } };
  };
};

export const LANGUAGE_NAMES: Record<string, string> = { en: "English", ur: "Urdu", roman_ur: "Roman Urdu", ar: "Arabic" };
export const MODEL_NAMES: Record<string, string> = {
  textcnn: "TextCNN", tfidf_lr: "TF-IDF with logistic regression", naive_bayes: "Naive Bayes", "majority class": "Always says safe",
  xgboost: "XGBoost", logistic_regression: "Logistic regression",
};

function released(): Report {
  return JSON.parse(readFileSync(join(process.cwd(), "..", "models", "report.json"), "utf8"));
}

export function siteData() {
  const r = released();
  const { data, selection } = r.reports;
  const languages = Object.keys(LANGUAGE_NAMES).map((lang) => {
    const bad = data.text[`${lang}/1`];
    const good = data.text[`${lang}/0`];
    const sum = (k: Split) => bad[k] + good[k];
    return { lang, name: LANGUAGE_NAMES[lang], train: sum("train"), val: sum("val"), test: sum("test"), phishing: bad.train + bad.val + bad.test };
  });
  const messages = Object.values(data.text).reduce((s, c) => s + c.train + c.val + c.test + c.stream, 0);
  const links = Object.values(data.urls).reduce((s, c) => s + (c.train ?? 0) + (c.val ?? 0) + (c.test ?? 0), 0);
  const chosen = selection.text_selected;
  return {
    version: r.version,
    vocabulary: r.text_model?.vocabulary ?? null,
    messages,
    links,
    languages,
    noOverlap: data.shared_text.hash === 0 && data.shared_text.group === 0,
    chosen,
    candidates: Object.entries(selection.text_candidates).map(([k, v]) => ({ key: k, name: MODEL_NAMES[k] ?? k, ...v })),
    thresholds: selection.thresholds,
    evaluation: r.evaluation ?? null,
    robustness: r.robustness ?? null,
  };
}

export type SiteData = ReturnType<typeof siteData>;

/** The measured service figures (tools/measure.py), or null before they exist. */
type Service = {
  scans: number; median_seconds: number; p95_seconds: number; api_memory_mb: number; errors?: number; database: string;
  feed?: { trials: number; arrived: number; p90_seconds: number };
  audit_log?: { rows: number; page_shown_seconds: number[] };
};
export function serviceData(): Service | null {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "..", "ml", "reports", "service.json"), "utf8"));
  } catch {
    return null;
  }
}

/** The report stores four decimals, so two decimal places of a percentage show the measured value exactly. */
export const pct = (v: number | undefined | null) => (v === undefined || v === null ? "–" : `${(v * 100).toFixed(2)}%`);
export const num = (v: number) => v.toLocaleString("en-US");
