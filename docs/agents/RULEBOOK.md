# Rulebook

Read this before editing the site. The rules are the values and patterns that already show up most often. Anything new reuses a component, a token, or one of those values. If nothing on the site fits, stop. Johann designs it. Agents do not improvise new styles.

`npm run check:design` locks this file. The line-by-line exceptions are `docs/agents/known-drift.json`. The component map is `docs/agents/COMPONENTS.md`.

## Typography

Whole pixels only. Sizes live in `src/styles/type.css`. `src/lib/type-scale.ts` mirrors them for the few inline styles in the Keystatic tools.

| Token | Value | Where it shows up |
| --- | --- | --- |
| `--text` / `--lh` | 23px / 29px | Body, titles, captions, footer, menus. This is the size the public pages use. |
| `--text-lead` / `--lh-lead` | 28px / 35px | Gallery scrub numbers. Below 760 they alias `--text` / `--lh`. |
| `--text-ui` / `--lh-ui` | 16px / 22px | Admin and utility UI. |
| `--text-meta` / `--lh-meta` | 13px / 16px | Badges, canvas chrome, small CMS labels. |
| `--text-fine` / `--lh-fine` | 11px / 14px | Hero dials (`?dials` only). |
| `--text-hint` / `--lh-hint` | 18px / 24px | The arrow-key hint on the landing. |
| `--lh-snug` | 20px | Canvas group labels. |
| `--track` | -0.02em | Every line of site text. |
| `--track-none` | 0px | The preview badge. |

New text uses `font-size: var(--text)` and `line-height: var(--lh)`, or another token in this table. A raw `font-size` in pixels is off the scale. A decimal pixel size is off the scale. `--text-title` and `--text-body` alias `--text`. New CSS uses `--text` and `--lh`.

Near sizes already got folded into these tokens (12px and 14px into `--text-meta`, 15px into `--text-ui`, 22px into `--text`). Leave that folding as it is.

## Spacing

The spacing system is the custom properties in `src/styles/global.css`. Use the token when the job already has one.

| Token | Desktop | Below 760 |
| --- | --- | --- |
| `--gutter` | 16px | 16px |
| `--margin` | 160px, clamping down toward 20px below 1440 | the page margin |
| `--pad` | 20px | 20px |
| `--space-title` | 80px | 48px |
| `--space-block` | 84px | `--margin` |
| `--space-text` | 240px | 160px |
| `--space-text-titled` | 150px | 100px |
| `--space-section` | 240px | 160px |
| `--space-2xs` | 8px | 8px |
| `--space-xs` | 15px | 15px |
| `--space-sm` | 24px | 24px |
| `--space-md` | 40px | 40px |
| `--space-lg` | 64px | 64px |
| `--space-xl` | 96px | 96px |
| `--space-2xl` | `--space-section` | `--space-section` |
| `--scroll-nudge` | 100px | 0 on phones |
| `--image-gap` | `--gutter` | `--margin` |

`--space-section` and `--space-text` are the large rhythm (240 desktop, 160 below 760).

Raw pixels that already recur, and are allowed when no token is the job, are 1, 3, 4, 6, 8, 10, 12, 16, 20, 40, and 96. 1px is the link underline and the hairline. 3px is the underline offset. 16px is `--gutter`. 20px is `--pad`. Counts of those raw steps in margin, padding, and gap are the high ones on the site.

Radius uses `--radius` (31px), `--radius-sm` (15px), `--radius-thumb` (15px desktop, 8px below 760), and `--arrow-pill-radius` (35px). `--radius-thumb` is for small gallery thumbnails. Every single-line pill button (`height: var(--arrow-control)`) must use `border-radius: var(--arrow-pill-radius)` so its ends are always semicircular pills, never rounded rectangles.

A new margin, padding, gap, or radius pixel that is not in this list waits for Johann.

## Color

Tokens on `:root` in `src/styles/global.css`:

| Token | Value | Role |
| --- | --- | --- |
| `--ink` | `#000` | Text. The common black. |
| `--ink-40` | `rgba(0, 0, 0, 0.4)` | Year lines and quiet text. |
| `--muted` | `var(--ink-40)` | The same quiet text. |
| `--bg` | `#fff` | Page background. The common white. |
| `--bg-mobile` | `#fff` | Same white. |
| `--red` | `#b70606` | The Humansize red. Hover on filled buttons. The mark. |
| `--service-face` | `#b0b0b0` | The services detail face. Same drawing as the homepage mark. |
| `--line` | `#d6d6d6` | Hairline rules. |
| `--image-stroke` | `#e5e5e5` | Image outline. |
| `--button-fill` | `#f2f2f2` | Soft fill on shop dots and utility chrome. Shop buy and detail cards use `--arrow-fill`. |
| `--surface-soft` | `#f8f8f8` | Soft decorative SVG fill (peeps). |
| `--page-bg` | `var(--bg)` | The painted page. |

New color uses a token. A raw hex outside a token declaration is drift.

## Motion

The common pair is `var(--dur-hover)` with `var(--ease-out)`. Opacity on menus often uses `var(--dur-fast)` or `var(--dur-sheet)` with `var(--ease-out)`. Media fades use `var(--dur-media)`. Navigation, gallery, and shop transitions all share `var(--dur-nav)` with `var(--ease-nav)`.

| Token | Value |
| --- | --- |
| `--ease-nav` | `cubic-bezier(0.53, 0, 0.12, 0.99)` (all navigation, gallery, and shop transitions) |
| `--ease-shop` | `var(--ease-nav)` (alias for shop overview ↔ detail) |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` (hover, UI, fades, menus) |
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` (text and mark reveals) |
| `--ease-clip-head` | `cubic-bezier(0.22, 1, 0.36, 1)` (short header and headline wipes) |
| `--ease-clip-out` | `cubic-bezier(0.4, 0, 1, 1)` (manual text wipe out) |
| `--ease-glance` | `cubic-bezier(0.82, 0, 0.12, 1)` (landing face glance) |
| `--dur-fast` | 150ms |
| `--dur-hover` | 160ms |
| `--dur-ui` | 200ms |
| `--dur-menu` | 240ms |
| `--dur-sheet-out` | 260ms |
| `--dur-media` | 300ms |
| `--dur-sheet` | 400ms |
| `--dur-nav` | 500ms |
| `--dur-clip-head` | 550ms |
| `--dur-clip-fold` | 900ms |
| `--dur-clip-scroll` | 750ms |
| `--dur-clip-in` | 650ms |
| `--dur-clip-out` | 320ms |
| `--clip-stagger` | 45ms |
| `--clip-fold-delay` | 120ms |

`linear` is the timing on the delayed visibility handoff (`0s linear`). `30ms` is the reveal stagger already used on text lines. `transition: none` is the reduced-motion stop.

JS animations and programmatic scrolls read these tokens through `src/lib/motion.ts` (`cssEase`, `cssMs`, `cssBezierFn`, `animateFade`) and `src/scripts/scroll-spring.ts` (`createScrollSpring` for velocity-preserving stepped navigation; `animateScroll` for `--ease-nav` / `--dur-nav` transitional scrolls). Do not duplicate bezier or CSS-token parsers in page scripts.

Shared transition invariants:

- **Global face fade-out**: Navigating from a screen or page with a visible face to one without a face always fades the face out. `chromeFace()` in `Base.astro` ignores hidden or zero-height `.arrow-face-scale` nodes so cross-document transitions do not falsely trigger `chrome-shrink`.
- **Shop overview ↔ detail**: `shop-in` / `shop-out` scale `shop-vase` and `shop-hero` dynamically around the live hero rect while flanking cards slide in/out from `±65vw`. Leaving `/shop/[slug]/` runs in two steps when scrolled away from the hero card: Step 1 recenters the hero card via `animateScroll` (`--ease-nav` / `--dur-nav`), Step 2 triggers `shop-out`.
- **Stepped keyboard navigation**: Both vertical project stepping (`project-sections.ts`) and horizontal shop strip stepping (`shop-strip.ts`) share `createScrollSpring` (`STEP_MS = 360`) and the hold/repeat cadence in `arrow-controls.ts` (`480ms` initial pause, `0.78` decay, `180ms` floor, `preventDefault()` before `event.repeat`).
- **Shop flight backdrop blur**: Keep `backdrop-filter: blur(20px)` active on `[data-closing='shop']` as well as `[data-screen='shop']`, and keep `overflow: visible` on `.arrow-clip-plane` during shop flights so Chromium/WebKit does not isolate and disable backdrop blur mid-flight.
- **Ghost clones**: `ghostBox()` in `arrow-nav.ts` strips `[data-nav-flight]` descendants and copies `--arrow-*` tokens plus computed typography and `.arrow-body` margins so fading clones never shift size or spacing when appended to `document.body`.

New motion uses these tokens. A new duration or a new cubic-bezier waits for Johann.

On centred marks (landing, services hub), the eyes glance L / R / U / D with the cursor (X diagonals), and stare forward when the pointer is on the face. After 1s with no pointer move, they return to centre. The mouth stays put. Motion uses `--ease-glance` and `--dur-ui` (`src/scripts/face-glance.ts`). The resting glance layer only appears after the intro.

The face, back control, and left/right text pills share view-transition names so they morph the same way on every screen: `services-face`, `services-back`, `arrow-pill-left`, and `arrow-pill-right`. A new screen opts in with `data-chrome-vt` on its `.arrow-nav` root, using those same element classes. The `/services/` hub is opted in. Do not put the pill names on icon-mode L/R controls (`[data-mode='icon']`). Those are a different shape. Paired faces interpolate size and position with no fade (`chrome-shrink` / `chrome-grow`). Pill labels crossfade inside the morphing control, with no plus-lighter blend, so two labels never sit on top of each other.

Contact reuses that set through `runChromeVt` in `src/lib/chrome-vt.ts`. Every contact step hop goes through that helper. The hub stays mounted when closed (`is-closed`) so opening it does not remount step 1. React `flushSync` alone does not always commit portal children in time for the new snapshot, so the VT update calls `syncPanel` / `syncStep` to toggle slots synchronously. Step 1–3 chrome stays mounted; `syncStep` flips `[hidden]` on `[data-contact-step]` slots. The question and the 3-2-1 options are the `.contact-ask` slot, and the project and email fields are `.contact-field`; both take the one `contact-field` name so ask ↔ field and field ↔ field cannot stretch a circle into a pill. The down pill uses `contact-pill-down`. The html flag during a run is `data-chrome-vt-run` (not `data-chrome-vt`, which only opts in an `.arrow-nav` root). Same-document chrome morphs freeze the root snapshot so only the named groups move. Step hops use `data-chrome-vt-run='contact'`. Neither they nor anything else uses `chrome-grow` / `chrome-shrink`, which stretch a circle into a wide pill. Do not remount the hub or blur-in chrome on a step change.

The landing Contact button is an arrow node with `kind: 'contact'` in `arrow-nav.yaml`. It opens the drawer in place instead of travelling, so the landing stays on screen behind it. That is the only entry point to the form. `/services/` is a plain page now, reached by its URL, with no arrow screen of its own.

Arrow buttons always move with `travel()` in `src/scripts/arrow-nav.ts`, including a button that opens another page. Such a screen is an arrow node with an `href`. The home page flies the controls to that screen, laid out like the page, and then opens it with `leaveForRoute()` from `src/scripts/arrow-route.ts`. Both pages show the same screen, so that document swap skips its view transition. Back from the page, the home page opens on the same screen and flies home again. The page calls `bindRouteReturn()`. A new page reached from an arrow button reuses this path. Do not morph its pills with a document view transition.

