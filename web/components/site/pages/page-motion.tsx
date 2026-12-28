"use client";

import { useEffect } from "react";
import { gsap, ScrollTrigger } from "@/components/site/gsap";

/**
 * All motion of the inner pages. The start state is only set here, so without scripts or with reduced
 * motion the page is complete and still.
 *   data-rise    comes up once when it enters
 *   data-grow    a bar that grows from its start once
 *   data-drift   a metal crop that moves a little slower than the page
 *   data-thread  a line whose dot follows the reader
 *   data-steps   a list whose sheets share one frame: the sheet of the step at the dot lies on top
 */
export function PageMotion() {
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const all = (name: string) => gsap.utils.toArray<HTMLElement>(`#main [data-${name}]`).filter((el) => !el.closest("details"));
      const below = (el: HTMLElement) => el.getBoundingClientRect().top > innerHeight * 0.92;

      const rising = all("rise").filter(below); // what is on screen already never blinks
      if (rising.length) gsap.set(rising, { opacity: 0, y: 28 });
      const show = (batch: Element[]) => gsap.to(batch, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.07, overwrite: true, clearProps: "opacity,transform" });
      if (rising.length) ScrollTrigger.batch(rising, { start: "top 92%", once: true, onEnter: show });

      const growing = all("grow").filter(below);
      if (growing.length) gsap.set(growing, { scaleX: 0 });
      if (growing.length) ScrollTrigger.batch(growing, { start: "top 94%", once: true, onEnter: (b) => gsap.to(b, { scaleX: 1, duration: 0.9, ease: "power3.out", stagger: 0.04 }) });

      all("drift").forEach((el) => {
        gsap.fromTo(el, { yPercent: 0 }, { yPercent: Number(el.dataset.drift) || 8, ease: "none", scrollTrigger: { trigger: el.parentElement, start: "top top", end: "bottom top", scrub: true } });
      });
      all("thread").forEach((line) => {
        gsap.fromTo(line.querySelector("[data-dot]"), { y: 0 }, { y: () => line.offsetHeight, ease: "none", scrollTrigger: { trigger: line, start: "top 45%", end: "bottom 45%", scrub: 0.4, invalidateOnRefresh: true } });
      });

      // A link to a place on the page, or the Tab key, must never land on something still hidden.
      const reveal = (e: Event) => {
        const held = (e.target as Element).closest?.("[data-rise]");
        if (held) show([held]);
      };
      // An opened <details> moves everything below it. The event does not bubble, so it is caught on the way down.
      const moved = () => ScrollTrigger.refresh();
      document.addEventListener("focusin", reveal);
      document.addEventListener("toggle", moved, true);
      return () => {
        document.removeEventListener("focusin", reveal);
        document.removeEventListener("toggle", moved, true);
      };
    });

    mm.add("(min-width: 900px) and (prefers-reduced-motion: no-preference)", () => {
      const steps = document.querySelector<HTMLElement>("#main [data-steps]");
      if (!steps) return;
      const items = [...steps.querySelectorAll<HTMLElement>(":scope > ol > li")];
      let now = 0;
      const show = (i: number) => {
        if (i === now) return;
        items.forEach((li) => delete li.dataset.was);
        items[now].dataset.was = "";
        delete items[now].dataset.now;
        items[i].dataset.now = "";
        now = i;
      };
      steps.dataset.live = "";
      items[0].dataset.now = "";
      items.slice(1).forEach((li, i) => ScrollTrigger.create({ trigger: li.querySelector("h3"), start: "top 55%", onEnter: () => show(i + 1), onLeaveBack: () => show(i) }));
      return () => {
        delete steps.dataset.live;
        items.forEach((li) => { delete li.dataset.now; delete li.dataset.was; });
      };
    });
    return () => mm.revert();
  }, []);
  return null;
}
