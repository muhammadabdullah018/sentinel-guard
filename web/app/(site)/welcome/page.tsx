import type { Metadata } from "next";
import Link from "next/link";
import { BreakIt } from "@/components/site/story-break";
import { HiddenCheck } from "@/components/site/hidden-check";
import { Marquee } from "@/components/site/marquee";
import { MetalStage, MetalStill } from "@/components/site/metal";
import { Story } from "@/components/site/story";
import { Thread } from "@/components/site/thread";
import { LINK_REASONS } from "@/lib/format";
import { defang, defangLink, glow, linksIn, readable, split } from "@/lib/marks";
import exhibits from "@/lib/exhibits.json";
import { num, pct, serviceData, siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: { absolute: "Sentinel-Guard: every scam has a tell" },
  description: "Sentinel-Guard checks messages and links for phishing in English, Urdu, Roman Urdu and Arabic, with models trained from scratch.",
};

type Sample = (typeof exhibits.messages)[number];

// The file keeps four decimals, so two decimal places of a percentage are exact, never rounded.
const certain = (v: number) => `${Number((v * 100).toFixed(2))}% certain`;

/** The full stop of a heading: a drawn circle, so the travelling dot can land on it exactly. */
function Stop({ dot }: { dot?: string }) {
  return <span className="stop" data-dot={dot}><span className="visually-hidden">.</span></span>;
}

const share = (weight: number) => `${Math.round(weight * 100)}%`;