`BlurImage` and `VideoFrame` default `fade` to true, which adds `scroll-media`. Keep that default.

## Breakpoints

The site has one layout break.

| Query | Use |
| --- | --- |
| `max-width: 759px` | Mobile and tablet. The common query. |
| `min-width: 760px` | Desktop. |
| `max-width: 1439px` | The margin clamp under the 1440 grid. |

Image `sizes` use 760 and 1440 for the same break. A new width query waits for Johann.

## Components

Reuse a component from `src/components/` or `src/components/sections/` before adding markup. The map is `docs/agents/COMPONENTS.md`. Pages compose those components. A page does not paste a section that already has a root class in the registry.

Styles go in `src/styles/` (imported in cascade order by `src/styles/global.css`), `src/styles/type.css`, or `src/styles/tools.css` (shared `:root` tokens for `/admin`, `/canvas`, `/keystatic-upload`; Keystatic React widgets share `CMS_COLOR` in `src/lib/cms-theme.ts`), using the tokens above. A one-off `style` attribute is drift. Two patterns already exist and stay: a custom property only (`--i` on the project menu) and the blur placeholder `background-image` on `BlurImage`.

## Checks

- `npm run check:content` reads every content yaml. It fails when an image path is missing on disk, a project slug does not match a project, or a published project has no `public/og/projects/<slug>.jpg`. The message names the yaml file and the field. `npm run build` draws stale cards where Chromium is available and only warns where it is not (Vercel), so a missing card never fails a deploy. The OG Cards workflow commits the cards, and `npm run generate:og:stale` does the same locally. `npm run check:design` runs the content check too.
- `npm run check:design` compares the source with this rulebook and fails on anything new.
- `npm run check:visual` screenshots every public page at 1440 and 390 against `tests/visual/baseline`. It needs `npm run build` first. The capture waits for fonts and for every image to decode. Videos stay on their poster still. The shop ring waits until its canvas has painted two identical frames. The spinning mark is locked at its rest angle before the shot, and the shot is kept only once two frames match. A picture may differ by at most 0.01% of its pixels. That budget is the antialiasing on the shop buy button, which settles on one of two edges a level apart. A larger diff fails.
- Both run in `.github/workflows/design.yml`.
- `npm test` runs the design check with the other specs.

Update `docs/agents/known-drift.json` only when Johann has accepted a deviation, with `node scripts/check-design.mjs --update`.

## Known drift

The pages keep these. Changing them would move the picture. They are listed so a later edit does not copy them.

- Raw hex outside the `:root` tokens. The mark and peep SVGs repeat `#b70606` and `#f8f8f8`. Tool pages (canvas, admin, the upload screen, Keystatic fields) use their own greys (`#111`, `#8a8a8a`, `#1a1a1a`, and several near-whites). `#ffffff` on the OG image is the same white as `--bg`.
- Spacing and radius pixels off the scale above. Shop and project sections use one-off distances such as 24, 32, 56, 60, 72, 86, 90, 116, 120, 128, and 136. Tool chrome uses 2px, 10px radius, and 14px padding in places. The full list is the `space` and `radius` rows in `known-drift.json`.
- `max-width: 720px` in `src/scripts/site-scroll-motion.ts`. The layout break everywhere else is 759 / 760.
- Durations outside the table: 550ms on the blur-in, 120ms on the upload progress bar, 500ms and 600ms on the mark view transitions, 60ms and 90ms on the menu delay, and the spin timings in `src/scripts/spin-mark.ts`.
- Easings outside the table: `cubic-bezier(0.22, 0.61, 0.36, 1)` on the spinning mark.
- Inline styles on the upload screen, the video URL field, the image fields, and the save-budget badge.

The centred labels, the two photo grids, and the text-section shells in the component map are the same kind of drift. They stay separate until Johann designs one.
