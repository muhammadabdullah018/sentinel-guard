# Public site design, version 3

For the public pages, sign-in and sign-up only. The operator dashboard follows `DESIGN.md` and is not changed by this file. It replaces the warm-paper version, which the team found generic.

## The idea

The Sentinel-Guard mark is a solid block with one slanted slot: one checked way in. Extruded, it is a machined aluminium profile. **On this site, the logo is a real metal object, and every message has to pass through its slot.** Nobody else can use this picture: it only works with our mark.

References from the client: the ALMN aluminium page (light grey, brushed metal entering from the top right, a thin rainbow edge, small geometric type, black line then grey line, one filled and one outlined button, a notched panel), the Sums Lab video (one orange dot and thread leads the reader through pinned scenes), causaprima.com and replay.ai (calm scale, white space). Learn from them, copy nothing.

## Colour

Silver and black. One accent.

| Token | Value | Use |
|---|---|---|
| `--site-white` | `#FFFFFF` | page and cards |
| `--site-silver-1` | `#F4F4F5` | alternate ground |
| `--site-silver-2` | `#E6E7E9` | hero ground, raised strips |
| `--site-silver-3` | `#C9CBCF` | borders of outlined buttons, metal shade |
| `--site-ink` | `#0C0D0E` | text, filled button |
| `--site-ink-2` | `#5C5F66` | second line of headings, body on white (6.4:1) |
| `--site-ink-3` | `#6B6E76` | small notes, on white or silver-1 only |
| `--site-signal` | `#FF4B12` | the dot, the thread, marks in a message, focus ring. Never small text and never a large area |
| `--site-signal-ink` | `#B83200` | the only orange allowed for text |

The rainbow appears only on the metal edge, from the material itself. No purple, no colour blobs, no glow, no glass cards. A soft vertical change between white and silver on a large ground is allowed, because the metal needs a studio to stand in.

## Type

- **Montserrat** (variable, self-hosted, OFL): the face in the client's picture. Headings, navigation, buttons, figures. Weight 500, never above 600. Tracking -0.02em at large sizes.
- **Hanken Grotesk** (variable, self-hosted, OFL) for paragraphs: open shapes, calmer than Montserrat in long text.
- Urdu and Arabic: Noto Naskh Arabic, self-hosted, only the needed subset, line height 1.9.
- Headings are two-tone: a black first line that says it, a grey second line that explains it. Hero `clamp(2rem, 3.4vw, 3.5rem)`, not a giant shout. Section titles `clamp(1.6rem, 2.6vw, 2.6rem)`. Text 17px, line height 1.6, at most 62 characters wide.
- No eyebrow labels, no 01/02/03, no capitals with wide tracking (the wordmark is the one exception), no icon in a tinted square.

## Shape

Square corners, like cut metal: 2px on buttons, 4px on panels. One signature shape: the **slanted cut** at the angle of the slot in the mark, used on the hero panel, image crops and page transitions. No shadows on things at rest.

## The 3D object

- Plain three.js, no React wrapper. Geometry from `MARK_PATH` (`components/site/mark.tsx`), extruded long, with a small bevel. No downloaded models or textures: brush lines are generated, and so is the studio light (`metal/studio.ts`), which is stored once as `public/metal/studio.webp` because filtering it in the browser froze the page.
- Material: `MeshPhysicalMaterial`, metalness 1, roughness about 0.6 with a brushed map, anisotropy along the length. The thin rainbow is drawn in the shader and shows mostly on the bevel.
- One scene, one canvas, fixed behind the story. Scroll moves the camera and the parts; text stays real HTML in front.
- Budget: 60 fps on a normal laptop, at least 30 on an Intel UHD 620. Render only when something changes, pixel ratio at most 1.5 (a slow chip moves the metal at 0.7 and redraws it at 1 when it stands still), no shadows maps larger than needed, stop when out of view or the tab is hidden.
- First paint does not wait for it: a still picture of the same scene (rendered from the scene, WebP, under 120 KB) is there at once, and the canvas fades in over it. The scene is built only after the opening has left. A reader who has already scrolled gets a hard cut instead of a fade.
- Fallback to the still pictures: no WebGL, reduced motion, data saver, or fewer than 4 processor threads.

## The home story

Each chapter changes something on every screen of scroll. The orange dot travels down the page on a thin thread and becomes: the full stop of the hero, the hidden mark in the message, the point where the message enters the slot, the marker on the steps, the verdict.

1. **Opening, 2 to 2.6 seconds, once per visit.** The outline of the mark is drawn, fills with metal and moves to its place in the hero. Skippable. Never blocks reading if scripts fail.
2. **Hero.** The profile enters huge from the top right, cropped. "Every scam has a tell." then in grey "Sentinel-Guard finds it, in messages and links, in four languages." Buttons: Open the dashboard, See how it works. A notched panel shows one true fact at a time.
3. **The message.** A real held-out phishing mail lies on a sheet. Its hidden characters light up.
4. **The slot.** The camera turns to face the slot and the sheet passes through it.
5. **Three checks.** The profile separates into three slices: language, words, links. Each opens with what it found in this very message. The two scores join.
6. **The verdict.** The slices close. The result panel shows the real scores and reasons from `lib/exhibits.json`.
7. **Four languages.** The same check on Urdu, Roman Urdu and Arabic samples, right to left where needed.
8. **If a check breaks, there is no verdict.** Three switches drive the metal: while all checks answer, the slot is open. Switch one off and it closes, and the panel says "No verdict". This is the promise that a failure is never "Safe".
9. **How well it works.** Real figures from the report, including a missed target if there is one.
10. **Three ways to use it.** Dashboard, Chrome extension, API: cards with close-up crops of the metal.
11. **Close.** The profile turns end-on and is the logo. One button.

## Pages

`/welcome`, `/how-it-works`, `/product` (dashboard, extension, API in detail), `/security`, `/research`, `/about`, `/privacy`, `/terms`, `/login`, `/signup`. Each inner page has its own crop of the metal and its own composition, not one template.

## Behaviour

- The bar slides up when reading down and returns on the first scroll up. It never hides while it has focus or the menu is open.
- Page changes: a short slanted wipe, at most 400 ms, never delaying the new page.
- Hover: the solid button stays black and the slot opens in it, the outlined button fills. Feedback under 200 ms.
- Motion uses transform and opacity only. GSAP with ScrollTrigger, tied to Lenis. `prefers-reduced-motion` gives a still, complete page.
- Everything works by keyboard. Focus ring: 2px signal with a 2px gap.

## Truth

This is a student project, not a company. No prices, customers, logos, quotes, awards or invented figures. "What we offer" means the dashboard, the extension, the API, and that it is free to try as a university project. Every number comes from `lib/site-data.ts`. Submitted links are shown defanged. Nothing on the site sends a typed message anywhere.
