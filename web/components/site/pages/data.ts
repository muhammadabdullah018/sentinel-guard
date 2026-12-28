import "server-only";
import exhibits from "@/lib/exhibits.json";
import released from "../../../../models/report.json";

/** The parts of the released report that lib/site-data.ts leaves out. A newer report may miss some of them. */
type Point = { score: number; actual: number; count: number };
type Confusion = { tp: number; fp: number; fn: number; tn: number };
type Source = { id: string; title: string; source_url: string; licence: string; rows_out?: number };
type More = {
  evaluation?: {
    composite: { confusion?: Confusion };
    text: { selected: string; calibration?: Point[] };
    url: { selected?: string; calibration?: Point[] };
    language_detector?: { accuracy_full_text: number; accuracy_3_to_12_words: number };
  } | null;
  datasets?: Source[];
  reports: {
    data: { url_sources?: Record<string, number> };
    selection: { thresholds: { w_nlp?: number; w_url?: number } };
  };
};
const r = released as unknown as More;

export const report = {
  confusion: r.evaluation?.composite.confusion ?? null,
  textCalibration: r.evaluation?.text.calibration ?? [],
  urlCalibration: r.evaluation?.url.calibration ?? [],
  urlSelected: r.evaluation?.url.selected ?? "xgboost",
  detector: r.evaluation?.language_detector ?? null,
  // Only sources a reader can open. The feed itself is a list of live phishing links, so its home page is named instead.
  // The crawl address in the report is a folder of raw files that answers 404 in a browser, so its overview page is named.
  datasets: (r.datasets ?? []).filter((d) => d.source_url.startsWith("https://"))
    .map((d) => ({ ...d, title: d.title.split(/[.;] /)[0], source_url: d.source_url.replace(/(openphish\.com)\/.*$/, "$1/").replace(/^https:\/\/data\.commoncrawl\.org\/.*$/, "https://commoncrawl.org/get-started") })),
  linkSources: Object.entries(r.reports.data.url_sources ?? {}).sort((a, b) => b[1] - a[1]),
  weights: { words: r.reports.selection.thresholds.w_nlp ?? 0.5, links: r.reports.selection.thresholds.w_url ?? 0.5 },
};

/** The four sample messages with their real scores, and the limits that were in force when they were scored. */
export type Sample = (typeof exhibits.messages)[number];
export const samples: Sample[] = exhibits.messages;
export const sampleLimits = exhibits.thresholds;
export const sampleRelease = exhibits.release;
export const sampleVersions = exhibits.scored_with;
export const sample = (language: string) => samples.find((m) => m.language === language) ?? samples[0];
/** The one sample that also carries a link. */
export const withLink = samples.find((m) => m.url_score !== null) ?? samples[0];

export const share = (v: number) => `${Math.round(v * 100)}%`;
export const SOURCE_NAMES: Record<string, string> = { phiusiil: "PhiUSIIL", commoncrawl: "Common Crawl", "safe mail": "Links in ordinary mail", openphish: "OpenPhish, the newest links" };