export default function Home() {
  const site = siteData();
  const e = site.evaluation;
  const [english, ...others] = exhibits.messages as Sample[];
  const { malicious: line } = exhibits.thresholds;
  // Our own addition, said so in the text: three zero-width spaces, the way attackers hide them. glow() then finds them.
  const planted = english.message.replace("Sorry", "Sor\u200bry").replace("Banking", "Ban\u200bking").replace("transactions", "trans\u200bactions");
  const words = readable(english.message, english.indicators.text);
  const reasons = english.indicators.url.map((u) => LINK_REASONS[u] ?? u);
  const worst = site.robustness && site.robustness.worst_drop > 0.1
    ? Object.values(site.robustness.tricks).find((t) => t.messages_drop === site.robustness!.worst_drop) : undefined;
  let mark = 0;

  return (
    <Story>
      <MetalStage className="story-metal" />
      <Thread />

      <section className="hero" data-chapter="hero" aria-labelledby="hero-title">
        <div className="site-wrap hero-in">
          <div className="hero-copy">
            <h1 id="hero-title" className="title-hero">
              Every scam has a tell<Stop dot="hero" />
              <span>Sentinel-Guard finds it, <i>in messages and links,</i> <i>in four languages.</i></span>
            </h1>
            <div className="hero-actions">
              <Link href="/login" className="btn btn-solid">Open the dashboard</Link>
              <Link href="/how-it-works" className="btn btn-line">See how it works</Link>
            </div>
          </div>
        </div>
        <Marquee
          facts={[
            `${num(site.messages)} messages in our data set`,
            "English, Urdu, Roman Urdu and Arabic",
            `${num(site.links)} links, read as text and never opened`,
            "Three models, trained from scratch",
            `Half of our test scans took ${serviceData().median_seconds} seconds or less`,
            "Free to try, as a university project",
          ]}
        />
      </section>

      {/* One pinned stage on a desktop: the same message goes through all four scenes. */}
      <div className="film">
        <div className="film-stage">
          <section className="scene scene-message" data-chapter="message" aria-labelledby="message-title">
            <div className="site-wrap scene-in">
              <div className="scene-copy">
                <h2 id="message-title" className="title">A message arrives. <span>It talks about your bank account, and it is a real scam we kept out of training.</span></h2>
                <p className="scene-note">We added three invisible characters to it, the way attackers do to slip past filters.</p>
              </div>
              <div className="paper">
                <p lang="en" className="paper-text">
                  {defang(planted).split(" ").map((w, i) => (
                    <span key={i}>
                      {glow(w).some((p) => p.kind) ? (
                        <span className="paper-word">
                          {glow(w).map((p, j) => (p.kind === "hidden" ? <i key={j} className="hid" data-dot={`mark-${++mark}`} role="img" aria-label="hidden character" /> : p.text))}
                        </span>
                      ) : w}{" "}
                    </span>
                  ))}
                </p>
                <p className="paper-found">{mark} hidden characters found and removed.</p>
              </div>
            </div>
          </section>

          <section className="scene scene-slot" data-chapter="slot" aria-labelledby="slot-title">
            <div className="site-wrap scene-in">
              <div className="scene-copy">
                <h2 id="slot-title" className="title">One way in. <span>Every message passes the same checks, and no link is ever opened on the way.</span></h2>
              </div>
              <MetalStill view="slot" className="scene-still" sizes="100vw" />
              <i className="slot-point" data-dot="slot" aria-hidden="true" />
              <i className="sheet-point" aria-hidden="true" />
            </div>
          </section>

          <section className="scene scene-checks" data-chapter="checks" aria-labelledby="checks-title">
            <div className="site-wrap scene-in">
              <div className="checks">
                <h2 id="checks-title" className="title">Three checks. <span>Here is what each one found in this message.</span></h2>
                <MetalStill view="slices" className="scene-still" sizes="100vw" />
                <ul className="finds">
                  <li className="find">
                    <h3><i className="point" data-dot="check-0" aria-hidden="true" />Language</h3>
                    <p>{english.name}, {certain(english.language_confidence)}.</p>
                  </li>
                  <li className="find">
                    <h3><i className="point" data-dot="check-1" aria-hidden="true" />Words <b className="figure">{english.nlp_score.toFixed(4)}</b></h3>
                    <p className="find-words">{words.map((w) => <mark key={w}>{w}</mark>)}</p>
                  </li>
                  <li className="find">
                    <h3><i className="point" data-dot="check-2" aria-hidden="true" />Link <b className="figure">{english.url_score!.toFixed(4)}</b></h3>
                    <p className="find-link">{defangLink(linksIn(english.message)[0])}</p>
                    <p>{reasons.join(". ")}.</p>
                  </li>
                </ul>
                <p className="join">{share(exhibits.thresholds.w_nlp)} words, {share(exhibits.thresholds.w_url)} link <b className="figure">{english.composite_score.toFixed(4)}</b></p>
              </div>
            </div>
          </section>

          <section className="scene scene-verdict" data-chapter="verdict" aria-labelledby="verdict-title">
            <div className="site-wrap scene-in">
              <div className="scene-copy">
                <h2 id="verdict-title" className="title">One answer. <span>The scores and the reasons stay beside it, so you can disagree.</span></h2>
              </div>
              <Verdict sample={english} words={words} reasons={reasons} line={line} />
            </div>
          </section>
        </div>
      </div>

      <section className="langs" data-chapter="languages" aria-labelledby="langs-title">
        <div className="site-wrap">
          <h2 id="langs-title" className="title" data-reveal>The same check, in four languages<Stop dot="languages" /> <span>Urdu and Arabic are read in their own script, from right to left.</span></h2>
          {others.map((s) => {
            const rtl = s.language === "ur" || s.language === "ar";
            return (
              <article key={s.language} className="lang" data-side={rtl ? "end" : "start"} data-reveal>
                <blockquote lang={s.language === "roman_ur" ? "ur-Latn" : s.language} dir={rtl ? "rtl" : "ltr"}>
                  <Lit sample={s} />
                </blockquote>
                <div className="lang-facts">
                  <h3><i className="point" data-dot={`lang-${s.language}`} aria-hidden="true" />{s.name}</h3>
                  <p>Recognised, {certain(s.language_confidence)}.</p>
                  <p>{s.verdict}, <span className="figure">{s.composite_score.toFixed(4)}</span></p>
                </div>
              </article>
            );
          })}
          <p className="note" data-reveal>Test messages kept out of training, scored by {exhibits.scored_with.nlp_model_version}. The words that counted most are marked. Our Urdu and Arabic messages are machine translations.</p>
        </div>
      </section>

      <section className="broken" data-chapter="broken" aria-labelledby="broken-title">
        <div className="site-wrap broken-in">
          <div className="broken-copy">
            <h2 id="broken-title" className="title" data-reveal>If a check breaks, there is no verdict<Stop dot="broken" /> <span>A failure is never shown as Safe.</span></h2>
            <p data-reveal>Each model has five seconds to answer. If one fails, the slot closes and you get an error, not a guess. Switch a check off and see.</p>
            <Link href="/security" className="link" data-reveal>How it handles hostile messages</Link>
          </div>
          <BreakIt verdict={english.verdict} score={english.composite_score.toFixed(4)} />
        </div>
      </section>

      {e && (
        <section className="results" data-chapter="results" aria-labelledby="results-title">
          <div className="site-wrap">
            <h2 id="results-title" className="title" data-reveal>How well it works<Stop dot="results" /> <span>Measured once, on {num(e.composite.n)} messages it had never seen. {num(e.composite.positives)} of them were phishing.</span></h2>
            <dl className="results-grid">
              <div className="res res-main" data-reveal>
                <dd className="figure">{pct(e.composite.recall)}</dd>
                <dt>of the phishing messages were caught.</dt>
              </div>
              <div className="res" data-reveal>
                <dd className="figure">{pct(e.composite.precision)}</dd>
                <dt>of the messages it flagged were really phishing. The others were safe, so a person should look before acting.</dt>
              </div>
              {e.composite.fpr !== undefined && (
                <div className="res" data-reveal>
                  <dd className="figure">{pct(e.composite.fpr)}</dd>
                  <dt>of the safe messages were flagged by mistake.</dt>
                </div>
              )}
            </dl>
            {worst && (
              <p className="missed" data-reveal>
                <i className="point" data-dot="missed" aria-hidden="true" /> <strong>One target missed.</strong> Disguising a scam may cost at most 10 points of what we catch. {worst.name} costs {(worst.messages_drop * 100).toFixed(1)}: we then catch {pct(worst.messages.malicious)}.
              </p>
            )}
            <Link href="/research" className="link" data-reveal>All results and their limits</Link>
          </div>
        </section>
      )}

      <section className="ways" data-chapter="ways" aria-labelledby="ways-title">
        <div className="site-wrap">
          <h2 id="ways-title" className="title" data-reveal>Three ways to use it<Stop dot="ways" /> <span>The same models answer all of them.</span></h2>
          <div className="ways-grid">
            <Way view="face" name="Dashboard" text="Paste a message, read the verdict with its reasons, and watch new scans arrive." href="/product#dashboard" />
            <Way view="corner" name="Chrome extension" text="Select text on any page, right-click, and read the answer at the side." href="/product#extension" />
            <Way view="edge" name="API" text="Send one request with your key. Get the scores and the reasons back." href="/product#api" />
          </div>
        </div>
      </section>

      <section className="try" aria-labelledby="try-title">
        <div className="site-wrap try-in">
          <div data-reveal>
            <h2 id="try-title" className="title">Look for yourself<Stop dot="try" /> <span>Paste any message. What it hides lights up as you type.</span></h2>
            <p>This part runs in your browser. Nothing you type here is sent anywhere.</p>
          </div>
          <HiddenCheck />
        </div>
      </section>

      <section className="close" data-chapter="close" aria-labelledby="close-title">
        <MetalStill view="end" className="close-still" sizes="(min-width: 900px) 50vw, 90vw" />
        <div className="site-wrap close-in">
          <h2 id="close-title" className="title-hero">Check the next one<Stop dot="close" /> <span>Free to try, as a university project.</span></h2>
          <Link href="/signup" className="btn btn-solid">Create account</Link>
        </div>
      </section>
    </Story>
  );
}

