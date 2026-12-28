import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, Section } from "@/components/site/page-parts";
import { siteData, num } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "How it works",
  description: "How Sentinel-Guard reads a message and its links: cleaning, language, words, links and one decision.",
};

export default function HowItWorks() {
  const site = siteData();
  const t = site.thresholds;
  return (
    <div className="page">
      <PageHead
        title="How it works."
        lede="Three models, all trained by us, read each message. Every scan returns a verdict with the reasons behind it, or no verdict at all."
      />

      <Section title="What goes in">
        <p>Plain text up to 50,000 characters, and up to 20 links. It can come from the dashboard, the API or the Chrome extension. Files, images and HTML are refused before anything reads them.</p>
      </Section>

      <Section title="Five steps, every time">
        <ol className="steps-list">
          <li><strong>Clean.</strong> Invisible characters are found and removed, and letters borrowed from other alphabets are mapped back. Both are marked for you, because hiding them is itself a sign.</li>
          <li><strong>Name the language.</strong> A small model, trained here on character patterns, picks English, Urdu, Roman Urdu or Arabic. When it is unsure, the result says so.</li>
          <li><strong>Read the words.</strong> A TextCNN{site.vocabulary ? ` with a vocabulary of ${num(site.vocabulary)} tokens` : ""}, trained from random weights on our own data, gives the NLP Threat Score. It also returns the phrases that pushed the score up.</li>
          <li><strong>Read the links.</strong> XGBoost scores each link from twenty features of the text of the link alone: its length, its symbols, an IP address in place of a name, extra subdomains, a shortener. The link is never opened.</li>
          <li><strong>Decide.</strong> The two scores are combined, half each. Above {t.malicious} the message is Malicious, above {t.suspicious} it is Suspicious, otherwise Safe.</li>
        </ol>
      </Section>

      <Section title="When something fails">
        <p>If a model is missing, fails, or takes longer than five seconds, the scan returns an error and no verdict. A failure is never shown as Safe.</p>
      </Section>

      <Section title="Why trained from scratch">
        <p>No pretrained weights, embeddings, tokenizers or hosted AI service are used anywhere. That was a rule of the project. It means every model can be explained, retrained and checked on this one laptop.</p>
        <p className="note">The {num(site.messages)} messages and {num(site.links)} links came from public datasets. The research page lists them, with what they cannot show.</p>
      </Section>

      <Section title="Where you see it">
        <ul>
          <li>The dashboard: scan a message, watch the live feed, read the log, test the models.</li>
          <li>The API: one call per message, with a key per organisation.</li>
          <li>The Chrome extension: select text, right-click, read the verdict in the side panel.</li>
        </ul>
        <p><Link href="/research" className="text-link">See how well it works</Link></p>
      </Section>
    </div>
  );
}
