import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';
import { getEntry, type CollectionEntry } from 'astro:content';
import { getProjects, renderInline } from './content';
import { galleryCategoryValues } from './gallery-categories';
import { isProcessVideo, processVideoPoster, processVideoSrc } from './project-blocks.mjs';
import { imageHasAlpha } from './image-alpha';
import { resolveImage, tryResolveImage } from './images';
import { visibleProducts } from './agent-index';
import { priceText, seedEur, type ProductEntry } from './shop';
import { shopMasterPath } from './shop-viewer-layout.mjs';

export type ArrowDir = 'left' | 'right' | 'up' | 'down';

export type ArrowSlide = {
  src: string;
  mobile: string;
  poster: string;
  blur: string;
  alt: string;
  title: string;
  caption: string;
  product: string;
  alpha: boolean;
  kind: 'image' | 'video';
  width: number;
  height: number;
  slug: string;
  href: string;
  action: string;
  /** Shop gallery only. The pill shows the type name plus this product's price. */
  priceSlug?: string;
  /** Shop gallery only. Top-face centre of the uncropped vase, as fractions. */
  viewer?: { x: number; y: number; smaller: boolean };
};

const GALLERY_MAX = 2000;
// The shop fills the viewport, so it keeps the 2x export. A 1600px desktop at 2x is 3200.
const SHOP_MAX = 3200;

async function galleryStill(
  file: ImageMetadata,
  alpha: boolean,
  quality?: number,
  maxWidth = GALLERY_MAX,
  format?: 'webp' | 'png' | 'avif',
) {
  const display = await getImage({
    src: file,
    width: Math.min(maxWidth, file.width),
    format: format ?? (alpha ? 'png' : 'webp'),
    ...(quality ? { quality } : {}),
  });
  const blur = alpha
    ? ''
    : (
        await getImage({
          src: file,
          width: 24,
          format: 'webp',
          quality: 40,
        })
      ).src;
  return { src: display.src, blur };
}

export type ArrowPeekItem = {
  title: string;
  href: string;
};

export type ArrowPeek = {
  left: ArrowPeekItem[];
  right: ArrowPeekItem[];
};

export type ArrowNode = {
  id: string;
  parent: string;
  dir: ArrowDir;
  label: string;
  title: string;
  body: string;
  kind: 'branch' | 'gallery' | 'placeholder' | 'contact';
  full?: boolean;
  slides: ArrowSlide[];
  paragraphs: string[];
  /** Branch screens only. Unique project titles under the left and right galleries. */
  peek?: ArrowPeek;
  href?: string;
};

export type ArrowTree = {
  landing: { title: string; body: string; hint: string };
  nodes: ArrowNode[];
};

type GalleryId = (typeof galleryCategoryValues)[number];

type Piece = { gallery: GalleryId; src: string; alt: string; video?: string; poster?: string };

const galleryIds = new Set<string>(galleryCategoryValues);

function isGallery(value: string | undefined): value is GalleryId {
  return !!value && galleryIds.has(value);
}

function projectPieces(data: CollectionEntry<'projects'>['data']): Piece[] {
  const pieces: Piece[] = [];
  const add = (gallery: string | undefined, piece: Omit<Piece, 'gallery'>) => {
    if (!isGallery(gallery) || !piece.src) return;
    pieces.push({ gallery, ...piece });
  };
  for (const block of data.blocks) {
    const value = block.value;
    if (block.discriminant === 'image') add(value.gallery, { src: value.src, alt: value.alt });
    else if (block.discriminant === 'video' && value.src) {
      add(value.gallery, { src: value.src, alt: value.alt || '', video: value.src, poster: value.poster || '' });
    } else if (block.discriminant === 'pair') {
      add(value.leftGallery, { src: value.left, alt: value.leftAlt });
      add(value.rightGallery, { src: value.right, alt: value.rightAlt });
    } else if (block.discriminant === 'process') {
      for (const image of value.images) {
        if (isProcessVideo(image)) {
          const video = processVideoSrc(image);
          const poster = processVideoPoster(image);
          add(image.gallery, { src: poster || video, alt: image.alt, video, poster });
        } else {
          add(image.gallery, { src: image.src, alt: image.alt });
        }
      }
    }
  }
  return pieces;
}

async function imageSlide(piece: Piece, title: string, caption: string, slug: string, href: string, action: string): Promise<ArrowSlide> {
  if (piece.video) {
    const poster = piece.poster ? resolveImage(piece.poster) : null;
    const still = poster ? await galleryStill(poster, false) : { src: '', blur: '' };
    return {
      src: piece.video,
      mobile: '',
      poster: still.src,
      blur: still.blur,
      alt: piece.alt,
      title,
      caption,
      product: '',
      alpha: false,
      kind: 'video',
      width: poster?.width || 16,
      height: poster?.height || 10,
      slug,
      href,
      action,
    };
  }
  const file = resolveImage(piece.src);
  const alpha = await imageHasAlpha(file);
  const still = await galleryStill(file, alpha);
  return {
    src: still.src,
    mobile: '',
    poster: '',
    blur: still.blur,
    alt: piece.alt,
    title,
    caption,
    product: '',
    alpha,
    kind: 'image',
    width: file.width,
    height: file.height,
    slug,
    href,
    action,
  };
}

