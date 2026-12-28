import type { Metadata } from "next";
import { Page, Table, Title } from "@/components/site/page-parts";
import { Bars, Calibration, Losses, Split } from "@/components/site/pages/charts";
import { Crop } from "@/components/site/pages/crop";
import { report, share, SOURCE_NAMES } from "@/components/site/pages/data";
import { RELEASE_NOTES } from "@/lib/lab";
import { LANGUAGE_NAMES, MODEL_NAMES, num, pct, serviceData, siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "Research",
  description: "Every measured result of the released Sentinel-Guard models: accuracy, languages, evasion tricks, calibration, data, and what is missing.",
};

const TRICK_LIMIT = 10; // points, from the requirements

/** A table for the reader who wants it. Its result stands beside the title, so nobody has to open it. */
function More({ title, result, children }: { title: string; result: React.ReactNode; children: React.ReactNode }) {
  return (
    <details className="pg-more">
      <summary><h3>{title}</h3><span>{result}</span></summary>
      {children}
    </details>
  );
}

type Target = { name: string; target: string; value: string; met: boolean | null };

export default function Research() {
  const site = siteData();
  const service = serviceData();
  const e = site.evaluation;
  const r = site.robustness;

  if (!e) {
    return (
      <Page href="/research" className="pg-research">
        <header className="pg-research-hero"><div className="site-wrap"><Title as="h1" grey="So there are no results to show.">This release has not been tested yet.</Title></div></header>
      </Page>
    );
  }

  const all = e.composite;
  const text = e.text.models[e.text.selected];
  const url = e.url.models[report.urlSelected];
  const c = report.confusion;
  const pages = service.audit_log ? Math.max(...service.audit_log.page_shown_seconds) : 0;

  const targets: Target[] = [
    { name: "Accuracy, words and links together", target: "at least 80%", value: pct(all.accuracy), met: all.accuracy >= 0.8 },
    { name: "Phishing messages caught", target: "at least 75%", value: pct(all.recall), met: all.recall >= 0.75 },
    { name: "Safe messages wrongly flagged", target: "at most 10%", value: pct(all.fpr), met: all.fpr === undefined ? null : all.fpr <= 0.1 },
    { name: "Calibration error, text model", target: "at most 0.10", value: text ? text.ece.toFixed(4) : "–", met: text ? text.ece <= 0.1 : null },
    { name: "Calibration error, link model", target: "at most 0.10", value: url ? url.ece.toFixed(4) : "–", met: url ? url.ece <= 0.1 : null },
    ...(r ? [{ name: "Largest loss under one evasion trick", target: "at most 10 points", value: `${(r.worst_drop * 100).toFixed(1)} points`, met: r.worst_drop <= 0.1 }] : []),
    { name: `Scan time, 95 of 100 scans (${num(service.scans)} tried)`, target: "at most 5 s", value: `${service.p95_seconds} s`, met: service.p95_seconds <= 5 },
    { name: "Highest memory of the scoring service", target: "at most 1,000 MB", value: `${num(service.api_memory_mb)} MB`, met: service.api_memory_mb <= 1000 },
    ...(service.errors !== undefined ? [{ name: `Server errors in ${num(service.scans)} scans`, target: "0", value: String(service.errors), met: service.errors === 0 }] : []),
    ...(service.feed ? [{ name: `New scan shown on the live dashboard, ${service.feed.arrived} of ${service.feed.trials} arrived`, target: "90% within 5 s", value: `90% within ${service.feed.p90_seconds} s`, met: service.feed.arrived === service.feed.trials && service.feed.p90_seconds <= 5 }] : []),
    ...(service.audit_log ? [{ name: `Audit log page, ${num(service.audit_log.rows)} stored scans`, target: "at most 3 s", value: `${pages} s`, met: pages <= 3 }] : []),
  ];
  const missed = targets.filter((t) => t.met === false);
  const measured = targets.filter((t) => t.met !== null).length;

  const row = (name: string, m: typeof all) => [name, num(m.n), pct(m.accuracy), pct(m.recall), pct(m.fpr), pct(m.precision)];
  const head = ["Model", "Items", "Accuracy", "Caught", "Wrongly flagged", "Precision"];
  const ranked = (models: Record<string, typeof all>) => Object.entries(models).filter(([k]) => k !== "majority class").sort((a, b) => (b[1].pr_auc ?? 0) - (a[1].pr_auc ?? 0));
  const texts = ranked(e.text.models), urls = ranked(e.url.models);

  const languages = Object.entries(e.by_language);
  const precisions = languages.map(([, m]) => m.precision);
  const fewest = Math.min(...languages.map(([, m]) => m.positives));
  const sources = Object.entries(e.url.false_positive_rate_by_safe_source).sort((a, b) => b[1] - a[1]);
  const tricks = r ? Object.values(r.tricks).map((t) => ({ name: t.name, points: t.messages_drop * 100 })).sort((a, b) => b.points - a.points) : [];
  const local = service.database.includes("local");

  return (
    <Page href="/research" className="pg-research">
      <header className="pg-research-hero">
        <Crop view="edge" className="pg-research-metal" priority sizes="100vw" />
        <div className="site-wrap">
          <Title as="h1" grey={`Release ${site.version}, on ${num(all.n)} messages kept apart from training.`}>What we measured.</Title>
          <div>
            <p className="pg-lede">This release was tested once, after its settings were chosen on other data. These are the numbers as they came out.</p>
            <p>{measured - missed.length} of {measured} targets were met. {missed.length ? `Missed: ${missed.map((m) => m.name.toLowerCase()).join(", ")}.` : "None was missed."}</p>
            {RELEASE_NOTES[site.version] && <p>{RELEASE_NOTES[site.version]}</p>}
          </div>
        </div>
      </header>

      <section className="site-wrap pg-r-short">
        <h2 className="pg-figure"><b>{pct(all.recall)}</b> <span>of the phishing messages were called Malicious.</span></h2>
        {c && <div className="pg-splits"><Split of={`${num(c.tp + c.fn)} phishing messages`} right={{ n: c.tp, name: "called Malicious" }} wrong={{ n: c.fn, name: "not called Malicious" }} /></div>}
        <h2 className="pg-figure"><b>{pct(all.precision)}</b> <span>of the messages called Malicious were phishing. The others were false alarms.</span></h2>
        {c && (
          <div className="pg-splits">
            <Split of={`${num(c.tp + c.fp)} messages called Malicious`} right={{ n: c.tp, name: "were phishing" }} wrong={{ n: c.fp, name: "were safe" }} />
            <Split of={`${num(c.tn + c.fp)} safe messages`} right={{ n: c.tn, name: "not called Malicious" }} wrong={{ n: c.fp, name: "called Malicious" }} />
          </div>
        )}
        <p className="note" data-rise="">Malicious means a score above {site.thresholds.malicious}, Suspicious from {site.thresholds.suspicious}. Words count {share(report.weights.words)} and links {share(report.weights.links)}. These values were set on other data, before the test.</p>
      </section>

      {tricks.length > 0 && (
        <section className="pg-r-tricks">
          <div className="site-wrap">
            <h2 className="pg-figure"><b>{tricks[0].points.toFixed(1)} <small>points</small></b> <span>{tricks[0].points > TRICK_LIMIT ? `lost to one trick. Our limit was ${TRICK_LIMIT}, so this target was missed.` : `lost to the worst trick. Our limit was ${TRICK_LIMIT}.`}</span></h2>
            <div className="pg-r-tricks-grid">
              <div data-rise="">
                <h3>{tricks[0].name} hurts most.</h3>
                <p>Senders change a message so that a filter does not know it. A trick with words was tried on all {num(r!.messages)} phishing messages of the test, a trick with links on the {num(r!.messages_with_links)} that have a link. The bars show how many percentage points fewer were caught.</p>
                <p>A bar to the left means the trick made the message easier to catch.{tricks[0].points > TRICK_LIMIT && " What stands over the limit is the first thing to improve."}</p>
              </div>
              <Losses rows={tricks} limit={TRICK_LIMIT} />
            </div>
          </div>
        </section>
      )}

      <section className="pg-r-targets">
        <div className="site-wrap">
          <Title grey="They come from our requirements, written before the test.">Against the targets.</Title>
          <Table caption="Targets and measured values" head={["Measure", "Target", "Measured", "Result"]} rows={targets.map((t) => [t.name, t.target, t.value, t.met === null ? "Not measured" : t.met ? "Met" : <strong key="m" className="pg-missed">Missed</strong>])} />
          {local && <p className="note">Speed, memory and the live feed were measured on our laptop with a local stand-in for the database, not on a public server.</p>}
        </div>
      </section>

      <section className="site-wrap pg-r-models">
        <Title grey="Each new model had to beat a simple one.">Words, links, and both together.</Title>
        <div className="pg-mores">
          <More title="Both together" result={`${pct(all.recall)} caught, ${pct(all.fpr)} of safe messages wrongly flagged.`}><Table caption="The combined verdict on the test messages" head={head} rows={[row("The released system", all)]} strong={0} /></More>
          {text && <More title="Words" result={`${MODEL_NAMES[e.text.selected] ?? e.text.selected} is used. ${pct(text.recall)} caught, ${texts.length} models compared.`}><Table caption="Text models on the test messages" head={head} rows={texts.map(([k, m]) => row((MODEL_NAMES[k] ?? k) + (k === e.text.selected ? ", used" : ""), m))} strong={texts.findIndex(([k]) => k === e.text.selected)} /></More>}
          {url && <More title="Links" result={`${MODEL_NAMES[report.urlSelected] ?? report.urlSelected} is used. ${pct(url.recall)} caught, ${urls.length} models compared.`}><Table caption="Link models on the test links" head={head} rows={urls.map(([k, m]) => row((MODEL_NAMES[k] ?? k) + (k === report.urlSelected ? ", used" : ""), m))} strong={urls.findIndex(([k]) => k === report.urlSelected)} /></More>}
        </div>
        <p className="note" data-rise="">The models were chosen on validation data, not on this test. There the text models reached a PR-AUC of {site.candidates.map((m) => `${m.val_pr_auc.toFixed(4)} (${m.name})`).join(", ")}. PR-AUC is 1 for a perfect model. Each model here uses its own limit, so a single model can look better than both together.</p>
      </section>

      <section className="pg-r-lang">
        <div className="site-wrap">
          <Title grey={`Outside English the test has few phishing messages, so the ranges are wide.`}>Four languages, not equally good.</Title>
          <div className="pg-r-lang-bars">
            <h3 data-rise="">Phishing caught, with the 95% range</h3>
            <Bars label="Phishing caught by language" bars={languages.map(([k, m]) => ({ name: LANGUAGE_NAMES[k] ?? k, value: m.recall, shown: pct(m.recall), range: m.ci95?.recall }))} />
          </div>
          <div className="pg-mores">
            <More title="All results by language" result={`Precision goes from ${pct(Math.min(...precisions))} to ${pct(Math.max(...precisions))}.`}><Table caption="Results by language" head={["Language", "Messages", "Phishing", "Wrongly flagged", "Precision"]} rows={languages.map(([k, m]) => [LANGUAGE_NAMES[k] ?? k, num(m.n), num(m.positives), pct(m.fpr), pct(m.precision)])} /></More>
          </div>
          <p className="note" data-rise="">{report.detector && `The language itself is named correctly in ${pct(report.detector.accuracy_full_text)} of full texts and ${pct(report.detector.accuracy_3_to_12_words)} of texts with 3 to 12 words. `}Urdu and Arabic were translated by machine from English, and Roman Urdu was converted from that Urdu.</p>
        </div>
      </section>

      <section className="site-wrap pg-r-cal">
        <div>
          <Title grey="Of all items with a score near 0.7, about 70% should be phishing.">Can you trust the score itself?</Title>
          <p data-rise="">A point on the grey line is a score that means what it says. Bigger points stand for more items. Points in the middle rest on few messages, so they move more.</p>
        </div>
        {report.textCalibration.length > 0 && <Calibration title="Words" points={report.textCalibration} error={text?.ece} />}
        {report.urlCalibration.length > 0 && <Calibration title="Links" points={report.urlCalibration} error={url?.ece} />}
      </section>

      <section className="pg-r-links">
        <div className="site-wrap pg-r-links-grid">
          <Title grey="These come from a list of current phishing links, not from the training data.">New links are harder.</Title>
          <div>
            <h3 data-rise="">Newest phishing links caught</h3>
            <Bars label="Newest phishing links caught" bars={[
              { name: `All ${num(e.newest_links.all.n)} links`, value: e.newest_links.all.recall, shown: pct(e.newest_links.all.recall), range: e.newest_links.all.ci95?.recall },
              { name: `${num(e.newest_links.domains_never_seen.n)} on sites never seen in training`, value: e.newest_links.domains_never_seen.recall, shown: pct(e.newest_links.domains_never_seen.recall), range: e.newest_links.domains_never_seen.ci95?.recall },
            ]} />
          </div>
          <div>
            <h3 data-rise="">Safe links wrongly flagged, by origin</h3>
            <Bars label="Safe links wrongly flagged by origin" bars={sources.map(([k, v]) => ({ name: SOURCE_NAMES[k] ?? k, value: v, shown: pct(v) }))} />
          </div>
        </div>
      </section>

      <section className="site-wrap pg-r-data">
        <Title grey={site.noOverlap ? "No message, and no translation of one, stands in two parts." : undefined}>{num(site.messages)} messages and {num(site.links)} links.</Title>
        <Table caption="Messages by language and part" head={["Language", "To train", "To choose", "To test", "Phishing among them"]} rows={site.languages.map((l) => [l.name, num(l.train), num(l.val), num(l.test), num(l.phishing)])} />
        {report.datasets.length > 0 && (
          <div className="pg-mores">
            <More title="Where the data came from" result={`${report.datasets.length} public datasets, with their licences.`}>
            <ul className="pg-sources">
              {report.datasets.map((d) => <li key={d.id}><a className="link link-line" href={d.source_url} rel="noreferrer">{d.title}</a><span>{d.licence}</span><span className="figure">{d.rows_out ? num(d.rows_out) : ""}</span></li>)}
            </ul>
            <p className="note">The number is how many rows were kept after cleaning, where the report counts them. Links: {report.linkSources.map(([k, v]) => `${SOURCE_NAMES[k] ?? k} ${num(v)}`).join(", ")}.</p>
            </More>
          </div>
        )}
      </section>

      <section className="pg-r-missing">
        <div className="site-wrap pg-r-missing-grid">
          <Title grey="Read every number above with this in mind.">What is missing.</Title>
          <ul data-rise="">
            {e.real_roman_urdu.n === 0 && <li>No message in this test was written in Roman Urdu by a real person. All of them were converted.</li>}
            <li>The smallest language group has only {num(fewest)} phishing messages. A few more or fewer hits would move its result by several points.</li>
            <li>The mail in the training data is old, and most of it is in English. Current scams can look different.</li>
            <li>The newest links have no safe ones among them, so they show what is caught, not what is wrongly flagged.</li>
            {/* From models/card_url.md: the early look that has to be disclosed. */}
            <li>43 of the {num(e.newest_links.all.n)} newest links were scored by a development version before the test. No model or limit was changed because of it.</li>
            <li>There has been no test with real users yet.</li>
          </ul>
        </div>
      </section>
    </Page>
  );
}
