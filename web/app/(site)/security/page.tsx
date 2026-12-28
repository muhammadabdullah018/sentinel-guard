import type { Metadata } from "next";
import Link from "next/link";
import { Page, Table, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";
import { Breakable, linkOf } from "@/components/site/pages/fragments";
import { withLink } from "@/components/site/pages/data";

export const metadata: Metadata = {
  title: "Security",
  description: "How Sentinel-Guard handles hostile messages, links, keys and accounts, the limits of the service, and what is not covered.",
};

export default function Security() {
  // The link of the sample mail, cut into the three parts a person should look at.
  const [, scheme, host, rest] = /^(\w+:\/\/)?([^/?#]*)(.*)$/s.exec(linkOf(withLink))!;
  return (
    <Page href="/security" className="pg-security">
      <header className="pg-security-hero">
        <Crop view="face" className="pg-security-metal" priority sizes="(max-width: 767px) 100vw, 62vw" />
        <div className="site-wrap">
          <div>
            <Title as="h1" grey="Nothing that is sent in gets opened, run or trusted.">Every message is treated as hostile.</Title>
            <p className="pg-lede">A phishing checker is sent phishing all day. So we built it as if every sender were an attacker.</p>
          </div>
        </div>
      </header>

      <section className="site-wrap pg-s-link">
        <Title grey="No visit, no lookup, no redirect, no preview, anywhere in the system.">A link is read as text.</Title>
        <figure data-rise="">
          <p className="pg-anatomy" dir="ltr"><span>{scheme}</span><span>{host}</span><span><Breakable link={rest} /></span></p>
          <figcaption>
            <dl>
              <div><dt>{scheme}</dt><dd>Written with xx, so no program turns it into a link.</dd></div>
              <div><dt>{host}</dt><dd>The dots stand in brackets. It cannot be clicked, and a copy of it does not work.</dd></div>
              <div><dt>{rest}</dt><dd>Scored as characters, like everything before it. We never ask this address for anything.</dd></div>
            </dl>
          </figcaption>
        </figure>
        <p data-rise="">The message gets the same care. It is shown as plain text, never as a web page, so code inside it stays letters. Characters without width are removed before scoring. The Evasion Lab in the dashboard makes them visible.</p>
      </section>

      <section className="pg-s-gates">
        <div className="site-wrap pg-s-gates-grid">
          <div className="pg-s-gates-head">
            <Title grey="They run in this order. The first one that fails ends the request.">Checks before a verdict.</Title>
            <p data-rise="">An error names the problem in plain words. It never repeats your message or your key, and it never shows how the server is built.</p>
          </div>
          <ol className="pg-gates">
            {[
              ["Is it small enough?", "At most 256 KB, and it must arrive within 15 seconds."],
              ["Is it plain JSON?", "No files, no images, no compressed content."],
              ["Has this caller guessed too often?", "After 20 wrong keys in a minute, the next try has to wait."],
              ["Is the key real?", "A replaced key stops working at once."],
              ["Is the key within its limit?", "60 scans a minute for each key."],
              ["Is the message within its limits?", "1 to 50,000 characters. A separate list of links can have at most 20 entries of 2,048 characters. Of the links inside the message, the first 20 are read."],
              ["Is there a free place?", "One server scans two messages at once. Others wait up to ten seconds, then get a clear error."],
              ["Did every model answer?", "Each has five seconds. If one is missing, slow or broken, there is no verdict."],
              ["Is the result stored?", "A verdict that is not in the log is never given."],
            ].map(([q, a]) => <li key={q} data-rise=""><h3>{q}</h3><p>{a}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="site-wrap pg-s-access">
        <Title grey="Making an account and getting access are two different steps.">Who gets in.</Title>
        <div className="pg-s-columns">
          <div data-rise="">
            <h3>Accounts</h3>
            <p>Anyone can create an account with an email address or with GitHub. A new account sees nothing. The team has to approve it and connect it to an organisation first.</p>
            <p>Sign-in is handled by Supabase Auth. Your password goes on to it and is never stored by us.</p>
          </div>
          <div data-rise="">
            <h3>Rows</h3>
            <p>Each organisation sees only its own scans. The database itself enforces this for every row, so a mistake in the website cannot open the log of someone else.</p>
            <p>The running service uses its own limited database role. It never uses the owner key.</p>
          </div>
          <div data-rise="">
            <h3>Keys</h3>
            <p>An organisation has one active API key. To check it we store only a hash. A second, encrypted copy lets an operator show the key again.</p>
            <p>The browser gets the key only when an operator asks to see it.</p>
          </div>
        </div>
      </section>

      <section className="pg-s-hosted">
        <div className="site-wrap pg-s-hosted-grid">
          <Title grey="The same rules hold on our laptop and on a server.">When it runs online.</Title>
          <ul data-rise="">
            <li><strong>Encrypted on the way.</strong> The hosted website and service use HTTPS. The service refuses to talk to a remote database without TLS.</li>
            <li><strong>Only our own scripts.</strong> Every page has a content security policy with a new one-time code for each request.</li>
            <li><strong>No frames.</strong> Other websites cannot show our pages inside theirs.</li>
            <li><strong>Quiet logs.</strong> The security log keeps the time, the reason, the endpoint and a keyed hash of the IP address. It never keeps a message or a key.</li>
            <li><strong>Checked models.</strong> Each model file must match its SHA-256 hash before it is loaded. A changed file is refused.</li>
          </ul>
        </div>
      </section>

      <section className="site-wrap pg-s-open">
        <Title grey="You should know these before you rely on it.">What is not covered.</Title>
        <Table
          caption="Known gaps"
          head={["Gap", "What it means"]}
          rows={[
            ["The page behind a link", "We never open it, so we cannot tell you what it shows. A harmless looking link can still lead to a bad page."],
            ["The sender", "A scan reads only the text and the links, not the address or the headers of a mail. Only Mail Guard, which runs on our own computer, looks at them."],
            ["Pictures and files", "Text inside a picture, a QR code or an attachment is not read."],
            ["Clever wording", <>The models are wrong sometimes, and some tricks still work. <Link className="link" href="/research">The research page</Link> says how often.</>],
            ["Limits after a restart", "The counts for rate limits live in the memory of one server. A restart sets them to zero."],
            ["A sign-out", "It can take up to 30 seconds until the scoring service notices it."],
            ["The identity of the database server", "The connection is always encrypted. Checking the certificate of the database as well needs an extra setting."],
            ["An outside review", "No independent security audit has been made. This is a student project."],
          ]}
        />
        <p data-rise="">Found a problem? Please report it on <a className="link" href="https://github.com/muhammadabdullah018/sentinel-guard" rel="noreferrer">GitHub</a>, without real messages, keys or personal data.</p>
      </section>
    </Page>
  );
}
