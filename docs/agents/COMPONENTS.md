# Component map

Pages compose these. Paths are from the repo root. Public routes are the pages a visitor can open. `src/components/sections/registry.mjs` is the same list the dev catalogue and `npm run check:design` read.

The catalogue is `/dev/components` in `astro dev`. It is not part of the production build, the sitemap, or `/canvas`.

## Extracted

These were repeated, or the same menu and price markup copied across pages. The markup and classes are the ones the site already shipped.

| Component | File | Props | Pages |
| --- | --- | --- | --- |
| Prose | `src/components/sections/Prose.astro` | `paragraphs: string[]` | `/`, `/shop/:slug`, `/work/:slug` || Price | `src/components/sections/Price.astro` | `slug`, `mode` (`suffix` or `prefix`), `text` | `/shop/:slug` |
| MainMenu | `src/components/sections/MainMenu.astro` | `variant` (`header`, `shop`, or `project`), `home?` | dev catalogue |
| CornerMark | `src/components/sections/CornerMark.astro` | `class`, `href`, `label`, slot for the mark | dev catalogue |
| IntroHero | `src/components/sections/IntroHero.astro` | `variant` (`home` or `shop`), `site?`, illustration slot | dev catalogue |
| ShopIntro | `src/components/sections/ShopIntro.astro` | none | dev catalogue |
| ShopDetailHead | `src/components/sections/ShopDetailHead.astro` | `title`, `slug`, `eur` | dev catalogue |
| ShopCopy | `src/components/sections/ShopCopy.astro` | `text` | dev catalogue |
| ShopFigure | `src/components/sections/ShopFigure.astro` | `src`, `alt`, `sizes`, `outline?`, `priority?` | dev catalogue |
| ShopDetailSection | `src/components/sections/ShopDetailSection.astro` | `heading?`, `text?`, `sizes`, `image?` | dev catalogue |
| ShopWild | `src/components/sections/ShopWild.astro` | `title?`, `sizes`, `images` | dev catalogue |
| ShopInfo | `src/components/sections/ShopInfo.astro` | `items` | dev catalogue |
| ShopStrip | `src/components/sections/ShopStrip.astro` | `cards` | `/shop/:slug` |
| ShopBuyBar | `src/components/sections/ShopBuyBar.astro` | `slug` | `/shop/:slug` |
| NotFound | `src/components/sections/NotFound.astro` | none | `/404` |

`SmallMenu` still exists. It renders `MainMenu` with `variant="project"`.

## Already components

These were already shared. Pages and other components keep using them.

| Component | File | Props | Pages |
| --- | --- | --- | --- |
| Blocks | `src/components/Blocks.astro` | `blocks`, `slug?`, `processFromFolder?`, `processFolderSrcs?`, `info?` | `/work/:slug`, `/preview/:slug` |
| BlurImage | `src/components/BlurImage.astro` | `src`, `alt`, `sizes`, `priority?`, `plain?`, `flush?`, `outline?`, `fade?` defaults to true | `/`, `/shop/:slug`, `/work/:slug` |
| BackArrow | `src/components/BackArrow.astro` | `navBack?: boolean` | `/`, `/shop`, `/shop/:slug`, `/work/:slug`, `/services`, `/privacy`, `/impressum` |
| VideoFrame | `src/components/VideoFrame.astro` | `src`, `poster?`, `label?`, `plain?`, `flush?`, `outline?`, `priority?`, `fade?` defaults to true | `/`, `/work/:slug` |
| VideoBlock | `src/components/VideoBlock.astro` | `src`, `poster?`, `label?`, `frame?`, `flush?`, `outline?` | `/work/:slug` |
| ImageBlock | `src/components/ImageBlock.astro` | `src`, `alt`, `frame?`, `priority?`, `flush?`, `outline?` | `/work/:slug` |
| ImagePair | `src/components/ImagePair.astro` | `left`, `leftAlt`, `right`, `rightAlt`, `leftPriority?`, `rightPriority?`, `frame?`, `outline?` | `/work/:slug` |
| ProcessBlock | `src/components/ProcessBlock.astro` | `images` (`src` and/or `video`, `poster?`, `alt`, `flush?`, `outline?`) | `/work/:slug` |
| TextBlock | `src/components/TextBlock.astro` | `text?`, `heading?`, `year?` | `/work/:slug` |
| LegalPage | `src/components/LegalPage.astro` | `title`, `sections` | `/privacy`, `/impressum` |
| ProjectHero | `src/components/ProjectHero.astro` | `title`, `years?`, `summary?` | `/work/:slug`, `/privacy`, `/impressum` |
| ProjectArticle | `src/components/ProjectArticle.astro` | `project`, `processFolderSrcs?` | `/work/:slug`, `/preview/:slug` |
| ProjectCard | `src/components/ProjectCard.astro` | `project`, `priority?` | `/` |
| ProjectFeed | `src/components/ProjectFeed.astro` | `projects` | `/` |
| Info | `src/components/Info.astro` | `items` | `/work/:slug`, `/shop/:slug` |
| Header | `src/components/Header.astro` | `site` | `/` |
| Footer | `src/components/Footer.astro` | none | every page but project and product, through Base (`hideFooter`) |
| Seo | `src/components/Seo.astro` | `title`, `description`, `image?`, `imageUrl?`, `type?`, `jsonLd?`, `noindex?` | every page, through Base. `imageUrl` is a site-root path to a prebuilt 1200×630 OG JPEG (project pages use `/og/projects/<slug>.jpg`) |
| AgentIndex | `src/components/AgentIndex.astro` | `shopFirst?` | `/`, `/shop`. Screen-reader index of services, projects, shop and about, from `getAgentIndex()` |
| ContactSheet | `src/components/ContactSheet.astro` | `email` | every page, through Base |
| ContactDrawer | `src/components/ContactDrawer.tsx` | `email` | every page, through ContactSheet. Full-viewport contact form: the question, the 3-2-1 pyramid of services, then project and email. The landing Contact button opens it. Step hops go through `runChromeVt` (`src/lib/chrome-vt.ts`). |
| Peeps | `src/components/Peeps.astro` | `maxH?` | every page but project and product, through Footer |
| PeepsStatic | `src/components/PeepsStatic.astro` | none | every page, through Peeps |
| HeroBlob | `src/components/HeroBlob.astro` | none | `/` |
| Mark | `src/components/Mark.astro` | none | `/` when `?hero=gradient` |
| MarkFace | `src/components/MarkFace.astro` | none | dev catalogue |
| SmallMenu | `src/components/SmallMenu.astro` | none | dev catalogue |
| LeadCard | `src/components/LeadCard.astro` | none | not mounted |

