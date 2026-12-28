import type { Metadata } from "next";
import Link from "next/link";
import { Page, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";
import { report, sampleLimits, sampleRelease, share, withLink as mail } from "@/components/site/pages/data";
import { Breakable, languageOf, linkOf, MessageText, Meter, reasonsOf, Scale, Verdict } from "@/components/site/pages/fragments";
import { score } from "@/lib/format";
import { glow } from "@/lib/marks";
import { num, siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "How it works",
  description: "The full path of one message through Sentinel-Guard, from plain text to a verdict with its reasons, and what happens when a part fails.",
};

// Three letters are Cyrillic and two characters have no width. It is an example, drawn only to show step two.
const DISGUISED = "Y\u043eur \u041enline B\u200b\u0430nking Acc\u200bount";

/** The characters without width get a visible sign, the borrowed letters are marked. */
function Disguise({ text, say }: { text: string; say: string }) {
  return (
    <p className="pg-disguise">
      <span className="visually-hidden">{say}</span>
      <span aria-hidden="true">{glow(text).map((p, i) => (p.kind === "hidden" ? <i key={i} /> : p.kind ? <mark key={i}>{p.text}</mark> : p.text))}</span>
    </p>
  );
}

export default function HowItWorks() {
  const site = siteData();
  const { words, links } = report.weights;
  const url = mail.url_score ?? 0;
  // The sample was scored by one release. Its sum is only written out if this release would give the same answer.
  const sum = Math.abs(mail.nlp_score * words + url * links - mail.composite_score) < 0.0002;

  const steps: { title: string; text: React.ReactNode; sheet: string; panel: React.ReactNode }[] = [
    {
      title: "It arrives as plain text.",
      text: <><p>From the dashboard, the Chrome extension or the API. A message can have up to 50,000 characters. Of the links inside it, the first 20 are read. Files and images are refused before anything reads them.</p><p>This one is a real phishing mail that the models had never seen in training.</p></>,
      sheet: "The message",
      panel: <><MessageText m={mail} marks={false} /><dl className="pg-facts"><div><dt>Characters</dt><dd className="figure">{num(mail.message.length)}</dd></div><div><dt>Links</dt><dd className="figure">1</dd></div><div><dt>Kind</dt><dd>Plain text</dd></div></dl></>,
    },
    {
      title: "Invisible characters come out.",
      text: <><p>Senders break up words with characters that have no width, so that a filter does not know them. They are removed before a model reads the text.</p><p>Letters borrowed from another alphabet stay in. You cannot see the difference, but the model can, and this trick still fools it sometimes. <Link className="link" href="/research">Research</Link> shows how much.</p></>,
      sheet: "An example made for this page",
      panel: <><div><p className="pg-panel-label">As it was sent</p><Disguise text={DISGUISED} say="Your Online Banking Account, with two invisible characters and three borrowed letters" /></div><div><p className="pg-panel-label">As the model reads it</p><Disguise text={DISGUISED.replaceAll("\u200b", "")} say="Your Online Banking Account, with three borrowed letters" /></div><p className="pg-panel-foot">An orange line marks a character you cannot see. An orange letter comes from another alphabet.</p></>,
    },
    {
      title: "The language is named.",
      text: <><p>A small model reads patterns of one to four letters and chooses English, Urdu, Roman Urdu or Arabic.</p><p>If it is unsure, or if too few words are known, the result is marked as low confidence. Such a message is never called Safe.</p></>,
      sheet: "Language",
      panel: (
        <ul className="pg-languages">
          {[["English", "Dear client"], ["Urdu", "محترم صارف"], ["Roman Urdu", "Muhtaram saarif"], ["Arabic", "عزيزي العميل"]].map(([name, greeting]) => (
            <li key={name} data-on={name === languageOf(mail) ? "" : undefined}>
              <span>{name}</span>
              {name === languageOf(mail) ? <span className="figure">{score(mail.language_confidence)}</span> : <span lang={name === "Urdu" ? "ur" : name === "Arabic" ? "ar" : undefined}>{greeting}</span>}
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: "The words are read.",
      text: <><p>A small neural network, a TextCNN{site.vocabulary ? ` that knows ${num(site.vocabulary)} words and signs` : ""}, scores the wording from 0 to 1. A long message is read in overlapping parts, and the highest score counts.</p><p>It also returns the phrases that pushed its score up. They are marked in the message.</p></>,
      sheet: "What the words say",
      panel: <><MessageText m={mail} /><Meter name="NLP Threat Score" value={mail.nlp_score} /></>,
    },
    {
      title: "The link is read, never opened.",
      text: <><p>At the same time a second model looks at the link as a row of characters: how long it is, how many symbols it has, how many names stand before the real site.</p><p>There is no visit, no lookup and no preview. If a message has several links, the most dangerous one counts.</p></>,
      sheet: "What the link says",
      panel: <><p className="pg-bigline" dir="ltr"><Breakable link={linkOf(mail)} /></p><div><p className="pg-panel-label">What the link model weighed most</p><ul className="pg-reasons">{reasonsOf(mail).map((r) => <li key={r}>{r}</li>)}</ul></div><Meter name="URL Risk Score" value={mail.url_score} /></>,
    },
    {
      title: "Two scores become one.",
      text: <><p>The words count {share(words)} and the link counts {share(links)}. Without a link, only the words count. An operator can change the shares and the limits.</p><p>Above {sampleLimits.malicious} the answer is Malicious. From {sampleLimits.suspicious} it is Suspicious. Below that it is Safe.</p></>,
      sheet: "The verdict",
      panel: (
        <>
          {sum && <p className="pg-sum figure"><span>{score(mail.nlp_score)} × {words}</span> + <span>{score(url)} × {links}</span> = <strong>{score(mail.composite_score)}</strong></p>}
          <Scale value={mail.composite_score} {...sampleLimits} />
          <p className="pg-panel-verdict"><Verdict>{mail.verdict}</Verdict></p>
        </>
      ),
    },
    {
      title: "It is stored, then shown.",
      text: <><p>The result is written to the log of your organisation first. Only then is it returned, so there is no verdict that the log does not know.</p><p>After 30 days the message, its links and the reasons are wiped. The scores and the verdict stay.</p></>,
      sheet: "What you get back",
      panel: <dl className="pg-record"><div><dt>Verdict</dt><dd>{mail.verdict}</dd></div><div><dt>Combined score</dt><dd className="figure">{score(mail.composite_score)}</dd></div><div><dt>Language</dt><dd>{languageOf(mail)}</dd></div><div><dt>Low confidence</dt><dd>{mail.low_confidence ? "Yes" : "No"}</dd></div><div><dt>Reasons</dt><dd>{mail.indicators.text.length} phrases, {mail.indicators.url.length} points about the link</dd></div><div><dt>Models</dt><dd>Release {sampleRelease}</dd></div></dl>,
    },
  ];

  return (
    <Page href="/how-it-works" className="pg-how">
      <header className="pg-how-hero">
        <div className="site-wrap">
          <Title as="h1" grey="Out comes a verdict with its reasons, or no verdict at all.">A message goes in.</Title>
          <p className="pg-lede">Three models read it, and we trained all three ourselves. Follow one real phishing mail through the system.</p>
        </div>
        <Crop view="slices" className="pg-how-metal" priority drift={4} sizes="(max-width: 767px) 150vw, 92vw" />
      </header>

      <div className="pg-steps site-wrap" data-steps="">
        <h2 className="visually-hidden">The path of one message</h2>
        <div className="pg-thread" data-thread="" aria-hidden="true"><i data-dot="" /></div>
        <ol>
          {steps.map((s, i) => (
            <li key={s.title} style={{ "--row": i + 1 } as React.CSSProperties}>
              <div className="pg-step"><h3>{s.title}</h3>{s.text}</div>
              <div className="pg-sheet"><p className="pg-sheet-name">{s.sheet}</p><div className="pg-sheet-body">{s.panel}</div></div>
            </li>
          ))}
        </ol>
      </div>

      <section className="pg-fail">
        <div className="site-wrap pg-fail-grid">
          <Title grey="A failure is never shown as Safe.">If a part breaks, there is no verdict.</Title>
          <dl data-rise="">
            <div><dt>A model is missing, fails or needs more than five seconds</dt><dd>The scan stops. You read that the request could not be analysed, and you see no score.</dd></div>
            <div><dt>The server is full</dt><dd>It scans two messages at once. Others wait up to ten seconds, then get a clear answer that the service is busy.</dd></div>
            <div><dt>The result cannot be stored</dt><dd>No verdict is returned, because it would be missing from the log.</dd></div>
            <div><dt>A message has more than 20 links</dt><dd>The first 20 are read. The result says so, and it can be Suspicious or Malicious, but not Safe.</dd></div>
          </dl>
        </div>
      </section>

      <section className="site-wrap pg-scratch">
        <Title grey="No pretrained weights, no borrowed word vectors, no outside AI service.">Everything is trained from zero.</Title>
        <div data-rise="">
          <p>That was the rule of the project. The three models started with nothing. {num(site.messages)} messages and {num(site.links)} links from public datasets were used to train, choose and test them.</p>
          <p>So we can explain every model, train it again and check it, on one laptop.</p>
          <p><Link className="link link-line" href="/research">See how well it works</Link></p>
        </div>
      </section>
    </Page>
  );
}
