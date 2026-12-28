import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, Section } from "@/components/site/page-parts";

export const metadata: Metadata = {
  title: "About",
  description: "Sentinel-Guard is a final-year project of BS Artificial Intelligence at Air University, Islamabad.",
};

export default function About() {
  return (
    <div className="page">
      <PageHead
        title="Two students, one rule."
        lede="Sentinel-Guard is our final-year project for the BS in Artificial Intelligence at Air University, Islamabad. The rule: every model is trained by us, from scratch."
      />

      <Section title="The team">
        <div className="people">
          <article className="person">
            <h3>Muhammad Abdullah Mushtaq</h3>
            <p>Student, BS Artificial Intelligence. Registration 231154.</p>
          </article>
          <article className="person">
            <h3>Hammas Javed</h3>
            <p>Student, BS Artificial Intelligence. Registration 231150.</p>
          </article>
          <article className="person">
            <h3>Ms. Umme Sadima</h3>
            <p>Supervisor, Air University, Islamabad.</p>
          </article>
        </div>
      </Section>

      <Section title="Why we built it">
        <p>Phishing in Pakistan does not arrive only in English. It comes in Urdu, in Roman Urdu typed on a phone, and in Arabic.</p>
        <p>We wanted a checker that reads all four, shows its reasons, and runs on hardware we control.</p>
      </Section>

      <Section title="What it is not">
        <ul>
          <li>Not a commercial product. It is a university project, built and tested on one laptop.</li>
          <li>Not a guarantee. It is wrong sometimes, and the research page says how often.</li>
          <li>Not built on anyone else&apos;s model. No pretrained weights or AI service are used.</li>
        </ul>
        <p><Link href="/research" className="text-link">Read the results</Link></p>
      </Section>
    </div>
  );
}