/** A message with the words that counted lit up. Text only, and links stay defanged. */
function Lit({ sample }: { sample: Sample }) {
  let n = 0;
  return split(sample.message, sample.indicators.text).map((p, i) =>
    p.reason === undefined ? <span key={i}>{p.text}</span> : (
      <mark key={i}>
        {p.text.split(/(?<=\s)/).map((w, j) => <span key={j} className="lit" style={{ "--i": n++ } as React.CSSProperties}>{w}</span>)}
      </mark>
    ),
  );
}

function Verdict({ sample, words, reasons, line }: { sample: Sample; words: string[]; reasons: string[]; line: number }) {
  const at = (v: number) => ({ "--at": v }) as React.CSSProperties;
  return (
    <div className="window">
      <p className="window-bar">Threat scan <span>{sample.name}</span></p>
      <p className="window-verdict">{sample.verdict}<Stop dot="verdict" /></p>
      <div className="scale" aria-hidden="true">
        <i className="scale-line" style={at(line)}><b>{line}</b></i>
        <i className="scale-score" style={at(sample.composite_score)} />
      </div>
      <dl className="window-scores">
        <div><dt>Combined score</dt><dd className="figure">{sample.composite_score.toFixed(4)}</dd></div>
        <div><dt>Words</dt><dd className="figure">{sample.nlp_score.toFixed(4)}</dd></div>
        <div><dt>Link</dt><dd className="figure">{sample.url_score?.toFixed(4) ?? "No link"}</dd></div>
      </dl>
      <ul className="window-reasons">
        <li>“{words[0]}”</li>
        <li>{reasons[0]}</li>
      </ul>
      <p className="note">Above {line} is Malicious. Scored by {exhibits.scored_with.nlp_model_version} and {exhibits.scored_with.url_model_version}.</p>
    </div>
  );
}

function Way({ view, name, text, href }: { view: "face" | "corner" | "edge"; name: string; text: string; href: string }) {
  return (
    <Link href={href} className="way" data-view={view} data-reveal>
      <span className="way-crop"><MetalStill view={view} sizes="(min-width: 900px) 60vw, 100vw" /></span>
      <span className="way-copy">
        <strong>{name}</strong>
        <span>{text}</span>
      </span>
    </Link>
  );
}
