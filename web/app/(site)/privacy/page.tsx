import type { Metadata } from "next";
import { PageHead, Section } from "@/components/site/page-parts";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Sentinel-Guard keeps, for how long, and what it never does.",
};

export default function Privacy() {
  return (
    <div className="page">
      <PageHead
        title="Privacy."
        lede="What this project keeps, for how long, and what it never does with it."
        meta="Last changed 28 December 2026."
      />

      <Section title="This website">
        <ul>
          <li>No analytics, no advertising and no tracking of any kind.</li>
          <li>The message check on the front page runs in your browser. What you type there is not sent anywhere.</li>
          <li>The site remembers, for this browser tab only, that you have seen the opening animation.</li>
        </ul>
      </Section>

      <Section title="When you scan a message">
        <p>A scan from the dashboard, the API or the Chrome extension stores, for your organisation only:</p>
        <ul>
          <li>the message text and its links, as you sent them;</li>
          <li>the scores, the verdict, the reasons and the model versions;</li>
          <li>a keyed hash of the sender&apos;s IP address, never the address itself.</li>
        </ul>
        <p>The message text is deleted automatically after 30 days. The scores and verdict remain, so the log and its counts stay correct.</p>
      </Section>

      <Section title="What never happens">
        <ul>
          <li>Links you submit are never opened, looked up or previewed.</li>
          <li>Messages are never sent to an outside AI service. Every model runs on our own server.</li>
          <li>Messages are never written to the server logs.</li>
          <li>Scans are never used to retrain the models.</li>
        </ul>
      </Section>

      <Section title="Accounts">
        <p>Operators sign in with an email address and a password, handled by Supabase Auth. Signing in sets a session cookie that is needed for the dashboard to work. Each organisation can only see its own scans.</p>
      </Section>

      <Section title="Questions">
        <p>This is a student project at Air University, Islamabad. Questions about your data go to the project team through the university.</p>
      </Section>
    </div>
  );
}
