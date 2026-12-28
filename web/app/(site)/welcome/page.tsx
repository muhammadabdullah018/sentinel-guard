import type { Metadata } from "next";
import Link from "next/link";
import { HiddenCheck } from "@/components/site/hidden-check";
import { IsoField } from "@/components/site/iso-field";
import { CountUp, LayerStack, ReadingHub, WordAssembly, type Step } from "@/components/site/story";
import { LINK_REASONS } from "@/lib/format";
import { defang, readable } from "@/lib/marks";
import exhibits from "@/lib/exhibits.json";
import { LANGUAGE_NAMES, siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: { absolute: "Sentinel-Guard: every scam has a tell" },
  description: "Sentinel-Guard checks messages and links for phishing in English, Urdu, Roman Urdu and Arabic, with models trained from scratch.",
};

type Sample = (typeof exhibits.messages)[number];

const STEPS: Step[] = [
  { name: "Clean", text: "Hidden characters and look-alike letters out." },
  { name: "Name the language", text: "One of four, or unsure." },
  { name: "Read the words", text: "A text model trained here." },
  { name: "Read the links", text: "Twenty features of each link." },
  { name: "Decide", text: "Safe, Suspicious or Malicious, with reasons." },
];

// The report keeps four decimals, so two decimal places of a percentage are exact, never rounded.
const percent = (v: number) => Number((v * 100).toFixed(2));

