# Humansize

Portfolio and shop for Johann Schnettker. Static Astro 5 site. Content lives in the repo. Keystatic edits it locally, and on the deployed site through GitHub. The shop (Industrial Bloom) reads price and stock from Neon (`DATABASE_URL`) and checks out with Stripe.

Read [docs/agents/RULEBOOK.md](docs/agents/RULEBOOK.md) before any edit. It is mandatory. The rules are whatever this site already does most often. Anything new reuses that, or waits for Johann. Agents do not improvise new styles. The component map is [docs/agents/COMPONENTS.md](docs/agents/COMPONENTS.md).

## Structure

- `src/pages/index.astro` is the homepage. It renders `ArrowNav` (the landing face and the screens behind it).
- `src/pages/work/[slug].astro` builds every published project from its block list. New projects do not need a new page.
- `src/pages/shop/index.astro` is the vase shop: a fullscreen gallery that renders `ArrowNav` with `startScreen="shop"`, so it matches the homepage Shop screen. `src/pages/shop/[slug].astro` is one product, with no footer.
- `src/pages/canvas.astro` is the review board. `src/pages/admin.astro` is shop admin. `src/pages/preview/[slug].astro` is the CMS preview.
- `src/content.config.ts` is the typed schema. `keystatic.config.ts` edits the same files. Keep the two in step.
- `src/styles/type.css` is the only place font size, line height, and tracking are defined. `src/lib/type-scale.ts` mirrors those values for inline styles. `tests/type-scale.spec.mjs` fails if they drift.
- `src/styles/global.css` is the layout. It imports `type.css`.
- `src/components/` is the UI. Repeated page sections live in `src/components/sections/`. `src/scripts/` is the page behaviour, one module per behaviour. `src/lib/` is shared server and content code. `src/lib/shop/` is Neon, Stripe, and stock.
- Images live next to their project and go through `astro:assets` (`src/lib/images.ts`, `BlurImage.astro`).
- `@astrojs/vercel` is the adapter. `output` stays `static`. Pages and the `llms.txt` and `robots.txt` endpoints export `prerender = true`. `@keystatic/astro` injects `/keystatic` with `prerender: false`. The API is `src/pages/api/keystatic/[...params].ts` (`prerender = false`). CMS project preview checks the Keystatic GitHub cookie (or `Authorization: Bearer`) for push access, reads the entry live from GitHub, and sends `noindex` plus `Cache-Control: private, no-store`. On Vercel, Astro's `request.url` host is localhost, and Keystatic builds the GitHub `redirect_uri` from that URL. The route rebuilds it from `x-forwarded-host` and `x-forwarded-proto`, falling back to `host`. Leave Vercel's output directory empty so the adapter can publish both.

File names are kebab-case. A module that both pages use lives in `src/lib/` or `src/scripts/`, not copied into the page.

## Where content lives

- Site copy, email, about, socials: `src/content/site/site.yaml`
- Homepage screens: `src/content/site/arrow-nav.yaml`, edited in Keystatic as Homepage. Web, 3D, Object, and Space galleries come from the Gallery field on each project image or video. The project title and summary are the headline and caption. Shop uses each product's Shop gallery images, desktop and mobile, with the product name and Learn more. The down button is the Contact screen (kind `contact`) and opens the contact form.
- One folder per project: `src/content/projects/<slug>/index.yaml` plus images in that folder
- Products: `src/content/products/<slug>/index.yaml`. Three groups: Product (`name`, order, description, SEO), Shop gallery (`overview` plus `viewer` desktop/mobile crops and face center), and Detail strip (`detail.cards`). Each card has an image, a label (caption or callout), fit, and one card is the shop vase (`hero`).
- Image paths in YAML are absolute from the repo, like `/src/content/projects/atomic-ski/blocks/0/value/src.jpg`
- Services: `src/content/services/<slug>.yaml`. A project image stores the project slug plus its own file in `src/content/services/images/`. Other photos are files there too.

## Add a project

1. `npm run dev` and open `/keystatic`, or duplicate a project folder.
2. Set title, caption (`Name, Year`), order, summary (two or three sentences), info lines (`Key: Value`, optional link on the value), and blocks. Leave out unknown info lines.
3. Blocks are `text`, `image`, `pair`, `video`, or `process`. A text block can be a title, body, or both. `process` is an optional centred Process label and a two-column grid of photos and videos. The project page ends with a centred Info label and the info list, aligned to the image column. Gallery on an image, video, pair side, or process item puts that piece in Web, 3D, Object, or Space.
4. Leave `published` off until the project has the images and alt text it needs.
5. Put unknowns in `todo`. Those notes are not rendered.
6. Publishing is enough for the gallery. The OG Cards workflow draws the project's `public/og/projects/<slug>.jpg` and commits it to the same branch. Until that commit lands, the page shares the default image.
7. Update `src/pages/llms.txt.ts` only if you want a line the generator does not already build. It reads the collection.