async function viewerSlide(product: ProductEntry, alt: string): Promise<ArrowSlide> {
  const master = tryResolveImage(shopMasterPath(product.id));
  const file = master ?? resolveImage(product.data.viewer?.desktop?.src || '');
  const alpha = await imageHasAlpha(file);
  const still = await galleryStill(file, alpha, 62, SHOP_MAX, 'avif');
  const face = product.data.viewer?.face;
  return {
    src: still.src,
    mobile: '',
    poster: '',
    blur: still.blur,
    alt: alt || product.data.name,
    title: product.data.name,
    caption: '',
    product: '',
    alpha,
    kind: 'image',
    width: file.width,
    height: file.height,
    slug: '',
    href: `/shop/${product.id}/`,
    action: priceText(seedEur(product.id), 'suffix'),
    priceSlug: product.id,
    viewer: master
      ? { x: (face?.x ?? 500) / 1000, y: (face?.y ?? 500) / 1000, smaller: product.data.viewer?.smaller === true }
      : undefined,
  };
}

async function shopSlides(): Promise<ArrowSlide[]> {
  const products = await visibleProducts();
  const slides: ArrowSlide[] = [];
  for (const product of products) {
    const viewer = product.data.viewer;
    if (!viewer?.desktop?.src) continue;
    slides.push(await viewerSlide(product, viewer.desktop?.alt || viewer.mobile?.alt || ''));
  }
  return slides;
}

export function serviceButtonLabel(title: string) {
  const lower = title.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function uniqueProjectPeeks(slides: ArrowSlide[]): ArrowPeekItem[] {
  const seen = new Set<string>();
  const items: ArrowPeekItem[] = [];
  for (const slide of slides) {
    const key = slide.slug || slide.href || slide.title;
    if (!key || seen.has(key) || !slide.title || !slide.href) continue;
    seen.add(key);
    items.push({ title: slide.title, href: slide.href });
  }
  return items;
}

function branchPeek(nodes: ArrowNode[], id: string): ArrowPeek {
  const left = nodes.find((node) => node.parent === id && node.dir === 'left');
  const right = nodes.find((node) => node.parent === id && node.dir === 'right');
  return {
    left: uniqueProjectPeeks(left?.slides ?? []),
    right: uniqueProjectPeeks(right?.slides ?? []),
  };
}

export async function getArrowNav(): Promise<ArrowTree> {
  const entry = await getEntry('arrowNav', 'arrow-nav');
  if (!entry) throw new Error('Missing src/content/site/arrow-nav.yaml');
  const { landing, nodes } = entry.data;
  const projects = await getProjects();
  const built: ArrowNode[] = await Promise.all(
    nodes.map(async (node) => {
      const slides =
        node.kind !== 'gallery'
          ? []
          : node.id === 'shop'
            ? await shopSlides()
            : (
                await Promise.all(
                  projects.map(async (project) => {
                    const caption = renderInline(project.data.summary.replace(/\s+/g, ' ').trim());
                    const mine = projectPieces(project.data).filter((piece) => piece.gallery === node.id);
                    return Promise.all(
                      mine.map((piece) => imageSlide(piece, project.data.title, caption, project.id, `/work/${project.id}/`, 'View project')),
                    );
                  }),
                )
              ).flat();
      return {
        id: node.id,
        parent: node.parent,
        dir: node.dir,
        label: node.label,
        title: node.title,
        body: node.body,
        kind: node.kind,
        full: node.full === true,
        paragraphs: [],
        slides,
      };
    }),
  );
  for (const node of built) {
    if (node.kind !== 'branch') continue;
    node.peek = branchPeek(built, node.id);
  }
  return { landing, nodes: built };
}

// /shop renders the shop gallery on its own. Same slides, same controls, no landing behind it.
export async function getShopNav(): Promise<ArrowTree> {
  const entry = await getEntry('arrowNav', 'arrow-nav');
  if (!entry) throw new Error('Missing src/content/site/arrow-nav.yaml');
  const node = entry.data.nodes.find((item) => item.id === 'shop');
  if (!node) throw new Error('Missing the shop screen in src/content/site/arrow-nav.yaml');
  return {
    landing: entry.data.landing,
    nodes: [
      {
        id: node.id,
        parent: node.parent,
        dir: node.dir,
        label: node.label,
        title: node.title,
        body: node.body,
        kind: node.kind,
        full: node.full === true,
        paragraphs: [],
        slides: await shopSlides(),
      },
    ],
  };
}