export default function Home() {
  const site = siteData();
  const e = site.evaluation;
  const [english, ...others] = exhibits.messages as Sample[];
  const versions = `${exhibits.scored_with.nlp_model_version} and ${exhibits.scored_with.url_model_version}`;
  const words = readable(english.message, english.indicators.text);
  // The page itself hides three zero-width spaces in the message, the way attackers do; glow() then finds them.
  const planted = english.message.replace("authorising", "aut\u200bhorising").replace("Banking", "Ban\u200bking").replace("Account", "Acc\u200bount");

  return (
    <>
      {/* Hero: no colour, the cubes, the claim. */}
      <section className="hero" aria-labelledby="hero-title">
        <IsoField scene="stream" className="hero-field" start="top top" end="bottom top" />
        <h1 id="hero-title" className="hero-title">
          <span className="hero-line">Every scam</span>
          <span className="hero-line hero-line-2">has a tell<span className="signal-dot">.</span></span>
        </h1>
        <div className="hero-aside">
          <p>It reads messages and their links in four languages, and shows its reasons.</p>
          <div className="hero-actions">
            <Link href="/login" className="btn btn-ink">Open the dashboard</Link>
            <Link href="/how-it-works" className="text-link">How it works</Link>
          </div>
        </div>
      </section>

      {/* A held-out message, assembled from its scattered words. */}
      <WordAssembly text={defang(planted)}>
        <div className="chapter-head">
          <h2 id="assembly-title" className="chapter-title">First, the message as it arrived.</h2>
          <p className="chapter-text assembly-note">
            A real phishing email, held out of training. We added three invisible characters, the way attackers do. Cleaning finds them first.
          </p>
        </div>
      </WordAssembly>

      <ReadingHub steps={STEPS}>
        <h2 id="hub-title" className="chapter-title">Then it goes through five steps.</h2>
        <p className="chapter-text">Each model has five seconds. If one fails, there is no verdict at all.</p>
      </ReadingHub>

      <LayerStack
        sheets={[
          <Sheet key="m" label="The message" body={<span lang="en">{defang(english.message).slice(0, 150)}…</span>} />,
          <Sheet key="w" label="Words that counted" body={<span className="sheet-words">{words.map((w) => <mark key={w}>{w}</mark>)}</span>} />,
          <Sheet key="l" label="What the link gave away" body={english.indicators.url.map((u) => LINK_REASONS[u] ?? u).join(". ") + "."} />,
          <Verdict key="v" sample={english} versions={versions} threshold={exhibits.thresholds.malicious} />,
        ]}
      >
        <h2 id="layers-title" className="chapter-title">One verdict, every reason kept.</h2>
        <p className="chapter-text">What the models used is shown beside the answer, so an operator can see why and disagree.</p>
      </LayerStack>

      {/* Four languages: the same reading, in each script. */}
      <section className="languages" aria-labelledby="languages-title">
        <div className="section-head">
          <h2 id="languages-title" className="section-title" data-reveal>Four languages. One reading.</h2>
          <p className="section-text" data-reveal>A third model, trained here, names the language first. Urdu and Arabic are read in their own script, right to left.</p>
        </div>
        <div className="lang-grid">
          {[english, ...others].map((s) => {
            const rtl = s.language === "ur" || s.language === "ar";
            return (
              <article key={s.language} className="lang-card" data-reveal>
                <header>
                  <span>{s.name}</span>
                  <span>{s.verdict}, combined <span className="mono">{s.composite_score.toFixed(4)}</span></span>
                </header>
                <p className="lang-text" lang={s.language === "roman_ur" ? "ur-Latn" : s.language} dir={rtl ? "rtl" : "ltr"}>
                  {defang(s.message).slice(0, 170)}
                  {s.message.length > 170 ? "…" : ""}
                </p>
                <footer>Read as {LANGUAGE_NAMES[s.detected] ?? s.detected}, {percent(s.language_confidence)}% sure</footer>
              </article>
            );
          })}
        </div>
        <p className="fine-print" data-reveal>Held-out messages, scored by {versions}. Urdu and Arabic training text is machine translated.</p>
      </section>

      {/* The one dark chapter: what happens when something goes wrong. */}
      <section className="night" aria-labelledby="night-title">
        <h2 id="night-title" className="night-title" data-reveal>A broken check never says Safe<span className="signal-dot">.</span></h2>
        <div className="night-facts">
          {[
            ["Links are never opened", "No lookup, no visit, no preview. A link is read as a string of letters."],
            ["Files are refused", "Only plain text is accepted. A file upload is turned away before it is read."],
            ["Failure means no verdict", "A model that fails or takes over five seconds gives an error, not a guess."],
          ].map(([t, d]) => (
            <div key={t} className="night-fact" data-reveal>
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
        <Link href="/security" className="text-link text-link-night" data-reveal>How it handles hostile input</Link>
      </section>

      {/* Real figures from the released report. */}
      <section className="figures" aria-labelledby="figures-title">
        <h2 id="figures-title" className="section-title" data-reveal>Trained here, from scratch.</h2>
        <dl className="figure-row">
          <div data-reveal><dt>messages in four languages</dt><dd className="mono"><CountUp value={site.messages} /></dd></div>
          <div data-reveal><dt>links, read as text</dt><dd className="mono"><CountUp value={site.links} /></dd></div>
          {e && (
            <>
              <div data-reveal><dt>of phishing messages caught on the test set</dt><dd className="mono"><CountUp value={percent(e.composite.recall)} decimals={2} suffix="%" /></dd></div>
              {e.composite.fpr !== undefined && (
                <div data-reveal><dt>of safe messages wrongly flagged</dt><dd className="mono"><CountUp value={percent(e.composite.fpr)} decimals={2} suffix="%" /></dd></div>
              )}
            </>
          )}
        </dl>
        <p className="fine-print" data-reveal>
          Release {site.version}, test set opened once. Every number, including the targets we missed, is on the research page.{" "}
          <Link href="/research" className="text-link">See the results</Link>
        </p>
      </section>

      {/* The one thing to try. */}
      <section className="try" aria-labelledby="try-title">
        <div className="try-copy">
          <h2 id="try-title" className="section-title" data-reveal>See what it hides.</h2>
          <p className="section-text" data-reveal>Paste any message. Hidden characters and borrowed letters light up, right here in your browser. Nothing is sent anywhere.</p>
        </div>
        <div data-reveal>
          <HiddenCheck />
        </div>
      </section>

      {/* Closing: the signal line comes down to the action. */}
      <section className="closing" aria-labelledby="closing-title">
        <span className="closing-line" aria-hidden="true" />
        <h2 id="closing-title" className="closing-title" data-reveal>A second pair of eyes<span className="signal-dot">.</span></h2>
        <div className="closing-actions" data-reveal>
          <Link href="/login" className="btn btn-ink">Open the dashboard</Link>
          <Link href="/about" className="text-link">Who built it</Link>
        </div>
      </section>
    </>
  );
}

function Sheet({ label, body }: { label: string; body: React.ReactNode }) {
  return (
    <div className="sheet" data-ui>
      <p className="sheet-label">{label}</p>
      <div className="sheet-body">{body}</div>
    </div>
  );
}

function Verdict({ sample, versions, threshold }: { sample: Sample; versions: string; threshold: number }) {
  return (
    <div className="sheet sheet-verdict" data-ui>
      <p className="sheet-label">Verdict</p>
      <p className="verdict-word">{sample.verdict}<span className="signal-dot">.</span></p>
      <dl className="verdict-scores">
        <div><dt>NLP Threat Score</dt><dd className="mono">{sample.nlp_score.toFixed(4)}</dd></div>
        <div><dt>URL Risk Score</dt><dd className="mono">{sample.url_score === null ? "No URL" : sample.url_score.toFixed(4)}</dd></div>
        <div><dt>Combined</dt><dd className="mono">{sample.composite_score.toFixed(4)}</dd></div>
      </dl>
      <p className="sheet-foot">Above {threshold} is Malicious. Scored by {versions}.</p>
    </div>
  );
}