## Project OG images

Each published project page shares a 1200×630 JPEG at `public/og/projects/<slug>.jpg`. The card is the red gradient in `public/og/bg.jpg`, the project `title` in white, and the year line from `yearRange` (`year` / `yearEnd`) at about half opacity. No wordmark. Homepage and other pages keep `public/og/og-2026-11-1.jpg`. Shop products still use the product hero.

Cards are kept current three ways, and a missing card never fails a deploy.

- `.github/workflows/og-cards.yml` runs on any push that touches `src/content/projects/*/index.yaml`, `public/og/bg.jpg`, the Regular font, or the generator. It runs `generate:og:stale` on a runner with Chromium and commits `public/og/projects/` and `scripts/og-manifest.json` back to that branch. That covers a Keystatic publish, a title or year change, and a removed or unpublished project. Its own commit touches none of those paths, so it does not loop. Vercel deploys the follow-up commit.
- `scripts/og-manifest.json` holds a hash of what each card was drawn from (title, year line, `bg.jpg`, the font, and `CARD_VERSION` in the generator). A card is stale when its hash differs. A card with no manifest entry is adopted as current. Bump `CARD_VERSION` after changing the card template so every card redraws.
- `prebuild` runs `generate-project-og.mjs --stale --soft` and `check-content.mjs --soft-og`. Vercel's build image cannot run Chromium, so a missing card there is a warning and the page uses the default share image. Locally the same run draws what is missing. `check:design` and the specs keep the strict check, so a missing card still fails there.

`src/pages/work/[slug].astro` points Seo at the card path when the file exists.

## Add a video to a process section

Videos are not committed to the project's `process/` folder (that folder is photos only, uploaded at `/keystatic-upload`). They go to video storage, then into a Process item.

1. Sign in to the CMS (`/keystatic`) so the upload is allowed.
2. Open the project, or go to `/keystatic-upload`.
3. Upload an mp4, webm, or mov (H.264 MP4 plays everywhere). The limit is 200 MB. A `.mov` is often HEVC and may only play in Safari; export as H.264 MP4 ("Most Compatible") if you can.
4. In the project's Process block, add an item. Use Upload video on that item, or paste the URL into Video.
5. Add a Poster still, or an Image, so the frame keeps its shape before the video loads. Alt text is optional. Flush and Outline work like they do on photos.
6. To include it in a homepage gallery, set Gallery on that item (Web, 3D, Object, or Space).
7. If "Use process folder" is on, folder photos show first, then any videos from the Process list. To mix a video between photos, turn the folder off and list every item in the Process block, in order.

In YAML, a process item can look like this (the `src` image is the poster if `poster` is omitted):

```yaml
- src: /src/content/projects/<slug>/blocks/12/value/images/0/src.jpg
  video: https://humansize-media.schnettker-johann.workers.dev/projects/<slug>/your-clip.mp4
  alt: Workbench shot of the part
  gallery: none
  flush: false
  outline: false
```

## Type tokens

Defined in `src/styles/type.css`. Whole pixels. Use the variables. Do not write a raw `font-size`, `line-height`, or `letter-spacing` in a page.

| Token | Value | Use |
| --- | --- | --- |
| `--text` / `--lh` | 23px / 29px | Body, titles, captions, footer, menus |
| `--text-lead` / `--lh-lead` | 28px / 35px | Gallery scrub numbers. Below 760 they alias `--text` / `--lh` |
| `--text-ui` / `--lh-ui` | 16px / 22px | Admin and utility UI |
| `--text-meta` / `--lh-meta` | 13px / 16px | Badges, canvas chrome, small CMS labels |
| `--text-fine` / `--lh-fine` | 11px / 14px | Hero dials (`?dials` only) |
| `--text-hint` / `--lh-hint` | 18px / 24px | The arrow-key hint on the landing |
| `--text-hint-sm` / `--lh-hint-sm` | 14px / 18px | The landing hint at 760 and up |
| `--lh-snug` | 20px | Canvas group labels |
| `--track` | -0.02em | Every line of site text |
| `--track-none` | 0px | The preview badge, which opts out |

`--text-title`, `--text-body`, `--lh-title`, and `--lh-body` alias `--text` and `--lh`. New CSS should use `--text` and `--lh`.

