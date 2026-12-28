import type { Metadata } from "next";
import { PageHead, Section } from "@/components/site/page-parts";

export const metadata: Metadata = {
  title: "Security",
  description: "How Sentinel-Guard treats every submitted message as hostile, and what it does when something goes wrong.",
};

export default function Security() {
  return (
    <div className="page">
      <PageHead
        title="Every message is treated as hostile."
        lede="A phishing checker is sent phishing all day. So nothing a user submits is opened, run or trusted."
      />

      <Section title="Links are never opened">
        <p>No lookup, no visit, no redirect, no preview, anywhere in the system. A link is scored from its text alone. On screen it is shown defanged, as <code>hxxps://example[.]com</code>, and it cannot be clicked.</p>
      </Section>

      <Section title="Text stays text">
        <p>Only plain text is accepted. A message is shown exactly as written, never rendered as HTML. Hidden characters and borrowed letters are marked so you can see them.</p>
      </Section>

      <Section title="Failure means no verdict">
        <p>A missing, failing or slow model gives an error, never a guess. Five seconds is the limit for each part of a scan.</p>
      </Section>

      <Section title="Keys and accounts">
        <ul>
          <li>Each organisation has one API key. It is stored hashed for checking and encrypted for the one time an operator chooses to reveal it.</li>
          <li>Operators sign in with Supabase Auth. Each organisation only ever sees its own rows, enforced in the database by row level security.</li>
          <li>The running app never uses the database owner key.</li>
        </ul>
      </Section>

      <Section title="Limits and logs">
        <ul>
          <li>Requests are rate limited, and repeated failed sign-ins are slowed down.</li>
          <li>The caller&apos;s IP address is kept only as a keyed hash.</li>
          <li>Error logs record the time, the reason and the endpoint, never the message or a key.</li>
          <li>Every page is sent with a content security policy that allows only this site&apos;s own scripts.</li>
        </ul>
        <p className="note">Rate limits live in the memory of one server process. That suits this project and would need a shared store at larger scale.</p>
      </Section>

      <Section title="The models themselves">
        <p>Model files are checked against their SHA-256 hashes before they load, and the text model is loaded as plain weights only. A changed file is refused.</p>
      </Section>
    </div>
  );
}
