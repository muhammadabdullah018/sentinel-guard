import type { Metadata } from "next";
import { PageHead, Section } from "@/components/site/page-parts";
import { LANGUAGE_NAMES, MODEL_NAMES, num, pct, serviceData, siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "Research",
  description: "The measured results of Sentinel-Guard release v1, including the targets it missed.",
};

type Target = { name: string; target: string; value: string; met: boolean | null };

export default function Research() {
  const site = siteData();
  const service = serviceData();
  const e = site.evaluation;
  const r = site.robustness;
  const text = e?.text.models[e.text.selected];
  const url = e?.url.models.xgboost;

  const targets: Target[] = e
    ? [
        { name: "Accuracy, both models together", target: "at least 80%", value: pct(e.composite.accuracy), met: e.composite.accuracy >= 0.8 },
        { name: "Safe messages wrongly flagged", target: "at most 10%", value: pct(e.composite.fpr), met: (e.composite.fpr ?? 1) <= 0.1 },
        { name: "Phishing messages caught", target: "at least 75%", value: pct(e.composite.recall), met: e.composite.recall >= 0.75 },
        { name: "Calibration error, text model", target: "at most 0.10", value: text ? text.ece.toFixed(4) : "–", met: text ? text.ece <= 0.1 : null },
        { name: "Calibration error, link model", target: "at most 0.10", value: url ? url.ece.toFixed(4) : "–", met: url ? url.ece <= 0.1 : null },
        ...(r ? [{ name: "Worst loss of catches under one evasion trick", target: "at most 10 points", value: `${(r.worst_drop * 100).toFixed(1)} points`, met: r.worst_drop <= 0.1 }] : []),
        ...(service
          ? [
              { name: `Scan time, 95th percentile of ${num(service.scans)} scans`, target: "at most 5 s", value: `${service.p95_seconds} s`, met: service.p95_seconds <= 5 },
              { name: "API memory with all models loaded, highest", target: "at most 1,000 MB", value: `${num(service.api_memory_mb)} MB`, met: service.api_memory_mb <= 1000 },
              ...(service.errors !== undefined ? [{ name: `Server errors at the rate limit, ${num(service.scans)} scans`, target: "0", value: String(service.errors), met: service.errors === 0 }] : []),
              ...(service.feed ? [{ name: `New scan on the live dashboard, ${service.feed.arrived} of ${service.feed.trials} arrived`, target: "90% within 5 s", value: `90% within ${service.feed.p90_seconds} s`, met: service.feed.arrived === service.feed.trials && service.feed.p90_seconds <= 5 }] : []),
              ...(service.audit_log ? [{ name: `Audit log page with ${num(service.audit_log.rows)} stored scans`, target: "at most 3 s", value: `${Math.max(...service.audit_log.page_shown_seconds)} s`, met: Math.max(...service.audit_log.page_shown_seconds) <= 3 }] : []),
            ]
          : []),
      ]
    : [];
  const missed = targets.filter((t) => t.met === false);
  const worst = r ? Object.values(r.tricks).sort((a, b) => b.messages_drop - a.messages_drop)[0] : null;

  return (
    <div className="page">
      <PageHead
        title="What we measured."
        lede={`Release ${site.version}. The test set was opened once, after every choice was made, and these are its numbers as they came out.`}
        meta={missed.length ? `${targets.length - missed.length} of ${targets.length} targets met. Missed: ${missed.map((m) => m.name.toLowerCase()).join(", ")}.` : undefined}
      />

      {e ? (
        <>
          <Section title="Against the targets" wide>
            <div className="table-wrap">
              <table className="data-table">
                <caption>Targets from the requirements, test set of {num(e.composite.n)} messages</caption>
                <thead><tr><th>Measure</th><th>Target</th><th className="num">Measured</th><th>Result</th></tr></thead>
                <tbody>
                  {targets.map((t) => (
                    <tr key={t.name}>
                      <td>{t.name}</td>
                      <td>{t.target}</td>
                      <td className="num">{t.value}</td>
                      <td>{t.met === null ? "Not measured" : t.met ? "Met" : "Missed"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              Of the messages it calls Malicious, only {pct(e.composite.precision)} are phishing. The low thresholds trade false alarms for catching more phishing. Speed, feed and memory were measured on this laptop with a local stand-in database, not on Supabase or a public server.
            </p>
          </Section>

          <Section title="By language" wide>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Language</th><th className="num">Messages</th><th className="num">Phishing</th><th className="num">Caught</th><th className="num">Wrongly flagged</th><th className="num">Precision</th></tr></thead>
                <tbody>
                  {Object.entries(e.by_language).map(([lang, m]) => (
                    <tr key={lang}>
                      <td>{LANGUAGE_NAMES[lang] ?? lang}</td>
                      <td className="num">{num(m.n)}</td>
                      <td className="num">{num(m.positives)}</td>
                      <td className="num">{pct(m.recall)}</td>
                      <td className="num">{pct(m.fpr)}</td>
                      <td className="num">{pct(m.precision)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">Each test set outside English has fewer than 80 phishing messages, so those figures have wide error bars. Urdu and Arabic were machine translated from English, and Roman Urdu was converted from that Urdu. {e.real_roman_urdu.n === 0 && "No real Roman Urdu messages were available for this release."}</p>
          </Section>

          <Section title="Choosing the text model" wide>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Model</th><th className="num">PR-AUC, validation</th><th className="num">95th percentile time</th></tr></thead>
                <tbody>
                  {site.candidates.map((c) => (
                    <tr key={c.key} data-chosen={c.key === site.chosen ? "" : undefined}>
                      <td>{c.name}{c.key === site.chosen ? ", chosen" : ""}</td>
                      <td className="num">{c.val_pr_auc.toFixed(4)}</td>
                      <td className="num">{c.p95_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">The choice was made on the validation set only. Thresholds were set there too: Malicious above {site.thresholds.malicious}, Suspicious above {site.thresholds.suspicious}.</p>
          </Section>

          <Section title="Links" wide>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Model</th><th className="num">Links</th><th className="num">Accuracy</th><th className="num">Caught</th><th className="num">Wrongly flagged</th></tr></thead>
                <tbody>
                  {Object.entries(e.url.models).map(([k, m]) => (
                    <tr key={k} data-chosen={k === "xgboost" ? "" : undefined}>
                      <td>{MODEL_NAMES[k] ?? k}{k === "xgboost" ? ", used" : ""}</td>
                      <td className="num">{num(m.n)}</td>
                      <td className="num">{pct(m.accuracy)}</td>
                      <td className="num">{pct(m.recall)}</td>
                      <td className="num">{pct(m.fpr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul>
              <li>On the newest phishing links it caught {pct(e.newest_links.all.recall)} of {num(e.newest_links.all.n)}, and on links from domains it had never seen, {pct(e.newest_links.domains_never_seen.recall)} of {num(e.newest_links.domains_never_seen.n)}.</li>
              <li>
                Safe links wrongly flagged, by where they came from:{" "}
                {Object.entries(e.url.false_positive_rate_by_safe_source).map(([src, v], i, all) => (
                  <span key={src}>{src} {pct(v)}{i < all.length - 1 ? ", " : "."}</span>
                ))}{" "}
                Links taken from ordinary safe mail are flagged far too often.
              </li>
            </ul>
          </Section>
        </>
      ) : (
        <Section title="Not yet evaluated">
          <p>This release has no test evaluation yet, so no results are shown.</p>
        </Section>
      )}

      {r && (
        <Section title="Under evasion tricks" wide>
          <div className="table-wrap">
            <table className="data-table">
              <caption>Each trick applied to every phishing message or link in the test set. Loss is in percentage points of catches.</caption>
              <thead><tr><th>Trick</th><th>Changes</th><th className="num">Loss</th></tr></thead>
              <tbody>
                {Object.entries(r.tricks).map(([k, t]) => (
                  <tr key={k}>
                    <td>{t.name}</td>
                    <td>{t.changes === "text" ? "the message" : "the link"}</td>
                    <td className="num">{(t.messages_drop * 100).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {worst && (
            <p className="note">
              {worst.name} is the trick it handles worst, a loss of {(worst.messages_drop * 100).toFixed(1)} points.
              {worst.messages_drop > 0.1 ? " That misses the 10 point target, and it is the first thing to fix in the next release." : ""}
            </p>
          )}
        </Section>
      )}
    </div>
  );
}