`--track` stays `-0.02em`. A whole-pixel tracking value would reflow body copy. Inline styles in the Keystatic admin read the same numbers from `src/lib/type-scale.ts`.

Sizes folded into the scale (these surfaces are tools, not the public pages):

- 12px and its 1.4 line-height became `--text-meta` / `--lh-meta` (13px / 16px): canvas labels and the save-budget badge
- 14px became `--text-meta` (13px): canvas sign-in and the upload status line
- 15px with a 1.5 line-height (22.5px) became `--text-ui` / `--lh-ui` (16px / 22px): the process-photo upload page
- 22px became `--text` (23px): that page's heading

## Locked behaviour

Do not change these. They are the design.

- Text reveals are one sharp left-to-right clip wipe per block, fitted to the rendered text. The mask runs from the first character to the last, then the clip is cleared. Text does not move, fade, blur, or split into letters. Short lines take 500ms and multi-line blocks take 750ms, with `cubic-bezier(0.22, 0.61, 0.36, 1)`. Above-the-fold copy wipes on every load (`src/scripts/wordmark-intro.ts`). The homepage heading and tagline wipe when the arrow intro brings them in. Pills keep the arrow-nav reveal. Below-the-fold copy wipes once when it enters (`src/scripts/text-reveal.ts`). `prefers-reduced-motion` shows the text at once. Link underlines stay the native 1px line at a 3px offset. The arrow-nav face intro can stay gated by the session. The text wipe does not.
- Links: 1px underline, 3px offset (`text-underline-offset: 3px`).
- `@Humansize` on desktop hover: the `@` fades in and the word slides so the pair stays centred on the same point. The shift is `translateX(-50%)` of the `@` itself (`Header.astro`, `.brand-shift`). No measured width.
- Homepage face: size comes from `src/lib/intro-layout.ts` and `src/lib/viewport-layout.ts`. It sits in the page and scrolls with it. Intro nav fade still uses `src/scripts/intro-face.ts` and `src/lib/intro-scroll.ts`. The old shop ring is kept in the CSS and `IntroHero`, but nothing renders it.
- Landing intro: `src/scripts/arrow-nav.ts` runs the Jitter export (Scene-1, 60fps). The face holds at 3.937x, shrinks in two eased steps (320ms and 2079ms) to its resting size at 3370ms, the eyes squint and open, and the pills slide in 100px from their own side while the copy and hint fade. Keep those frame values. Arrow keys skip the rest of the intro and travel.
- View transitions: the root transition fades the new page in over the old one. Product pages open with the menu, not the mark. Project pages open with the back control.
- Project pages step with the arrow keys, desktop only. Down brings the next block to the middle of the screen, Up the one before. Up leaves the page only from the very top, where it presses Back. Blocks are `image-block`, `pair`, `text-block`, `process`, and `info` (`src/scripts/project-sections.ts`). A process grid steps one row at a time: its items sit two to a row with no wrapper, so a row is the items sharing a top edge, the way `project-media-scroll.ts` reads them. The Process label travels with the first row. A block taller than the screen cannot centre, so it lands with its top on screen and the end of the page is its own stop.
- Where those numbers become stops is `src/lib/project-stops.mjs` (`stopBoxes`, `stopPositions`, `tailRoom`). The page measures, that module decides. `tests/project-pages.spec.mjs` uses the same module to walk every published project at 1440 and 390, so a project added tomorrow is checked without editing the spec. `--project-tail` is measured again whenever the page grows, because a video frame takes its poster the first time it comes near, and every stop below it would otherwise land off by the difference. `--project-tail`, set by the same script, is the room under the last block that lets it reach the middle too. It stays `0` on phones. Products do not step. Project and product pages have no footer.
- The step is a critically damped spring in `project-sections.ts` (`STEP_MS`, 360ms), not the browser's smooth scroll. A native smooth scroll starts from rest every call, so pressing fast restarted the slow ramp and the page felt slower the quicker you pressed. The spring keeps its velocity when the target moves, so a second press adds distance to a scroll already going. It never overshoots. `prefers-reduced-motion` jumps straight to the stop. A wheel or a trackpad flick during a step hands the page back.
- Holding an arrow repeats the step the way holding a gallery arrow does (`arrow-controls.ts`): one step at once, then a 480ms pause, then repeats every 0.78 of the wait before, down to 80ms. The spring carries the speed between repeats, so a held key reads as one accelerating scroll rather than a series of stops. Holding Up climbs back to the top and stays there. It never presses Back, so leaving still takes its own press.
- `preventDefault()` comes before the `event.repeat` check on Up and Down. A held key fires keydown over and over, and any repeat left un-prevented lets the browser scroll natively on top of the steps. That reads as a couple of hops and then a slow linear crawl. The gallery already ordered it this way. Do not move the repeat check first.

