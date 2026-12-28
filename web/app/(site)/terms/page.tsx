import type { Metadata } from "next";
import { PageHead, Section } from "@/components/site/page-parts";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using Sentinel-Guard, a university project.",
};

export default function Terms() {
  return (
    <div className="page">
      <PageHead
        title="Terms."
        lede="Sentinel-Guard is a final-year university project. Using it means accepting these terms."
        meta="Last changed 28 December 2026."
      />

      <Section title="What it is for">
        <p>It helps an operator judge whether a message or a link is phishing. It is built for study, demonstration and evaluation at Air University, Islamabad.</p>
      </Section>

      <Section title="A verdict is advice">
        <p>The models are wrong sometimes, in both directions. A Safe verdict does not prove a message is safe, and a Malicious verdict does not prove it is a scam. Do not rely on it alone for a decision that matters. The research page shows how often it is wrong.</p>
      </Section>

      <Section title="What you may send">
        <ul>
          <li>Only messages you are allowed to share with this project.</li>
          <li>No passwords, card numbers or other secrets: remove them first.</li>
          <li>No attempts to break, overload or get around the limits of the service.</li>
        </ul>
      </Section>

      <Section title="No warranty">
        <p>The service is offered as it is, with no promise that it will be available, complete or correct. The team and the university are not liable for loss caused by using it.</p>
      </Section>

      <Section title="Changes">
        <p>These terms may change as the project develops. The date at the top shows the last change.</p>
      </Section>
    </div>
  );
}
