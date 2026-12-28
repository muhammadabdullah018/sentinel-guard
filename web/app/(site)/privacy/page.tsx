import type { Metadata } from "next";
import Link from "next/link";
import { Document, Page, Table, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Sentinel-Guard keeps about you and your scans, where it is stored, for how long, and how to have it deleted.",
};

const REPOSITORY = "https://github.com/muhammadabdullah018/sentinel-guard";

export default function Privacy() {
  return (
    <Page href="/privacy" className="pg-legal pg-privacy">
      <header className="pg-privacy-hero">
        <div className="site-wrap">
          <Title as="h1" grey="And no more than that.">We keep what a scan needs.</Title>
          <p className="pg-lede">This page is the privacy notice of Sentinel-Guard, a student project at Air University, Islamabad. Last changed on <time dateTime="2026-12-29">29 December 2026</time>.</p>
        </div>
        <Crop view="corner" className="pg-privacy-metal" priority sizes="(max-width: 767px) 100vw, 40vw" />
      </header>

      <Document
        intro={
          <div className="pg-doc-glance">
            <Table
              caption="What is kept, and for how long"
              head={["What", "How long"]}
              rows={[
                ["The text, links and reasons of a scan", "30 days, then wiped"],
                ["The scores, verdict, language and hash of a scan", "Until the project deletes them"],
                ["Your account: email, and name and picture address from GitHub", "Until you ask us to delete it"],
                ["The session cookie", "Until you sign out or it expires"],
                ["What you type on the public pages", "Not sent, not kept"],
              ]}
            />
          </div>
        }
        sections={[
          { id: "who", title: "Who is responsible", body: <><p>The project team: Muhammad Abdullah Mushtaq and Hammas Javed, students at Air University, Islamabad. We are not a company, and we earn nothing with your data.</p></> },
          { id: "visit", title: "When you visit this website", body: <><p>There are no analytics, no advertising and no tracking. Fonts and pictures come from this website itself, not from another company.</p><p>The message check on the home page runs in your browser. What you type there is not sent anywhere.</p><p>Your browser remembers that you have seen the opening animation. This note is not a cookie, it stays in this browser tab, and it goes when you close the tab.</p></> },
          {
            id: "account", title: "When you create an account",
            body: (
              <>
                <p>You can use an email address and a password, or GitHub. Supabase Auth handles both.</p>
                <ul>
                  <li><strong>With email:</strong> Supabase stores your address and a protected form of your password. We cannot read the password.</li>
                  <li><strong>With GitHub:</strong> GitHub passes your name, your user name, your email address and the address of your profile picture to Supabase. We do not get your GitHub password, and we do not ask for access to your repositories.</li>
                </ul>
                <p>Supabase also keeps when an account was made and last used. The team sees this list, because each account has to be approved by a person.</p>
              </>
            ),
          },
          { id: "cookies", title: "Cookies", body: <><p>Signing in sets session cookies. They keep you signed in and are needed for the dashboard. A sign-in with GitHub or by email link also sets a short-lived cookie that protects this step.</p><p>If you only read the public pages, no cookie is set. That is why there is no cookie banner.</p></> },
          {
            id: "scans", title: "When you scan a message",
            body: (
              <>
                <p>A scan from the dashboard, the API or the Chrome extension stores this for your organisation:</p>
                <ul>
                  <li>the message and its links, as you sent them</li>
                  <li>a hash of the message, which is a fingerprint and not the text</li>
                  <li>the scores, the verdict, the language, the phrases that raised the score, and the model versions</li>
                  <li>the time, and a keyed hash of the IP address that sent it, never the address itself</li>
                </ul>
                <p><strong>After 30 days a daily job wipes the text, its links and the reasons.</strong> The reasons are short pieces of the message, so they go with it. The rest stays, so that the counts in the log remain correct.</p>
                <p>Mail Guard runs only on the team’s own computer. For each mail it checks it also stores the sender, the subject and what was done with the mail. The sender and the subject are wiped after 30 days too.</p>
                <p>People with access to the same organisation can read its scans. The project team can reach the database to run and repair it.</p>
              </>
            ),
          },
          {
            id: "never", title: "What we never do",
            body: <ul><li>We never open, look up or preview a link you send.</li><li>We never send a message to an outside AI service. The models run on the server of the project.</li><li>We never write a message or a key to the logs.</li><li>We never use your scans to train the models.</li><li>We never sell data or give it to advertisers.</li></ul>,
          },
          {
            id: "where", title: "Where the data is",
            body: (
              <>
                <p>On our laptop, everything stays on the laptop. When the project is online, three providers run parts of it:</p>
                <Table
                  caption="Providers used when the project is online"
                  head={["Provider", "What it does", "What passes through it"]}
                  rows={[
                    ["Vercel", "Shows the website and the dashboard", "Your requests, and messages on their way to a scan"],
                    ["Render", "Runs the scoring service", "The messages while they are scanned"],
                    ["Supabase", "Database and sign-in", "Accounts and stored scans"],
                  ]}
                />
                <p>These companies can keep technical logs of their own, for example IP addresses, and their servers can be outside Pakistan. Their own privacy notices apply to that.</p>
              </>
            ),
          },
          {
            id: "protect", title: "How it is protected",
            body: <><p>Connections to the hosted service are encrypted. The database lets an organisation see only its own rows. API keys are stored as a hash and as an encrypted copy. The <Link className="link" href="/security">security page</Link> has the details and the known gaps.</p><p>No system is perfectly safe. Please remove passwords, card numbers and names from a message before you scan it.</p></>,
          },
          {
            id: "rights", title: "What you can ask for",
            body: <><p>You can ask what is stored about you, ask us to correct it, or ask us to delete your account and your scans. We will do this as fast as two students can.</p><p>Write to us through the <a className="link" href={REPOSITORY} rel="noreferrer">project repository on GitHub</a>. An issue there is public, so only say that you have a request about your data. Do not write private details in it.</p></>,
          },
          { id: "changes", title: "Changes", body: <p>If we change what is stored, we change this page and its date. Older versions can be read in the history of the repository.</p> },
        ]}
      />
    </Page>
  );
}