## Layout grid

Defined in `src/styles/global.css`:

- **Desktop (≥760):** `--cols: 10`, `--margin: 160px` (it clamps down to 20px below 1440), `--gutter: 16px`.
- **Content span:** main images and body copy share `--content-span: 6`. Image pairs and process grids use it too.
- **Wide span:** image and pair blocks with the Keystatic "Large" checkbox use `--wide-span: 8`.
- **Mobile/tablet (<760):** 4 cols, 20px margins, 16px gutters. Copy and images take the full content width.
- Don't add ad-hoc max-widths for these blocks. Change the span tokens.
- Press G to toggle the column overlay, in dev or on `/canvas` frames (`?canvas=1`). `?grid=1` also shows it.
- Case page spacing: `--space-block` (84px desktop, the margin on mobile), `--space-text` (240 / 160), `--space-section` (240 / 160). Pair and process gaps use `--gutter`. Paragraph gaps inside text use `--lh`.

`--scroll-nudge` (100px desktop, 0 on phones) is how far the shop About anchor scrolls above the text. `src/scripts/scroll-to-id.ts` reads it.

## Commands

- `npm run dev` local site and CMS at `/keystatic` (local storage)
- `KEYSTATIC_STORAGE=github npm run dev` local CMS in GitHub mode, for the one-time app setup
- `npm run build` static pages plus the Keystatic server routes
- `npm run preview` serve the build
- `node scripts/shop-viewer-crops.mjs <dir>` rebuilds the shop gallery images from the vase masters. It reads each product's top-face center in the YAML and places that point on the shared line: desktop also lines up the top edge of the image, a phone also lines up the bottom of the vase. `smaller` lifts the phone line for that vase. A 2x export lands on the same picture.
- `npm run generate:og:stale` draws every card that is missing or whose title, year, or artwork changed, and removes cards for projects that are gone. This is what the OG Cards workflow runs. Needs Playwright Chromium (`npx playwright install chromium` once).
- `npm run generate:og` redraws every published project's Open Graph JPEG in `public/og/projects/` from `public/og/bg.jpg` and the project title/year, whether or not it changed. `npm run generate:og:missing` only writes absent files. The workflow normally does this, so run them by hand only when you want the result before you push.
- `npm test` builds, then runs every spec in `tests/run.mjs`. It must pass before any merge.
- `npm run test:quick` runs the specs without rebuilding. Filter with `node tests/run.mjs intro shop`.

Set `SITE_URL` to the production origin (no trailing slash). On Vercel it falls back to `VERCEL_PROJECT_PRODUCTION_URL`.

## IndexNow

After a production deploy, `node scripts/indexnow.mjs` reads `https://humansize.de/sitemap-index.xml` and POSTs every page URL to IndexNow (Bing and other engines). Hook it to a GitHub Action on `deployment_status` that runs only when the Production environment succeeds (`.github/workflows/indexnow.yml`). The key file is `public/398ce50c2ca330238bb8a413da11b56e.txt`, served as plain text at the site root with no redirect and no noindex. The script always exits 0, so a failed ping never fails a build.

## Verification

- `npm test` is the behaviour check: touch scroll, reveal, intro face, view transitions, underlines, canvas auth, shop gallery, project section stepping.
- Pixel check, after two builds: `node scripts/visual-capture.mjs <static-root> <out-dir> <port>` then `node scripts/visual-diff.mjs <before-dir> <after-dir>`. Static root is `.vercel/output/static`. Captures `/`, `/shop/`, `/work/industrial-bloom/`, and `/work/tonys-chocolonely/` at 1440 and 390, full page, reduced motion, so the idle face and footer loop do not move between shots.
- `node scripts/brand-hover-crops.mjs` checks the `@Humansize` hover does not overlap.
- `BASE_URL=https://humansize.de npm run test:scroll` runs the touch scroll spec against a deployed site.

## Keystatic storage

`keystatic.config.ts` picks the storage kind from the environment.

- `npm run dev` uses local storage and writes the YAML in this repo.
- A production build uses GitHub storage on `Jellouse/HS-Portfolio-2026`.
- `KEYSTATIC_STORAGE=local` or `KEYSTATIC_STORAGE=github` overrides that. Restart `npm run dev` after changing it. Leave it unset on Vercel.

No `branchPrefix` is set, so a prefix is allowed and `main` stays selectable. The branch menu opens on the repository default branch, which is `main`.

### One-time GitHub setup

