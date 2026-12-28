import type { Config } from "tailwindcss";

const color = (name: string) => `var(--${name})`;

// Names describe the job, not the hue. tokens.css gives each name its value in both worlds.
export default {
  content: ["./app/**/*.tsx", "./components/**/*.tsx", "./lib/**/*.ts"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      ground: color("ground"),
      sheet: color("surface"),
      ink: { DEFAULT: color("text"), 2: color("text-2") },
      accent: { DEFAULT: color("accent"), deep: color("accent-hover"), on: color("on-accent") },
      edge: color("border"),
      line: color("divider"),
      safe: { DEFAULT: color("safe"), tint: color("safe-tint") },
      suspicious: { DEFAULT: color("suspicious"), tint: color("suspicious-tint") },
      malicious: { DEFAULT: color("malicious"), tint: color("malicious-tint") },
    },
    fontFamily: {
      display: ["var(--font-display)", "sans-serif"],
      text: ["var(--font-text)", "sans-serif"],
      evidence: ["var(--font-evidence)", "monospace"],
    },
    fontSize: {
      caption: ["0.8125rem", "1.5"],
      small: ["0.9375rem", "1.5"],
      body: ["1.0625rem", "1.55"],
      lead: ["1.25rem", "1.45"],
      heading: ["1.625rem", "1.25"],
      title: ["2.25rem", "1.12"],
      hero: ["3.5rem", "1.05"],
      stamp: ["5.5rem", "1"],
    },
    borderRadius: { none: "0", sheet: "4px", control: "8px", full: "9999px" },
    boxShadow: { contact: "var(--shadow-contact)", lift: "var(--shadow-lift)" },
    transitionTimingFunction: { out: "var(--ease-out)", travel: "var(--ease-in-out)" },
    transitionDuration: { press: "var(--d-press)", hover: "var(--d-hover)", panel: "var(--d-panel)", reveal: "var(--d-reveal)", lamp: "var(--d-lamp)" },
  },
} satisfies Config;
