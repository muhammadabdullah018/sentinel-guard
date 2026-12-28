import type { Bin } from "@/components/charts";

export type Metrics = {
  n: number; positives: number; threshold: number; confusion: { tp: number; fp: number; fn: number; tn: number };
  ece: number; brier: number; precision: number; recall: number; f1: number; fnr: number; accuracy: number;
  fpr?: number; balanced_accuracy?: number; roc_auc?: number; pr_auc?: number; ci95?: Record<string, [number, number]>;
};
type Errors = { count: number; by_source: Record<string, number>; by_language: Record<string, number>; by_length: Record<string, number>; examples: { language: string; text: string; score: number }[] };

export type Evaluation = {
  version: string; rows: string; threshold: number;
  text: { selected: string; models: Record<string, Metrics>; calibration: Bin[] };
  url: { selected: string; models: Record<string, Metrics>; calibration: Bin[]; false_positive_rate_by_safe_source: Record<string, number> };
  newest_links: { note: string; all: { n: number; recall: number }; domains_never_seen: { n: number; recall: number } };
  composite: Metrics & { suspicious_or_worse_recall: number; safe_messages_marked_suspicious_or_worse: number };
  by_language: Record<string, Metrics>;
  errors: { false_positives: Errors; false_negatives: Errors };
  real_roman_urdu: { n: number; note?: string } & Partial<Metrics>;
  language_detector: { n: number; accuracy_full_text: number; accuracy_3_to_12_words: number; recall_by_language: Record<string, number>; supported_flagged_unsure: number; other_languages_flagged_unsure: number };
};

export type Report = {
  version: string;
  text_model: { kind: string; vocabulary: number; settings: Record<string, number> };
  evaluation: Evaluation | null;
  robustness: { worst_drop: number; messages: number; messages_with_links: number; links: number; original: { messages: { malicious: number }; messages_with_links: { malicious: number }; links: number }; tricks: Record<string, { name: string; changes: string; messages: { malicious: number; suspicious_or_worse: number }; messages_drop: number; links?: number; links_drop?: number }> } | null;
  datasets: { id: string; title: string; source_url: string; licence: string; rows_in?: number; rows_out?: number }[];
  reports: {
    data: { text: Record<string, Record<string, number>>; urls: Record<string, Record<string, number>>; temporal_links: number; temporal_links_on_a_training_domain: number };
    text: { params: Record<string, number>; val_pr_auc: number; vocabulary: number; strongest_malicious: string[] };
    url: { params: Record<string, number>; val_pr_auc: number; baseline: { val_pr_auc: number }; shortcut_check: Record<string, number>; features: string[] };
    langid: { features: number; train_rows: number; val_macro_f1: number };
    selection: {
      text_candidates: Record<string, { val_pr_auc: number; p95_ms: number }>; text_selected: string;
      url_candidates: Record<string, { val_pr_auc: number; p95_ms: number | null }>; url_selected: string;
      thresholds: { malicious: number; suspicious: number; suspicious_moved_below_malicious: boolean };
      oov_limit: number; validation_composite: Metrics; validation_by_language: Record<string, Metrics>;
      text_calibration: { chosen: string; before: { ece: number } }; url_calibration: { chosen: string; before: { ece: number } };
    };
  };
};

export type Side = { text: string; composite_score: number; nlp_score: number; url_score: number | null; verdict: "Safe" | "Suspicious" | "Malicious"; low_confidence: boolean };
export type Evade = { trick: string; name: string; before: Side; after: Side };

/** The recorded exception to FR-77. Recall over all tricks: v1 0.8974 (report.json in commit 0091fb8), v2 0.8769 (models/report.json). */
export const RELEASE_NOTES: Record<string, string> = {
  v2: "v2 is released as an exception: with all tricks counted together it catches 2.05 points less than v1, and our rule allows 2.00. It was tested once, on the same messages as v1.",
};

export const MODEL_NAMES: Record<string, string> = {
  majority: "Always say safe", "majority class": "Always say safe", naive_bayes: "Naive Bayes (baseline)", tfidf_lr: "TF-IDF with logistic regression",
  textcnn: "TextCNN", logistic_regression: "Logistic regression (baseline)", xgboost: "XGBoost",
};