Keystatic's Create GitHub App screen writes the secrets into a local `.env`, and it only finishes that callback in development. Run it once on your machine, with the deployed origin filled in, then copy the values into Vercel. Do not commit `.env`.

1. Deploy the site and note the public origin, with no trailing slash. Use the stable production host. GitHub matches the OAuth callback exactly, and a per-deployment preview URL changes on every build.
2. From the repo, run `KEYSTATIC_STORAGE=github npm run dev`.
3. Open `http://127.0.0.1:4321/keystatic`.
4. On the setup screen, set Deployed URL to the public origin. Leave the organization field empty while the repo is on the user account.
5. Choose Create GitHub App. Name the app, then install it on `Jellouse/HS-Portfolio-2026` and grant that repository.
6. Keystatic returns to the admin UI and appends four variables to `.env`:
   - `KEYSTATIC_GITHUB_CLIENT_ID`
   - `KEYSTATIC_GITHUB_CLIENT_SECRET`
   - `KEYSTATIC_SECRET`
   - `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG`
7. In the Vercel project, add those four for Production and Preview. Keep `KEYSTATIC_SECRET` as the long value Keystatic generated.
8. Redeploy. Astro inlines `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` at build time.
9. Open `https://<origin>/keystatic` on the deploy and sign in with a GitHub account that can write to the repo.

If GitHub says the redirect URI is not registered, add this callback on the GitHub App and save:

`https://<origin>/api/keystatic/github/oauth/callback`

The local setup adds that callback when Deployed URL is filled in. Add another callback only for a host you actually sign in from.

A save commits through the GitHub App. Vercel rebuilds the static pages from that commit.

Shop env on Vercel: `DATABASE_URL` (Neon), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. Contact mail uses `RESEND_API_KEY` and optional `CONTACT_FROM` / `CONTACT_TO`.

## House rules

- Mobile scroll is sacred. Never put an `<input type=checkbox switch>` under the finger (WebKit 321591): use a label overlay with a visibility:hidden switch. No non-passive touch listeners on content. No `touch-action: none` on cards or captions. `npm test` must stay green.
- Johann's voice is plain, direct, and short. No fluff.
- No em dashes.
- No colon reveals and no "X, not Y" constructions in new copy. The site about text in `site.yaml` is an exception: keep it verbatim.
- Email is `schnettker.johann@gmail.com` only.
- Do not invent clients, numbers, quotes, or credits. Mark gaps as `TODO` in the content file.
- Bodil Ouédraogo: the scans already exist. Johann makes sculptures from them. He does not do the scanning.
- The design typeface is ABC Areal, self-hosted from `public/fonts`.
- Spell Tony's Chocolonely with the h and the apostrophe.
- Whole pixels for type. Scroll and intro code writes whole pixels too.

## Design canvas (`/canvas`)

`/canvas` is a pan-and-zoom board of every page (home, every published case, shop, 404) as live iframes at 1440 and 390 wide. Pages sit side by side (each page's 1440 frame, then its 390 frame, top-aligned). Compared hosts are extra rows below in the same column order. It is open in `astro dev` and on Vercel previews. On production it requires GitHub sign-in:

- It reuses Keystatic's GitHub session: the `keystatic-gh-access-token` cookie.
- `src/lib/canvas-auth.mjs` checks that token against GitHub (`GET /user`, then the repo) and requires `permissions.push`. Cached 5 minutes per token hash. The token never goes into the page.
- Not signed in: 401 with "Sign in with GitHub". `src/middleware.ts` sends you from `/keystatic` back to `/canvas` (10-minute `canvas-return` cookie).
- Signed in without push access: 403.
- `/canvas` is noindex, disallowed in robots, and excluded from the sitemap and llms.txt.

Frames load public pages with `?canvas=1`. That param only changes layout and adds noindex.

Controls: frames ignore the pointer so the board always pans and zooms. Turn on Interact (or I) or hold Alt/Option to use a frame. Esc turns it off. `0` fits all, `1` is 100%.

## UI and motion skills

Emil Kowalski's skills (github.com/emilkowalski/skills, commit 2d22863, MIT, see `.agents/skills/LICENSE-emilkowalski-skills`) are vendored in `.agents/skills/`. Load the relevant SKILL.md before any UI, animation, drawer, transition, or polish work:

- `animate` (+ RECIPES.md) to build motion, `review-animations` to critique it, `improve-animations` for an audit, `animation-performance` for jank.
- `emil-design-eng`, `apple-design`, `break-ui`, `find-animation-opportunities`, `animation-vocabulary`.

Site rules still win: whole pixels, keep link underlines, scroll-linked blur reveal.
