# Design: Forensic desk

> **Changed on 2026-12-29, at the user's request.** The dashboard looked like a template. It now follows the public website: neutral light ground, ink for the chrome and the main button, thin edges in place of shadows, one text face, smaller titles, a grouped light sidebar, and blue only for data and focus. The Live Dashboard is light as well. Night is kept for the alarm and the UV lamp. Where this file still names the old colours or sizes, `web/app/tokens.css` is right.

The locked design system for the dashboard and the extension. If a design skill suggests another palette, font or theme, this file wins. Behaviour is in `SPEC.md`.

## The idea

**Every message is an exhibit on an examiner's desk.** You put it down, the lamp comes on, and the evidence shows itself.

**Signature: the UV lamp.** Forensic examiners switch off the room light and use ultraviolet to see what is hidden. In Evasion Lab the page goes dark, and the tricks an attacker hid (invisible characters, look-alike letters) glow blue on the message. This is the one spectacular moment. Everything else stays calm so it stands out.

Two worlds:

| World | Where | Feel |
|---|---|---|
| **Lit desk** (light) | Threat Scan, Audit Log, System Config, most of Model Lab | Cool grey desk, white sheets, ink |
| **Night** (dark) | Sidebar, Live Dashboard, Malicious overlay, Evasion Lab | Blue-black room, glowing marks |

This joins the two directions the user liked: the exhibit desk and the night-watch feed.

## What carries over from the team's earlier projects

Read on 2026-12-28 from the Zenoa Autoparts, Trust Tech, Social Zenoa, Silent SOS and portfolio projects. Take the habits, never copy their brand, code or colours as they are.

- One strong idea per product, not a collection of effects.
- Raw colours live in one token file. Components never use a raw hex value.
- Confident blues with ink text, and one accent.
- `cubic-bezier(0.16, 1, 0.3, 1)` as the main ease.
- Lenis with a low lerp (0.085 to 0.09), off for reduced motion.
- Buttons lift 1 px on hover and shrink slightly on press.
- Dashboards stay calm: "classy means order, spacing and consistency".

## Colour

Contrast was measured on 2026-12-28. The lowest text pair is 5.39:1.

### Lit desk

| Token | Hex | Use | Contrast on desk / sheet |
|---|---|---|---|
| `--desk` | `#E6EAEE` | Page background | |
| `--sheet` | `#FBFCFC` | Exhibits, tables, forms | |
| `--ink` | `#10162B` | Main text | 14.82 / 17.44 |
| `--ink-2` | `#4A5268` | Secondary text | 6.44 / 7.57 |
| `--luminol` | `#2340E0` | The only accent: primary button, active item, links, focus | 6.03 / 7.09 |
| `--luminol-deep` | `#1A30B0` | Accent hover | 8.30 / 9.76 |
| `--edge` | `#7B859C` | Input borders | 3.06 / 3.60 |
| `--hairline` | `#CBD2DA` | Decorative dividers only | |

### Night

| Token | Hex | Use | Contrast on night / raised |
|---|---|---|---|
| `--night` | `#0B1026` | Background | |
| `--night-2` | `#151C3D` | Raised surface | |
| `--night-text` | `#EEF2FF` | Main text | 16.82 / 14.84 |
| `--night-text-2` | `#A9B4D6` | Secondary text | 9.12 / 8.05 |
| `--glow` | `#7FD8FF` | UV marks, focus, live indicator | 11.80 / 10.41 |
| `--night-edge` | `#66719A` | Borders | 3.94 / 3.47 |

### Verdicts

Used for verdicts only, always beside the written word (NFR-19).

| Verdict | Lit desk | Tint behind it | Night |
|---|---|---|---|
| Safe | `#0F6B4A` | `#DDF1E8` | `#4FD6A0` |
| Suspicious | `#8A4B00` | `#FBEBD0` | `#FFB84D` |
| Malicious | `#B5122B` | `#FBE1E4` | `#FF7A86` |

The accent is blue on purpose: yellow, green or red would be mistaken for a verdict.

## Type

| Role | Face | Notes |
|---|---|---|
| Display | Archivo Variable, width about 115%, weight 700 | Screen titles, verdict stamp. Tight tracking, sentence case |
| Text | Atkinson Hyperlegible Next | Made for readability, which suits non-expert operators |
| Evidence | JetBrains Mono | Scores, URLs, times, exhibit numbers. Tabular figures |
| Urdu | Noto Nastaliq Urdu | Needs line height about 2.2, or letters are clipped |
| Arabic | Noto Naskh Arabic | Line height about 1.8 |

Load with `next/font`. If a face is not available there, self-host the file. Never load from another site at run time (CSP).

Scale: 13, 15, 17 (body), 20, 26, 36, 56, and 88 for the verdict stamp. Reading width at most 65 characters.

## Space and shape

