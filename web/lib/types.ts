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

export type Usage = {
  calls_this_month: number;
  daily: { day: string; calls: number }[];
  today: { total: number; flagged: number; mean_score: number | null };
  stream: { malicious: number; caught: number; safe: number; false_alarms: number };
};
