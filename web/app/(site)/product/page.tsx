import type { Metadata } from "next";
import type { StaticImageData } from "next/image";
import Link from "next/link";
import { Page, Table, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";
import { sample, sampleRelease, sampleVersions, withLink } from "@/components/site/pages/data";
import { languageOf, Verdict } from "@/components/site/pages/fragments";
import { score, script } from "@/lib/format";
import { defang } from "@/lib/marks";
import config from "./config.webp";
import lab from "./lab.webp";
import live from "./live.webp";
import log from "./log.webp";
import scan from "./scan.webp";
import scanPhone from "./scan-phone.webp";

export const metadata: Metadata = {
  title: "Product",
  description: "Three ways to use Sentinel-Guard: the operator dashboard, the Chrome extension and an API with one key. Free to try, as a university project.",
};

/** Taken from the running dashboard with the four messages of lib/exhibits.json. */
const SCREENS: { name: string; text: string; alt: string; picture: StaticImageData; phone?: StaticImageData }[] = [
  {
    name: "Threat Scan", picture: scan, phone: scanPhone,
    text: "Paste a message and its links. You get the verdict, both scores, the language and the words that pushed the score up, marked where they stand.",
    alt: "Threat Scan after a scan: a stamp that says Malicious, the Roman Urdu message with the words that counted underlined, and the scores beside it",
  },
  { name: "Live Dashboard", picture: live, text: "New scans appear on their own, wherever they came from. Above them stand the counts of the day.", alt: "Live Dashboard: scans in Arabic, Roman Urdu and Urdu, each with its time, verdict and scores" },
  { name: "Audit Log", picture: log, text: "Every scan of your organisation, 25 to a page. Search it, filter it by verdict, or download it as CSV.", alt: "Audit Log: a search field, a verdict filter and a table with four scans" },
  { name: "System Config", picture: config, text: "Move the limits, change how much words and links count, show or replace the API key, and see how much you used.", alt: "System Config: sliders for the Malicious limit at 0.2814 and the Suspicious limit at 0.2222" },
  { name: "Model Lab", picture: lab, text: "The measured results of the models, and an Evasion Lab where you disguise a message yourself and watch the score change.", alt: "Model Lab: phishing caught in each of the four languages, with the range and the target" },
];

const short = (text: string, n: number) => (text.length > n ? `${text.slice(0, text.lastIndexOf(" ", n))} …` : text);

export default function Product() {
  const request = `POST /scan
X-API-Key: <your key>
Content-Type: application/json

${JSON.stringify({ message: defang(withLink.message) }, null, 2)}`;
  const answer = JSON.stringify({
    event_id: "<a new id for every scan>",
    verdict: withLink.verdict,
    composite_score: withLink.composite_score,
    nlp_score: withLink.nlp_score,
    url_score: withLink.url_score,
    low_confidence: withLink.low_confidence,
    urls_truncated: false,
    language: withLink.detected,
    language_confidence: withLink.language_confidence,
    indicators: withLink.indicators,
    ...sampleVersions,
    processing_time_ms: "<a whole number>",
  }, null, 2).replace(/"(<a whole number>)"/, "$1");

  return (
    <Page href="/product" className="pg-product">
      <header className="pg-product-hero">
        <div className="site-wrap">
          <Title as="h1" grey="In a dashboard, in Chrome, or in your own program.">One check, wherever the message is.</Title>
          <p className="pg-lede">All three use the same models and write to the same log. <a className="link" href="#cost">Trying them costs nothing.</a></p>
        </div>
        <nav aria-label="On this page" className="pg-doors">
          <a href="#dashboard"><Crop view="corner" className="pg-door-metal" drift={5} priority sizes="50vw" /><span>Dashboard</span></a>
          <a href="#extension"><Crop view="edge" className="pg-door-metal" drift={5} priority sizes="40vw" /><span>Chrome extension</span></a>
          <a href="#api"><Crop view="face" className="pg-door-metal" drift={5} priority sizes="30vw" /><span>API</span></a>
        </nav>
      </header>

      <section id="dashboard" className="pg-dash site-wrap" aria-labelledby="dashboard-title">
        <Title id="dashboard-title" grey="For the person who has to decide about a message.">The dashboard has six screens.</Title>

        <div className="pg-dash-grid">
          {SCREENS.map(({ name, text, alt, picture, phone }) => (
            <article key={name} className="pg-screen" data-rise="">
              <picture className="pg-shot">
                {phone && <source media="(max-width: 639px)" srcSet={phone.src} width={phone.width} height={phone.height} />}
                <img src={picture.src} width={picture.width} height={picture.height} alt={alt} loading="lazy" decoding="async" />
              </picture>
              <div className="pg-screen-text"><h3>{name}</h3><p>{text}</p></div>
            </article>
          ))}
        </div>
        <p className="note pg-dash-note">These are pictures of the real screens, filled with four sample messages for this page. The messages come from public datasets. The Urdu, Roman Urdu and Arabic ones were converted from English. The pictures were taken with release v1, so their limits and results are those of v1. The sixth screen, Mail Guard, has no picture here. It watches one mailbox and runs only on the team’s own computer.</p>
      </section>

      <section id="extension" className="pg-ext" aria-labelledby="extension-title">
        <div className="site-wrap pg-ext-grid">
          <div>
            <Title id="extension-title" grey="Select, right-click, read the answer beside it.">Check a message without leaving the page.</Title>
            <div data-rise="">
              <p>The Chrome extension gets the text you select at the moment you click, and nothing else. It does not read the page around it, and it never opens a link.</p>
              <p>You give it the address of the service and your key. If a scan fails, the panel says why and shows no verdict.</p>
              <p className="note">It is not in the Chrome Web Store. You load it from the folder of the project.</p>
            </div>
          </div>
          <div className="pg-browser" data-rise="" role="img" aria-label="Drawing: a selected message, the menu entry Scan with Sentinel-Guard, and the result in the side panel">
            <div className="pg-browser-page" aria-hidden="true">
              <p className="pg-browser-line" /><p className="pg-browser-line" />
              <p className="pg-browser-selected" {...script("ur")}>{short(sample("ur").message, 90)}</p>
              <p className="pg-browser-menu"><span>Copy</span><span data-on="">Scan with Sentinel-Guard</span><span>Inspect</span></p>
              <p className="pg-browser-line" /><p className="pg-browser-line" />
            </div>
            <div className="pg-browser-panel" aria-hidden="true">
              <p className="pg-ui-label">Sentinel-Guard</p>
              <Verdict>{sample("ur").verdict}</Verdict>
              <p className="pg-ui-row"><span>Composite score</span><span className="figure">{score(sample("ur").composite_score)}</span></p>
              <p className="pg-ui-row"><span>URL Risk Score</span><span>No URL</span></p>
              <p className="pg-ui-row"><span>Language</span><span>{languageOf(sample("ur"))}</span></p>
            </div>
          </div>
        </div>
      </section>

      <section id="api" className="pg-api site-wrap" aria-labelledby="api-title">
        <Title id="api-title" grey="Send a message, get the verdict and its reasons as JSON.">One address, one key.</Title>
        <div className="pg-code" data-rise="">
          <div><p>You send</p><pre tabIndex={0} aria-label="Example request"><code>{request}</code></pre></div>
          <div><p>You get</p><pre tabIndex={0} aria-label="Example answer"><code>{answer}</code></pre></div>
        </div>
        <div className="pg-api-more">
          <div data-rise="">
            <p>The scores in this answer are real: they are what release {sampleRelease} gave this message. The link is written so that it cannot be opened. A real request carries it as it was sent.</p>
            <p>Links inside the message are found on their own. You can also send them in a list called <code>urls</code>. The same key reads your log at <code>/events</code>.</p>
          </div>
          <Table
            caption="Answers without a verdict"
            head={["If the answer is", "it means"]}
            rows={[
              ["400, 415 or 422", "The request is not valid. The answer names the problem."],
              ["401", "The key is missing, wrong or replaced."],
              ["413", "The request is larger than 256 KB."],
              ["429", "More than 60 scans in a minute. The answer says how long to wait."],
              ["503", "The message was not analysed or not stored. There is no verdict."],
            ]}
          />
        </div>
      </section>

      <section id="cost" className="pg-cost" aria-labelledby="cost-title">
        <div className="site-wrap">
          <Title id="cost-title" grey="It is a university project. There is no price list and nothing to buy.">It costs nothing.</Title>
          <div data-rise="">
            <p>Create an account with an email address or with GitHub. It stays closed until the team approves it. After that you can use all three parts.</p>
            <p>We make no promise about speed or opening hours. Do not build something important on it.</p>
            <p className="pg-actions"><Link className="btn btn-solid" href="/signup">Create an account</Link><Link className="btn btn-line" href="/login">Sign in</Link></p>
          </div>
        </div>
      </section>
    </Page>
  );
}
