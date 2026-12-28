import type { Metadata } from "next";
import Link from "next/link";
import { Document, Page, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using Sentinel-Guard, a university project that is free to try.",
};

export default function Terms() {
  return (
    <Page href="/terms" className="pg-legal pg-terms">
      <header className="pg-terms-hero">
        <div className="site-wrap">
          <Title as="h1" grey="By using Sentinel-Guard you accept these terms.">Free to try, at your own judgement.</Title>
          <p className="pg-lede">They are short on purpose. Last changed on <time dateTime="2026-12-29">29 December 2026</time>.</p>
        </div>
        <Crop view="edge" className="pg-terms-metal" priority sizes="95vw" />
      </header>

      <Document
        sections={[
          { id: "what", title: "What this is", body: <p>Sentinel-Guard is a final-year project of two students at Air University, Islamabad. It scores the text and the links of a message for signs of phishing. It was made for study, demonstration and evaluation. It is not a commercial product, and it costs nothing.</p> },
          { id: "advice", title: "A verdict is advice", body: <><p>The models are wrong sometimes, in both directions. Safe does not prove that a message is safe. Malicious does not prove that it is a scam, or that its sender did something wrong.</p><p>Do not make an important decision from a verdict alone. The <Link className="link" href="/research">research page</Link> shows how often the models were wrong in our test.</p></> },
          { id: "account", title: "Your account", body: <><p>Anyone can create an account. It gives access only after the team has approved it. We can refuse or close an account, for example if it is misused or when the project ends.</p><p>Keep your password and your API key to yourself. What happens with your key counts as done by you. If someone else has seen it, replace it in System Config. The old key stops working at once.</p></> },
          {
            id: "send", title: "What you may send",
            body: <ul><li>Send only messages that you are allowed to share.</li><li>Remove passwords, card numbers and other secrets first. Remove names if you can.</li><li>Do not use the service to improve a scam, for example by testing wording until it passes.</li><li>Do not try to break in, overload the service or get around its limits. If you find a weakness, tell us and do not use it.</li></ul>,
          },
          { id: "limits", title: "Limits of the service", body: <p>A key can make 60 scans a minute. A message can have 50,000 characters, and the first 20 links inside it are read. A separate list of links can have 20 entries. We can change these limits. A free host can fall asleep when nobody uses it, so the first scan after a break can be slow.</p> },
          { id: "data", title: "Your messages", body: <p>Your messages stay yours. We store and score them only to give you the service, and wipe their text after 30 days. We do not train on them. The <Link className="link" href="/privacy">privacy page</Link> describes this in full.</p> },
          { id: "promise", title: "No promise", body: <><p>We offer the service as it is. We do not promise that it is always reachable, complete or correct, or that it will stay online.</p><p>As far as the law allows, the team and the university are not responsible for loss that comes from using it.</p></> },
          { id: "source", title: "Code and data", body: <p>The project is on <a className="link" href="https://github.com/muhammadabdullah018/sentinel-guard" rel="noreferrer">GitHub</a>. The public datasets we trained on have licences of their own. The <Link className="link" href="/research">research page</Link> lists them.</p> },
          { id: "changes", title: "Changes and questions", body: <p>These terms can change while the project develops. The date at the top is the date of the last change. For questions, open an issue in the <a className="link" href="https://github.com/muhammadabdullah018/sentinel-guard" rel="noreferrer">project repository</a>. Issues are public, so leave out private details.</p> },
        ]}
      />
    </Page>
  );
}