- 4 px base: 4, 8, 12, 16, 24, 32, 48, 72, 112.
- Sheets 4 px radius, controls 8 px, nothing pill-shaped. Paper has corners.
- Shadow is contact shadow: small and close, as paper on a desk. It grows slightly on lift.
- Sidebar 248 px, 72 px collapsed below 1024 px.

## Layout of each screen

- **Threat Scan:** the message sheet fills the left two thirds. The examiner's column on the right holds verdict, scores, language and reasons. After a scan, the typed message becomes the exhibit with its marks. It does not appear as a second copy.
- **Live Dashboard:** a full-height log with time in a narrow column, then verdict, language, preview and scores. Four metrics in one ruled strip, not four cards.
- **Audit Log:** a real table with a sticky header. The detail pane slides in beside it.
- **System Config:** one column of plain sentences with controls inside them, for example "Call it Malicious above 0.62".
- **Model Lab:** a long page told in chapters, and the place where smooth scroll matters: Data, Training, Which model won, Results by language, Where it fails, Evasion Lab.

## Motion

| Token | Value | Use |
|---|---|---|
| `--d-press` | 140 ms | Press |
| `--d-hover` | 200 ms | Hover |
| `--d-panel` | 280 ms | Panels, popovers |
| `--d-reveal` | 700 ms | Exhibit reveals |
| `--d-lamp` | 900 ms | UV lamp |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Things arriving |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Things travelling |
| `--ease-stamp` | `cubic-bezier(0.34, 1.36, 0.64, 1)` | The stamp only |

Key moments:
1. **Scan:** a thin light passes over the sheet while waiting. It loops only as long as the request takes.
2. **Verdict stamp:** lands from scale 1.35 to 1 with a small rotation, once, 260 ms. The sheet dips 2 px.
3. **Evidence marks:** only the phrases or links that raised the score are underlined. The underlines draw left to right, or right to left for Urdu and Arabic, 80 ms apart.
4. **Live feed:** a new row opens its space and slides in. A Malicious row pulses once.
5. **UV lamp:** light sweeps from the switch, the page turns night, hidden characters glow.
6. **Model Lab:** bars and curves draw as their chapter arrives, once.

Hover:
- **Exhibit or table row:** lifts 2 px, shadow grows, the exhibit tag slides out 6 px.
- **Primary button:** lifts 1 px, arrow moves 3 px. Press scales to 0.97.
- **Sidebar item:** the marker slides to it as one shared element.
- **Score bar:** shows the exact value and what it means.
- **Evidence word:** its reason lights up in the list, and the other way round.

Everything hover reveals must also appear on keyboard focus. Animations can be interrupted, and use transform and opacity only.

**Reduced motion:** no Lenis, no travel, no sweep. Final states appear with a short fade.

## Smooth scroll: Lenis

Use `lenis` 1.3.x (1.3.32 was current on 2026-12-28) with its React wrapper. The team's own sites use the same library.

```tsx
'use client';
import 'lenis/dist/lenis.css';
import { ReactLenis } from 'lenis/react';
import { useReducedMotion } from 'framer-motion';

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  if (useReducedMotion()) return <>{children}</>;
  return (
    <ReactLenis root options={{ autoRaf: true, lerp: 0.09, wheelMultiplier: 0.9, syncTouch: false }}>
      {children}
    </ReactLenis>
  );
}
```

This is a starting point: check it against the installed version. Make sure the reduced-motion switch does not remount the page or cause a hydration warning.

Rules:
- **One instance** for the whole app. The window scrolls, not an inner wrapper.
- Tune `lerp` between 0.08 and 0.12 by feel. The page must stop soon after the hand stops. Soft, never slippery.
- **Inner scroll areas** (live feed, detail pane, textareas, dialogs) get `data-lenis-prevent`, or the wheel will not work inside them.
- **Stop Lenis** while the Malicious overlay or a dialog is open, and start it again on close.
- **On route change**, jump to the top immediately.
- Chapter links in Model Lab use `lenis.scrollTo` with an offset, and still work as normal anchors without Lenis.
- Scroll-linked effects use Framer Motion `useScroll`. It follows native scroll, so GSAP is not needed.
- Touch screens keep native scrolling. Keyboard, Page Down, Home, End and find-in-page must work.

## Avoid

Purple gradients, glass blur, neon hacker green, matrix rain, padlock and shield pictures, gradient text, rows of identical cards, emoji as icons, badges above every heading, fake terminal text, numbers that were not measured, effects on every element.

## Words

Short, sentence case, plain English. Buttons use a verb: "Start scan", "Download CSV", "Replace key". The SRS names "Initiate Scan", "NLP Threat Score" and "URL Risk Score" are kept exactly.

## Final check

- [ ] Looks like Sentinel-Guard with the logo covered, not like a dashboard template
- [ ] Verdict readable from the back of a room on a projector
- [ ] Urdu and Arabic letters are not clipped, and lines run right to left
- [ ] Scrolling feels smooth, and every inner scroll area still works
- [ ] Reduced motion, keyboard and 768 / 1280 / 1920 px checked
- [ ] Colours come from tokens only