`BlurImage` and `VideoFrame` add `scroll-media` when `fade` is true. True is the default. Leave it.

## Shop gallery

`/shop` and the homepage Shop screen are the same fullscreen gallery. Both render `src/components/ArrowNav.astro`, which is also the homepage. The slides come from `shopSlides()` in `src/lib/arrow-nav.ts`: one per product with `overview.show` on, in `order`. Each slide is the uncropped `viewer/master.webp`, placed in the same desktop or phone frame as the cropped exports (`src/lib/shop-viewer-layout.mjs`). A phone keeps that cover-scaled frame. On a phone taller than 9:16 the number drops by a quarter of the extra height, capped at 40px, so the flowers still meet the digits. The detail vase is that same picture, so the frame can open on the way in. `/shop` passes `startScreen="shop"` and `backHref="/"`, so it opens on the gallery and the back control is a plain link home. The `full` flag on the Shop screen in `arrow-nav.yaml` makes it open fullscreen on both.

The gallery is the only place `overview` is read. It needs `show` and `title`. `overview.number` and `overview.color` paint the giant ABC Maxi Round digits behind the vase; `overview.tracking` is the letter-spacing in em. A product without a number or colour shows no digits. `viewer` is required for a product to appear: a product without `viewer.desktop.src` is skipped. The product photos in `detail`, `overview`, and the project Gallery field no longer feed the shop gallery, so they carry no Gallery choice.

The shop screen has no dot indicator. Its pill reads `Type 120 150€` and opens `/shop/<slug>/`. Clicking the vase does the same. The detail page is `ShopStrip`: a horizontal row of cards. The vase card shares a view transition with the gallery picture and shrinks into a frame the colour of the buy button. Cards set on the product (`detail.cards`) are the row, left to right. One card is the shop vase. A caption sits under its picture. A callout is a line on the picture, aimed with Point across and Point down in thousandths. With no cards, the strip shows only the shop gallery vase. The detail button reads `Buy 150€`. `detail.layout: crops` is opt-in: the hero stays narrow, the side cards run off the screen, and those cards crop the shop master (bottom or top of the vase). Desktop crop layout also shows left and right arrows. Other products keep the equal-card strip.

## Proposed

These look related and stay separate. Folding them into one component would pick one spacing and change the pages. Johann designs that if he wants it.

| Idea | What exists now | Why it stays split |
| --- | --- | --- |
| Centred label | `info-label`, `process-label`, `shop-detail-heading`, `text-block-title` | The margins differ (`60px`, `72px`, `--lh`, and the titled text block). |
| Photo grid | `process-grid` and `shop-wild-grid` | Process uses `--gutter`. The wild grid uses `12px 8px`. |
| Text section | `shop-intro`, `text-block`, `project-summary` | `Prose` is the shared paragraphs. The shells use `--space-text`, `--space-text-titled`, and the shop intro offset. |
| Media frame | `image-block` and `shop-detail-image` | Project images use the content span. Shop figures use their own bottom margin. |
| Services landing | `services-hub` | Back, the face, and Physical Build / Digital Build. Same controls as the homepage. Reached from `/services/`, the header menu on the home page, and the service pages. |
| Services detail | `service-page` | Grey face, process chart, and FAQ. `Prose`, `BlurImage`, and `VideoFrame` are the shared pieces inside it. |
