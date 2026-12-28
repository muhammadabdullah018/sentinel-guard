import type { Metadata } from "next";
import Link from "next/link";
import { Page, Title } from "@/components/site/page-parts";
import { Crop } from "@/components/site/pages/crop";
import { samples } from "@/components/site/pages/data";
import { script } from "@/lib/format";
import { siteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "About",
  description: "Sentinel-Guard is a final-year project of two students of Artificial Intelligence at Air University, Islamabad.",
};

export default function About() {
  const missing = siteData().evaluation?.real_roman_urdu.n === 0;
  return (
    <Page href="/about" className="pg-about">
      <header className="pg-about-hero">
        <Crop view="slot" className="pg-about-metal" priority drift={4} sizes="(max-width: 899px) 115vw, 70vw" />
        <div className="site-wrap">
          <Title as="h1" grey="Every model is trained by us, from zero.">Two students, one rule.</Title>
          <p className="pg-lede">Sentinel-Guard is our final-year project for the BS in Artificial Intelligence at Air University, Islamabad.</p>
        </div>
      </header>

      <section className="site-wrap pg-team" aria-labelledby="team">
        <h2 id="team" className="visually-hidden">The team</h2>
        <ul>
          <li data-rise=""><h3>Muhammad Abdullah Mushtaq</h3><p>Student, registration 231154</p></li>
          <li data-rise=""><h3>Hammas Javed</h3><p>Student, registration 231150</p></li>
          <li data-rise=""><h3>Ms. Umme Sadima</h3><p>Supervisor</p></li>
        </ul>
      </section>

      <section className="pg-why">
        <div className="site-wrap pg-why-grid">
          <div>
            <Title grey="It comes in Urdu, in Roman Urdu typed on a phone, and in Arabic.">Phishing in Pakistan is not only in English.</Title>
            <div data-rise="">
              <p>We wanted a checker that reads all four, shows its reasons, and runs on hardware we control.</p>
              <p>We also wanted to understand it to the bottom. With a borrowed model we could only have said that it works. With our own we can say why, and where it does not.</p>
            </div>
          </div>
          <ul className="pg-voices" data-rise="" aria-label="The same kind of message in four languages">
            {samples.map((m) => <li key={m.language}><span>{m.name}</span><p {...script(m.language)}>{m.message.split(/\s+/).slice(0, 9).join(" ")} …</p></li>)}
          </ul>
        </div>
      </section>

      <section className="site-wrap pg-mark">
        <Title grey="One solid block with one slanted slot: one checked way in.">The mark is a gate.</Title>
        <div data-rise=""><p>Everything that wants to pass has to go through the slot. That is all the product does. On this site the mark is drawn as a piece of machined metal, and every picture of metal is a part of it.</p></div>
      </section>

      <section className="pg-not">
        <div className="site-wrap pg-not-grid">
          <Title grey="So nobody expects the wrong thing.">What it is not.</Title>
          <dl data-rise="">
            <div><dt>Not a company</dt><dd>It is a university project, built and tested on one laptop. There is nothing to buy.</dd></div>
            <div><dt>Not a guarantee</dt><dd>It is wrong sometimes. The <Link className="link" href="/research">research page</Link> says how often, and in which direction.</dd></div>
            <div><dt>Not built on the model of someone else</dt><dd>No pretrained weights and no outside AI service are used for a verdict.</dd></div>
            <div><dt>Not finished</dt><dd>It has not been tried with real users{missing && ", and real Roman Urdu messages are still missing"}.</dd></div>
          </dl>
          <p data-rise=""><a className="btn btn-line" href="https://github.com/muhammadabdullah018/sentinel-guard" rel="noreferrer">See the project on GitHub</a></p>
        </div>
      </section>
    </Page>
  );
}
